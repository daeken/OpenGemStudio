import { axes } from '../core/camera'
import { add, cross, dot, mul, unit, type Vec } from '../core/math'
import type { View } from '../core/types'
import { readMetafile, type Metafile } from './metafile'

export { readMetafile, type Metafile }

// Read-only archived drawings. A thumbnail has quantized vertices and no
// cutter settings. Never pass these coordinates to the faceting engine.
export type Thumb = {
  kind: 'thb'
  points: Vec[]
  loops: { indices: number[]; octant: number; normal: Vec }[]
  empty: number
  wide: number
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

export const isArtwork = (name: string) => /\.(?:thb|wmf)$/i.test(name)
export async function readArtwork(file: File): Promise<Artwork> {
  if (!isArtwork(file.name) || file.size > 4_000_000)
    throw Error('Choose a DataVue thumbnail or drawing under 4 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  return /\.thb$/i.test(file.name) ? readThumb(bytes) : readMetafile(bytes)
}
