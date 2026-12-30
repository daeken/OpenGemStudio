import { expect, it } from 'vitest'
import { commitCut, cutSetup, solve, uncut } from '../src/core/cut'
import { indexList, additional } from '../src/core/sheet'
import { rotate } from '../src/core/transform'
import { blank, brilliant, examples } from '../src/core/designs'
import { build, catalogRatio, widthRatios } from '../src/core/mesh'
import { travel } from '../src/core/meet'
import { direction } from '../src/core/gear'
import { scaleOutline } from '../src/core/transform'
import { roundtrip } from './optics-module'
import type { Design } from '../src/core/types'

function add(d: Design, index: number, offset = 0.43, label = '', note = '', frost = false) {
  const mesh = build(d)!
  const params = {
    ...cutSetup(d),
    base: index,
    angle: 42,
    symmetry: 1,
    dirty: true,
    label,
    note,
    frost,
  }
  params.depth = travel(mesh, [direction(index, d.gear, 42, params.side)]).depth(offset)
  const solution = solve(d, params, mesh)
  expect(solution.error).toBe('')
  return solution
}
it('combines independent cuts by actual mast rather than the slider percentage', () => {
  let { design: d, id } = commitCut(add(blank(), 0, 0.43, 'V1', 'First'))
  const next = add(d, 21, 0.43, '', '', true)
  const joined = commitCut(next)
  expect(joined.merged).toBe(true)
  expect(joined.id).toBe(id)
  expect(joined.design.tiers).toHaveLength(1)
  expect(joined.design.tiers[0]).toMatchObject({
    indices: [0, 21],
    frosted: [21],
    label: 'V1',
    note: 'First',
  })
  expect(commitCut(next, false).design.tiers).toHaveLength(2)
  d = joined.design
  expect(commitCut(add(d, 45, 0.43, 'Other')).merged).toBe(false)
  expect(commitCut(add(d, 45, 0.43, '', 'Other note')).merged).toBe(false)
  expect(commitCut(add(d, 45, 0.44)).merged).toBe(false)
  expect(commitCut(add(d, 45)).design.tiers[0].indices).toEqual([0, 21, 45])
})
it('carries facet labels through nonuniform scaling and a binary exchange', () => {
  const d = brilliant(),
    t = d.tiers[0]
  t.named = t.indices.map((i, n) => [i, 'v' + n])
  const expected = t.named.map((x) => x[1]).sort()
  const next = scaleOutline(d, 1.08, 1)
  const r = roundtrip(next, 'gem').design
  expect(
    r.tiers
      .flatMap((t) => t.named || [])
      .map((x) => x[1])
      .filter((v) => /^v/.test(v))
      .sort(),
  ).toEqual(expected)
})

it('matches desktop winding and labelled frost without moving the pear', () => {
  const d = rotate(examples[8], 8)
  const g = d.tiers[0]
  expect(indexList(g, 96, true)).toBe('04 10 16 64 70 76 82 88 94')
  expect(
    indexList(
      d.tiers.find((t) => t.label === 'C1')!,
      96,
      true,
    ),
  ).toBe('02 08 14 20 26 32 80 86 92')
  expect(additional({ ...g, frosted: [2, 8] }, 96, true)).toBe('Frost 88, 94')
  for (const cut of [d, ...examples]) {
    for (const t of cut.tiers) {
      const before = uncut(cut, t.id)
      const draft = cutSetup(cut, t, undefined, true)
      const result = solve(cut, draft, before, true)
      expect(result.error).toBe('')
      expect(result.tier.offset).toBeCloseTo(t.offset, 9)
      expect(result.indices.length).toBe(t.indices.length)
      result.indices.forEach((v, i) => expect(v).toBeCloseTo(t.indices[i], 8))
    }
  }
})
it('interprets typed pavilion indices in GCS numbering before solving meets', () => {
  const d = blank(),
    m = build(d)!
  const draft = { ...cutSetup(d), manual: true, angle: 42, depth: 16, input: '5.25 42 96' }
  const solution = solve(d, draft, m, true)
  expect(solution.primary).toEqual(90.75)
  expect(solution.indices).toEqual([0, 54, 90.75])
  expect(solution.displayIndices).toEqual([0, 5.25, 42])
  expect(solution.normal).toEqual(direction(90.75, 96, 42, 'Pavilion'))
})

it('shows the long span first for library previews only', () => {
  const m = build(blank(96, [2, 1, 1]))!
  expect(catalogRatio(m)).toBe(2)
  expect(widthRatios(m)['L/W']).toBe(0.5)
})
