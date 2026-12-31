import { examples, materials } from '../core/designs'
import type { Design } from '../core/types'
import { clamp } from '../core/math'

/** The project stores the construction recipe, never a tessellation. Lengths are mm. */
export const lines = {
  Ring: ['Solitaire', 'Cathedral', 'Split shank', 'Three stone', 'Pavé', 'Eternity'],
  Pendant: ['Bail', 'Slide', 'Drop', 'Chandelier'],
  Earrings: ['Stud', 'French hook', 'Hoop', 'Chandelier'],
  Bracelet: ['Stations', 'Tennis', 'Charms'],
  Anklet: ['Charms', 'Stations', 'Tennis'],
  Bangle: ['Full', 'Cuff', 'Split'],
  Necklace: ['Rivière', 'Stations', 'Lariat', 'Festoon'],
} as const
export type Kind = keyof typeof lines
export type Style = (typeof lines)[Kind][number]
export const kinds = Object.keys(lines) as Kind[]
export const alloys = {
  'Yellow gold': { label: '18k yellow gold', color: '#efbf72', sg: 15.5 },
  'Rose gold': { label: '18k rose gold', color: '#f2ad90', sg: 15.3 },
  'White gold': { label: '18k white gold', color: '#e0dace', sg: 15.9 },
  Platinum: { label: 'Platinum 950', color: '#c2c8cf', sg: 20 },
  Silver: { label: 'Sterling silver', color: '#f1f0ea', sg: 10.3 },
  'Black silver': { label: 'Oxidized silver', color: '#555158', sg: 10.3 },
}
export type Alloy = keyof typeof alloys
export const metals = Object.keys(alloys) as Alloy[]
export const choices = {
  metal: metals,
  head: ['Match', ...metals],
  finish: ['Polished', 'Satin', 'Hammered'],
  bridge: ['Pierced', 'Solid', 'Open'],
  shape: ['Court', 'Flat', 'Knife edge', 'Round'],
  mount: ['Prong', 'Bezel', 'Half bezel', 'Halo'],
  links: ['Cable', 'Curb', 'Rope'],
  clasp: ['Barrel', 'Toggle', 'None'],
} as const
export const ranges = {
  diameter: [10, 32, 0.1],
  width: [0.6, 15, 0.1],
  thickness: [0.6, 6, 0.1],
  taper: [40, 180, 5],
  split: [0.6, 15, 0.1],
  innerX: [35, 110, 0.5],
  innerY: [30, 100, 0.5],
  gap: [8, 55, 0.5],
  length: [90, 1200, 5],
  aspect: [40, 145, 1],
  link: [2, 15, 0.1],
  wire: [0.3, 2.5, 0.05],
  bail: [2, 16, 0.1],
  drop: [0, 90, 0.5],
  hoop: [8, 60, 0.5],
  post: [4, 18, 0.5],
  separation: [4, 80, 0.5],
  prongs: [3, 10, 1],
  angle: [-180, 180, 1],
  gauge: [0.2, 2.5, 0.05],
  clearance: [0, 1, 0.01],
  rise: [0, 6, 0.1],
  pairs: [0, 40, 1],
  spacing: [0, 90, 0.1],
  graduate: [15, 100, 1],
  swags: [1, 4, 1],
  depth: [2, 60, 0.5],
  size: [0, 60, 0.1],
  rotation: [-180, 180, 1],
  accentSize: [0.5, 30, 0.1],
  haloSize: [0.6, 4, 0.1],
  density: [1, 25, 0.1],
  offset: [-50, 50, 0.1],
} as const
export type Dimension = keyof typeof ranges
export const bounded = (key: Dimension, value: number) =>
  clamp(value, ranges[key][0], ranges[key][1])
export const catalog = examples.map((e) => e.title)
export const colors = materials.map((m) => m.name)
export const sourceCut = 'Current cut'
export const sourceColor = 'As cut'
export interface Stone {
  cut: string
  material: string
  /** Zero follows the source stone's physical width. */
  size: number
  rotation: number
}
export type Override = Partial<Stone> & { offset?: number; mount?: Piece['mount'] }
export type Piece = {
  [K in keyof typeof choices]: (typeof choices)[K][number]
} & Record<
  Exclude<Dimension, 'size' | 'rotation' | 'offset' | 'accentSize' | 'haloSize'>,
  number
> & {
    name: string
    kind: Kind
    style: Style
    main: Stone
    accent: Stone
    halo: Stone
    chain: boolean
    backs: boolean
    mirror: boolean
    /** Keys are signed positions on a layout. Zero is the principal stone. */
    edits: Record<string, Override>
    notes: string
  }
export interface Book {
  version: 1
  name?: string
  pieces: Piece[]
  active: number
  /** Snapshot cuts have no nested pieces, exchange documents or lighting maps. */
  cuts: Design[]
}
export const capacity = { pieces: 24, cuts: 16 }
export const snapshotId = (i: number) => '@' + i
export function snapshot(d: Design): Design {
  const copy = { ...d, render: { ...d.render } }
  delete copy.jewelry
  delete copy.exchange
  delete copy.render.panorama
  if (copy.render.lighting === 'Panorama') copy.render.lighting = 'Studio'
  return copy
}

/** Project parsing can change key order. Preserve array order, including
 * the cutting sequence, but compare object fields independent of order. */
export function snapshotKey(d: Design) {
  return JSON.stringify(d, (_, v: unknown) => {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return v
    return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
  })
}
export function piece(kind: Kind, style: Style = lines[kind][0]): Piece {
  const ring = kind === 'Ring',
    bangle = kind === 'Bangle',
    ear = kind === 'Earrings',
    neck = kind === 'Necklace'
  const metal = ear ? 'Rose gold' : neck ? 'White gold' : 'Yellow gold'
  const main = { cut: sourceCut, material: sourceColor, size: 0, rotation: 0 }
  const accent = {
    cut: catalog[0],
    material: 'Diamond',
    size: ring ? 2.2 : neck ? 4 : 3.2,
    rotation: 0,
  }
  return {
    kind,
    style,
    name: kind,
    metal,
    head: 'Match',
    density: alloys[metal].sg,
    finish: 'Polished',
    diameter: 17.3,
    width: bangle ? 4 : 2.25,
    thickness: bangle ? 2.1 : 1.7,
    shape: 'Court',
    bridge: 'Pierced',
    taper: 82,
    split: bangle ? 6 : 3.4,
    innerX: 62,
    innerY: 52,
    gap: 27,
    length: kind === 'Bracelet' ? 180 : kind === 'Anklet' ? 245 : 450,
    aspect: neck ? 84 : 116,
    link: neck ? 4.4 : 4,
    wire: ear ? 0.8 : 0.65,
    chain: false,
    links: 'Cable',
    clasp: 'Barrel',
    bail: 4.5,
    post: 10,
    backs: true,
    drop: ear ? 6 : 13,
    hoop: 22,
    separation: 15,
    mount: ring ? 'Prong' : kind === 'Pendant' ? 'Halo' : 'Bezel',
    prongs: 4,
    angle: 45,
    gauge: ring ? 0.9 : 0.65,
    clearance: 0.08,
    rise: ring ? 0.5 : 0.2,
    pairs: neck ? 6 : bangle ? 2 : kind === 'Anklet' ? 3 : 2,
    spacing: 0,
    graduate: neck ? 36 : 70,
    depth: 12,
    swags: 2,
    main,
    accent,
    halo: { ...accent, size: 1.4 },
    mirror: true,
    edits: {},
    notes: '',
  }
}
export function initialBook(): Book {
  return { version: 1, pieces: [piece('Ring')], active: 0, cuts: [] }
}

/** Keep sizing and materials when trying another construction. Positions that no
 * longer apply are kept in the recipe in case the user switches back. */
export function restyle(p: Piece, style: Style): Piece {
  const next = { ...p, style, accent: { ...p.accent } }
  if (style === 'Pavé') {
    next.pairs = 6
    next.accent.size = 1.76
  }
  if (style === 'Three stone') next.accent.size = 3.7
  if (style === 'Tennis') {
    next.pairs = Math.min(36, Math.max(1, Math.floor((p.length - 10) / 11.8)))
    next.accent.size = 3.5
  }
  if (style === 'Charms') Object.assign(next, { pairs: 3, drop: 7 })
  if (style === 'Stations' && p.style === 'Tennis') next.pairs = 3
  if (style === 'Eternity') {
    next.pairs = 9
    next.accent.size = 2.32
  }
  if (style === 'Chandelier') Object.assign(next, { pairs: 2, drop: 9, depth: 7 })
  if (style === 'Festoon' || style === 'Lariat')
    Object.assign(next, { pairs: 3, drop: 18, spacing: style === 'Festoon' ? 21 : 15 })
  if (style === 'Rivière') Object.assign(next, { pairs: 6, spacing: 0 })
  return next
}
