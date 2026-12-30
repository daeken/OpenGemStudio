import { blank } from '../core/designs'
import { direction, normalize, tierLabel, uniqueIndices } from '../core/gear'
import { add, centroid, cross, dot, length, mul, RAD, sub, TAU, unit, type Vec } from '../core/math'
import { bounds, build, ROUGH } from '../core/mesh'
import { limits, parseDesign } from '../core/project'
import type { Tier } from '../core/types'
import type { Opened } from './read'
import { surfaceData, type SurfaceFormat } from './surface'

// All fitting distances are relative to the longest axis-aligned model span.
// The desktop OBJ and DXF examples round vertices to six decimal places.
const fitTolerance = 3e-6
const planeTolerance = 1e-5
const invalid = (reason: string): never => {
  throw Error('Cannot reconstruct this mesh. ' + reason)
}
type Patch = { points: Vec[]; area: Vec; normal: Vec; offset: number; neighbors: number[] }
type Panel = { points: Vec[]; normal: Vec; offset: number }

function shell(input: Vec[][]) {
  const byCoord = new Map<string, number>()
  const vertices: Vec[] = []
  const faces = input.map((polygon) => {
    const ids: number[] = []
    for (const p of polygon) {
      if (p.some((x) => !Number.isFinite(x) || Math.abs(x) >= 1e12))
        invalid('A coordinate is invalid.')
      const key = p.join(',')
      let id = byCoord.get(key)
      if (id === undefined) {
        id = vertices.length
        vertices.push(p)
        byCoord.set(key, id)
      }
      if (ids[ids.length - 1] !== id) ids.push(id)
    }
    if (ids[0] === ids[ids.length - 1]) ids.pop()
    if (ids.length < 3 || new Set(ids).size !== ids.length)
      invalid('A polygon has repeated or missing corners.')
    return ids
  })
  if (vertices.length > 16000) invalid('Simplify the surface to fewer than 16,000 vertices.')
  const { size } = bounds(vertices)
  const span = Math.max(...size)
  if (!(span > 0) || Math.min(...size) / span <= 1e-7)
    invalid('The surface is flat or too thin to measure.')
  const center = centroid(vertices)
  const points = vertices.map((p) => mul(sub(p, center), 1 / span))
  const edges = new Map<number, number>()
  const patches: Patch[] = []
  let volume = 0
  for (const [k, indices] of faces.entries()) {
    const loop = indices.map((i) => points[i])
    // Use a fan at a loop vertex for stability, then orient using an interior
    // point. Winding and normal attributes of imported triangles may disagree.
    let area: Vec = [0, 0, 0]
    const a = loop[0]
    for (let i = 2; i < loop.length; i++)
      area = add(area, cross(sub(loop[i - 1], a), sub(loop[i], a)))
    if (length(area) < 1e-15) invalid('The model contains a zero-area face.')
    if (dot(area, a) < 0) area = mul(area, -1)
    const normal = unit(area),
      offset = dot(normal, centroid(loop))
    if (loop.some((p) => Math.abs(dot(normal, p) - offset) > fitTolerance))
      invalid('A polygon is not planar.')
    volume += (length(area) * offset) / 6
    const neighbors: number[] = []
    for (let i = 0; i < indices.length; i++) {
      const p = indices[i],
        q = indices[(i + 1) % indices.length]
      const key = Math.min(p, q) * vertices.length + Math.max(p, q)
      const old = edges.get(key)
      if (old === undefined) edges.set(key, k)
      else {
        if (old < 0) invalid('An edge belongs to more than two faces.')
        patches[old].neighbors.push(k)
        neighbors.push(old)
        edges.set(key, -1)
      }
    }
    patches.push({ normal, offset, points: loop, area, neighbors })
  }
  for (const entry of edges.values())
    if (entry >= 0) invalid('The mesh is open. Every edge must belong to two faces.')
  const visited = new Set([0])
  for (const index of visited) for (const other of patches[index].neighbors) visited.add(other)
  if (visited.size !== patches.length || points.length - edges.size + patches.length !== 2)
    invalid('Select one connected solid without holes.')
  return { patches, center, span, points, volume }
}

// Merge only neighboring faces that agree with a common support plane.
// Comparing to a fixed seed limits drift across a sequence of shallow angles.
function fit(patches: Patch[], points: Vec[]) {
  const claimed = new Set<number>()
  const panels: Panel[] = []
  for (const [id, seed] of [...patches.entries()].sort(
    (a, b) => length(b[1].area) - length(a[1].area),
  )) {
    if (claimed.has(id)) continue
    if (panels.length >= limits.planes) invalid('The model needs more than 1,536 facet planes.')
    const group = new Set([id]),
      vertices = new Set<Vec>()
    let area: Vec = [0, 0, 0]
    for (const index of group) {
      claimed.add(index)
      const p = patches[index]
      area = add(area, p.area)
      for (const point of p.points) vertices.add(point)
      for (const n of p.neighbors) {
        if (claimed.has(n) || group.has(n)) continue
        const candidate = patches[n]
        if (dot(seed.normal, candidate.normal) < Math.cos(0.01 * RAD)) continue
        if (
          candidate.points.every((q) => Math.abs(dot(q, seed.normal) - seed.offset) <= fitTolerance)
        )
          group.add(n)
      }
    }
    const polygon = Array.from(vertices)
    const normal = unit(area),
      offset = dot(normal, centroid(polygon))
    if (polygon.some((p) => Math.abs(dot(normal, p) - offset) > fitTolerance))
      invalid('A group of facets is not flat enough.')
    if (points.some((p) => dot(normal, p) - offset > planeTolerance))
      invalid(
        'This surface is concave or inconsistent. Use a closed, convex stone with flat facets.',
      )
    panels.push({ points: polygon, normal, offset })
  }
  return panels
}

type Setting = { panel: Panel; angle: number; offset: number; pavilion: boolean; index: number }
function setting(panel: Panel, shift: Vec, gear: number, refine: boolean): Setting {
  const [x, y, z] = panel.normal
  const r = Math.hypot(x, y)
  const threshold = refine ? fitTolerance : 1e-9
  const angle = r < threshold ? 0 : Math.abs(z) < threshold ? 90 : Math.atan2(r, Math.abs(z)) / RAD
  const pavilion = angle === 90 || z < 0
  let index = !angle ? 0 : normalize((Math.atan2(x, -y) * gear) / TAU, gear)
  // Half-tooth angles are common in symmetric cuts. Only absorb sub-grid
  // noise if the complete model still passes the geometric test below.
  const nearest = normalize(Math.round(2 * index) / 2, gear)
  if (
    refine &&
    (Math.min(Math.abs(nearest - index), gear - Math.abs(nearest - index)) * TAU) / gear < 1e-5
  )
    index = nearest
  return { angle, pavilion, index, offset: panel.offset + dot(panel.normal, shift), panel }
}

function schedule(panels: Panel[], shift: Vec, gear: number, refine: boolean) {
  const cuts = panels.map((p) => setting(p, shift, gear, refine))
  cuts.sort(
    (a, b) => Number(b.pavilion) - Number(a.pavilion) || b.angle - a.angle || a.offset - b.offset,
  )
  const groups: Setting[][] = []
  for (const cut of cuts) {
    const group = groups.find(
      ([base]) =>
        base.pavilion === cut.pavilion &&
        Math.abs(base.offset - cut.offset) < (refine ? 3e-6 : 1e-9) &&
        Math.abs(base.angle - cut.angle) < (refine ? 0.001 : 1e-7) &&
        (base.angle === 0) === (cut.angle === 0) &&
        (base.angle === 90) === (cut.angle === 90),
    )
    if (group) group.push(cut)
    else groups.push([cut])
  }
  if (groups.length > limits.tiers) invalid('Fitting the surface would need more than 512 tiers.')
  const tiers: Tier[] = []
  let residual = 0
  for (const group of groups) {
    const side = group[0].pavilion ? 'Pavilion' : 'Crown'
    const angle = group.reduce((n, s) => n + s.angle, 0) / group.length
    const offset = group.reduce((n, s) => n + s.offset, 0) / group.length
    const indices = uniqueIndices(
      group.map((c) => c.index),
      gear,
    )
    for (const cut of group) {
      const normal = direction(cut.index, gear, angle, side)
      for (const p of cut.panel.points)
        residual = Math.max(residual, Math.abs(dot(normal, add(p, shift)) - offset))
    }
    tiers.push({
      id: 'facet-' + (tiers.length + 1),
      side,
      angle,
      offset,
      indices,
      label: tierLabel(tiers, side, angle),
      hidden: false,
      preform: false,
      frosted: [],
      note: '',
    })
  }
  return { tiers, residual }
}

// Recover a usable plane schedule from a closed convex boundary. This cannot
// say which gear, cutting order, material or absolute units the designer used.
export function reconstruct(kind: SurfaceFormat, bytes: Uint8Array, name: string): Opened {
  const source = surfaceData(kind, bytes)
  const { patches, center, span, points, volume } = shell(source.polygons)
  const panels = fit(patches, points)
  // Keep an interior cutting origin when supplied. An arbitrary translation
  // in the CAD file must not push all of the planes far outside the stock.
  const translation = mul(center, 1 / span)
  const keep = panels.every((f) => f.offset + dot(f.normal, translation) > 1e-5)
  const shift: Vec = keep ? translation : [0, 0, 0]
  const base = bounds(points.map((p) => add(p, shift)))
  const rough = base.max.map((x, i) =>
    Math.max(0.001, 2.1 * Math.max(Math.abs(base.min[i]), Math.abs(x))),
  ) as Vec
  const d = blank(96, rough)
  d.scale = span * (source.millimeters ?? 1)
  if (d.scale < 1e-5 || d.scale > 1e6)
    invalid('Check the units. The model is too large or too small.')
  d.title =
    name
      .replace(/\.[^.]+$/, '')
      .trim()
      .slice(0, 120) || 'Recovered stone'
  d.notes =
    'Recovered from a ' +
    kind.toUpperCase() +
    ' surface. Verify the scale, material, gear and cutting sequence before use.'
  d.material = {
    name: 'Preview · assumed RI',
    ri: 1.54,
    sg: 2.65,
    color: '#ffffff',
    clarity: 100,
    density: 1,
    dispersion: 0,
  }
  for (const refine of [true, false]) {
    const { tiers, residual } = schedule(panels, shift, d.gear, refine)
    if (residual > planeTolerance) continue
    d.tiers = tiers
    const model = build(d)
    if (!model || model.faces.length !== panels.length || model.faces.some((f) => f.tier === ROUGH))
      continue
    if (Math.abs(model.volume / volume - 1) > 2e-4) continue

    // Check both directions. Never silently fill a hollow or drop a bevel.
    let error = residual
    for (const face of model.faces) {
      const offset = face.offset - dot(face.normal, shift)
      for (const p of points) error = Math.max(error, dot(face.normal, p) - offset)
    }
    for (const panel of panels) {
      const offset = panel.offset + dot(panel.normal, shift)
      for (const v of model.vertices) error = Math.max(error, dot(panel.normal, v) - offset)
    }
    if (error > planeTolerance) continue
    const warnings = [
      'Reconstructed ' +
        panels.length +
        ' flat facets from ' +
        patches.length +
        ' polygons. The tier groups and cutting order are inferred. Check meets and any fractional teeth.',
      (source.millimeters === undefined
        ? 'No units specified. Coordinates were treated as millimeters.'
        : 'Unit conversion applied. One file unit is ' + source.millimeters + ' mm.') +
        ' Set the intended dimensions in Size and yield.',
      'The model uses +Z for the crown and a provisional 96-tooth gear. No material was supplied. Verify RI 1.54 and specific gravity 2.65 before using this cut.',
      'Largest surface discrepancy on import was ' +
        (error * 1e6).toPrecision(3) +
        ' parts per million of the longest span, measured perpendicular to the facets.',
    ]
    if (!keep)
      warnings.push(
        'The source origin was outside or on the surface. The vertex mean became the cutting origin.',
      )
    d.exchange = { gear: d.gear, surface: kind, reference: 0, mirror: false, symmetry: 1, warnings }
    return { design: parseDesign(d), warnings }
  }
  return invalid(
    'The inferred facets could not reproduce the source surface. Try a higher-precision, closed convex model or the original design file.',
  )
}
