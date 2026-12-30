// DataVue II store, observed version 1001. The study in research/ describes
// the evidence for these offsets and the checks on the repeated directory.
const latin = new TextDecoder('windows-1252')
const magic = 0x01234567
export interface RecordFile {
  name: string
  bytes: Uint8Array
  stamp?: number
}
export function readDirectory(data: Uint8Array): RecordFile[] | null {
  const view = new DataView(data.buffer, data.byteOffset, data.length)
  const u16 = (i: number) => view.getUint16(i, true),
    u32 = (i: number) => view.getUint32(i, true)
  if (data.length < 4 || u32(0) !== magic) return null
  if (data.length < 24 || u16(4) !== 1001)
    throw Error('Unknown or incomplete DataVue store version.')
  const toc = u32(6),
    count = u16(10)
  if (
    toc < 12 ||
    toc + 12 + count * 18 > data.length ||
    count > 20000 ||
    !data.subarray(0, 12).every((x, i) => data[toc + i] === x)
  )
    throw Error('The DataVue directory is incomplete or inconsistent.')
  let i = toc + 12
  const records: RecordFile[] = []
  for (let k = 0; k < count; k++) {
    if (i + 18 > data.length) throw Error('Missing DataVue record header.')
    const start = u32(i),
      length = u32(i + 4),
      stamp = u32(i + 8),
      flags = u32(i + 12),
      n = u16(i + 16)
    i += 18
    if (
      flags !== 0 ||
      start < 12 ||
      start + length > toc ||
      n < 1 ||
      n > 255 ||
      i + n > data.length ||
      length > 8_000_000
    )
      throw Error('Unsupported DataVue record or invalid record boundaries.')
    const name = latin.decode(data.subarray(i, i + n))
    if (/[\u0000-\u001f\\/]/.test(name)) throw Error('Invalid DataVue record name.')
    records.push({ name, bytes: data.subarray(start, start + length), stamp })
    i += n
  }
  if (i !== data.length) throw Error('Unexpected bytes after the DataVue directory.')
  let previous = 12
  for (const { bytes } of records.slice().sort((a, b) => a.bytes.byteOffset - b.bytes.byteOffset)) {
    const pos = bytes.byteOffset - data.byteOffset
    if (pos < previous) throw Error('Overlapping records in DataVue store.')
    previous = pos + bytes.length
  }
  return records
}
