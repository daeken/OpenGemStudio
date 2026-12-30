import { applyPalette, GIFEncoder, quantize } from 'gifenc'
import { hexToRgb } from '../core/math'

const encoder = GIFEncoder()

export interface IndexedFrame {
  indices: Uint8Array
  palette: number[][]
}
export interface EncodedFrame {
  bytes?: Uint8Array<ArrayBuffer>
  frame?: IndexedFrame
}
interface Frame {
  pixels?: Uint8ClampedArray
  cached?: IndexedFrame
  size: number
  background: string
  delay: number
  last: boolean
  review: boolean
}

function indexFrame(pixels: Uint8ClampedArray, background: string): IndexedFrame {
  const bg = hexToRgb(background)
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 255) {
      const alpha = pixels[i + 3] / 255
      for (let j = 0; j < 3; j++) pixels[i + j] = pixels[i + j] * alpha + bg[j] * (1 - alpha) * 255
      pixels[i + 3] = 255
    }
  }
  const palette = quantize(pixels, 256)
  return { palette, indices: applyPalette(pixels, palette) }
}

self.onmessage = ({ data }: MessageEvent<Frame>) => {
  const { pixels, cached, size, background, delay, last, review } = data
  const frame = cached ?? indexFrame(pixels!, background)
  encoder.writeFrame(frame.indices, size, size, { palette: frame.palette, delay, repeat: 0 })
  const result: EncodedFrame = {}
  const transfer: Transferable[] = []
  if (review && !cached) {
    result.frame = frame
    transfer.push(frame.indices.buffer as ArrayBuffer)
  }
  if (last) {
    encoder.finish()
    result.bytes = encoder.bytes()
    transfer.push(result.bytes.buffer)
  }
  self.postMessage(result, { transfer })
}
