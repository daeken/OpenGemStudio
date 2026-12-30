import type { Design, Mesh, Tier } from './types'
import { indexLabel, indicated } from './gear'
import { ROUGH } from './mesh'
import { diagramCodes } from './annotations'
export type SheetStyle = 'Illustrated' | 'Compact' | 'Classic'
export type PaperSize = 'A4' | 'Letter'
const empty = (
  indices: number[],
  name: string,
  angle: number,
  offset: number,
  side: Tier['side'],
): Tier => ({
  id: '$block-' + name,
  label: name,
  indices,
  angle,
  offset,
  side,
  note: 'Starting block',
  preform: false,
  hidden: false,
  frosted: [],
})

/** Describe still-exposed stock as explicit faces in formats that have no stock primitive. */
export function stockTiers(design: Design, mesh: Mesh, whole = false) {
  const [x, y, z] = design.rough.map((d) => d / 2),
    q = design.gear / 4
  const shown = (index: number) =>
    whole || mesh.faces.some((f) => f.tier === ROUGH && f.index === index)
  const tiers: Tier[] = []
  const wall = (start: number, a: number, b: number, name: string, offset: number) => {
    const indices = [...(shown(start) ? [a] : []), ...(shown(start + 1) ? [b] : [])].sort(
      (i, j) => i - j,
    )
    if (indices.length) tiers.push(empty(indices, name, 90, offset, 'Pavilion'))
  }
  wall(0, 3 * q, q, 'X', x)
  wall(2, 0, 2 * q, 'Y', y)
  if (shown(4)) tiers.push(empty([0], 'Base', 0, z, 'Pavilion'))
  if (shown(5)) tiers.push(empty([0], 'Top', 0, z, 'Crown'))
  return tiers
}

export function windingNote(gear: number, gcs = false) {
  return (
    (gcs
      ? 'GCS numbering. Pavilion and girdle indices increase counterclockwise from ' +
        gear +
        ' at the top of the pavilion view.'
      : 'Viewed from the pavilion, ' + gear + ' is at the top and indices increase clockwise.') +
    ' Verify the winding on your machine.'
  )
}

export function indexList(tier: Tier, gear: number, gcs = false) {
  return tier.angle === 0
    ? tier.side === 'Crown'
      ? 'Table'
      : 'Culet'
    : indicated(tier, gear, tier.indices, gcs)
        .map((n) => indexLabel(n, gear))
        .join(' ')
}

export function additional(t: Tier, gear: number, gcs = false) {
  const options = []
  if (t.preform) options.push('Preform')
  if (t.frosted.length === t.indices.length) options.push('Frost all')
  else if (t.frosted.length)
    options.push(
      'Frost ' +
        indicated(t, gear, t.frosted, gcs)
          .map((i) => indexLabel(i, gear))
          .join(', '),
    )
  return options.join(' · ')
}

export function cuttingList(d: Design, m: Mesh, block: boolean) {
  const visible = new Set(m.faces.map((f) => f.tier))
  const original = block ? stockTiers(d, m, true) : []
  const final = d.tiers.filter((t) => !t.hidden && (t.preform || visible.has(t.id)))
  const hidden = d.tiers.filter((t) => t.hidden)
  const removed = d.tiers.filter((t) => !t.hidden && !t.preform && !visible.has(t.id))
  const tiers = [...original, ...final]
  const labels = diagramCodes(tiers)
  return { tiers, labels, visible, hidden, removed, original }
}
