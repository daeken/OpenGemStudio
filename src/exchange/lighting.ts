import { crc32 } from './crc'
import { filename } from '../core/export'
import { lights } from '../core/designs'
import type { Opened } from './read'
import { domePixels, packPanorama, skyWidth, skyHeight } from '../core/panorama'
import type { Panorama } from '../core/types'

const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
export function checkLightHeader(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (
    bytes.length < 33 ||
    !signature.every((x, i) => x === bytes[i]) ||
    v.getUint32(8) !== 13 ||
    v.getUint32(12) !== 0x49484452 ||
    v.getUint32(16) !== 256 ||
    v.getUint32(20) !== 256 ||
    ![2, 3, 6].includes(bytes[25]) ||
    (bytes[25] === 3 ? ![1, 2, 4, 8].includes(bytes[24]) : bytes[24] !== 8)
  )
    throw Error('Choose a 256 × 256 RGB or indexed color PNG lighting model.')
}

const formats = ['image/png', 'image/jpeg', 'image/webp']
export async function readMap(file: File, dome = false) {
  if (file.size > 16_000_000 || (!dome && !formats.includes(file.type)))
    throw Error('Choose a JPEG, PNG or WebP image up to 16 MB.')
  if (dome) checkLightHeader(new Uint8Array(await file.slice(0, 33).arrayBuffer()))
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    try {
      await img.decode()
    } catch {
      throw Error('Could not read this lighting image.')
    }
    const canvas = document.createElement('canvas')
    canvas.width = skyWidth
    canvas.height = dome ? skyWidth : skyHeight
    const ctx = canvas.getContext('2d', { alpha: false })!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return packPanorama(
      ctx.getImageData(0, 0, canvas.width, canvas.height).data,
      dome ? file.name.replace(/\.png$/i, '') || 'Light' : undefined,
    )
  } finally {
    URL.revokeObjectURL(url)
  }
}

// Canvas PNGs can be RGBA even when opaque. LightingModels specifies an
// eight-bit truecolor stream with exactly three samples per pixel (type 2).
function chunk(tag: string, payload: Uint8Array) {
  const bytes = new Uint8Array(payload.length + 12)
  const v = new DataView(bytes.buffer)
  v.setUint32(0, payload.length)
  bytes.set(new TextEncoder().encode(tag), 4)
  bytes.set(payload, 8)
  v.setUint32(bytes.length - 4, crc32(bytes.subarray(4, -4)))
  return bytes
}
export async function lightPng(map: Panorama) {
  const pixels = domePixels(map)
  const header = new Uint8Array([0, 0, 1, 0, 0, 0, 1, 0, 8, 2, 0, 0, 0])
  const rows = new Uint8Array(256 * 769)
  // Leading zero on each scanline selects PNG's None filter.
  for (let row = 0; row < 256; row++)
    rows.set(pixels.subarray(768 * row, 768 * (row + 1)), 769 * row + 1)
  const stream = new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'))
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer())
  return new Blob(
    [signature, chunk('IHDR', header), chunk('IDAT', compressed), chunk('IEND', new Uint8Array())],
    { type: 'image/png' },
  )
}

// Desktop map references omit the extension. Never shadow a built-in model
// or generate a path using material supplied by an untrusted project file.
export function lightName(map?: Panorama) {
  const clean =
    filename(map?.name || 'Studio light').replace(/^[. ]+|[. ]+$/g, '') || 'Studio light'
  return lights.some((v) => v.toLowerCase() === clean.toLowerCase()) ||
    /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(clean)
    ? ('Custom ' + clean).slice(0, 96)
    : clean
}
export type LightFiles = Map<string, File | null>
export async function attachLight(result: Opened, files: LightFiles) {
  const d = result.design,
    model = d.exchange?.lightingModel
  if (!d.exchange || !model) return
  const file = files.get(model.toLowerCase() + '.png')
  if (!file) return
  try {
    const panorama = await readMap(file, true)
    d.render = { ...d.render, lighting: 'Panorama', panorama }
    result.warnings = result.warnings.filter((w) => !w.startsWith('Custom light “'))
    if (result.warnings.length) d.exchange.warnings = result.warnings
    else delete d.exchange.warnings
  } catch {
    // Keep the design and the normal missing-map warning on a bad PNG.
  }
}
