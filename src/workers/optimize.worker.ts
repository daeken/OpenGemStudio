import { crownView } from '../core/camera'
import { Renderer } from '../core/render'
import { tangentVariant } from '../core/transform'
import type { Design, Mesh, Spectrum } from '../core/types'
import { sceneFor, type Metrics, type SpectralScene } from '../optics/scene'
import { SpectralStone, initSync } from '../optics/bindings/pleochroma.js'

export interface Trial {
  id: number
  x: number
  y: number
  px: number
  cy: number
}
export interface GridJob {
  design: Design
  mesh: Mesh
  width: number
  samples?: number
  trials: Trial[]
}
export interface Thumb {
  id: number
  image?: ImageData | null
  draft?: boolean
  metrics?: Metrics
  widthMm?: number
  error?: string
}

type Task = GridJob & { module?: WebAssembly.Module; spectrum?: Spectrum }

export interface AngleJob {
  module: WebAssembly.Module
  scene: SpectralScene
  poses: { id: number; yaw: number; pitch: number }[]
}
export type Reading = { id: number; metrics: Metrics | null } | { error: string }

function measure(stone: SpectralStone, yaw: number, pitch: number): Metrics | undefined {
  try {
    return JSON.parse(stone.measure(yaw, pitch))
  } catch (e) {
    if (!String(e).includes('No measurable')) throw e
  }
}

// Measurement uses the yaw/pitch supplied per observation. Reuse the
// geometry, light and crystal for every observer in this worker.
function angles({ module, scene, poses }: AngleJob) {
  initSync({ module })
  const stone = new SpectralStone(scene.geometry, scene.settings, scene.camera, 1)
  try {
    for (const { id, yaw, pitch } of poses) {
      self.postMessage({ id, metrics: measure(stone, yaw, pitch) ?? null } satisfies Reading)
    }
  } finally {
    stone.free()
  }
}

// Each job occupies a dedicated cancellable worker.
self.onmessage = ({ data }: MessageEvent<Task | AngleJob>) => {
  try {
    if ('poses' in data) angles(data)
    else grid(data)
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : String(e) })
  }
}

// Return observations first. The preview and final images use the same
// accumulated rays. Changing the batch boundary never changes a final pixel.
function grid({ design, mesh, width, trials, module, spectrum, samples }: Task) {
  if (module) initSync({ module })
  const queue: { stone: SpectralStone; result: Thumb }[] = []
  try {
    for (const { id, px, cy } of trials) {
      const shape = tangentVariant(design, mesh, px / 100, cy / 100).mesh
      if (!shape) {
        self.postMessage({ id, image: null } satisfies Thumb)
        continue
      }
      if (spectrum && samples) {
        const scene = sceneFor(design, shape, crownView, spectrum)
        const stone = new SpectralStone(scene.geometry, scene.settings, scene.camera, width)
        const result: Thumb = { id, widthMm: shape.size[0] * design.scale }
        queue.push({ stone, result })
        result.metrics = measure(stone, scene.yaw, scene.pitch)
        self.postMessage(result)
      } else {
        const renderer = new Renderer({
          mesh: shape,
          view: crownView,
          material: design.material,
          render: design.render,
        })
        const pixels = renderer.render(width, 0, width, true)
        const image = new ImageData(pixels, width, width)
        self.postMessage({ id, image } satisfies Thumb, { transfer: [pixels.buffer] })
      }
    }
    if (!samples) return
    // Interactive grids have at most 81 cells. With width proportional to
    // 1 / grid divisions the accumulated pixel buffers stay below 3 MiB.
    const first = Math.min(samples, 2)
    for (const [start, count] of [
      [0, first],
      [first, samples - first],
    ]) {
      if (!count) continue
      for (const { stone, result } of queue) {
        const pixels = stone.render(0, width, start, count) as Uint8Array<ArrayBuffer>
        const image = new ImageData(
          new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength),
          width,
          width,
        )
        self.postMessage({ ...result, image, draft: start + count < samples } satisfies Thumb, {
          transfer: [pixels.buffer],
        })
      }
    }
  } finally {
    for (const { stone } of queue) stone.free()
  }
}
