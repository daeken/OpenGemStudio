import { type Vec, add, mul, sub, dot, centroid, clamp } from '../core/math'
import { opticalCatalog } from '../optics/render'
import { defaultSpectrum, sceneFor, type Catalog, type SpectralScene } from '../optics/scene'
import { opticalCuts } from './cut'
import type { Lens } from './camera'
import type { Assembly } from './scene'
import { local, point, type Form, type Axis } from './geometry'
import { opticsModule } from '../optics/module'
import Thread from './spectral.worker?worker&inline'
import type { Output, Batch } from './spectral.worker'
import type { Picture } from './pool'

/** Ray origins and spans in Pleochroma's right-handed, Y-up local frame.
 * The normalized interior point must match the one used to construct its planes.
 * The crop is in camera pixels and can extend beyond the visible canvas. */
export function spectralCamera(
  model: Form,
  axis: Axis,
  f: Lens,
  x: number,
  y: number,
  side: number,
) {
  const origin = centroid(
    Array.from({ length: model.positions.length / 3 }, (_, i) => point(model.positions, i)),
  )
  const scale = 2 / Math.max(...model.box.size)
  const yUp = ([a, b, c]: Vec): Vec => [a, c, -b]
  const turn = (v: Vec): Vec => [dot(v, axis.x), dot(v, axis.y), dot(v, axis.z)]
  const right = turn(f.right),
    up = turn(f.up),
    eye = turn(f.eye)
  const u = (x + side * 0.5 - f.x) * f.step
  const v = (f.y - y - side * 0.5) * f.step
  const target = add(add(sub(local(axis, f.center), origin), mul(right, u)), mul(up, v))
  const lens = f.focal
    ? add(sub(local(axis, f.center), origin), mul(eye, f.focal))
    : add(target, mul(eye, f.depth))
  const direction = f.focal ? mul(sub(target, lens), 1 / f.focal) : mul(eye, -1)
  return new Float32Array([
    ...yUp(mul(lens, scale)),
    ...yUp(mul(right, side * f.step * scale)),
    ...yUp(mul(up, -side * f.step * scale)),
    ...yUp(direction),
    f.focal * scale,
  ])
}
function projectStone(
  s: Assembly,
  i: number,
  f: Lens,
  x: number,
  y: number,
  side: number,
  catalog: Catalog,
): SpectralScene {
  const part = s.parts[i],
    g = s.forms[part.form]
  const cut = opticalCuts.get(g)
  if (!cut) throw Error('Missing source planes for spectral view.')
  const spectrum = cut.design.spectrum ?? defaultSpectrum(cut.design, catalog)
  const scene = sceneFor(cut.design, cut.mesh, { tilt: 0, yaw: 0, zoom: 1 }, spectrum)
  scene.camera = spectralCamera(g, part.frame, f, x, y, side)
  return scene
}

export async function spectralPass(
  s: Assembly,
  f: Lens,
  pic: Picture,
  signal: AbortSignal,
  samples: number,
  progress?: (n: number) => void,
) {
  const { image, ids } = pic,
    { width, height } = image
  const spans = s.parts.map(() => ({ x0: width, y0: height, x1: 0, y1: 0, n: 0 }))
  // Primary hit IDs preserve occlusion by claws, bezel walls and other gems.
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = ids[y * width + x] - 1
      if (i < 0 || !s.parts[i].gem) continue
      const r = spans[i]
      r.x0 = Math.min(r.x0, x)
      r.y0 = Math.min(r.y0, y)
      r.x1 = Math.max(r.x1, x + 1)
      r.y1 = Math.max(r.y1, y + 1)
      r.n++
    }
  const targets = spans
    .map((r, i) => ({ ...r, i }))
    .filter((r) => r.n >= 144)
    .sort((a, b) => b.n - a.n)
  if (!targets.length) return

  const [catalog, module] = await Promise.all([opticalCatalog(), opticsModule()])
  signal.throwIfAborted()
  const count = Math.min(
    samples > 10 ? 3 : 4,
    Math.max(1, (navigator.hardwareConcurrency || 4) - 1),
  )
  const batches: Batch[] = Array.from({ length: count }, () => ({ module, samples, crops: [] }))
  let next = 0,
    total = 0
  const images = targets.map((r, index) => {
    const extent = Math.max(r.x1 - r.x0, r.y1 - r.y0)
    const scene = projectStone(s, r.i, f, r.x0, r.y0, extent, catalog)
    const side = Math.min(extent, samples > 10 ? 1400 : 600)
    const splits = side > 110 ? count : 1
    for (let i = 0; i < splits; i++) {
      batches[next++ % count].crops.push({
        index,
        scene,
        side,
        start: Math.floor((side * i) / splits),
        end: Math.floor((side * (i + 1)) / splits),
      })
    }
    total += side * side
    return { r, side, extent, data: new Uint8Array(4 * side * side) }
  })
  const threads: Worker[] = []
  let done = 0
  let cancel = () => {}
  try {
    await new Promise<void>((resolve, reject) => {
      cancel = () => reject(new DOMException('Canceled', 'AbortError'))
      signal.addEventListener('abort', cancel, { once: true })
      let pending = 0
      for (const batch of batches) {
        if (!batch.crops.length) continue
        pending++
        const thread = new Thread()
        threads.push(thread)
        thread.onerror = (e) => {
          e.preventDefault()
          reject(Error(e.message || 'Could not start Pleochroma.'))
        }
        thread.onmessage = ({ data }: MessageEvent<Output>) => {
          if ('error' in data) reject(Error(data.error))
          else if ('done' in data) {
            if (!--pending) resolve()
          } else {
            const image = images[data.index]
            image.data.set(data.data, 4 * data.start * image.side)
            done += image.side * data.rows
            progress?.(done / total)
          }
        }
        thread.postMessage(batch)
      }
    })
  } finally {
    for (const t of threads) t.terminate()
    signal.removeEventListener('abort', cancel)
  }
  for (const { r, side, extent, data } of images) {
    for (let y = r.y0; y < r.y1; y++)
      for (let x = r.x0; x < r.x1; x++) {
        const j = y * width + x
        if (ids[j] !== r.i + 1) continue
        const u = clamp(((x - r.x0 + 0.5) * side) / extent - 0.5, 0, side - 1)
        const v = clamp(((y - r.y0 + 0.5) * side) / extent - 0.5, 0, side - 1)
        const a = Math.floor(u),
          b = Math.floor(v)
        const i = (b * side + a) * 4
        const dx = a + 1 === side ? 0 : 4,
          dy = b + 1 === side ? 0 : side * 4
        const fx = u - a,
          fy = v - b
        const color = (c: number) =>
          ((1 - fx) * data[i + c] + fx * data[i + c + dx]) * (1 - fy) +
          ((1 - fx) * data[i + c + dy] + fx * data[i + c + dy + dx]) * fy
        const k = color(3) / 255
        for (let c = 0; c < 3; c++)
          image.data[j * 4 + c] = k * color(c) + (1 - k) * image.data[j * 4 + c]
      }
  }
}
