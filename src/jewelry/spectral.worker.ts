import { SpectralStone, initSync } from '../optics/bindings/pleochroma.js'
import type { SpectralScene } from '../optics/scene'

export interface Crop {
  index: number
  side: number
  scene: SpectralScene
  start: number
  end: number
}
export interface Batch {
  module: WebAssembly.Module
  samples: number
  crops: Crop[]
}
export type Output =
  | { index: number; start: number; rows: number; data: Uint8Array<ArrayBuffer> }
  | { done: true }
  | { error: string }

// One module instance serves many stones. Splitting large gems into scanline
// ranges avoids making one worker responsible for the entire center stone.
self.onmessage = ({ data: batch }: MessageEvent<Batch>) => {
  try {
    initSync({ module: batch.module })
    for (const { scene, index, start, end, side } of batch.crops) {
      const step = Math.min(24, Math.max(1, Math.floor(3200 / side)))
      const stone = new SpectralStone(scene.geometry, scene.settings, scene.camera, side)
      try {
        for (let i = start; i < end; i += step) {
          const rows = Math.min(step, end - i)
          const data = stone.render(i, rows, 0, batch.samples) as Uint8Array<ArrayBuffer>
          self.postMessage({ index, start: i, rows, data } satisfies Output, {
            transfer: [data.buffer],
          })
        }
      } finally {
        stone.free()
      }
    }
    self.postMessage({ done: true })
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : String(e) })
  }
}
