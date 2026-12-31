import { bounds } from '../core/mesh'
import { type Vec, add, mul, sub, clean } from '../core/math'
import type { Design } from '../core/types'
import { makeJewel, type Jewel } from './cut'
import { axis, vertices, type Form, type Axis, type Box } from './geometry'
import { alloys, type Book, type Piece, type Stone } from './model'

export interface Surface {
  name: string
  color: string
  finish: Piece['finish'] | 'Gem'
  density: number
  ri: number
  dispersion: number
  clarity: number
}
export interface Part {
  name: string
  form: number
  surface: number
  frame: Axis
  /** Union each rigid piece independently. Never weld a pair of links. */
  group: string
  station: number | null
  gem: boolean
  box: Box
}
export interface Setting {
  id: number
  title: string
  mount: Piece['mount']
  stone: Stone
  origin: Vec
  radius: number
  part: number
}
export interface Inventory {
  name: string
  author: string
  material: string
  size: Vec
  ct: number
  count: number
  mount: string
}
export interface Assembly {
  forms: Form[]
  parts: Part[]
  surfaces: Surface[]
  stations: Setting[]
  gems: Inventory[]
  checks: string[]
  box: Box
  metal: number
  carats: number
  quantity: number
  details: [string, string][]
}

function bound(g: Form, f: Axis): Box {
  // Exact extrema even for rotated, hollow or asymmetric objects.
  const a = g.positions
  const lo: Vec = [Infinity, Infinity, Infinity],
    hi: Vec = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < a.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const p = f.o[k] + a[i] * f.x[k] + a[i + 1] * f.y[k] + a[i + 2] * f.z[k]
      if (p < lo[k]) lo[k] = p
      if (p > hi[k]) hi[k] = p
    }
  }
  return { min: lo, max: hi, size: sub(hi, lo), center: mul(add(hi, lo), 0.5) }
}
export function worldVertices(scene: Pick<Assembly, 'forms'>, part: Part) {
  return vertices(scene.forms[part.form], part.frame)
}
export function totalBox(parts: Part[]) {
  return bounds(parts.flatMap((o) => [o.box.min, o.box.max]))
}
export const millimeters = (mm: number) => clean(mm, 2) + ' mm'
export const dimensions = (size: Vec) => size.map((x) => clean(x, 2)).join(' × ') + ' mm'
export const overlaps = (a: Box, b: Box, gap = 0) =>
  a.max.every((p, i) => p + gap > b.min[i] && a.min[i] < b.max[i] + gap)
export class Builder {
  forms: Form[] = []
  parts: Part[] = []
  surfaces: Surface[] = []
  stations: Setting[] = []
  inventory = new Map<string, Inventory>()
  cache = new Map<string, Form>()
  jewels = new Map<string, Jewel>()
  warnings = new Set<string>()
  details: [string, string][] = []
  metal = 0
  carats = 0
  quantity = 0
  p: Piece
  constructor(
    public design: Design,
    public book: Book,
  ) {
    this.p = book.pieces[book.active]
    const { metal, head, density, finish } = this.p
    for (const [key, sg] of [
      [metal, density],
      [head === 'Match' ? metal : head, head === 'Match' ? density : alloys[head].sg],
    ] as const) {
      const { label, color } = alloys[key]
      this.surfaces.push({
        name: label,
        finish,
        color,
        ri: 0,
        dispersion: 0,
        density: sg,
        clarity: 0,
      })
    }
  }
  info(key: string, detail: string) {
    this.details.push([key, detail])
  }
  warn(text: string) {
    this.warnings.add(text)
  }
  cached(key: string, make: () => Form) {
    const value = this.cache.get(key) ?? make()
    this.cache.set(key, value)
    return value
  }
  cut(stone: Stone) {
    const key = JSON.stringify([stone.cut, stone.material, stone.size])
    const j = this.jewels.get(key) ?? makeJewel(this.design, this.book.cuts, stone)
    this.jewels.set(key, j)
    if (j.rough) this.warn('A cut still has exposed rough. Check its outline and seat.')
    if (j.adjusted)
      this.warn('A source width outside the design range is shown at the nearest allowed size.')
    return j
  }
  add(
    name: string,
    g: Form,
    frame = axis(),
    group = 'Body',
    station: number | null = null,
    surface = 0,
  ) {
    if (this.parts.length > 6000)
      throw Error('Too many parts to display at once. Try larger links or fewer stations.')
    let i = this.forms.indexOf(g)
    if (i < 0) i = this.forms.push(g) - 1
    const gem = surface > 1
    const part: Part = { name, form: i, surface, frame, group, station, gem, box: bound(g, frame) }
    if (!gem) this.metal += (g.volume * this.surfaces[surface].density) / 1000
    return this.parts.push(part) - 1
  }
  stone(j: Jewel, f: Axis, group: string, id: number, mount: string) {
    const m = j.material
    const mat: Surface = {
      name: m.name,
      color: m.color,
      finish: 'Gem',
      density: m.density,
      ri: m.ri,
      dispersion: m.dispersion,
      clarity: m.clarity,
    }
    let surface = this.surfaces.findIndex(
      (s) =>
        s.ri === mat.ri &&
        s.name === mat.name &&
        s.dispersion === mat.dispersion &&
        s.color === mat.color &&
        s.density === mat.density &&
        s.clarity === mat.clarity,
    )
    if (surface < 0) surface = this.surfaces.push(mat) - 1
    const key = JSON.stringify([
      j.name,
      j.author,
      m.name,
      j.mesh.box.size.map((v) => clean(v, 5)),
      clean(j.ct, 6),
      mount,
    ])
    const row = this.inventory.get(key) ?? {
      name: j.name,
      author: j.author,
      material: m.name,
      size: j.mesh.box.size,
      ct: j.ct,
      count: 0,
      mount,
    }
    row.count++
    this.inventory.set(key, row)
    this.carats += j.ct
    this.quantity++
    return this.add(j.name + ' · ' + m.name, j.mesh, f, group, id, surface)
  }
  finish(): Assembly {
    const parts = this.parts
    return {
      forms: this.forms,
      parts,
      surfaces: this.surfaces,
      stations: this.stations,
      gems: [...this.inventory.values()],
      checks: [...this.warnings],
      box: totalBox(parts),
      metal: this.metal,
      carats: this.carats,
      quantity: this.quantity,
      details: this.details,
    }
  }
}
