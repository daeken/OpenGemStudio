import { add, sub, cross, dot, mul, unit, dist, lerp, basis, TAU, type Vec } from '../core/math'
import { bounds } from '../core/mesh'

export const X: Vec = [1, 0, 0],
  Y: Vec = [0, 1, 0],
  Z: Vec = [0, 0, 1],
  O: Vec = [0, 0, 0]
export const polar = (theta: number, r = 1, z = 0): Vec => [
  r * Math.cos(theta),
  r * Math.sin(theta),
  z,
]
export const angles = (n: number, start = 0) =>
  Array.from({ length: n }, (_, i) => start + (i * TAU) / n)
export const sample = <T>(n: number, f: (t: number, i: number) => T, closed = false) =>
  Array.from({ length: n + (closed ? 0 : 1) }, (_, i) => f(i / n, i))

/** Right handed, orthonormal placement in mm. Forms are shared across placements. */
export interface Axis {
  o: Vec
  x: Vec
  y: Vec
  z: Vec
}
export const axis = (o: Vec = O, x: Vec = X, y: Vec = Y): Axis => ({ o, x, y, z: cross(x, y) })
export const vec = (f: Axis, [x, y, z]: Vec): Vec => [
  f.x[0] * x + f.y[0] * y + f.z[0] * z,
  f.x[1] * x + f.y[1] * y + f.z[1] * z,
  f.x[2] * x + f.y[2] * y + f.z[2] * z,
]
export const at = (f: Axis, x = 0, y = 0, z = 0) => add(f.o, vec(f, [x, y, z]))
export const move = (f: Axis, x = 0, y = 0, z = 0): Axis => ({ ...f, o: at(f, x, y, z) })
export const rotate = (f: Axis, a: number): Axis =>
  axis(f.o, vec(f, polar(a)), vec(f, polar(a + Math.PI / 2)))
export const place = (f: Axis, g: Axis): Axis =>
  axis(add(f.o, vec(f, g.o)), vec(f, g.x), vec(f, g.y))
export const local = (f: Axis, p: Vec): Vec => {
  const d = sub(p, f.o)
  return [dot(d, f.x), dot(d, f.y), dot(d, f.z)]
}
export type Box = ReturnType<typeof bounds>
export interface Form {
  positions: Float32Array
  indices: Uint32Array
  normals: Float32Array | null
  box: Box
  volume: number
}
export const point = (a: Float32Array, i: number): Vec => [a[3 * i], a[3 * i + 1], a[3 * i + 2]]
export function form(verts: Vec[], tri: number[], smooth = true): Form {
  const box = bounds(verts)
  let volume = 0
  const n = smooth ? verts.map((): Vec => [0, 0, 0]) : null
  for (let k = 0; k < tri.length; k += 3) {
    const i = tri[k],
      j = tri[k + 1],
      l = tri[k + 2]
    const a = verts[i],
      b = verts[j],
      c = verts[l]
    const norm = cross(sub(b, a), sub(c, a))
    volume += dot(sub(a, box.center), norm) / 6
    // Equalize the weight of the two triangles on a swept quad.
    if (n) {
      const u = unit(norm)
      for (const v of [i, j, l]) n[v] = add(n[v], u)
    }
  }
  if (volume < 0) {
    for (let i = 0; i < tri.length; i += 3) [tri[i], tri[i + 1]] = [tri[i + 1], tri[i]]
    n?.forEach((v, i) => (n[i] = mul(v, -1)))
  }
  if (!Number.isFinite(volume) || volume === 0)
    throw Error('The metal cross section collapsed. Increase the clearance or width.')
  return {
    positions: new Float32Array(verts.flat()),
    indices: new Uint32Array(tri),
    normals: n ? new Float32Array(n.flatMap(unit)) : null,
    box,
    volume: Math.abs(volume),
  }
}

/** Connect corresponding closed profiles. Cap both ends of an open path. */
export function loft(rows: Vec[][], closed = true) {
  const w = rows[0].length,
    h = rows.length
  const tri: number[] = []
  const vertices = rows.flat()
  for (let r = 0; r < h - (closed ? 0 : 1); r++) {
    const a = r * w,
      b = ((r + 1) % h) * w
    for (let j = 0; j < w; j++) {
      const k = (j + 1) % w
      tri.push(a + j, a + k, b + k, a + j, b + k, b + j)
    }
  }
  if (!closed) {
    const end = (h - 1) * w
    for (let j = 1; j < w - 1; j++) tri.push(0, j + 1, j, end, end + j, end + j + 1)
  }
  return form(vertices, tri)
}

export type Radius = number | ((t: number) => number)
/** Rotation minimizing frames keep round wire smooth even when the tangent
 * passes through a world axis. For closed planar paths supply the plane normal. */
export function wire(path: Vec[], radius: Radius, closed = false, hint?: Vec, sides = 12) {
  const pts = path.filter((p, i) => !i || dist(p, path[i - 1]) > 1e-6)
  const m = pts.length
  if (m < 2) throw Error('Two ends of a wire coincide. Increase the separation.')
  let u = hint
  const section = angles(sides).map((a) => polar(a))
  return loft(
    pts.map((p, i) => {
      const last = i === 0 && !closed ? p : pts[(i + m - 1) % m],
        next = i === m - 1 && !closed ? p : pts[(i + 1) % m]
      const t = unit(add(unit(sub(p, last)), unit(sub(next, p))))
      if (!u || Math.abs(dot(t, u)) > 0.999) u = basis(t)[0]
      const v = unit(cross(t, u))
      const right = unit(cross(v, t))
      u = right
      const r = typeof radius === 'number' ? radius : radius(i / (m - 1))
      return section.map(([x, y]) => add(p, add(mul(right, x * r), mul(v, y * r))))
    }),
    closed,
  )
}
/** Round ended rod. */
export function rod(a: Vec, b: Vec, r: number, n = 12, round = true) {
  const t = unit(sub(b, a))
  if (dist(a, b) < 1e-5) return bead(r, r, r, n, a)
  const [u, v] = basis(t)
  const section = angles(n).map((a) => add(mul(u, Math.cos(a)), mul(v, Math.sin(a))))
  const row = (p: Vec, w: number, z: number) =>
    section.map((q) => add(add(p, mul(t, z)), mul(q, w)))
  return loft(
    round
      ? [
          row(a, r * 0.24, -0.96 * r),
          row(a, r * 0.7, -0.71 * r),
          row(a, r * 0.94, -0.34 * r),
          row(a, r, 0),
          row(b, r, 0),
          row(b, r * 0.94, 0.34 * r),
          row(b, r * 0.7, 0.71 * r),
          row(b, r * 0.24, 0.96 * r),
        ]
      : [
          row(a, r * 0.94, 0),
          row(lerp(a, b, 0.07), r, 0),
          row(lerp(a, b, 0.93), r, 0),
          row(b, r * 0.94, 0),
        ],
    false,
  )
}
export const bead = (rx: number, ry = rx, rz = ry, n = 16, p = O) =>
  loft(
    sample(Math.max(6, (n / 2) | 0), (t) => {
      const a = (t - 0.5) * (Math.PI - 0.14)
      return angles(n).map((b) =>
        add(p, [rx * Math.cos(b) * Math.cos(a), ry * Math.sin(b) * Math.cos(a), rz * Math.sin(a)]),
      )
    }),
    false,
  )
export const oval = (rx: number, ry: number, r: number, n = 40, sides = 12) =>
  wire(
    angles(n).map((a) => [Math.cos(a) * rx, Math.sin(a) * ry, 0]),
    r,
    true,
    Z,
    sides,
  )

export function bend(a: Vec, b: Vec, c: Vec, d: Vec, n = 12) {
  return sample(n, (t) =>
    lerp(lerp(lerp(a, b, t), lerp(b, c, t), t), lerp(lerp(b, c, t), lerp(c, d, t), t), t),
  )
}

export function boxCorners(box: Box) {
  const { min, max } = box
  return Array.from({ length: 8 }, (_, i): Vec => [
    i & 1 ? min[0] : max[0],
    i & 2 ? min[1] : max[1],
    i & 4 ? min[2] : max[2],
  ])
}
export function vertices(g: Form, f: Axis) {
  const a = g.positions
  return Array.from({ length: a.length / 3 }, (_, i) => at(f, a[i * 3], a[i * 3 + 1], a[i * 3 + 2]))
}
