import { direction } from './gear'
import { approx, clamp, dot, EPS, RAD, sub, type Vec } from './math'
import type { Mesh, Side } from './types'
import { support } from './transform'

export interface Contact {
  point: Vec
  offset: number
}

/** Only stop at projected vertices that survive every other cut in the pattern. */
export function contacts(mesh: Mesh, normals: Vec[]): Contact[] {
  if (!normals.length) return []
  const list: Contact[] = []
  for (const point of mesh.vertices) {
    const offset = dot(point, normals[0])
    if (
      normals.every((n) => dot(point, n) <= offset + EPS) &&
      !list.some((c) => approx(c.offset, offset))
    ) {
      list.push({ point, offset })
    }
  }
  return list.sort((a, b) => b.offset - a.offset)
}

export function meetAngle(
  a: Vec,
  b: Vec,
  index: number,
  gear: number,
  side: Side,
  fallback: number,
): number | null {
  const delta = sub(a, b)
  const horizontal = dot(delta, direction(index, gear, 90, side))
  const vertical = delta[2] * (side === 'Crown' ? 1 : -1)
  if (Math.abs(horizontal) < EPS) return Math.abs(vertical) < EPS ? fallback : 90
  const tangent = -vertical / horizontal
  if (tangent < -EPS) return null
  return clamp(Math.atan(tangent) / RAD, 0, 90)
}

/** Depth is measured inward from first contact, in percent of a single
 * plane's available travel. The absolute plane equation is stored on commit. */
export function travel(mesh: Mesh, normals: Vec[]) {
  if (!normals.length) return { start: 0, end: 0, offset: () => 0, depth: () => 0 }
  const start = Math.max(...normals.map((n) => support(mesh.vertices, n)))
  const end = Math.min(...mesh.vertices.map((p) => dot(p, normals[0])))
  const span = Math.max(EPS, start - end)
  return {
    start,
    end,
    offset: (depth: number) => start - (span * depth) / 100,
    depth: (offset: number) => ((start - offset) / span) * 100,
  }
}
