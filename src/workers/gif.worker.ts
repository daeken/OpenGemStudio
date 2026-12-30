import { applyPalette, GIFEncoder, quantize } from 'gifenc'
import { hexToRgb } from '../core/math'

const encoder = GIFEncoder()
interface Frame {
  pixels: Uint8ClampedArray
  size: number
  background: string
  delay: number
  last: boolean
}
self.onmessage = ({ data }: MessageEvent<Frame>) => {
  const { pixels, size, background, delay, last } = data
  const bg = hexToRgb(background)
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 255) {
      const alpha = pixels[i + 3] / 255
      for (let j = 0; j < 3; j++) pixels[i + j] = pixels[i + j] * alpha + bg[j] * (1 - alpha) * 255
      pixels[i + 3] = 255
    }
  }
  const palette = quantize(pixels, 256)
  encoder.writeFrame(applyPalette(pixels, palette), size, size, { palette, delay, repeat: 0 })
  if (last) {
    encoder.finish()
    const bytes = encoder.bytes()
    self.postMessage(bytes, { transfer: [bytes.buffer] })
  } else self.postMessage(null)
}
