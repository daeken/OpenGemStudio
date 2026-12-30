import { crc32 } from './crc'

// A bounded ZIP reader for ordinary design collections. Use the central
// directory to skip unrelated files. Never unpack paths to disk or follow
// nested archives. Only stored and raw Deflate entries are supported.
export interface ArchivedFile {
  file: File
  path: string
}
export async function readZip(
  file: File,
  accept: (name: string, path: string) => boolean,
  signal: AbortSignal,
  allowance = 128_000_000,
) {
  if (file.size > 128_000_000)
    throw Error('Choose a ZIP under 128 MB, or extract it and select a folder.')
  const data = new Uint8Array(await file.arrayBuffer())
  const v = new DataView(data.buffer)
  const u16 = (i: number) => v.getUint16(i, true),
    u32 = (i: number) => v.getUint32(i, true)
  let end = data.length - 22
  const min = Math.max(end - 65535, 0)
  while (end >= min && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== data.length)) end--
  if (end < min || u32(end + 4) !== 0 || u16(end + 8) !== u16(end + 10) || u16(end + 10) > 50000)
    throw Error('Choose a standard single-volume ZIP or extract the folder first.')
  let cursor = u32(end + 16)
  if (cursor + u32(end + 12) !== end) throw Error('Unrecognized ZIP directory.')
  const entries: ArchivedFile[] = []
  const decoder = new TextDecoder()
  for (let i = 0; i < u16(end + 10); i++) {
    signal.throwIfAborted()
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50) throw Error('Incomplete ZIP directory.')
    const flags = u16(cursor + 8),
      method = u16(cursor + 10),
      check = u32(cursor + 16)
    const packed = u32(cursor + 20),
      size = u32(cursor + 24),
      nameLen = u16(cursor + 28),
      at = u32(cursor + 42)
    const path = decoder
      .decode(data.subarray(cursor + 46, cursor + 46 + nameLen))
      .replaceAll('\\', '/')
    cursor += 46 + nameLen + u16(cursor + 30) + u16(cursor + 32)
    if (cursor > end) throw Error('Invalid ZIP directory length.')
    const parts = path.split('/'),
      name = parts.at(-1)
    if (
      !name ||
      !accept(name, path) ||
      path.length > 1024 ||
      parts.some((s) => s === '__MACOSX' || s === '..' || s.startsWith('._') || s.includes('\0'))
    )
      continue
    if (flags & 1 || ![0, 8].includes(method))
      throw Error('Use a stored or Deflate ZIP without a password.')
    if (size > 32_000_000 || (allowance -= size) < 0 || entries.length >= 20000)
      throw Error('Choose a smaller collection or select a subfolder.')
    if (at + 30 > end || u32(at) !== 0x04034b50 || u16(at + 8) !== method)
      throw Error('Missing ZIP file header.')
    const start = at + 30 + u16(at + 26) + u16(at + 28)
    if (start + packed > u32(end + 16)) throw Error('Truncated ZIP entry.')
    const bytes = data.subarray(start, start + packed)
    const output = method === 0 ? bytes : await inflate(bytes, size, signal)
    if (size !== output.length || crc32(output) !== check)
      throw Error('Damaged ZIP entry “' + name + '”.')
    entries.push({
      path,
      file: new File([output], name, { type: /\.png$/i.test(name) ? 'image/png' : '' }),
    })
  }
  if (cursor !== end) throw Error('Inconsistent ZIP directory size.')
  return entries
}

async function inflate(bytes: Uint8Array<ArrayBuffer>, size: number, signal: AbortSignal) {
  const out = new Uint8Array(size)
  let i = 0,
    stream
  try {
    stream = new DecompressionStream('deflate-raw')
  } catch {
    throw Error('This browser cannot decompress the ZIP. Extract it first and choose the folder.')
  }
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader()
  try {
    for (;;) {
      signal.throwIfAborted()
      const { value, done } = await reader.read()
      if (done) break
      if (i + value.length > size) throw Error('The ZIP entry is larger than declared.')
      out.set(value, i)
      i += value.length
    }
    if (i !== size) throw Error('Incomplete ZIP entry.')
    return out
  } finally {
    await reader.cancel().catch(() => {})
  }
}

// Stored ZIP, APPNOTE 4.3.7 and 4.3.12. Use UTF-8 and a constant 1980-01-01
// date so a lighting bundle carries neither a local path nor a device timestamp.
export function storedZip(entries: { path: string; bytes: Uint8Array<ArrayBuffer> }[]) {
  if (!entries.length || entries.length > 100) throw Error('Invalid ZIP entry count.')
  const files: BlobPart[] = [],
    index: Uint8Array<ArrayBuffer>[] = []
  let pos = 0,
    length = 0
  for (const { path, bytes } of entries) {
    if (
      path.length > 512 ||
      path.split('/').some((s) => !s || s === '.' || s === '..' || /[\\:\x00-\x1f]/.test(s))
    )
      throw Error('Invalid bundle name.')
    const name = new TextEncoder().encode(path)
    const local = new Uint8Array(30 + name.length),
      dir = new Uint8Array(46 + name.length)
    const a = new DataView(local.buffer),
      b = new DataView(dir.buffer)
    a.setUint32(0, 0x04034b50, true)
    a.setUint16(4, 20, true)
    a.setUint16(6, 0x800, true)
    a.setUint16(12, 33, true)
    a.setUint32(14, crc32(bytes), true)
    a.setUint32(18, bytes.length, true)
    a.setUint32(22, bytes.length, true)
    a.setUint16(26, name.length, true)
    local.set(name, 30)
    b.setUint32(0, 0x02014b50, true)
    b.setUint16(4, 20, true)
    dir.set(local.subarray(4, 30), 6)
    b.setUint32(42, pos, true)
    dir.set(name, 46)
    files.push(local, bytes)
    index.push(dir)
    pos += local.length + bytes.length
    length += dir.length
    if (pos + length > 128_000_000) throw Error('This bundle is too large.')
  }
  const trailer = new Uint8Array(22),
    last = new DataView(trailer.buffer)
  last.setUint32(0, 0x06054b50, true)
  last.setUint16(8, index.length, true)
  last.setUint16(10, index.length, true)
  last.setUint32(12, length, true)
  last.setUint32(16, pos, true)
  return new Blob([...files, ...index, trailer], { type: 'application/zip' })
}
