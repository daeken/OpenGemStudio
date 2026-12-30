import { expect, it } from 'vitest'
import { commitCut, cutSetup, solve } from '../src/core/cut'
import { blank } from '../src/core/designs'
import { build, edges, ROUGH } from '../src/core/mesh'
import { lerp, dot } from '../src/core/math'
import { direction } from '../src/core/gear'
import { type Side } from '../src/core/types'
it('cuts a round from cubic rough using a meet and consecutive jumps', () => {
  let d = blank()
  let previous = cutSetup(d)
  for (const [side, base, symmetry, angle, method] of [
    ['Pavilion', 3, 16, 43, 31],
    ['Pavilion', 3, 16, 90, 18],
    ['Pavilion', 0, 8, 41.5, 'jump'],
    ['Crown', 3, 16, 39.5, 'meet'],
    ['Crown', 0, 8, 34.5, 'jump'],
    ['Crown', 6, 8, 18, 'jump'],
    ['Crown', 6, 8, 0, 'jump'],
  ] as [Side, number, number, number, 'jump' | 'meet' | number][]) {
    const m = build(d)!
    const cut = { ...cutSetup(d, undefined, previous), angle, side, base, symmetry, dirty: true }
    if (typeof method === 'number') cut.depth = method
    if (method === 'meet') {
      const n = direction(base, 96, 90, side)
      const lines = edges(m).filter(([a, b]) => Math.abs(a[2] - b[2]) > 0.3)
      lines.sort(([a], [b]) => dot(b, n) - dot(a, n))
      const [a, b] = lines[0]
      cut.locks = [a[2] < b[2] ? lerp(a, b, 0.06) : lerp(b, a, 0.06)]
    }
    if (method === 'jump') {
      const start = solve(d, cut, m)
      expect(start.next).toBeDefined()
      cut.depth = start.path.depth(start.next!.offset)
    }
    const result = solve(d, cut, m)
    expect(result.error).toBe('')
    expect(result.count).toBe(angle === 0 ? 1 : symmetry)
    if (method === 'jump') expect(result.at).toBeDefined()
    const saved = commitCut(result)
    d = saved.design
    previous = cutSetup(d, d.tiers.at(-1))
  }
  const model = build(d)!
  expect(model.faces).toHaveLength(73)
  expect(model.table[0] / model.size[0]).toBeCloseTo(0.56, 2)
  expect(model.sections[1] / model.size[0]).toBeCloseTo(0.034, 3)
  expect(model.faces.some((f) => f.tier === ROUGH)).toBe(false)
})
