import { clamp, TAU } from './math'
import type { Panorama } from './types'

export const skyWidth = 256,
  skyHeight = 128
export const skyLength = skyWidth * skyHeight * 4

/** Save only resampled RGB values. No source filename, camera metadata or URLs. */
export function packPanorama(bytes: Uint8ClampedArray): Panorama {
  if (bytes.length !== skyLength) throw new Error('Unexpected panorama size.')
  let rgb = ''
  for (let i = 0; i < bytes.length; i += 4)
    rgb += String.fromCharCode(bytes[i], bytes[i + 1], bytes[i + 2])
  return { rgb: btoa(rgb), rotation: 0, exposure: 0 }
}
export function unpackPanorama(map: Panorama) {
  const bytes = new Uint8ClampedArray(skyLength)
  const data = atob(map.rgb)
  for (let i = 0, j = 0; i < bytes.length; i += 4) {
    for (let c = 0; c < 3; c++) bytes[i + c] = data.charCodeAt(j++)
    bytes[i + 3] = 255
  }
  return bytes
}

const linear = Float64Array.from({ length: 256 }, (_, i) => {
  const x = i / 255
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
})

/** Longitude wraps at the camera. Sample between texel centers in linear light,
 * with the north pole above the camera and the equator at eye level. */
export function panoramaLight(map: Panorama) {
  const data = atob(map.rgb)
  const rotation = map.rotation / 360
  const gain = 2.5 * 2 ** map.exposure
  return (x: number, y: number, z: number, c: number) => {
    const u = (0.5 + Math.atan2(x, -z) / TAU - rotation) * skyWidth - 0.5
    const v = clamp(
      (0.5 - Math.asin(clamp(y, -1, 1)) / Math.PI) * skyHeight - 0.5,
      0,
      skyHeight - 1,
    )
    const i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j
    // The map width is a power of two.
    const left = (i & (skyWidth - 1)) * 3 + c,
      right = ((i + 1) & (skyWidth - 1)) * 3 + c
    const top = j * skyWidth * 3,
      bottom = Math.min(j + 1, skyHeight - 1) * skyWidth * 3
    const t =
      linear[data.charCodeAt(top + left)] * (1 - a) + linear[data.charCodeAt(top + right)] * a
    const s =
      linear[data.charCodeAt(bottom + left)] * (1 - a) + linear[data.charCodeAt(bottom + right)] * a
    return gain * ((1 - b) * t + b * s)
  }
}
