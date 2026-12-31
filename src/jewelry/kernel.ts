import { hexToRgb } from '../core/math'
import type { Assembly } from './scene'

/** Internal wire format shared with jewelry-renderer/trace.rs. All indices
 * are small enough to represent exactly as f32. Never read from a project. */
export function sceneData(s: Assembly) {
  const count =
    3 +
    s.surfaces.length * 8 +
    s.parts.length * 20 +
    s.forms.reduce(
      (n, g) => n + 3 + g.positions.length + (g.normals?.length ?? 0) + g.indices.length,
      0,
    )
  const a = new Float32Array(count)
  let i = 0
  function put(v: ArrayLike<number>) {
    a.set(v, i)
    i += v.length
  }
  a[i++] = s.surfaces.length
  for (const m of s.surfaces) {
    put([
      ...hexToRgb(m.color),
      ['Gem', 'Polished', 'Satin', 'Hammered'].indexOf(m.finish),
      m.ri,
      m.dispersion,
      m.density,
      m.clarity,
    ])
  }
  a[i++] = s.forms.length
  for (const g of s.forms) {
    put([g.positions.length / 3, g.indices.length / 3, g.normals ? 1 : 0])
    put(g.positions)
    if (g.normals) put(g.normals)
    put(g.indices)
  }
  a[i++] = s.parts.length
  for (const p of s.parts) {
    const f = p.frame
    put([p.form, p.surface, ...f.o, ...f.x, ...f.y, ...f.z, ...p.box.min, ...p.box.max])
  }
  if (i !== count) throw Error('Incomplete scene')
  return a
}

interface Exports {
  memory: WebAssembly.Memory
  prepare: (length: number) => number
  load: () => void
  draw: (width: number, top: number, rows: number, samples: number) => number
}
export class Kernel {
  private api: Exports
  constructor(module: WebAssembly.Module) {
    this.api = new WebAssembly.Instance(module, {}).exports as unknown as Exports
  }
  private write(data: Float32Array) {
    const address = this.api.prepare(data.length)
    new Float32Array(this.api.memory.buffer, address, data.length).set(data)
  }
  load(scene: Float32Array) {
    this.write(scene)
    this.api.load()
  }
  draw(camera: Float32Array, width: number, y: number, rows: number, aa: number) {
    this.write(camera)
    const ptr = this.api.draw(width, y, rows, aa)
    return this.api.memory.buffer.slice(ptr, ptr + width * rows * 8)
  }
}
