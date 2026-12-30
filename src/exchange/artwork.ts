import { axes } from '../core/camera'
import { add, cross, dot, mul, unit, type Vec } from '../core/math'
import type { View } from '../core/types'

// Read-only archived drawings. A thumbnail has quantized vertices and no
// cutter settings. Never pass these coordinates to the faceting engine.
export type Thumb = {
  kind: 'thb'
  points: Vec[]
  loops: { indices: number[]; octant: number; normal: Vec }[]
  empty: number
  wide: number
}
export type Metafile = {
  kind: 'wmf'
  paths: string
  labels: { x: number; y: number; size: number; value: string }[]
  bounds: string
  records: number
  placed: boolean
}
export type Artwork = Thumb | Metafile
const broken = (reason: string): never => {
  throw Error('Invalid DataVue thumbnail. ' + reason)
}

export function readThumb(data: Uint8Array): Thumb {
  const view = new DataView(data.buffer, data.byteOffset, data.length)
  if (data.length < 12 || data.length > 1_000_000) broken('Unexpected file size.')
  const count = view.getUint16(0, true),
    points = view.getUint16(2, true)
  if (
    count < 1 ||
    count > 4096 ||
    points < 4 ||
    points > 16384 ||
    4 + points * 3 + count * 3 + 1 > data.length
  )
    broken('Invalid point or face count.')
  const v: Vec[] = []
  let cursor = 4
  for (let i = 0; i < points; i++)
    v.push([view.getInt8(cursor++), view.getInt8(cursor++), view.getInt8(cursor++)])
  if (v[0].some((x) => x !== 0)) broken('Expected a reserved origin.')
  const mask = cursor
  cursor += count
  let wide = 0,
    empty = 0
  function index() {
    if (cursor >= data.length) broken('Missing loop closure.')
    let id = data[cursor++]
    if (id === 255) {
      if (cursor + 2 > data.length) broken('Missing extended index.')
      id = view.getUint16(cursor, true)
      cursor += 2
      wide++
    }
    if (id >= points) broken('Unknown vertex.')
    return id
  }
  const loops: Thumb['loops'] = []
  let total = 0
  for (let i = 0; i < count; i++) {
    const octant = data[mask + i]
    if (octant > 7) broken('Unknown orientation byte.')
    const first = index()
    if (first === 0) {
      if (index() !== 0) broken('Unexpected zero index.')
      empty++
      continue
    }
    const indices = [first],
      seen = new Set([first])
    let area: Vec = [0, 0, 0],
      prev = first
    while (true) {
      if (++total > 100000) broken('Too many edges.')
      const p = index()
      area = add(area, cross(v[prev], v[p]))
      if (p === first) break
      if (p === 0 || seen.has(p)) broken('Repeated or reserved vertex.')
      indices.push(p)
      seen.add(p)
      prev = p
    }
    if (indices.length < 3) broken('A loop has fewer than three vertices.')
    // Winding varies. The sign of the strongest area component is the least
    // sensitive to integer rounding. Bits 0, 1, 2 indicate negative x, y, z.
    let axis = 0
    for (const k of [1, 2]) if (Math.abs(area[k]) > Math.abs(area[axis])) axis = k
    const flip = area[axis] < 0 !== Boolean(octant & (1 << axis))
    loops.push({ indices, octant, normal: unit(flip ? mul(area, -1) : area) })
  }
  if (cursor + 1 !== data.length || data[cursor] !== 255 || !loops.length)
    broken('Missing terminator or unexpected data.')
  return { kind: 'thb', points: v, loops, empty, wide }
}

export function thumbFaces(thumb: Thumb, view: View) {
  const { right, up, eye } = axes(view)
  let radius = 1
  const projected = thumb.points.map((p) => {
    const x = dot(p, right),
      y = -dot(p, up)
    radius = Math.max(radius, Math.abs(x), Math.abs(y))
    return [x, y, dot(p, eye)]
  })
  const scale = 46 / radius
  const positions = projected.map(
    ([x, y]) => (50 + x * scale).toFixed(2) + ' ' + (50 + y * scale).toFixed(2),
  )
  return thumb.loops
    .filter((l) => dot(l.normal, eye) > 0)
    .map(({ normal, indices }) => {
      const shade = 0.43 * dot(normal, eye) - 0.33 * dot(normal, right) + 0.51 * dot(normal, up)
      return {
        d: 'M' + indices.map((i) => positions[i]).join('L') + 'Z',
        light: Math.round(37 + 40 * shade),
        depth: indices.reduce((a, j) => a + projected[j][2], 0) / indices.length,
      }
    })
    .sort((a, b) => a.depth - b.depth)
}

// MS-WMF 2.3.2 and 2.3.3. Extract figure outlines and simple labels without
// running a platform metafile interpreter. Ignore pens, fills and other effects.
export function readMetafile(data: Uint8Array): Metafile {
  const unsupported = (): never => {
    throw Error('This is not a supported DataVue WMF line drawing.')
  }
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const short = (offset: number) => v.getInt16(offset, true),
    word = (offset: number) => v.getUint16(offset, true)
  const dword = (offset: number) => v.getUint32(offset, true)
  if (data.length < 24 || data.length > 4_000_000) unsupported()
  const placed = dword(0) === 0x9ac6cdd7,
    h = placed ? 22 : 0
  if (placed) {
    let checksum = 0
    for (let i = 0; i < 22; i += 2) checksum ^= word(i)
    if (checksum) unsupported()
  }
  if (
    h + 24 > data.length ||
    ![1, 2].includes(word(h)) ||
    word(h + 2) !== 9 ||
    ![0x100, 0x300].includes(word(h + 4)) ||
    h + 2 * dword(h + 6) !== data.length
  )
    unsupported()
  let cursor = h + 18,
    records = 0,
    done = false,
    total = 0
  let x0 = placed ? short(6) : 0,
    y0 = placed ? short(8) : 0
  let w = placed ? short(10) - x0 : 0,
    hgt = placed ? short(12) - y0 : 0
  let font = 0
  const x = (offset: number) => (short(offset) - x0) * Math.sign(w)
  const y = (offset: number) => (short(offset) - y0) * Math.sign(hgt)
  const decoder = new TextDecoder('windows-1252')
  const lines: string[] = [],
    labels: Metafile['labels'] = []
  while (cursor + 6 <= data.length) {
    const end = cursor + 2 * dword(cursor),
      op = word(cursor + 4),
      p = cursor + 6
    if (++records > 100000 || end < p || end > data.length) unsupported()
    cursor = end
    if (op === 0) {
      done = end === p
      break
    }
    if (op === 0x020b || op === 0x020c) {
      if (p + 4 !== end || lines.length || labels.length) unsupported()
      if (op === 0x020b) {
        x0 = short(p + 2)
        y0 = short(p)
      } else {
        w = short(p + 2)
        hgt = short(p)
      }
    } else if (op === 0x02fb && p + 2 <= end) {
      font = Math.abs(short(p))
    } else if (op === 0x0521) {
      if (p + 6 > end || !w || !hgt || labels.length > 4096) unsupported()
      const n = word(p)
      if (n > 2048 || p + 6 + n + (n % 2) !== end) unsupported()
      const value = decoder.decode(data.subarray(p + 2, p + 2 + n)).replace(/[\u0000-\u001f]/g, '')
      if (value)
        labels.push({ x: x(end - 2), y: y(end - 4), size: font || Math.abs(hgt) / 26, value })
    } else if (op === 0x0324 || op === 0x0325 || op === 0x0538) {
      if (p + 2 > end || !w || !hgt) unsupported()
      const many = op === 0x0538,
        groups = many ? word(p) : 1
      let pos = p + 2 + (many ? 2 * groups : 0)
      if (!groups || pos > end) unsupported()
      for (let loop = 0; loop < groups; loop++) {
        const n = word(many ? p + 2 + 2 * loop : p)
        if (n < 2 || pos + 4 * n > end || (total += n) > 160000) unsupported()
        const values: string[] = []
        for (let j = 0; j < n; j++, pos += 4) values.push(x(pos) + ' ' + y(pos + 2))
        lines.push('M' + values.join('L') + (op === 0x0325 ? '' : 'Z'))
      }
      if (pos !== end) unsupported()
    }
  }
  if (!done || cursor !== data.length || (!lines.length && !labels.length)) unsupported()
  const pad = Math.max(Math.abs(w), Math.abs(hgt)) * 0.035
  const bounds = [-pad, -pad, Math.abs(w) + 2 * pad, Math.abs(hgt) + 2 * pad].join(' ')
  return { kind: 'wmf', paths: lines.join(''), labels, bounds, records, placed }
}

export const isArtwork = (name: string) => /\.(?:thb|wmf)$/i.test(name)
export async function readArtwork(file: File): Promise<Artwork> {
  if (!isArtwork(file.name) || file.size > 4_000_000)
    throw Error('Choose a DataVue thumbnail or drawing under 4 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  return /\.thb$/i.test(file.name) ? readThumb(bytes) : readMetafile(bytes)
}
