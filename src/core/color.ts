import { clamp, hexToRgb, mod, type Vec } from './math'

export function rgbHex(rgb: Vec) {
  return (
    '#' +
    rgb
      .map((v) =>
        Math.round(clamp(v, 0, 255))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

/** UI color components in degrees and percent, with hue zero for neutrals. */
export function readHsl(color: string): Vec {
  const [r, g, b] = hexToRgb(color)
  const high = Math.max(r, g, b),
    low = Math.min(r, g, b)
  const l = (high + low) / 2,
    chroma = high - low
  if (chroma === 0) return [0, 0, l * 100]
  const h = high === r ? (g - b) / chroma : high === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma
  const s = chroma / (1 - Math.abs(2 * l - 1))
  return [mod(h * 60, 360), s * 100, l * 100]
}

export function hslHex([h, s, l]: Vec) {
  const x = l / 100
  const amplitude = (s / 100) * Math.min(x, 1 - x)
  function channel(offset: number) {
    const k = mod(offset + h / 30, 12)
    return 255 * (x - amplitude * clamp(Math.min(k - 3, 9 - k), -1, 1))
  }
  return rgbHex([channel(0), channel(8), channel(4)])
}
