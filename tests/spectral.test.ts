import { expect, it, vi } from 'vitest'
import type { Thumb } from '../src/workers/optimize.worker'
import './optics-module'
import { catalog, SpectralStone } from '../src/optics/bindings/pleochroma.js'
import {
  defaultSpectrum,
  initialSpectrum,
  observer,
  sceneFor,
  stripes,
  type SpectralScene,
  type Catalog,
  type Metrics,
} from '../src/optics/scene'
import { build } from '../src/core/mesh'
import { tiltView } from '../src/core/performance'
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

it('uses the physical viewing direction and the same face-up sample on both tilt axes', () => {
  const m = build(d)!
  const s = scene('Tanzanite', [26, 70, 42])
  const shared = stone(s, 1)
  try {
    const top = shared.measure(s.yaw, s.pitch)
    for (const axis of ['X', 'Y'] as const)
      for (const angle of [-75, -10, 0, 25, 75]) {
        const view = tiltView(angle, axis)
        const { yaw, pitch } = observer(view)
        const y = (yaw * Math.PI) / 180,
          p = (pitch * Math.PI) / 180
        const [u, v, w] = camera(m, view).eye
        const direction = [Math.cos(p) * Math.sin(y), Math.sin(p), Math.cos(p) * Math.cos(y)]
        ;[u, w, -v].forEach((component, i) => expect(direction[i]).toBeCloseTo(component, 10))
        if (!angle) expect(shared.measure(yaw, pitch)).toBe(top)
      }
    const check = sceneFor(d, m, tiltView(-12, 'Y'), {
      ...initialSpectrum(),
      preset: 'Tanzanite',
      orientation: [26, 70, 42],
    })
    expect(JSON.parse(shared.measure(check.yaw, check.pitch))).toEqual(inspect(check).metrics)
  } finally {
    shared.free()
  }
}, 30000)

it('posts grid readings before previews and preserves every final sample', async () => {
  const results: Thumb[] = []
  const worker = {
    onmessage: (_event: { data: unknown }) => {},
    postMessage: (result: Thumb) => results.push(result),
  }
  vi.stubGlobal('self', worker)
  vi.stubGlobal(
    'ImageData',
    class {
      constructor(
        public data: Uint8ClampedArray,
        public width: number,
        public height: number,
      ) {}
    },
  )
  try {
    await import('../src/workers/optimize.worker')
    const spectrum = { ...initialSpectrum(), preset: 'Tanzanite', orientation: [90, 90, 35] as Vec }
    const trials = [100, 95, 105].map((px, id) => ({ px, id, cy: 100, x: id, y: 0 }))
    const mesh = build(d)!
    const width = 16
    worker.onmessage({ data: { design: d, mesh, spectrum, trials, width, samples: 6 } })
    expect(results.map((r) => r.error).filter(Boolean)).toEqual([])
    expect(results.map((t) => t.id)).toEqual([0, 1, 2, 0, 1, 2, 0, 1, 2])
    for (let i = 0; i < 3; i++) {
      const reading = results[i],
        draft = results[i + 3],
        final = results[i + 6]
      expect(reading.metrics).toBeDefined()
      expect(reading.image).toBeUndefined()
      expect(draft.image).toBeDefined()
      expect(draft.draft).toBe(true)
      expect(final.draft).toBe(false)
      expect(final.image!.data).not.toEqual(draft.image!.data)
      expect(final.metrics).toEqual(reading.metrics)
    }
    const direct = stone(sceneFor(d, mesh, crownView, spectrum), width)
    try {
      expect(Array.from(results[6].image!.data)).toEqual(Array.from(direct.render(0, width, 0, 6)))
    } finally {
      direct.free()
    }
  } finally {
    vi.unstubAllGlobals()
  }
})
