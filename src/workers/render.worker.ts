import { Renderer, type Scene } from '../core/render'

export interface Tile {
  scene: Scene
  width: number
  start: number
  end: number
  draft: boolean
  samples: number
}
self.onmessage = ({ data }: MessageEvent<Tile>) => {
  const { scene, width, start, end, draft, samples } = data
  const pixels = new Renderer(scene).render(width, start, end, draft, samples)
  self.postMessage(pixels, { transfer: [pixels.buffer] })
}
