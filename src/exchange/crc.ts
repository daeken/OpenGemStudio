// PNG and ZIP use the same standard CRC-32 for accidental corruption checks.
const table = Uint32Array.from({ length: 256 }, (_, i) => {
  let crc = i
  for (let j = 0; j < 8; j++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
  return crc >>> 0
})
export function crc32(data: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of data) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8)
  return ~crc >>> 0
}
