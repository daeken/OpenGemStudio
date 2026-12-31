import { examples, preset } from '../core/designs'
import {
  type Vec,
  add,
  cross,
  dot,
  dist,
  lerp,
  mul,
  sub,
  unit,
  mod,
  TAU,
  clamp,
  clean,
} from '../core/math'
import { build, ROUGH } from '../core/mesh'
import type { Design, Mesh, Material } from '../core/types'
import { form, polar, type Form } from './geometry'
import { sourceColor, sourceCut, type Stone } from './model'

/** Convex footprint at the silhouette, including off-axis girdles and points.
 * The sampling polygon belongs to the mount. The stone keeps every original face. */
export function footprint(points: Vec[]) {
  const sorted = points.map(([x, y]): Vec => [x, y, 0]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  function chain(points: Vec[]) {
    const h: Vec[] = []
    for (const c of points) {
      while (h.length > 1) {
        const a = h[h.length - 2],
          b = h[h.length - 1]
        if (cross(sub(b, a), sub(c, a))[2] > 1e-9) break
        h.pop()
      }
      h.push(c)
    }
    h.pop()
    return h
  }
  const hull = chain(sorted).concat(chain(sorted.reverse()))
  if (hull.length < 3) throw Error('The cut needs more depth and width for a setting.')
  let centroid: Vec = [0, 0, 0],
    area = 0
  for (const [i, a] of hull.entries()) {
    const b = hull[(i + 1) % hull.length],
      c = cross(a, b)[2]
    centroid = add(centroid, mul(add(a, b), c))
    area += c
  }
  return {
    hull: hull.map((p) => sub(p, mul(centroid, 1 / (area * 3)))),
    center: mul(centroid, 1 / (area * 3)),
  }
}
export interface OutlineNode {
  p: Vec
  n: Vec
}
export function perimeter(hull: Vec[], step = 0.14) {
  const edge = hull.map((p, i) => {
    const [x, y] = sub(hull[(i + 1) % hull.length], p)
    return unit([y, -x, 0])
  })
  const result: OutlineNode[] = []
  for (const [i, p] of hull.entries()) {
    const n = edge[(i + hull.length - 1) % hull.length],
      next = edge[i]
    const a = Math.atan2(n[1], n[0]),
      d = mod(Math.atan2(next[1], next[0]) - a, TAU)
    const count = Math.max(1, Math.ceil(d / step))
    if (d < 0.03) {
      result.push({ p, n: unit(add(n, next)) })
      continue
    }
    for (let j = 0; j <= count; j++) result.push({ p, n: polar(a + (d * j) / count) })
  }
  return result
}
export const offset = ({ p, n }: OutlineNode, r: number, z = 0, scale = 1): Vec => [
  p[0] * scale + n[0] * r,
  p[1] * scale + n[1] * r,
  z,
]

/** Intersection with a ray from the (strictly interior) area centroid. */
export function radiusAt(hull: Vec[], a: number) {
  const v = polar(a)
  let r = Infinity
  for (const [i, p] of hull.entries()) {
    const side = sub(hull[(i + 1) % hull.length], p)
    const t = cross(v, side)[2]
    if (t > 1e-10) r = Math.min(r, cross(p, side)[2] / t)
  }
  return r
}

export function pathLength(points: Vec[], closed = true) {
  let sum = 0
  const stop = closed ? points.length : points.length - 1
  const lengths = [0]
  for (let i = 0; i < stop; i++) {
    sum += dist(points[i], points[(i + 1) % points.length])
    lengths.push(sum)
  }
  function along(distance: number) {
    const s = closed ? mod(distance, sum) : clamp(distance, 0, sum)
    let low = 0,
      high = stop
    while (high - low > 1) {
      const mid = (low + high) >> 1
      if (lengths[mid] <= s) low = mid
      else high = mid
    }
    return lerp(
      points[low],
      points[(low + 1) % points.length],
      (s - lengths[low]) / (lengths[low + 1] - lengths[low] || 1),
    )
  }
  return { length: sum, along }
}

export interface Jewel {
  name: string
  author: string
  material: Material
  mesh: Form
  hull: Vec[]
  heights: (x: number, y: number) => [number, number]
  halfBelt: number
  rough: boolean
  ct: number
  actual: number
  adjusted: boolean
}
// Keep the original facet planes available to Pleochroma without copying
// a design into the object sent to the solid-modeling worker.
export const opticalCuts = new WeakMap<Form, { design: Design; mesh: Mesh }>()
const meshCache = new WeakMap<Design['tiers'], { gear: number; rough: Vec; mesh: Mesh }>()
export function source(design: Design, cuts: Design[], key: string) {
  const d =
    key === sourceCut
      ? design
      : key.startsWith('@')
        ? cuts[Number(key.slice(1))]
        : examples.find((e) => e.title === key)
  if (!d) throw Error('Choose a cut that is still in this project.')
  const cached = meshCache.get(d.tiers)
  const mesh = cached && cached.gear === d.gear && cached.rough === d.rough ? cached.mesh : build(d)
  if (!mesh) throw Error('The cut has no solid remaining.')
  meshCache.set(d.tiers, { gear: d.gear, rough: d.rough, mesh })
  return { design: d, mesh }
}

export function makeJewel(design: Design, cuts: Design[], s: Stone): Jewel {
  const { design: d, mesh: m } = source(design, cuts, s.cut)
  const material = s.material === sourceColor ? d.material : preset(s.material)
  const actual = d.scale * m.size[0]
  const requested = s.size || actual
  const width = clamp(requested, 0.1, 60)
  // Keep pathological aspect ratios out of the sweep and CSG kernels.
  const k = width / m.size[0]
  if (m.size.some((n) => n * k > 160 || n * k < 0.02))
    throw Error('This cut is too thin or long to mount at this width. Try another cut or size.')
  const pts = m.vertices.map((p) => mul(sub(p, m.center), k))
  const { hull, center } = footprint(pts)
  center[2] = ((m.belt[0] + m.belt[1]) / 2 - m.center[2]) * k
  const ids = new Map(m.vertices.map((v, i) => [v, i]))
  const tri: number[] = []
  for (const face of m.faces) {
    const p = face.points
    for (let i = 2; i < p.length; i++) tri.push(ids.get(p[0])!, ids.get(p[i - 1])!, ids.get(p[i])!)
  }
  const mesh = form(
    pts.map((p) => sub(p, center)),
    tri,
    false,
  )
  opticalCuts.set(mesh, {
    mesh: m,
    design: {
      ...d,
      material,
      scale: k,
      spectrum: s.material === sourceColor ? d.spectrum : undefined,
    },
  })
  // Intersect a vertical line with the actual cut, including nonuniform
  // girdle heights. Prong toes use the crown at their own radial bearing.
  const planes = m.faces
    .filter((f) => Math.abs(f.normal[2]) > 1e-7)
    .map((f) => ({
      n: f.normal,
      d: (f.offset - dot(m.center, f.normal)) * k - dot(center, f.normal),
    }))
  const heights = (x: number, y: number): [number, number] => {
    let lo = mesh.box.min[2],
      hi = mesh.box.max[2]
    for (const { n, d } of planes) {
      const z = (d - n[0] * x - n[1] * y) / n[2]
      if (n[2] > 0) hi = Math.min(hi, z)
      else lo = Math.max(lo, z)
    }
    return [lo, hi]
  }
  return {
    name: d.title,
    author: d.author,
    material,
    mesh,
    hull,
    heights,
    halfBelt: Math.max(0, ((m.belt[1] - m.belt[0]) * k) / 2),
    rough: m.faces.some((f) => f.tier === ROUGH),
    ct: (m.volume * k ** 3 * material.sg) / 200,
    actual,
    adjusted: clean(width, 6) !== clean(requested, 6),
  }
}
