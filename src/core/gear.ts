import { approx, clean, EPS, mod, RAD, TAU, type Vec } from './math'
import type { Design, Plane, Side, Tier } from './types'

export const gears = [32, 48, 56, 64, 72, 80, 84, 88, 90, 96, 100, 108, 120, 128, 144, 160, 192]
export const normalize = (index: number, gear: number) => {
  const n = mod(index, gear)
  return approx(n, 0) || approx(n, gear) ? 0 : n
}
export const indexLabel = (index: number, gear: number) => {
  const value = clean(normalize(index, gear), 4)
  return String(value || gear).padStart(2, '0')
}
// The model stores one face-up azimuth. GCS numbers from the other
// direction at and below the girdle. Negation is its own inverse.
export const indexSign = (t: Pick<Tier, 'side' | 'angle'>, gcs = false) =>
  gcs && (t.side === 'Pavilion' || t.angle === 90) ? -1 : 1
export const indicated = (
  t: Pick<Tier, 'side' | 'angle'>,
  gear: number,
  positions: number[],
  gcs = false,
) =>
  indexSign(t, gcs) < 0
    ? uniqueIndices(
        positions.map((n) => -n),
        gear,
      )
    : positions
export const uniqueIndices = (values: number[], gear: number) =>
  values
    .map((i) => normalize(i, gear))
    .sort((a, b) => a - b)
    .filter((i, k, all) => k === 0 || !approx(all[k - 1], i))

// Index lists shown in an editor must round-trip fractional teeth accurately.
// Put the active cutting plane first, even when the list wraps around zero.
export function indexInput(indices: number[], gear: number, primary = indices[0]) {
  const first = indices.findIndex((i) => approx(i, primary))
  const ordered = first > 0 ? [...indices.slice(first), ...indices.slice(0, first)] : indices
  return ordered.map((i) => (i || gear).toFixed(12).replace(/\.?0+$/, '')).join(' ')
}

export interface Pattern {
  base: number
  symmetry: number
  mirror: number
  round: boolean
}

export function generateIndices(gear: number, { base, symmetry, mirror, round }: Pattern) {
  const indices: number[] = []
  for (let i = 0; i < symmetry; i++) {
    const center = base + (gear * i) / symmetry
    for (const x of mirror ? [center - mirror, center + mirror] : [center]) {
      indices.push(round ? Math.round(x) : x)
    }
  }
  return uniqueIndices(indices, gear)
}

export function parseIndices(input: string, gear: number): number[] {
  if (
    input.length > 24000 ||
    !/^\s*\d+(?:\.\d+)?(?:(?:\s*[,\-–/]\s*|\s+)\d+(?:\.\d+)?)*\s*$/.test(input)
  )
    return []
  const values = input
    .trim()
    .split(/[\s,\-–/]+/)
    .map(Number)
  if (values.length > 512 || values.some((v) => v < 0 || v > gear)) return []
  return uniqueIndices(values, gear)
}

export function inferPattern(indices: number[], gear: number): Pattern | null {
  if (!indices.length) return null
  const symmetry = indices.length
  const test = (p: Pattern) => {
    const result = generateIndices(gear, p)
    return result.length === indices.length && result.every((v, i) => approx(v, indices[i]))
  }
  const simple = { base: indices[0], symmetry, mirror: 0, round: false }
  if (symmetry <= gear && test(simple)) return simple
  if (symmetry % 2 === 0) {
    const spacing = (gear * 2) / symmetry
    const gap = indices[1] - indices[0]
    const mirror = Math.min(gap, spacing - gap) / 2
    const base = normalize(indices[0] + (gap <= spacing / 2 ? mirror : -mirror), gear)
    const pair = { base, symmetry: symmetry / 2, mirror, round: false }
    if (mirror > EPS && test(pair)) return pair
  }
  const rounded = { ...simple, round: true }
  return symmetry <= gear && test(rounded) ? rounded : null
}

export function direction(index: number, gear: number, angle: number, side: Side): Vec {
  const azimuth = (TAU * index) / gear
  const s = Math.sin(angle * RAD)
  // Viewed face up, the zero tooth is at six o’clock. Turning the stone
  // over about X puts zero at the top and the pavilion indices clockwise.
  return [
    s * Math.sin(azimuth),
    -s * Math.cos(azimuth),
    (side === 'Crown' ? 1 : -1) * Math.cos(angle * RAD),
  ]
}

export function planes(tier: Tier, gear: number): Plane[] {
  if (tier.hidden) return []
  return (tier.angle === 0 ? [0] : tier.indices).map((index) => ({
    normal: direction(index, gear, tier.angle, tier.side),
    offset: tier.offset,
    index,
    tier: tier.id,
    frosted: tier.frosted.some((i) => approx(i, index)),
  }))
}

export function mapIndices(tier: Tier, gear: number, fn: (i: number) => number): Tier {
  if (tier.angle === 0) return tier
  return {
    ...tier,
    indices: uniqueIndices(tier.indices.map(fn), gear),
    frosted: uniqueIndices(tier.frosted.map(fn), gear),
    ...(tier.named && {
      named: tier.named.map(([i, name]): [number, string] => [normalize(fn(i), gear), name]),
    }),
  }
}
export function remap(design: Design, gear: number, round = false): Design {
  const fn = (x: number) =>
    round ? Math.round((x * gear) / design.gear) : (x * gear) / design.gear
  return { ...design, gear, tiers: design.tiers.map((t) => mapIndices(t, gear, fn)) }
}
export function fractionalCount(design: Design, gear: number) {
  return design.tiers
    .flatMap((t) => t.indices)
    .filter((x) => !approx((x * gear) / design.gear, Math.round((x * gear) / design.gear))).length
}
export function tierLabel(tiers: Tier[], side: Side, angle: number) {
  const prefix = angle === 0 ? (side === 'Crown' ? 'T' : 'Cu') : angle === 90 ? 'G' : side[0]
  if (angle === 0 && !tiers.some((t) => t.label === prefix)) return prefix
  let n = 1
  while (tiers.some((t) => t.label === prefix + n)) n++
  return prefix + n
}
