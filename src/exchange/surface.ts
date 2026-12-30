// Geometry only. Read local coordinates and face lists, never external OBJ
// libraries, DXF blocks, inserts or programs. See docs/exchange.md for scope.
import type { Vec } from '../core/math'
export const surfaces = ['obj', 'stl', 'dxf'] as const
export type SurfaceFormat = (typeof surfaces)[number]
export const isSurface = (kind?: string): kind is SurfaceFormat => surfaces.some((f) => f === kind)
export interface Surface {
  polygons: Vec[][]
  millimeters?: number
}

const limit = 24576
const maxCorners = 100000
function check(value: unknown, issue: string): asserts value {
  if (!value) throw Error('Cannot read mesh. ' + issue)
}
function number(text: string | undefined) {
  check(
    text && text.length <= 48 && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text),
    'Expected a number.',
  )
  const x = Number(text)
  check(Number.isFinite(x) && Math.abs(x) < 1e12, 'Coordinate outside supported range.')
  return x
}
const point = (values: string[], start: number): Vec => [
  number(values[start]),
  number(values[start + 1]),
  number(values[start + 2]),
]
function lines(bytes: Uint8Array) {
  const source = new TextDecoder().decode(bytes)
  check(!source.includes('\0'), 'Use a text mesh or a standard binary STL.')
  let lengths = 0
  for (let i = 0; i < source.length; i++) {
    const c = source.charCodeAt(i)
    if (c === 10 || c === 13) check(++lengths <= 1300000, 'Too many lines.')
  }
  return source.split(/\r\n?|\n/)
}

function faceVertex(vertices: Vec[], id: number) {
  check(Number.isInteger(id) && id >= 1 && id <= vertices.length, 'Vertex reference out of range.')
  return vertices[id - 1]
}

function obj(bytes: Uint8Array): Surface {
  const vertices: Vec[] = [],
    polygons: Vec[][] = []
  let corners = 0,
    continued = '',
    millimeters: number | undefined
  for (const raw of lines(bytes)) {
    if (raw.trim() === '# OpenGemStudio, units in mm') millimeters = 1
    const line = continued + raw.split('#', 1)[0].trim()
    check(line.length < 256000, 'OBJ statement too long.')
    if (line.endsWith('\\')) {
      continued = line.slice(0, -1) + ' '
      continue
    }
    continued = ''
    if (!line) continue
    const args = line.trim().split(/\s+/)
    if (args[0] === 'v') {
      check(vertices.length < maxCorners, 'Too many OBJ vertices.')
      vertices.push(point(args, 1))
    } else if (args[0] === 'f') {
      check(
        args.length >= 4 &&
          args.length <= 4097 &&
          polygons.length < limit &&
          (corners += args.length - 1) <= maxCorners,
        'Unexpected face or too many OBJ corners.',
      )
      polygons.push(
        args.slice(1).map((value) => {
          check(/^-?\d+(?:\/-?\d*)?(?:\/-?\d+)?$/.test(value), 'Invalid OBJ face.')
          const i = Number(value.split('/', 1)[0])
          return faceVertex(vertices, i < 0 ? vertices.length + 1 + i : i)
        }),
      )
    } else if (!['g', 'o', 's', 'mtllib', 'usemtl', 'vt', 'vn', 'vp'].includes(args[0]))
      throw Error('Use a polygonal OBJ file without curves, lines or other geometry.')
  }
  check(!continued, 'Incomplete OBJ statement.')
  return { polygons, millimeters }
}

function stl(bytes: Uint8Array): Surface {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const count = bytes.length >= 84 ? data.getUint32(80, true) : 0
  const polygons: Vec[][] = []
  // Some binary files also start with "solid". Use the exact length first.
  if (bytes.length === 84 + count * 50) {
    check(count <= limit, 'Too many triangles.')
    const v = (i: number): Vec => [
      data.getFloat32(i, true),
      data.getFloat32(i + 4, true),
      data.getFloat32(i + 8, true),
    ]
    for (let i = 96; i < bytes.length; i += 50) polygons.push([v(i), v(i + 12), v(i + 24)])
    return { polygons }
  }
  const rows = lines(bytes)
    .map((s) => s.trim())
    .filter(Boolean)
  let i = 0
  const next = () => {
    const row = rows[i++]
    check(row && row.length <= 4096, 'Incomplete STL data.')
    return row.toLowerCase().split(/\s+/)
  }
  check(next()[0] === 'solid', 'Missing STL header.')
  while (i < rows.length) {
    const face = next()
    if (face[0] === 'endsolid') {
      check(i === rows.length, 'Choose one solid per file.')
      return { polygons }
    }
    check(
      face.length === 5 && face[0] === 'facet' && face[1] === 'normal',
      'Expected a facet normal.',
    )
    point(face, 2) // Recomputed from the vertices even when the supplied normal is zero.
    check(next().join(' ') === 'outer loop', 'Expected an STL triangle.')
    const triangle: Vec[] = []
    for (let k = 0; k < 3; k++) {
      const p = next()
      check(p[0] === 'vertex' && p.length === 4, 'Expected a triangle vertex.')
      triangle.push(point(p, 1))
    }
    check(
      next().join(' ') === 'endloop' && next().join(' ') === 'endfacet',
      'Incomplete STL triangle.',
    )
    check(polygons.length < limit, 'Too many triangles.')
    polygons.push(triangle)
  }
  throw Error('Missing end of STL solid.')
}

function dxf(bytes: Uint8Array): Surface {
  const rows = lines(bytes)
  const polygons: Vec[][] = []
  const mm: Record<number, number> = {
    1: 25.4,
    2: 304.8,
    4: 1,
    5: 10,
    6: 1000,
    7: 1e6,
    10: 914.4,
    13: 0.001,
    14: 100,
    15: 10000,
  }
  let section = '',
    record = '',
    units = 0,
    variable = '',
    done = false
  let vertices: Vec[] | undefined
  const fields = new Map<number, string>()
  const xyz = (i: number): Vec => [
    number(fields.get(10 + i)),
    number(fields.get(20 + i)),
    number(fields.get(30 + i)),
  ]
  const integer = (code: number) => {
    const v = number(fields.get(code) ?? '0')
    check(Number.isInteger(v), 'Expected a DXF integer.')
    return v
  }
  function finish() {
    if (record === 'SECTION') section = fields.get(2)?.toUpperCase() ?? ''
    else if (record === 'ENDSEC') {
      check(!vertices, 'Incomplete polyface mesh.')
      section = ''
    } else if (record === 'EOF') done = true
    else if (section === 'ENTITIES') {
      if (record === '3DFACE') {
        const poly = [xyz(0), xyz(1), xyz(2)]
        if ([13, 23, 33].some((n) => fields.has(n))) poly.push(xyz(3))
        polygons.push(poly)
      } else if (record === 'POLYLINE') {
        check(
          !vertices && integer(70) & 64,
          'Only polyface meshes and 3DFACE entities are supported.',
        )
        vertices = []
      } else if (record === 'VERTEX' && vertices) {
        if (fields.has(71)) {
          const refs = [71, 72, 73, 74].map((k) => Math.abs(integer(k))).filter(Boolean)
          check(refs.length >= 3, 'Incomplete DXF face.')
          const source = vertices
          polygons.push(refs.map((ref) => faceVertex(source, ref)))
        } else {
          check(vertices.length < maxCorners, 'Too many DXF vertices.')
          vertices.push(xyz(0))
        }
      } else if (record === 'SEQEND' && vertices) vertices = undefined
      else throw Error('Use an ASCII DXF containing only 3DFACE or polyface mesh geometry.')
      check(polygons.length <= limit, 'Too many DXF faces.')
    }
  }
  for (let i = 0; i < rows.length; i += 2) {
    if (!rows[i].trim() && i === rows.length - 1) break
    const key = number(rows[i].trim()),
      value = rows[i + 1]?.trim()
    check(Number.isInteger(key) && value !== undefined, 'Invalid DXF group pair.')
    if (key === 999) continue
    if (key === 0) {
      finish()
      check(!done, 'Extra DXF entities after EOF.')
      fields.clear()
      record = value.toUpperCase()
    } else {
      if (key === 9) variable = value.toUpperCase()
      if (variable === '$INSUNITS' && key === 70) {
        units = number(value)
        check(
          units === 0 || mm[units] !== undefined,
          'Convert DXF drawing units to millimeters first.',
        )
        variable = ''
      }
      fields.set(key, value)
    }
  }
  finish()
  check(done && !vertices && !section, 'Incomplete DXF file.')
  return { polygons, millimeters: mm[units] }
}

export function surfaceData(kind: SurfaceFormat, bytes: Uint8Array): Surface {
  check(bytes.length > 0 && bytes.length <= 8_000_000, 'Choose a model up to 8 MB.')
  const data = kind === 'obj' ? obj(bytes) : kind === 'stl' ? stl(bytes) : dxf(bytes)
  check(data.polygons.length >= 4, 'At least four faces are required for a closed model.')
  return data
}
