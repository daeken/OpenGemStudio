import { SpectralStone, initSync } from '../optics/bindings/pleochroma.js'
import { stripes, type SpectralJob, type SpectralResult } from '../optics/scene'

function send(message: SpectralResult, transfer: Transferable[] = []) {
  self.postMessage(message, { transfer })
}

self.onmessage = ({ data }: MessageEvent<SpectralJob>) => {
  const { module, scene, side, index } = data
  let stone: SpectralStone | undefined
  try {
    initSync({ module })
    stone = new SpectralStone(scene.geometry, scene.settings, scene.camera, side)
    if (index === 0 && data.measure)
      send({ metrics: JSON.parse(stone.measure(scene.yaw, scene.pitch)) })
    for (const { row, rows, sample, batch } of stripes(data)) {
      const rgba = stone.render(row, rows, sample, batch) as Uint8Array<ArrayBuffer>
      send({ row, rows, batch, rgba }, [rgba.buffer])
    }
    send({ done: true })
  } catch (error) {
    send({ error: String(error instanceof Error ? error.message : error) })
  } finally {
    stone?.free()
  }
}
