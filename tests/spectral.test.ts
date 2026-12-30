import { expect, it } from 'vitest'
import './optics-module'
import { catalog, SpectralStone } from '../src/optics/bindings/pleochroma.js'
import {
  defaultSpectrum,
  initialSpectrum,
  sceneFor,
  stripes,
  type SpectralScene,
  type Catalog,
  type Metrics,
} from '../src/optics/scene'
import { build } from '../src/core/mesh'
import { brilliant, examples } from '../src/core/designs'
import { crownView, studioView, profileView, camera, project } from '../src/core/camera'
import { deserialize, serialize } from '../src/core/project'
import { dot, sub, mul, centroid, type Vec } from '../src/core/math'

const presets: Catalog = JSON.parse(catalog())
const d = brilliant()
const scene = (preset: string, orientation: Vec | null = null) =>
  sceneFor(d, build(d)!, crownView, { ...initialSpectrum(), preset, orientation })
function stone(s: SpectralScene, side = 16) {
  return new SpectralStone(s.geometry, s.settings, s.camera, side)
}
function inspect(s: SpectralScene) {
  const g = stone(s)
  try {
    return {
      image: g.render(0, 16, 0, 3),
      metrics: JSON.parse(g.measure(s.yaw, s.pitch)) as Metrics,
    }
  } finally {
    g.free()
  }
}
it('has a complete catalog and all material presets trace finite results', () => {
  expect(presets.materials.length).toBe(40)
  expect(presets.lights).toHaveLength(13)
  for (const { name } of presets.materials) {
    const g = stone(scene(name), 6)
    try {
      expect(
        g.render(0, 6, 0, 1).some((x) => x !== 0),
        name,
      ).toBe(true)
    } finally {
      g.free()
    }
  }
})
it('uses physical scale, with the same internal geometry at every size', () => {
  const mesh = build(d)!
  const s = initialSpectrum()
  const small = sceneFor(d, mesh, crownView, s)
  const large = sceneFor({ ...d, scale: d.scale * 2 }, mesh, crownView, s)
  expect(JSON.parse(large.settings).widthMm).toBe(2 * JSON.parse(small.settings).widthMm)
  expect(small.geometry).toEqual(large.geometry)
  expect(inspect(small).image).not.toEqual(inspect(large).image)
})
for (const design of examples)
  it('traces and measures ' + design.title, () => {
    const mesh = build(design)!
    const s = sceneFor(design, mesh, studioView, defaultSpectrum(design, presets))
    const { metrics: m, image } = inspect(s)
    for (const v of Object.values(m).flat()) expect(Number.isFinite(v)).toBe(true)
    expect(m.brilliance + m.extinction + m.window).toBeCloseTo(100, 2)
    expect(m.aset!.slice(0, 5).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 2)
    expect(m.window).toBeCloseTo(m.aset![3], 2)
    expect(image.filter((_, i) => i % 4 === 3).some((x) => x === 255)).toBe(true)
    expect(image.filter((_, i) => i % 4 === 3).some((x) => x === 0)).toBe(true)
  })
it('matches screen coordinates in orthographic and perspective including roll', () => {
  const design = examples[7],
    m = build(design)!,
    k = 2 / Math.max(...m.size)
  for (const v of [
    studioView,
    profileView,
    crownView,
    { yaw: 76, tilt: 132, roll: 90, zoom: 1, perspective: true },
  ]) {
    const f = camera(m, v)
    const s = sceneFor(design, m, v, initialSpectrum())
    const vec = (i: number) => Array.from(s.camera.slice(i, i + 3)) as Vec
    const center = centroid(m.vertices),
      eye = s.camera[12]
    for (const p of m.vertices) {
      const [x, y, z] = mul(sub(p, center), k)
      const r = sub([x, z, -y], vec(0))
      const t = dot(r, [-f.eye[0], -f.eye[2], f.eye[1]])
      const uv = sub(mul(r, eye ? eye / t : 1), mul(vec(9), eye || t))
      const [sx, sy] = project(p, f)
      expect(dot(uv, vec(3)) / dot(vec(3), vec(3))).toBeCloseTo(sx, 5)
      expect(dot(uv, vec(6)) / dot(vec(6), vec(6))).toBeCloseTo(-sy, 5)
    }
  }
})
it('reproduces every pixel across different worker counts and sample batches', () => {
  const s = scene('Tanzanite', [50, 40, 89])
  const side = 35,
    samples = 9,
    workers = 3
  const g = stone(s, side)
  const brute = g.render(0, side, 0, samples)
  g.free()
  const stitched = new Uint8Array(side * side * 4)
  for (let index = 0; index < workers; index++) {
    const w = stone(s, side)
    try {
      for (const { row, rows, sample, batch } of stripes({ side, samples, index, workers }))
        stitched.set(w.render(row, rows, sample, batch), row * side * 4)
    } finally {
      w.free()
    }
  }
  expect(stitched).toEqual(brute)
})
it('respects the crystal axes, including biaxial roll, and ignores them for diamond', () => {
  const turn: Vec = [90, 10, 0]
  const dia = inspect(scene('Diamond'))
  expect(dia.metrics.doubling).toBe(0)
  expect(inspect(scene('Diamond', turn)).image).toEqual(dia.image)
  expect(inspect(scene('Tourmaline', [0, 0, 0])).image).not.toEqual(
    inspect(scene('Tourmaline', turn)).image,
  )
  expect(inspect(scene('Tanzanite', [90, 10, 90])).image).not.toEqual(
    inspect(scene('Tanzanite', turn)).image,
  )
})
it('respects mixed finishes', () => {
  const rough = structuredClone(d)
  for (const t of rough.tiers) if (t.side === 'Crown') t.frosted = t.indices.slice()
  const a = inspect(scene('', null))
  const b = inspect(sceneFor(rough, build(rough)!, crownView, initialSpectrum()))
  expect(a.metrics).not.toEqual(b.metrics)
  expect(a.image).not.toEqual(b.image)
})
it('round trips the optical settings and validates unsafe inputs', () => {
  const spectrum = { ...initialSpectrum(), preset: 'Zircon', orientation: [35, 24, 9] as Vec }
  const project = { ...d, spectrum }
  expect(deserialize(serialize(project))).toEqual(project)
  expect(() => deserialize(serialize({ ...d, spectrum: { ...spectrum, strength: 100 } }))).toThrow()
  expect(() => stone(scene('Never a preset'))).toThrow()
  expect(() => stone(scene('Diamond'), 1 << 15)).toThrow()
  const s = scene('Diamond')
  s.camera[3] = NaN
  expect(() => stone(s)).toThrow()
})
