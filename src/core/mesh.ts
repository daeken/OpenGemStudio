import {
  add,
  approx,
  basis,
  centroid,
  cross,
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
  const corners: Vec[] = []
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
      ].map(([a, b]) => share(corners, add(mul(n, offset), add(mul(half(u), a), mul(half(v), b)))))
      faces.push({ normal: n, offset, points, tier: ROUGH, index: faces.length, frosted: false })
    }
  return faces
}

// A rounded legacy schedule can put two distinct meets less than 1e-8
// apart. Using the UI equality threshold here merges their incident edges.
// Keep support-plane classification and vertex sharing equally precise.
const CLIP_EPS = 1e-11

// Neighboring faces hold the very same point object for each vertex.
// Canonicalize the small new cap rather than repeatedly scanning the whole mesh.
function share(points: Vec[], p: Vec): Vec {
  for (const q of points) {
    if (
      Math.abs(q[0] - p[0]) < CLIP_EPS &&
      Math.abs(q[1] - p[1]) < CLIP_EPS &&
      Math.abs(q[2] - p[2]) < CLIP_EPS
    )
      return q
  }
  points.push(p)
  return p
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
    // Most faces lie entirely in the kept region. Reuse them without allocating
    // another polygon and only interpolate when the plane crosses an edge.
    let outside = false,
      inside = false,
      boundary = false
    for (const v of old) {
      const delta = dot(v, normal) - offset
      if (delta > CLIP_EPS) outside = true
      else if (delta < -CLIP_EPS) inside = true
      else boundary = true
    }
    if (boundary)
      for (const v of old) if (Math.abs(dot(v, normal) - offset) <= CLIP_EPS) share(cap, v)
    if (!outside) {
      next.push(face)
      continue
    }
    removed = true
    if (!inside) continue
    const clipped: Vec[] = []
    let a = old[old.length - 1]
    let da = dot(a, normal) - offset
    for (const b of old) {
      const db = dot(b, normal) - offset
      // Treat vertices on the plane as shared. Interpolating them again would
      // create zero-length edges where several facets meet.
      if ((da > CLIP_EPS && db < -CLIP_EPS) || (da < -CLIP_EPS && db > CLIP_EPS)) {
        const p = lerp(a, b, da / (da - db))
        const vertex = share(cap, p)
        if (vertex !== clipped[clipped.length - 1]) clipped.push(vertex)
      }
      if (db <= CLIP_EPS && b !== clipped[clipped.length - 1]) clipped.push(b)
      a = b
      da = db
    }
    if (clipped[0] === clipped[clipped.length - 1]) clipped.pop()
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

export function faceArea(face: Face) {
  let area = 0
  for (const [a, b, c] of triangles(face)) area += length(cross(sub(b, a), sub(c, a))) / 2
  return area
}

function measure(faces: Face[]): Mesh | null {
  if (faces.length < 4) return null
  const unique = new Set<Vec>()
  let volume = 0,
    area = 0
  let table: Vec = [0, 0, 0]
  const bottom = new Set<Vec>(),
    top = new Set<Vec>(),
    girdlePoints = new Set<Vec>()
  for (const f of faces) {
    for (const [a, b, c] of triangles(f)) {
      const twiceArea = cross(sub(b, a), sub(c, a))
      volume += dot(a, twiceArea) / 6
      area += length(twiceArea) / 2
    }
    const z = f.normal[2]
    if (approx(z, 1)) table = bounds(f.points).size
    const section = z > EPS ? top : z < -EPS ? bottom : girdlePoints
    for (const p of f.points) {
      unique.add(p)
      section.add(p)
    }
  }
  if (!Number.isFinite(volume) || volume < 1e-11) return null
  const vertices = Array.from(unique)
  const box = bounds(vertices)
  const junction = (points: Set<Vec>, fallback: number) => {
    const edge = Array.from(points).filter((p) => girdlePoints.has(p))
    return edge.length ? centroid(edge)[2] : fallback
  }
  const seam = Array.from(bottom).filter((p) => top.has(p))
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
/** GCS's file browser reports the longer span first, even on a sideways cut.
 * Machine dimensions and the editing tools keep the original X and Y axes. */
export function catalogRatio(mesh: Mesh) {
  const [x, y] = mesh.size
  return Math.max(x, y) / Math.min(x, y)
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
export function edges(mesh: Mesh, faces = mesh.faces) {
  const marked = new Set<number>()
  const indices = new Map(mesh.vertices.map((p, i) => [p, i]))
  const list: [Vec, Vec][] = []
  for (const f of faces)
    f.points.forEach((p, i) => {
      const q = f.points[(i + 1) % f.points.length]
      const a = indices.get(p)!,
        b = indices.get(q)!
      const key = Math.min(a, b) * mesh.vertices.length + Math.max(a, b)
      if (!marked.has(key)) list.push([p, q])
      marked.add(key)
    })
  return list
}
