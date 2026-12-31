import { it, expect, describe, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
import { examples } from '../src/core/designs'
import { dot, unit, cross, sub, dist, type Vec } from '../src/core/math'
import { assemble } from '../src/jewelry/build'
import { type Assembly } from '../src/jewelry/scene'
import { initialBook, piece, restyle } from '../src/jewelry/model'
import { frame, screen, cameraData, studio, look } from '../src/jewelry/camera'
import { Kernel, sceneData } from '../src/jewelry/kernel'
import { opticalCuts } from '../src/jewelry/cut'
import { point } from '../src/jewelry/geometry'
import { glb } from '../src/jewelry/glb'
import { solidsEngine, joinMetal, stl } from '../src/jewelry/solids'
import { threeMF } from '../src/jewelry/package'
import { spectralCamera } from '../src/jewelry/spectral'
import { contact } from '../src/jewelry/caliper'
import { inspectModel } from '../src/jewelry/metal'

const module = new WebAssembly.Module(
  readFileSync(new URL('../src/jewelry/jewelry_bg.wasm', import.meta.url)),
)
function picture(scene: Assembly, mode: 'Studio' | 'Clay' | 'Stones' | 'Metal' = 'Studio') {
  const k = new Kernel(module)
  k.load(sceneData(scene))
  const view = { ...studio('Ring'), tilt: 0, yaw: 0, roll: 0, perspective: false, display: mode }
  const f = frame(scene, view, 151, 151)
  const c = cameraData(f, view, 2)
  const buf = k.draw(c, 151, 0, 151, 1)
  return {
    k,
    c,
    rgba: new Uint8Array(buf, 0, 151 * 151 * 4),
    ids: new Uint32Array(buf, 151 * 151 * 4),
  }
}
describe('jewelry renderer', () => {
  it('identifies the center gem, the shank behind it and the empty backdrop', () => {
    const s = assemble(examples[0], initialBook())
    const { rgba, ids } = picture(s)
    expect(ids[0]).toBe(0)
    expect(rgba[3]).toBe(0)
    expect(ids[75 * 151 + 75]).toBe(s.stations[0].part + 1)
    expect(rgba[(75 * 151 + 75) * 4 + 3]).toBe(255)
    expect(s.parts[picture(s, 'Metal').ids[75 * 151 + 75] - 1].name).toBe('Shank')
    expect(picture(s, 'Stones').ids.every((n) => !n || s.parts[n - 1].gem)).toBe(true)
    expect(picture(s, 'Clay').rgba).not.toEqual(rgba)
  })
  it('measures across the table at the same scale as the projected model', () => {
    const s = assemble(examples[0], initialBook())
    const top = s.parts[s.stations[0].part].box.max[2]
    const x: Vec = [-0.5, 0, top],
      y: Vec = [0.5, 0, top]
    for (const perspective of [true, false]) {
      const v = {
        ...studio('Ring'),
        tilt: 7,
        yaw: 9,
        roll: 11,
        zoom: 1.4,
        pan: [0.02, 0.04] as [number, number],
        perspective,
      }
      const f = frame(s, v, 735, 472)
      const a = contact(s, v, f, ...screen(x, f))!
      const b = contact(s, v, f, ...screen(y, f))!
      expect(dist(a, x)).toBeLessThan(1e-6)
      expect(dist(a, b)).toBeCloseTo(1, 6)
      expect(contact(s, v, f, -500, -500)).toBeUndefined()
    }
  })
  it('renders identical scanlines when worker tiling changes', () => {
    const s = assemble(examples[2], initialBook())
    const { k, c, rgba } = picture(s)
    const crop = k.draw(c, 151, 60, 10, 1)
    expect(new Uint8Array(crop, 0, 151 * 10 * 4)).toEqual(rgba.slice(151 * 60 * 4, 151 * 70 * 4))
  })
  it('keeps Pleochroma rays aligned to the mounted stone under orbit and pan', () => {
    const p = piece('Necklace')
    p.main.rotation = 71
    const s = assemble(examples[8], { ...initialBook(), pieces: [p] })
    const o = s.parts[s.stations[0].part],
      g = s.forms[o.form]
    expect(opticalCuts.get(g)?.design.title).toBe('Pear Fan')
    const size = 2 / Math.max(...g.box.size)
    const v = point(g.positions, 0)
    const n = g.positions.length / 3
    const center: Vec = [0, 0, 0]
    for (let i = 0; i < g.positions.length; i++) center[i % 3] += g.positions[i] / n
    const d = sub(v, center)
    const pt: Vec = [d[0] * size, d[2] * size, -d[1] * size]
    const a = o.frame
    const world = a.o.map((x, k) => x + v[0] * a.x[k] + v[1] * a.y[k] + v[2] * a.z[k]) as Vec
    for (const perspective of [true, false]) {
      const f = frame(
        s,
        { ...studio('Necklace'), focus: 0, perspective, pan: [0.1, -0.04], zoom: 1.24 },
        1130,
        696,
      )
      const [x, y] = screen(world, f)
      const c = spectralCamera(g, a, f, x - 50, y - 50, 100)
      const towards = unit(sub(pt, point(c, 0)))
      expect(dist(unit(point(c, 1)), unit(point(c, 2)))).toBeCloseTo(Math.SQRT2, 5)
      expect(dot(towards, unit(point(c, 3)))).toBeCloseTo(1, 5)
    }
  })
  it('frames every orientation including projected chain links', () => {
    const p = restyle(piece('Necklace'), 'Festoon')
    const s = assemble(examples[0], { ...initialBook(), pieces: [p] })
    for (const name of ['Beauty', 'Top', 'Front', 'Back', 'Side', 'Base'] as const) {
      const f = frame(s, { ...studio('Necklace'), roll: 0, ...look('Necklace', name) }, 320, 192)
      const all = s.parts.map((p) => screen(p.frame.o, f))
      expect(all.every(([u, v]) => u >= 0 && v >= 0 && u <= 320 && v <= 192)).toBe(true)
    }
  })
})

describe('portable 3D outputs', () => {
  it('uses shared meshes, meter units and refractive material extensions in GLB', () => {
    const p = piece('Bracelet')
    const s = assemble(examples[0], { ...initialBook(), pieces: [p] })
    const buf = glb(s, 'Lucía’s bracelet')
    const u = (i: number) => new DataView(buf).getUint32(i, true)
    expect([u(0), u(4), u(8), u(16)]).toEqual([0x46546c67, 2, buf.byteLength, 0x4e4f534a])
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, u(12))))
    expect(json.nodes[0].scale).toEqual([0.001, 0.001, 0.001])
    expect(json.nodes[0].name).toBe('Lucía’s bracelet')
    expect(
      json.materials.some(
        (m: { extensions?: Record<string, { ior: number }> }) =>
          m.extensions?.KHR_materials_ior.ior === examples[0].material.ri,
      ),
    ).toBe(true)
    expect(json.meshes.length).toBeLessThan(s.parts.length / 2)
    expect(json.buffers[0].byteLength + u(12) + 28).toBe(buf.byteLength)
    expect(u(24 + u(12))).toBe(0x004e4942)
  })
  it('joins the shank, gallery and prongs, then subtracts the actual stone and writes closed STL', async () => {
    const engine = await solidsEngine()
    const s = assemble(examples[0], initialBook())
    const c = joinMetal(engine, s, { cutSeats: true, allowance: 0.025 })
    const data = stl(c),
      v = new DataView(data)
    expect(c.bodies.length).toBe(1)
    expect(c.shells).toBe(1)
    expect(c.seatVolume).toBeGreaterThan(0)
    expect(c.volume).toBeLessThan((s.metal * 1000) / 15.5)
    expect(data.byteLength).toBe(84 + c.triangles * 50)
    expect(v.getUint32(80, true)).toBe(c.triangles)
    let volume = 0
    const edges = new Map<string, number>()
    for (let i = 84; i < data.byteLength; i += 50) {
      const vec = (p: number): Vec =>
        [0, 4, 8].map((k) => v.getFloat32(i + p * 12 + k, true)) as Vec
      const a = vec(1),
        b = vec(2),
        e = vec(3)
      volume += dot(a, cross(b, e)) / 6
      const pts = [a.toString(), b.toString(), e.toString()]
      for (let j = 0; j < 3; j++) {
        const key = [pts[j], pts[(j + 1) % 3]].sort().join('|')
        edges.set(key, (edges.get(key) ?? 0) + 1)
      }
    }
    expect(volume).toBeCloseTo(c.volume, 3)
    expect([...edges.values()].every((n) => n === 2)).toBe(true)
  }, 20000)
  it('reports net metal by alloy and gives the viewer the same mesh as the export', async () => {
    const engine = await solidsEngine()
    const p = { ...piece('Ring'), head: 'Platinum' as const }
    const s = assemble(examples[0], { ...initialBook(), pieces: [p] })
    const c = joinMetal(engine, s, { cutSeats: true, allowance: 0 })
    expect(c.grams).toBeGreaterThan((c.volume * p.density) / 1000)
    expect(c.grams).toBeLessThan((c.volume * 20) / 1000)
    expect(c.grams).toBeLessThan(s.metal)
    const m = inspectModel(s, c)
    expect(m.metal).toBe(c.grams)
    expect(m.forms[0].positions).toBe(c.bodies[0].positions)
    expect(m.forms[0].indices).toBe(c.bodies[0].indices)
    expect(m.parts.every((o) => !o.gem)).toBe(true)
    expect(picture(m, 'Metal').ids.some((id) => id > 0)).toBe(true)
  }, 20000)
  it('keeps posts and backs as separate, named 3MF bodies', async () => {
    const bytes = readFileSync('node_modules/manifold-3d/manifold.wasm')
    const engine = await solidsEngine(new WebAssembly.Module(bytes))
    const s = assemble(examples[0], { ...initialBook(), pieces: [piece('Earrings')] })
    const c = joinMetal(engine, s, { cutSeats: true, allowance: 0 })
    expect(c.bodies).toHaveLength(4)
    let clock = Date.UTC(2026, 0, 1)
    const tick = vi.spyOn(Date, 'now').mockImplementation(() => (clock += 5000))
    const progress: number[] = []
    let archive: Uint8Array
    try {
      archive = new Uint8Array(threeMF(c, 'Left & Right <sample>', (n) => progress.push(n)))
    } finally {
      tick.mockRestore()
    }
    expect(progress.length).toBeGreaterThan(1)
    expect(progress.at(-1)).toBe(1)
    // Walk the central directory and compare each local timestamp. A
    // permissive unzip alone won't catch files rejected by strict 3MF readers.
    const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength)
    let off = view.getUint32(view.byteLength - 6, true)
    for (let i = 0; i < 3; i++) {
      expect(view.getUint32(off, true)).toBe(0x02014b50)
      const local = view.getUint32(off + 42, true)
      expect(view.getUint32(local + 10, true)).toBe(view.getUint32(off + 12, true))
      off +=
        46 +
        view.getUint16(off + 28, true) +
        view.getUint16(off + 30, true) +
        view.getUint16(off + 32, true)
    }
    const zip = unzipSync(archive)
    expect(zip['_rels/.rels']).toBeTruthy()
    expect(zip['[Content_Types].xml']).toBeTruthy()
    const xml = strFromU8(zip['3D/3dmodel.model'])
    expect(xml).toContain('Left &amp; Right &lt;sample&gt;')
    expect(xml).toContain('unit="millimeter"')
    expect(xml.match(/<item /g)).toHaveLength(4)
    expect(xml.match(/<triangle /g)).toHaveLength(c.triangles)
  }, 20000)
})
