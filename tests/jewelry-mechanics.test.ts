import { readFileSync } from 'node:fs'
import { deserialize, serialize } from '../src/core/project'
import { beforeAll, describe, it, expect } from 'vitest'
import { examples } from '../src/core/designs'
import { assemble } from '../src/jewelry/build'
import { piece, initialBook, kinds, lines, restyle, type Piece } from '../src/jewelry/model'
import { examplesBook } from '../src/jewelry/collection'
import { checkJoints, joinMetal, solidsEngine, type Solid } from '../src/jewelry/solids'

/** STL contains positions and no shared indices. Welding identical Float32
 * coordinates must leave precisely two opposite uses of each edge. */
function verifyEdges({ positions: v, indices: t }: Solid) {
  const unique = new Map<string, number>()
  const ids = new Uint32Array(v.length / 3)
  for (let i = 0; i < ids.length; i++) {
    const xyz = v[i * 3] + ',' + v[i * 3 + 1] + ',' + v[i * 3 + 2]
    if (!unique.has(xyz)) unique.set(xyz, unique.size)
    ids[i] = unique.get(xyz)!
  }
  const edges = new Map<number, number>()
  for (let i = 0; i < t.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = ids[t[i + j]],
        b = ids[t[i + ((j + 1) % 3)]]
      if (a === b) throw Error('Zero length edge')
      const key = Math.min(a, b) * ids.length + Math.max(a, b)
      const dir = a < b ? 1 : -1
      const old = edges.get(key)
      if (old !== undefined && old !== -dir) throw Error('Non-manifold edge')
      edges.set(key, old === undefined ? dir : 0)
    }
  }
  if (Array.from(edges.values()).some((v) => v !== 0)) throw Error('Open edge')
}

describe('fitted metal in its displayed pose', () => {
  let engine: Awaited<ReturnType<typeof solidsEngine>>
  beforeAll(async () => {
    engine = await solidsEngine()
  })
  function cast(p: Piece, design = examples[0]) {
    const s = assemble(design, { ...initialBook(), pieces: [p] })
    return joinMetal(engine, s, { cutSeats: true, allowance: 0 })
  }
  for (const k of kinds)
    for (const style of lines[k]) {
      it(
        k + ' · ' + style + ' has closed, separate metal bodies',
        () => {
          const c = cast(restyle(piece(k), style))
          expect(c.messages).toEqual([])
          expect(c.joints.complete).toBe(true)
          expect(c.joints.count).toBe(0)
          expect(c.shells).toBe(c.bodies.length)
          expect(c.volume).toBeGreaterThan(0)
          c.bodies.forEach(verifyEdges)
        },
        45000,
      )
    }
  it('fits short hoop and French hook drops between heavier end eyes', () => {
    for (const [style, drop] of [
      ['Hoop', 3],
      ['French hook', 5],
    ] as const) {
      const c = cast({ ...restyle(piece('Earrings'), style), drop })
      expect(c.joints.complete).toBe(true)
      expect(c.joints.count).toBe(0)
      expect(c.messages).toEqual([])
    }
  }, 30000)
  for (const links of ['Cable', 'Curb', 'Rope'] as const)
    for (const clasp of ['Barrel', 'Toggle', 'None'] as const) {
      it(
        links + ' bracelet · ' + clasp + ' has connected, non-overlapping metal bodies',
        () => {
          const c = cast({ ...piece('Bracelet'), links, clasp })
          expect(c.messages).toEqual([])
          expect(c.joints.complete).toBe(true)
          expect(c.joints.count).toBe(0)
          expect(c.shells).toBe(c.bodies.length)
        },
        45000,
      )
    }
  it('turns a curb drop into an upright French hook without crossing the final link', () => {
    const c = cast({ ...restyle(piece('Earrings'), 'French hook'), links: 'Curb' })
    expect(c.joints.complete).toBe(true)
    expect(c.messages).toEqual([])
    expect(c.shells).toBe(c.bodies.length)
  }, 30000)
  for (const kind of ['Bracelet', 'Anklet'] as const) {
    it(
      'fits a toggle directly to the last hinge of a tennis ' + kind,
      () => {
        const p = { ...restyle(piece(kind), 'Tennis'), clasp: 'Toggle' as const }
        const s = assemble(examples[0], { ...initialBook(), pieces: [p] })
        const facts = Object.fromEntries(s.details)
        expect(Number(facts.Hinges)).toBe(p.pairs * 2 + 2)
        expect(parseFloat(facts['Pin diameter'])).toBeGreaterThan(0)
        const c = joinMetal(engine, s, { cutSeats: true, allowance: 0 })
        expect(c.joints.complete).toBe(true)
        expect(c.messages).toEqual([])
        expect(c.shells).toBe(c.bodies.length)
      },
      45000,
    )
  }
  // The two-row necklace and example are covered above and below. Check the
  // tight bend on a deep single strand and the end eyes on multiple rows.
  for (const swags of [1, 3, 4]) {
    it(
      'fits the links and attachment eyes on ' + swags + '-row festoons',
      () => {
        const d = examplesBook()
        const demo = d.jewelry.pieces.find((p) => p.style === 'Festoon')!
        const fresh = restyle(piece('Necklace'), 'Festoon')
        for (const [p, source] of [
          [fresh, examples[0]],
          [demo, d],
        ] as const) {
          const c = cast({ ...p, swags }, source)
          expect(c.messages, p.name).toEqual([])
          expect(c.joints.complete).toBe(true)
          expect(c.joints.count).toBe(0)
          expect(c.shells).toBe(c.bodies.length)
        }
      },
      90000,
    )
  }
  it('detects superimposed metal bodies and records the intersection location', () => {
    const {
      bodies: [a],
    } = cast(piece('Ring'))
    const report = checkJoints(engine, [a, { ...a, name: 'Test copy' }])
    expect(report.count).toBe(1)
    expect(report.complete).toBe(true)
    expect(report.contacts[0].volume).toBeCloseTo(a.volume, 3)
    expect(report.contacts[0].center.every(Number.isFinite)).toBe(true)
  }, 20000)
  it('checks that the sample pieces have no detached shells or intersecting joints', () => {
    const d = examplesBook()
    expect(deserialize(readFileSync('public/Lagoon.ogs', 'utf8'))).toEqual(
      deserialize(serialize(d)),
    )
    for (const p of d.jewelry.pieces) {
      const c = cast(p, d)
      expect(c.messages, p.name).toEqual([])
      expect(c.joints.complete).toBe(true)
      expect(c.shells).toBe(c.bodies.length)
    }
  }, 90000)
})
