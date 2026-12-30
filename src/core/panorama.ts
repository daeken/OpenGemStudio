import { clamp, TAU } from './math'
import type { Panorama } from './types'

export const skyWidth = 256,
  skyHeight = 128
export const skyLength = skyWidth * skyHeight * 4

/** Save only resampled RGB values. No source filename, camera metadata or URLs. */
export function packPanorama(bytes: Uint8ClampedArray, domeName?: string): Panorama {
  if (bytes.length !== (domeName ? skyLength * 2 : skyLength))
    throw new Error('Unexpected panorama size.')
  let rgb = ''
  for (let i = 0; i < bytes.length; i += 4)
    rgb += String.fromCharCode(bytes[i], bytes[i + 1], bytes[i + 2])
  return {
    rgb: btoa(rgb),
    rotation: 0,
    exposure: 0,
    ...(domeName && { projection: 'dome' as const, name: domeName.slice(0, 96) }),
  }
}
export function unpackPanorama(map: Panorama) {
  const bytes = new Uint8ClampedArray(map.projection === 'dome' ? skyLength * 2 : skyLength)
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
  if (map.projection === 'dome') return domeLight(map)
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

// Orthographic projection onto the unit disc facing the camera. The supplied
// angle-ring map changes colour near r ≈ 128 sin(tilt). Angles behind the
// girdle are window directions and have no associated texel.
function domeLight(map: Panorama) {
  const data = atob(map.rgb),
    t = (map.rotation / 360) * TAU
  const co = Math.cos(t),
    si = Math.sin(t),
    gain = 2 ** map.exposure / 128
  return (x: number, y: number, z: number, c: number) => {
    if (z < 0) return 0
    const u = clamp(127.5 + 128 * (co * x - si * y), 0, 255)
    const v = clamp(127.5 - 128 * (si * x + co * y), 0, 255)
    const left = Math.floor(u),
      right = Math.min(255, left + 1),
      top = Math.floor(v),
      bottom = Math.min(255, top + 1)
    const a = u - left,
      b = v - top
    const i = (top * 256 + left) * 3 + c,
      j = (bottom * 256 + left) * 3 + c,
      d = 3 * (right - left)
    return (
      gain *
      ((1 - b) * (data.charCodeAt(i) * (1 - a) + data.charCodeAt(i + d) * a) +
        b * (data.charCodeAt(j) * (1 - a) + data.charCodeAt(j + d) * a))
    )
  }
}

/** Bake exposure and rotation into the forward hemisphere. Keep all original
 * samples including the corners when no resampling was requested. */
export function domePixels(map: Panorama) {
  const rgb = new Uint8ClampedArray(256 * 256 * 3)
  if (map.projection === 'dome' && !map.exposure && !map.rotation) {
    const data = atob(map.rgb)
    for (let i = 0; i < rgb.length; i++) rgb[i] = data.charCodeAt(i)
    return rgb
  }
  const light = panoramaLight(map)
  for (let j = 0; j < 256; j++)
    for (let i = 0; i < 256; i++) {
      const x = (i - 127.5) / 128,
        y = (127.5 - j) / 128,
        s = 1 - x * x - y * y
      if (s < 0) continue
      for (let c = 0; c < 3; c++) rgb[(j * 256 + i) * 3 + c] = 128 * light(x, y, Math.sqrt(s), c)
    }
  return rgb
}
