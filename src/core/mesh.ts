import {
  add,
  approx,
  basis,
  centroid,
  cross,
  dist,
  dot,
  EPS,
  length,
  lerp,
  mul,
  sub,
  type Vec,
} from './math'
import { planes } from './gear'
import type { Design, Face, Mesh, Plane } from './types'

export const ROUGH = '$rough'

function block(size: Vec): Face[] {
  const faces: Face[] = []
  for (let axis = 0; axis < 3; axis++)
    for (const sign of [-1, 1]) {
      const n: Vec = [0, 0, 0]
      n[axis] = sign
      const offset = size[axis] / 2
      const [u, v] = basis(n)
      const half = (dir: Vec) => mul(dir, Math.abs(dot(size, dir)) / 2)
      const points = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([a, b]) => add(mul(n, offset), add(mul(half(u), a), mul(half(v), b))))
      faces.push({ normal: n, offset, points, tier: ROUGH, index: faces.length, frosted: false })
    }
  return faces
}

function appendUnique(points: Vec[], p: Vec) {
  if (
    !points.some(
      (q) =>
        Math.abs(q[0] - p[0]) < EPS && Math.abs(q[1] - p[1]) < EPS && Math.abs(q[2] - p[2]) < EPS,
    )
  )
    points.push(p)
}

/** Clip a closed convex shell against n·p <= d. Keep the winding of old faces and
 * sort the cap in a right-handed basis to get an outward normal for every face. */
export function clip(faces: Face[], plane: Plane): Face[] {
  const { normal, offset } = plane
  const next: Face[] = []
  const cap: Vec[] = []
  let removed = false
  for (const face of faces) {
    const old = face.points
    const clipped: Vec[] = []
    let a = old[old.length - 1]
    let da = dot(a, normal) - offset
    for (const b of old) {
      const db = dot(b, normal) - offset
      // Treat vertices on the plane as shared. Interpolating them again would
      // create zero-length edges where several facets meet.
      if ((da > EPS && db < -EPS) || (da < -EPS && db > EPS)) {
        const p = lerp(a, b, da / (da - db))
        clipped.push(p)
        appendUnique(cap, p)
      }
      if (db <= EPS) {
        clipped.push(b)
        if (Math.abs(db) <= EPS) appendUnique(cap, b)
      } else removed = true
      a = b
      da = db
    }
    if (clipped.length >= 3) next.push({ ...face, points: clipped })
  }
  if (!removed) return faces
  if (cap.length < 3 || next.length < 3) return []
  const mid = centroid(cap)
  const [u, v] = basis(normal)
  const azimuth = (p: Vec) => Math.atan2(dot(sub(p, mid), v), dot(sub(p, mid), u))
  cap.sort((a, b) => azimuth(a) - azimuth(b))
  next.push({ ...plane, points: cap })
  return next
}

export function bounds(points: Vec[]) {
  const min: Vec = [Infinity, Infinity, Infinity]
  const max: Vec = [-Infinity, -Infinity, -Infinity]
  for (const p of points)
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], p[i])
      max[i] = Math.max(max[i], p[i])
    }
  return { min, max, center: lerp(min, max, 0.5), size: sub(max, min) }
}

export function* triangles(face: Face): Generator<[Vec, Vec, Vec]> {
  for (let i = 1; i + 1 < face.points.length; i++)
    yield [face.points[0], face.points[i], face.points[i + 1]]
}

export function measure(faces: Face[]): Mesh | null {
  if (faces.length < 4) return null
  const vertices: Vec[] = []
  let volume = 0,
    area = 0
  let table: Vec = [0, 0, 0]
  const bottom: Vec[] = [],
    top: Vec[] = []
  const girdlePoints: Vec[] = []
  for (const f of faces) {
    for (const [a, b, c] of triangles(f)) {
      const twiceArea = cross(sub(b, a), sub(c, a))
      volume += dot(a, twiceArea) / 6
      area += length(twiceArea) / 2
    }
    const z = f.normal[2]
    if (approx(z, 1)) table = bounds(f.points).size
    for (const p of f.points) {
      appendUnique(vertices, p)
      appendUnique(z > EPS ? top : z < -EPS ? bottom : girdlePoints, p)
    }
  }
  if (!Number.isFinite(volume) || volume < 1e-11) return null
  const box = bounds(vertices)
  const junction = (points: Vec[], fallback: number) => {
    const edge = points.filter((p) => girdlePoints.some((q) => dist(p, q) < EPS))
    return edge.length ? centroid(edge)[2] : fallback
  }
  const seam = bottom.filter((p) => top.some((q) => dist(p, q) < EPS))
  const middle = seam.length ? centroid(seam)[2] : box.center[2]
  const pz = junction(bottom, middle)
  const cz = junction(top, middle)
  return {
    ...box,
    vertices,
    faces,
    volume,
    area,
    table,
    sections: [pz - box.min[2], cz - pz, box.max[2] - cz],
    belt: [pz, cz],
  }
}

export function build(design: Pick<Design, 'rough' | 'gear' | 'tiers'>): Mesh | null {
  let faces = block(design.rough)
  for (const tier of design.tiers) {
    for (const plane of planes(tier, design.gear)) {
      faces = clip(faces, plane)
      if (faces.length === 0) return null
    }
  }
  return measure(faces)
}

export function hasTier(mesh: Mesh | null, id: string) {
  return !!mesh?.faces.some((f) => f.tier === id)
}
export function carats(mesh: Mesh, design: Design) {
  return (mesh.volume * design.scale ** 3 * design.material.sg) / 200
}
export const widthRatios = (mesh: Mesh) => {
  const [w, l, h] = mesh.size
  const [p, g, c] = mesh.sections
  return {
    'L/W': l / w,
    'H/W': h / w,
    'T/W': mesh.table[0] / w,
    'U/W': mesh.table[1] / w,
    'P/W': p / w,
    'G/W': g / w,
    'C/W': c / w,
    'V/W³': mesh.volume / w ** 3,
  }
}
export function edges(mesh: Mesh) {
  const marked = new Set<string>()
  const list: [Vec, Vec][] = []
  for (const f of mesh.faces)
    f.points.forEach((p, i) => {
      const q = f.points[(i + 1) % f.points.length]
      const key = [p, q]
        .map((v) => v.map((x) => Math.round(x * 1e7)).join(','))
        .sort()
        .join(':')
      if (!marked.has(key)) list.push([p, q])
      marked.add(key)
    })
  return list
}
