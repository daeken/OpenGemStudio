import { generateIndices } from './gear'
import { RAD, TAU, type Vec } from './math'
import { scaleOutline } from './transform'
import type { Design, Lighting, Material, RenderOptions, Side, Tier } from './types'

/** Nominal, isotropic starting values. Colors are illustrative transmission tints. */
function material(
  name: string,
  ri: number,
  sg: number,
  dispersion: number,
  color: string,
  density = 1,
): Material {
  return { name, ri, sg, dispersion, color, clarity: 100, density }
}

export const materials = [
  material('Aquamarine', 1.577, 2.72, 0.014, '#17c6cc', 1.08),
  material('Amethyst', 1.544, 2.65, 0.013, '#ae70f4'),
  material('Blue sapphire', 1.762, 4, 0.018, '#4a78f6'),
  material('Citrine', 1.544, 2.65, 0.013, '#ffb93d'),
  material('Cubic zirconia', 2.16, 5.8, 0.06, '#ffffff'),
  material('Diamond', 2.417, 3.52, 0.044, '#f4fbff'),
  material('Emerald', 1.58, 2.72, 0.014, '#29d297'),
  material('Garnet · pyrope', 1.74, 3.78, 0.022, '#d83958'),
  material('Morganite', 1.585, 2.8, 0.014, '#ffae98'),
  material('Peridot', 1.67, 3.34, 0.02, '#b2e44a'),
  material('Quartz', 1.544, 2.65, 0.013, '#f8fbff'),
  material('Rose quartz', 1.544, 2.65, 0.013, '#ffa7c8'),
  material('Ruby', 1.762, 4, 0.018, '#f1355b'),
  material('Spinel', 1.718, 3.6, 0.02, '#8b88ff'),
  material('Topaz', 1.62, 3.54, 0.014, '#47b7ff'),
  material('Zircon', 1.93, 4.65, 0.039, '#3fdbfa'),
]
export const preset = (name: string) => materials.find((m) => m.name === name) || materials[0]
export const lights: Lighting[] = [
  'Studio',
  'Daylight',
  'Random',
  'Angle rings',
  'Isometric',
  'Cosine',
]
export const defaultRender: RenderOptions = {
  lighting: 'Studio',
  background: '#11161d',
  window: '#ff4984',
  showWindow: false,
  headAngle: 8,
  headColor: '#141a27',
  bounces: 12,
  resolution: 900,
  draft: 200,
}
export function blank(gear = 96, rough: Vec = [1, 1, 1]): Design {
  return {
    title: 'Untitled design',
    author: '',
    notes: '',
    gear,
    rough,
    tiers: [],
    scale: 8,
    material: { ...materials[0] },
    render: { ...defaultRender },
  }
}

function tier(
  label: string,
  side: Side,
  angle: number,
  offset: number,
  symmetry: number,
  base: number,
  note: string,
): Tier {
  return {
    id: label,
    label,
    side,
    angle,
    offset,
    indices: generateIndices(96, { base, symmetry, mirror: 0, round: false }),
    frosted: [],
    hidden: false,
    preform: false,
    note,
  }
}

const sin = (d: number) => Math.sin(d * RAD)
const cos = (d: number) => Math.cos(d * RAD)
const tan = (d: number) => Math.tan(d * RAD)

/** Place the mains at the girdle vertices and the breaks on its straight edges.
 * The two break/kite junctions determine the star and table planes. */
export function brilliant(count = 8): Design {
  const g = 0.018
  const step = 96 / count
  const half = TAU / (2 * count)
  const a = 0.5 * Math.cos(half / 2)
  const b = Math.cos(half)
  const pb = count === 6 ? 44.8 : 43
  const p = 41.5
  const cb = count === 6 ? 42.5 : 39.5
  const c = 34.5
  const s = count === 6 ? 15 : 18
  const meet = (tan(cb) * a - 0.5 * tan(c)) / (tan(cb) * 2 * a - tan(c) * b)
  const starHeight = g + tan(c) * (0.5 - meet * b) + tan(s) * meet
  const tableRadius = (g + 0.5 * tan(c) - starHeight) / (tan(c) - tan(s) * b)
  const table = g + tan(c) * (0.5 - tableRadius)
  return {
    ...blank(),
    title: 'Round Brilliant',
    rough: [1.15, 1.15, 1.15],
    tiers: [
      tier(
        'P1',
        'Pavilion',
        pb,
        a * sin(pb) + g * cos(pb),
        count * 2,
        step / 4,
        'Cut the breaks to a common point.',
      ),
      tier('G1', 'Pavilion', 90, a, count * 2, step / 4, 'Set the girdle at the target width.'),
      tier(
        'P2',
        'Pavilion',
        p,
        0.5 * sin(p) + g * cos(p),
        count,
        0,
        'Cut the mains to alternate girdle corners.',
      ),
      tier(
        'C1',
        'Crown',
        cb,
        a * sin(cb) + g * cos(cb),
        count * 2,
        step / 4,
        'Leave a level girdle, 3.6% of the width.',
      ),
      tier(
        'C2',
        'Crown',
        c,
        0.5 * sin(c) + g * cos(c),
        count,
        0,
        'Meet the girdle corners above the pavilion mains.',
      ),
      tier(
        'C3',
        'Crown',
        s,
        starHeight * cos(s),
        count,
        step / 2,
        'Cut the stars to the break and main junctions.',
      ),
      tier('T', 'Crown', 0, table, 1, 0, 'Polish down to the star tips.'),
    ],
  }
}

function stepCut(): Design {
  const tiers: Tier[] = []
  function add(label: string, side: Side, angle: number, radius: number, z: number, note: string) {
    tiers.push(
      tier(label, side, angle, radius * sin(angle) + z * cos(angle), angle === 0 ? 1 : 8, 0, note),
    )
  }
  add('G1', 'Pavilion', 90, 0.5, 0, 'Establish the octagonal outline.')
  add('P1', 'Pavilion', 54, 0.5, 0.02, 'Set the first step along the girdle.')
  const h = 0.02 + 0.095 * tan(54)
  add('P2', 'Pavilion', 43, 0.405, h, 'Keep the first step even.')
  add('P3', 'Pavilion', 37, 0.25, h + 0.155 * tan(43), 'Close to a common point.')
  add('C1', 'Crown', 47, 0.5, 0.02, 'Leave a girdle of 4% of the width.')
  add('C2', 'Crown', 30, 0.44, 0.02 + 0.06 * tan(47), 'Set the second crown step.')
  add('C3', 'Crown', 17, 0.36, 0.02 + 0.06 * tan(47) + 0.08 * tan(30), 'Cut an even upper step.')
  add(
    'T',
    'Crown',
    0,
    0,
    0.02 + 0.06 * tan(47) + 0.08 * tan(30) + 0.08 * tan(17),
    'Center the table.',
  )
  return {
    ...blank(),
    title: 'Octagon Step',
    tiers,
    rough: [1.2, 1.2, 1.2],
    material: preset('Emerald'),
  }
}

function fan(sides: number, name: string, stone: string): Design {
  const g = 0.016
  const a = 0.5 * Math.cos(Math.PI / sides)
  const base = 48 / sides
  const p = 42
  const c = 33
  const b = 20
  const r = 0.29
  const z = g + (a - r * Math.cos(Math.PI / sides)) * tan(c)
  return {
    ...blank(),
    title: name,
    material: preset(stone),
    rough: [1.15, 1.15, 1.15],
    tiers: [
      tier(
        'P1',
        'Pavilion',
        p,
        a * sin(p) + g * cos(p),
        sides,
        base,
        'Close the pavilion to a point.',
      ),
      tier('G1', 'Pavilion', 90, a, sides, base, 'Match the outline.'),
      tier('C1', 'Crown', c, a * sin(c) + g * cos(c), sides, base, 'Keep a narrow even girdle.'),
      tier(
        'C2',
        'Crown',
        b,
        r * sin(b) + z * cos(b),
        sides,
        0,
        'Place the stars evenly on the ribs.',
      ),
      tier('T', 'Crown', 0, z + 0.055 * tan(b), 1, 0, 'Level the table.'),
    ],
  }
}

export const examples: Design[] = [
  brilliant(),
  { ...brilliant(6), title: 'Hexa Brilliant', material: preset('Amethyst') },
  stepCut(),
  { ...scaleOutline(brilliant(), 1, 1.38), title: 'Oval Brilliant', material: preset('Morganite') },
  fan(4, 'Square Rose', 'Blue sapphire'),
  fan(6, 'Honeycomb', 'Citrine'),
  { ...scaleOutline(stepCut(), 1, 1.42), title: 'Long Octagon', material: preset('Spinel') },
  fan(12, 'Dodecagon', 'Ruby'),
]
