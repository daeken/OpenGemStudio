import { describe, it, expect } from 'vitest'
import { examples, brilliant, preset, blank } from '../src/core/designs'
import { build, carats } from '../src/core/mesh'
import { deserialize, serialize, parseDesign } from '../src/core/project'
import { exchangeFile } from '../src/exchange/write'
import { footprint, perimeter, radiusAt, offset, pathLength } from '../src/jewelry/cut'
import { assemble } from '../src/jewelry/build'
import { compactCuts, importPieces, examplesBook, editCutCopy } from '../src/jewelry/collection'
import { adjust } from '../src/jewelry/edit'
import {
  kinds,
  lines,
  initialBook,
  restyle,
  piece,
  snapshot,
  type Piece,
  type Book,
} from '../src/jewelry/model'
import {
  axis,
  vertices,
  at,
  local,
  rotate,
  polar,
  wire,
  Y,
  type Form,
} from '../src/jewelry/geometry'
import { add, dist, dot, sub, cross, type Vec } from '../src/core/math'
import { chainTrack } from '../src/jewelry/chains'
import { Builder, worldVertices } from '../src/jewelry/scene'
import { stoneList } from '../src/jewelry/package'

const book = (p: Piece): Book => ({ ...initialBook(), pieces: [p] })
function verifyClosed(g: Form) {
  const edges = new Map<number, number>()
  const n = g.positions.length / 3
  for (let i = 0; i < g.indices.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = g.indices[i + j],
        b = g.indices[i + ((j + 1) % 3)]
      if (a === b || a >= n || b >= n) throw Error('Invalid edge')
      const key = n * Math.min(a, b) + Math.max(a, b)
      edges.set(key, (edges.get(key) ?? 0) + (a > b ? 1 : -1))
    }
  }
  expect(Array.from(edges.values()).every((x) => !x)).toBe(true)
  expect(g.positions.every(Number.isFinite)).toBe(true)
  expect(g.normals === null || g.normals.every(Number.isFinite)).toBe(true)
  expect(g.volume).toBeGreaterThan(0)
}

describe('jewelry construction', () => {
  for (const k of kinds)
    for (const line of lines[k]) {
      it(k + ' · ' + line + ' has closed forms, finite dimensions and a valid current cut', () => {
        const p = restyle(piece(k), line)
        const d = { ...examples[0], jewelry: book(p) }
        const read = deserialize(serialize(d))
        expect(read).toEqual(d)
        const scene = assemble(read, read.jewelry!)
        expect(scene.checks).toEqual([])
        expect(scene.quantity).toBeGreaterThanOrEqual(k === 'Earrings' ? 2 : 1)
        expect(scene.stations[0].id).toBe(line === 'Festoon' || line === 'Lariat' ? 40 : 0)
        expect(scene.stations.some((s) => s.id === 0)).toBe(true)
        expect(new Set(scene.stations.map((s) => s.id)).size).toBe(scene.stations.length)
        expect(scene.gems.reduce((n, g) => n + g.count, 0)).toBe(scene.quantity)
        expect(scene.gems.reduce((n, g) => n + g.count * g.ct, 0)).toBeCloseTo(scene.carats, 6)
        expect(scene.metal).toBeGreaterThan(0)
        expect(scene.box.size.every((x) => Number.isFinite(x) && x > 0)).toBe(true)
        expect(
          scene.parts.every(
            (o) =>
              Math.abs(dot(o.frame.x, o.frame.y)) < 1e-7 &&
              Math.abs(dot(o.frame.z, o.frame.z) - 1) < 1e-7,
          ),
        ).toBe(true)
        for (const g of scene.forms) verifyClosed(g)
      })
    }
  it('uses the actual size of both settings when spacing an asymmetric pair', () => {
    const p = piece('Earrings')
    p.separation = 4
    p.edits[1] = { size: 20, mount: 'Halo' }
    const { stations, checks } = assemble(examples[0], book(p))
    const left = stations.find((s) => s.id === 0)!,
      right = stations.find((s) => s.id === 1)!
    expect(right.origin[0] - left.origin[0] - left.radius - right.radius).toBeCloseTo(p.separation)
    expect(checks).toEqual([])
    const hoops = assemble(
      examples[0],
      book({ ...restyle(piece('Earrings'), 'Hoop'), hoop: 52, separation: 4 }),
    )
    expect(hoops.stations[1].origin[0] - hoops.stations[0].origin[0]).toBeGreaterThan(
      52 * Math.cos(0.87) + 4,
    )
  })

  it('places all the original vertices of a pear with unchanged scale and carat weight', () => {
    const d = examples.find((d) => d.title === 'Pear Fan')!,
      cut = build(d)!
    const p = piece('Ring')
    p.main.rotation = 39
    const s = assemble(d, book(p))
    const part = s.parts.find((o) => o.gem)!
    const p1 = worldVertices(s, part)
    expect(p1).toHaveLength(cut.vertices.length)
    expect(s.carats).toBeCloseTo(carats(cut, d), 6)
    for (let i = 1; i < p1.length; i++)
      expect(dist(p1[i], p1[0])).toBeCloseTo(dist(cut.vertices[i], cut.vertices[0]) * d.scale, 5)
    const grown = assemble({ ...d, scale: 2 * d.scale }, book(p))
    expect(grown.carats / s.carats).toBeCloseTo(8)
    const copy = assemble(d, book({ ...p, main: { ...p.main, size: 3.46, material: 'Ruby' } }))
    expect(copy.gems[0].size[0]).toBeCloseTo(3.46)
    expect(copy.gems[0].ct).toBeCloseTo(
      (cut.volume * (3.46 / cut.size[0]) ** 3 * preset('Ruby').sg) / 200,
    )
  })
  it('keeps the inside diameter at the inner profile across the complete shank', () => {
    for (const shape of ['Court', 'Flat', 'Knife edge', 'Round'] as const) {
      const p = { ...piece('Ring'), diameter: 21.34, shape }
      const s = assemble(examples[0], book(p))
      const shank = worldVertices(
        s,
        s.parts.find((o) => o.name === 'Shank')!,
      )
      const radii = shank.map(([x, , z]) => Math.hypot(x, z))
      expect(Math.min(...radii)).toBeCloseTo(10.67, 3)
      expect(Math.max(...radii)).toBeGreaterThan(10.67 + p.thickness - 0.01)
    }
  })
  it('uses true path length on an oval and fits the clasp without welding links together', () => {
    const p = { ...piece('Necklace'), length: 550, aspect: 55 }
    const b = new Builder(examples[0], book(p))
    const path = chainTrack(b)
    expect(path.length).toBeCloseTo(550, 6)
    for (let i = 0; i < 550; i += 3)
      expect(dist(path.along(i), path.along(i + 1))).toBeCloseTo(1, 3)
    const scene = assemble(examples[0], book(p))
    const links = scene.parts.filter((o) => o.name === 'Cable link')
    expect(new Set(links.map((x) => x.group)).size).toBe(links.length)
    expect(new Set(links.map((x) => x.form)).size).toBeLessThan(links.length / 2)
  })
  it('flags crowded layouts, exposed stock and an out-of-range imported stone', () => {
    const p = restyle(piece('Ring'), 'Pavé')
    p.spacing = 0.5
    expect(assemble(brilliant(), book(p)).checks.join(' ')).toMatch(/gemstone overlap/)
    expect(assemble({ ...blank(), scale: 300 }, initialBook()).checks.join(' ')).toMatch(/rough/)
    expect(assemble({ ...blank(), scale: 300 }, initialBook()).checks.join(' ')).toMatch(/width/)
  })
  it('mirrors only the edited attributes and keeps override removal reversible', () => {
    const p = piece('Necklace'),
      s = assemble(examples[0], book(p))
    p.edits[1] = { material: 'Ruby' }
    const q = adjust(p, s, -1, { rotation: 23, offset: 1, size: 4.4 })
    expect(q.edits[1]).toEqual({ material: 'Ruby', rotation: -23, offset: -1, size: 4.4 })
    expect(p.edits[1]).toEqual({ material: 'Ruby' })
    const edited = assemble(examples[0], book(q))
    expect(edited.stations.find((o) => o.id === 1)?.stone.material).toBe('Ruby')
    expect(adjust(q, s, 1, null).edits).toEqual({})
    const single = adjust({ ...q, mirror: false }, s, 1, { size: 1.9 })
    expect(single.edits[-1].size).toBe(4.4)
  })
  it('handles sharp corners, inward origins and signed arc length', () => {
    const { hull } = footprint([
      [20, 0, 0],
      [22, 0, 1],
      [22, 2, 0],
      [20, 2, 1],
      [21, 1, -2],
    ])
    expect(radiusAt(hull, 0)).toBeCloseTo(1)
    expect(radiusAt(hull, Math.PI / 4)).toBeCloseTo(Math.sqrt(2))
    const rim = perimeter(hull).map((n) => offset(n, 0.5))
    expect(pathLength(rim).length).toBeCloseTo(8 + Math.PI, 2)
    expect(pathLength(hull).along(-1)).toEqual([-1, 0, 0])
    const p: Vec = [2, 3, 4],
      t = rotate(axis(add(p, Y)), Math.PI / 7)
    const q = local(t, at(t, ...p))
    expect(dist(p, q)).toBeLessThan(1e-8)
    const g = wire([p, add(p, Y)], 1)
    verifyClosed(g)
    const vs = vertices(g, t)
    const [a, b, c] = Array.from(g.indices.slice(0, 3), (i) => vs[i])
    expect(dot(cross(sub(b, a), sub(c, a)), sub(a, at(t, ...p)))).toBeGreaterThan(0)
    expect(dist(polar(0, 2), polar(Math.PI, 2))).toBeCloseTo(4)
  })
})
describe('jewelry projects', () => {
  it('round trips an independent embedded cut, its credits and settings with no recursive project', () => {
    const main = examples[0],
      p = piece('Pendant')
    const embedded = snapshot({
      ...examples[8],
      author: 'A. Cutter',
      details: { headers: [], info: {}, credits: { license: 'Sample' } },
      jewelry: initialBook(),
    })
    expect(embedded.jewelry).toBeUndefined()
    const j = { ...book(p), cuts: [embedded] }
    p.halo.cut = '@0'
    const d = { ...main, jewelry: j }
    const reload = deserialize(serialize(d))
    expect(reload.jewelry).toEqual(j)
    expect(assemble(reload, reload.jewelry!).gems.some((g) => g.author === 'A. Cutter')).toBe(true)
    expect(exchangeFile(d, 'gcs').warnings.join(' ')).toContain('loose stone')
    expect(parseDesign(main).jewelry).toBeUndefined()
  })
  it('copies settings between books, remaps each source, and leaves originals alone', () => {
    const target = { ...initialBook(), cuts: [examples[2]] }
    const src = examplesBook()
    src.jewelry.cuts = [examples[8]]
    src.jewelry.pieces[0].edits[1] = { cut: '@0' }
    const copy = importPieces(target, src, [0, 1], false)
    expect(target.pieces).toHaveLength(1)
    expect(src.jewelry.pieces[0].edits[1].cut).toBe('@0')
    expect(copy.pieces[1].main.cut).toBe('@0')
    expect(copy.pieces[1].edits[1].cut).toBe('@1')
    expect(copy.cuts.map((c) => c.title)).toEqual(['Octagon Step', 'Pear Fan'])
    expect(copy.cuts[0].jewelry).toBeUndefined()
    expect(deserialize(serialize({ ...examples[0], jewelry: copy })).jewelry?.pieces).toEqual(
      copy.pieces,
    )
    const fit = importPieces(target, src, [0], true)
    expect(fit.pieces[1].main).toEqual(target.pieces[0].main)
    const trimmed = compactCuts(fit)
    expect(trimmed.cuts.map((c) => c.title)).toEqual(['Pear Fan'])
    expect(trimmed.pieces[1].edits[1].cut).toBe('@0')
    expect(() => importPieces(target, src, Array(24).fill(0), true)).toThrow(/24/)
  })
  it('moves a selected accent into the cut studio and preserves the collection', () => {
    const src = examplesBook(),
      before = serialize(src)
    const p = editCutCopy(src, src.jewelry, 'Cushion')
    expect(p.title).toBe('Cushion')
    expect(p.jewelry!.pieces[0].main.cut).toBe('@0')
    expect(p.jewelry!.pieces[0].accent.cut).toBe('Current cut')
    const original = assemble(src, src.jewelry)
    const reopened = deserialize(serialize(p))
    const again = assemble(reopened, reopened.jewelry!)
    expect(again.gems).toEqual(original.gems)
    expect(again.box).toEqual(original.box)
    const back = editCutCopy(reopened, reopened.jewelry!, '@0')
    expect(back.jewelry!.cuts[0].title).toBe('Cushion')
    expect(back.title).toBe(src.title)
    expect(serialize(src)).toBe(before)
  })
  it('opens a coordinated set with every type and no default spacing issues', () => {
    const d = deserialize(serialize(examplesBook()))
    const source = d.jewelry!
    expect(source.pieces.map((p) => p.kind)).toEqual(kinds)
    for (let active = 0; active < source.pieces.length; active++)
      expect(assemble(d, { ...source, active }).checks).toEqual([])
  })
  it('rejects bad references, invalid geometry parameters, excessive counts and recursion', () => {
    const broken = (changes: object) => () =>
      parseDesign({ ...examples[0], jewelry: { ...initialBook(), ...changes } })
    const p = piece('Ring')
    for (const v of [
      { style: 'Stud' },
      { diameter: -1 },
      { pairs: 41 },
      { prongs: 3.5 },
      { kind: 'toString' },
      { metal: 'Unknown' },
      { edits: { 41: { size: 2 } } },
      { edits: { 1: { rotation: NaN } } },
      { main: { ...p.main, cut: '@0' } },
    ]) {
      expect(broken({ pieces: [{ ...p, ...v }] })).toThrow(/jewelry/)
    }
    for (const v of [
      { active: 1 },
      { cuts: [{ ...examples[0], jewelry: initialBook() }] },
      { version: 0 },
      { pieces: Array(25).fill(p) },
    ])
      expect(broken(v)).toThrow()
  })
  it('quotes embedded names and neutralizes spreadsheet formula prefixes', () => {
    const d = { ...examples[0], title: '=1+2', author: 'A. "Jay" Smith' }
    const s = assemble(d, initialBook())
    expect(stoneList(s, piece('Ring'))).toContain("'=1+2")
    expect(stoneList(s, piece('Ring'))).toContain('A. ""Jay"" Smith')
  })
})
