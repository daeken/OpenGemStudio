import { expect, it } from 'vitest'
import { commitCut, cutSetup, remapDraft, solve, uncut } from '../src/core/cut'
import { blank, examples } from '../src/core/designs'
import { exportMesh } from '../src/core/export'
import { build } from '../src/core/mesh'
import { remap } from '../src/core/gear'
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
it('preserves the primary locked plane and typed index order across gear changes', () => {
  const d = examples[0]
  const next = remap(d, 101)
  const primary = {
    ...cutSetup(d),
    manual: true,
    input: '84 96 12 24 36 48 60 72',
    angle: 40,
    dirty: true,
  }
  const original = solve(d, primary, build(d)!)
  const cut = { ...primary, locks: [original.next!.point] }
  const mapped = remapDraft(cut, 96, next.gear, false)
  const before = solve(d, cut, build(d)!)
  const after = solve(next, mapped, build(next)!)
  expect(after.primary / next.gear).toBeCloseTo(84 / 96, 10)
  expect(after.offset).toBeCloseTo(before.offset, 10)
  expect(mapped.locks).toEqual(cut.locks)
  expect(mapped.dirty).toBe(true)
  expect(after.error).toBe(before.error)
  expect(after.mesh!.volume).toBeCloseTo(before.mesh!.volume, 9)
})
it('round-trips large valid notes even with multi-byte text and control characters', () => {
  const base = blank()
  const tiers = Array.from({ length: 220 }, (_, i) => ({
    ...examples[0].tiers[6],
    hidden: true,
    id: 'T' + i,
    note: '雲\u0001'.repeat(1000),
  }))
  const d = { ...base, tiers, notes: '💎'.repeat(6000) }
  const file = serialize(d)
  expect(new TextEncoder().encode(file).byteLength).toBeGreaterThan(2_000_000)
  expect(deserialize(file)).toEqual(d)
})

it('keeps projects with large preforms readable, declining edits over the file limit', () => {
  const base = blank()
  const tier = { ...examples[0].tiers[6], hidden: true }
  const body = (n: number) => ({
    ...base,
    tiers: Array.from({ length: n }, (_, i) => ({
      ...tier,
      id: 'T' + i,
      note: '\u0001'.repeat(2000),
    })),
  })
  const project = (n: number) => ({
    ...body(n),
    exchange: { gear: 96, mirror: false, reference: 0, symmetry: 1, preform: body(n) },
  })
  const large = project(328)
  const file = serialize(large)
  expect(file.startsWith('{"format":')).toBe(true)
  expect(deserialize(file)).toEqual(large)
  const huge = project(339)
  expect(() => parseDesign(huge)).toThrow(/8 MB/)
  expect(() => serialize(huge)).toThrow(/8 MB/)
})
