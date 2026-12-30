import { frontFace, profileView, project, type Frame } from './camera'
import { clamp, dot } from './math'
import type { Face, Tier } from './types'

/** A pear, for example, may group all the front girdle facets at one
 * distance while the back has several distinct tiers. Keep the width axis
 * horizontal and choose the profile that exposes the most settings. */
export function sheetProfile(faces: Face[]) {
  const girdle = faces.filter((f) => Math.abs(f.normal[2]) < 1e-8)
  const count = (sign: number) =>
    new Set(girdle.filter((f) => sign * f.normal[1] > 1e-8).map((f) => f.tier)).size
  return count(1) > count(-1) ? { ...profileView, yaw: 180 } : profileView
}

// Short, unique diagram references for user-supplied long or repeated tier names.
export function diagramCodes(tiers: Tier[]) {
  const names = new Map<string, number>()
  for (const t of tiers) names.set(t.label, (names.get(t.label) ?? 0) + 1)
  return new Map(
    tiers.map((t, i) => [
      t.id,
      t.label && t.label.length <= 4 && names.get(t.label) === 1 && !t.label.startsWith('#')
        ? t.label
        : '#' + (i + 1),
    ]),
  )
}

interface Label {
  tier: string
  text: string
  x: number
  y: number
  width: number
  area: number
  displaced?: boolean
  leader?: [number, number]
}

/** Pick a representative visible facet for each tier. Space related labels
 * around the stone instead of placing every one by the first gear tooth.
 * All dimensions below are in the drawing's 1,000-unit square. */
export function diagramLabels(
  faces: Face[],
  frame: Frame,
  labels: Map<string, string>,
  radius = 0,
) {
  const groups = new Map<string, Label[]>()
  for (const face of faces) {
    const text = labels.get(face.tier)
    const visible = frontFace(face, frame)
    if (!text || (!visible && (radius || Math.abs(dot(face.normal, frame.eye)) > 1e-8))) continue
    const points = face.points
      .map((v) => project(v, frame))
      .map(([x, y]) => [500 + 1000 * x, 500 - 1000 * y])
    // Area-weighted centroids stay inside these convex polygons.
    let s = 0,
      x = 0,
      y = 0
    for (let i = 0; i < points.length; i++) {
      const a = points[i],
        b = points[(i + 1) % points.length]
      const w = a[0] * b[1] - a[1] * b[0]
      s += w
      x += (a[0] + b[0]) * w
      y += (a[1] + b[1]) * w
    }
    const width = 30 * text.length + 14
    const group = groups.get(face.tier) ?? []
    if (Math.abs(s) < 1) {
      // A side of a rectangular girdle can be exactly edge-on in profile.
      // Point to that edge from the clear space above the outline.
      if (!radius && !visible) {
        const edgeX = points.reduce((sum, p) => sum + p[0], 0) / points.length
        const edgeY = points.reduce((sum, p) => sum + p[1], 0) / points.length
        group.push({
          tier: face.tier,
          text,
          width,
          area: 0,
          leader: [edgeX, edgeY],
          x: clamp(edgeX, width / 2, 1000 - width / 2),
          y: Math.max(32, edgeY - 159),
        })
        groups.set(face.tier, group)
      }
      continue
    }
    const label = {
      tier: face.tier,
      text,
      x: x / (3 * s),
      y: y / (3 * s),
      area: Math.abs(s) / 2,
      width,
    }
    // A profile has no tick border. Keep its edge labels inside the viewBox.
    if (!radius) label.x = clamp(label.x, width / 2, 1000 - width / 2)
    group.push(label)
    if (radius && points.length <= 10) {
      // A crowded step cut can have several narrow tiers in parallel.
      for (const [u, v] of points)
        group.push({
          ...label,
          x: label.x + (u - label.x) * 0.55,
          y: label.y + (v - label.y) * 0.55,
          displaced: true,
        })
    }
    groups.set(face.tier, group)
  }
  const out: Label[] = []
  // Tiers with only one or two visible faces have fewer options.
  const count = (group: Label[]) => group.filter((l) => !l.displaced).length
  const ordered = [...groups.values()].sort(
    (a, b) => count(a) - count(b) || b[0].width - a[0].width,
  )
  for (const group of ordered) {
    let best: Label | undefined
    let bestScore = -Infinity
    for (const candidate of group) {
      const { x, y, width, area } = candidate
      let space = 450
      for (const prev of out) {
        const dx = Math.abs(x - prev.x) - (prev.width + width) / 2
        const dy = Math.abs(y - prev.y) - 62
        if (dx < 0 && dy < 0) {
          space = -1
          break
        }
        space = Math.min(space, Math.hypot(Math.max(0, dx), Math.max(0, dy)))
      }
      if (space < 0) continue
      const border = radius
        ? radius - Math.hypot(Math.abs(x - 500) + width / 2, Math.abs(y - 500) + 26)
        : 0
      const score =
        space +
        Math.min(75, Math.sqrt(area) * 0.45) +
        Math.min(0, border) * 3 -
        (candidate.displaced ? 500 : 0) -
        (candidate.leader ? 800 : 0)
      if (score > bestScore) {
        best = candidate
        bestScore = score
      }
    }
    if (best) out.push(best)
  }
  return out
}
