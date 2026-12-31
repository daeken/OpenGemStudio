import { Kernel } from './kernel'

export interface Tile {
  module?: WebAssembly.Module
  scene?: Float32Array
  camera: Float32Array
  width: number
  y: number
  rows: number
  aa: number
}
let kernel: Kernel
self.onmessage = ({ data: t }: MessageEvent<Tile>) => {
  if (t.module) kernel = new Kernel(t.module)
  if (t.scene) kernel.load(t.scene)
  const pixels = kernel.draw(t.camera, t.width, t.y, t.rows, t.aa)
  self.postMessage(pixels, { transfer: [pixels] })
}
