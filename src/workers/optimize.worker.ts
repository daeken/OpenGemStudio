import { crownView } from '../core/camera'
import { Renderer } from '../core/render'
import { tangentVariant } from '../core/transform'
import type { Design, Mesh } from '../core/types'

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
  trials: Trial[]
}
export interface Thumb {
  id: number
  image: ImageData | null
}

// Send only the pixels back to the UI. The full model is needed only
// while tracing a cell and is released before moving to the next one.
self.onmessage = ({ data }: MessageEvent<GridJob>) => {
  const { design, mesh, width, trials } = data
  for (const { id, px, cy } of trials) {
    const shape = tangentVariant(design, mesh, px / 100, cy / 100).mesh
    if (!shape) {
      self.postMessage({ id, image: null })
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
