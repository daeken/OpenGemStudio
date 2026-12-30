import {
  direction,
  generateIndices,
  inferPattern,
  normalize,
  parseIndices,
  tierLabel,
  type Pattern,
} from './gear'
import { approx, dot, EPS, type Vec } from './math'
import { contacts, meetAngle, travel } from './meet'
import { build, hasTier } from './mesh'
import { limits } from './project'
import type { Design, Mesh, Side, Tier } from './types'

export interface Cut extends Pattern {
  id: string | null
  side: Side
  angle: number
  depth: number
  manual: boolean
  input: string
  locks: Vec[]
  label: string
  note: string
  preform: boolean
  frost: boolean
  dirty: boolean
}

export function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
}
export function uncut(design: Design, id: string | null) {
  return build({ ...design, tiers: design.tiers.filter((t) => t.id !== id) })!
}

export function cutSetup(design: Design, tier?: Tier, carry?: Cut): Cut {
  const gear = design.gear
  const found = tier ? inferPattern(tier.indices, gear) : null
  const pattern = found || {
    base: tier?.indices[0] ?? carry?.base ?? 0,
    symmetry: carry?.symmetry ?? Math.min(8, gear),
    mirror: carry?.mirror ?? 0,
    round: carry?.round ?? false,
  }
  let depth = 0
  if (tier) {
    const base = uncut(design, tier.id)
    const primary = found ? found.base + found.mirror : tier.indices[0]
    const normals = [primary, ...tier.indices].map((i) => direction(i, gear, tier.angle, tier.side))
    depth = travel(base, normals).depth(tier.offset)
  }
  return {
    ...pattern,
    id: tier?.id ?? null,
    side: tier?.side ?? carry?.side ?? 'Pavilion',
    angle: tier?.angle ?? carry?.angle ?? 42,
    depth,
    dirty: false,
    manual: tier ? !found : !!carry?.manual,
    input: tier ? tier.indices.map((i) => i || gear).join(' ') : (carry?.input ?? ''),
    label: tier?.label ?? '',
    note: tier?.note ?? '',
    locks: [],
    preform: tier?.preform ?? false,
    frost: !!tier && tier.frosted.length === tier.indices.length,
  }
}

export function solve(design: Design, cut: Cut, base: Mesh) {
  const { gear } = design
  const { manual, side, locks } = cut
  const raw = manual ? parseIndices(cut.input, gear) : generateIndices(gear, cut)
  const first = manual ? Number(cut.input.trim().split(/[\s,\-–/]+/)[0]) : cut.base + cut.mirror
  const primary = normalize(
    Number.isFinite(first) ? (cut.round && !manual ? Math.round(first) : first) : 0,
    gear,
  )
  const lockedAngle =
    locks.length === 2 ? meetAngle(locks[0], locks[1], primary, gear, side, cut.angle) : cut.angle
  const angle = lockedAngle ?? cut.angle
  const indices = angle === 0 ? [0] : raw
  const n = direction(primary, gear, angle, side)
  const normals = [
    n,
    ...indices.filter((i) => !approx(i, primary)).map((i) => direction(i, gear, angle, side)),
  ]
  const path = travel(base, normals)
  const offset = locks.length ? dot(locks[0], n) : path.offset(cut.depth)
  const depth = path.depth(offset)
  const jumps = contacts(base, normals)
  const at = jumps.find((c) => approx(c.offset, offset))
  const next = jumps.find((c) => c.offset < offset - EPS && path.depth(c.offset) < 100 - EPS)
  const old = design.tiers.find((t) => t.id === cut.id)
  const frostSubset =
    old && old.frosted.length < old.indices.length
      ? old.frosted.filter((x) => indices.some((i) => approx(i, x)))
      : []
  const tier: Tier = {
    id: cut.id ?? '$new',
    label: cut.label.trim() || tierLabel(design.tiers, side, angle),
    side,
    angle,
    offset,
    indices,
    hidden: false,
    preform: cut.preform,
    note: cut.note,
    frosted: cut.frost ? indices : frostSubset,
  }
  const tiers = old ? design.tiers.map((t) => (t === old ? tier : t)) : [...design.tiers, tier]
  let error = ''
  if (lockedAngle === null) error = 'Those meets require the other side or a different index.'
  else if (!indices.length) error = 'Enter valid indices between 0 and ' + gear + '.'
  else if (locks.some((p) => normals.some((n) => dot(n, p) > offset + EPS)))
    error = 'A second facet would cut through the meet. Change the index or symmetry.'
  else if (
    tiers.length > limits.tiers ||
    tiers.reduce((n, t) => n + t.indices.length, 0) > limits.planes
  )
    error = 'The project has reached the facet or tier limit.'
  const candidate = { ...design, tiers }
  const mesh = error ? null : build(candidate)
  if (!error && !mesh) error = 'This cut removes the entire stone. Reduce the depth.'
  if (!error && !hasTier(mesh, tier.id) && !tier.preform)
    error = 'The plane does not cut the stone. Increase depth or jump to a meet.'
  const count = mesh?.faces.filter((f) => f.tier === tier.id).length ?? 0
  return {
    candidate,
    mesh,
    angle,
    indices,
    primary,
    normal: n,
    offset,
    path,
    depth,
    at,
    next,
    jumps,
    tier,
    error,
    count,
  }
}

export type Solution = ReturnType<typeof solve>

export function commitCut(solution: Solution) {
  if (solution.error) throw new Error(solution.error)
  const { candidate, tier } = solution
  const id = tier.id === '$new' ? newId() : tier.id
  return {
    design: { ...candidate, tiers: candidate.tiers.map((t) => (t === tier ? { ...tier, id } : t)) },
    id,
  }
}
