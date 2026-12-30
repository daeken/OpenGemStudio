import { expect, it } from 'vitest'
import { commitCut, cutSetup, solve, uncut } from '../src/core/cut'
import { blank, examples } from '../src/core/designs'
import { exportMesh } from '../src/core/export'
import { build } from '../src/core/mesh'
import { parseDesign, serialize, deserialize } from '../src/core/project'

it.each(examples.map((d) => [d.title, d] as const))('round-trips %s', (_, d) => {
  expect(deserialize(serialize(d))).toEqual(d)
  for (const t of d.tiers) {
    const setup = cutSetup(d, t)
    const result = solve(d, setup, uncut(d, t.id))
    expect(result.error).toBe('')
    expect(result.tier.offset).toBeCloseTo(t.offset, 9)
    expect(result.mesh?.volume).toBeCloseTo(build(d)!.volume, 9)
  }
})
it('rejects malformed data and invalid geometry', () => {
  const d = examples[0]
  for (const broken of [
    { ...d, gear: 0 },
    { ...d, rough: [0, 1, 2] },
    { ...d, tiers: [{ ...d.tiers[1], offset: -1 }] },
    { ...d, material: { ...d.material, ri: 0.8 } },
  ])
    expect(() => parseDesign(broken)).toThrow()
  expect(() => deserialize('{}')).toThrow()
  expect(() => deserialize('not json')).toThrow()
})
it('keeps preview and commit separate', () => {
  const d = blank()
  const setup = cutSetup(d)
  const m = uncut(d, null)
  expect(solve(d, setup, m).error).not.toBe('')
  const preview = solve(d, { ...setup, depth: 23 }, m)
  const { design } = commitCut(preview)
  expect(d.tiers).toHaveLength(0)
  expect(design.tiers).toHaveLength(1)
  expect(design.tiers[0].id).not.toBe('$new')
  expect(build(design)!.volume).toBeLessThan(m.volume)
  expect(deserialize(serialize(design))).toEqual(design)
})
it('exports millimeter meshes in three interchange formats', () => {
  const m = build(blank())!
  const obj = exportMesh(m, 8, 'obj')
  expect(obj.match(/^v /gm)).toHaveLength(8)
  expect(obj.match(/^f /gm)).toHaveLength(6)
  expect(obj).toContain('v 4 4 4')
  expect(exportMesh(m, 8, 'stl').match(/facet normal/g)).toHaveLength(12)
  expect(exportMesh(m, 8, 'dxf').match(/3DFACE/g)).toHaveLength(12)
})
