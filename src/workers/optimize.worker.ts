import { crownView } from '../core/camera'
import { Renderer } from '../core/render'
import { tangentVariant } from '../core/transform'
import type { Design, Mesh, Spectrum } from '../core/types'
import { sceneFor, type Metrics } from '../optics/scene'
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
  image: ImageData | null
  metrics?: Metrics
  widthMm?: number
  error?: string
}

type Task = GridJob & { module?: WebAssembly.Module; spectrum?: Spectrum }

// Send pixels and summary metrics to the UI. The full model is needed only
// while tracing a cell and is released before moving to the next one.
self.onmessage = ({ data }: MessageEvent<Task>) => {
  try {
    grid(data)
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : String(e) })
  }
}

function grid(data: Task) {
  const { design, mesh, width, trials, module, spectrum, samples } = data
  if (module) initSync({ module })
  for (const { id, px, cy } of trials) {
    const shape = tangentVariant(design, mesh, px / 100, cy / 100).mesh
    if (!shape) {
      self.postMessage({ id, image: null })
      continue
    }
    if (spectrum && samples) {
      const scene = sceneFor(design, shape, crownView, spectrum)
      const stone = new SpectralStone(scene.geometry, scene.settings, scene.camera, width)
      try {
        const pixels = stone.render(0, width, 0, samples) as Uint8Array<ArrayBuffer>
        const image = new ImageData(
          new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength),
          width,
          width,
        )
        const widthMm = shape.size[0] * design.scale
        // An unmeasurable result can still be inspected as an image.
        let metrics: Metrics | undefined
        try {
          metrics = JSON.parse(stone.measure(scene.yaw, scene.pitch))
        } catch (e) {
          if (!String(e).includes('No measurable')) throw e
        }
        self.postMessage({ id, image, metrics, widthMm } satisfies Thumb, {
          transfer: [pixels.buffer],
        })
      } finally {
        stone.free()
      }
      continue
    }
    const renderer = new Renderer({
      mesh: shape,
      view: crownView,
      material: design.material,
      render: design.render,
    })
    const pixels = renderer.render(width, 0, width, true)
    const image = new ImageData(pixels, width, width)
    self.postMessage({ id, image }, { transfer: [pixels.buffer] })
  }
}
