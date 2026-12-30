import { describe, expect, it } from 'vitest'
import { blank, brilliant, examples } from '../src/core/designs'
import { generateIndices, inferPattern, parseIndices, planes, remap } from '../src/core/gear'
import { cross, dot, sub, type Vec } from '../src/core/math'
import { contacts, meetAngle } from '../src/core/meet'
import { build, carats, edges, ROUGH, triangles } from '../src/core/mesh'
import { flip, reverse, rotate, scaleOutline, tangentRatio } from '../src/core/transform'
import type { Mesh } from '../src/core/types'

function closed(m: Mesh) {
  const { vertices, faces } = m
  const edgeList = edges(m)
  expect(vertices.length - edgeList.length + faces.length).toBe(2)
  expect(edgeList.length * 2).toBe(faces.reduce((n, f) => n + f.points.length, 0))
  for (const f of faces) {
    const residuals = f.points.map((p) => Math.abs(dot(f.normal, p) - f.offset))
    expect(Math.max(...residuals)).toBeLessThan(1e-7)
    for (const [a, b, c] of triangles(f))
      expect(dot(f.normal, cross(sub(b, a), sub(c, a)))).toBeGreaterThan(-1e-12)
    expect(Math.max(...vertices.map((v) => dot(f.normal, v) - f.offset))).toBeLessThan(1e-7)
  }
}

describe('convex cutting', () => {
  it('measures stock and removes one corner analytically', () => {
    const d = blank()
    const m = build(d)!
    closed(m)
    expect(m.volume).toBeCloseTo(1)
    expect(m.area).toBe(6)
    const t = { ...brilliant().tiers[0], angle: 45, indices: [0], offset: 0.5 / Math.sqrt(2) }
    const cut = build({ ...d, tiers: [t] })!
    closed(cut)
    expect(cut.volume).toBeCloseTo(0.875)
    expect(build({ ...d, tiers: [{ ...t, offset: -1 }] })).toBeNull()
  })
  it('keeps the two distinct meets on each end of a narrow bevel', () => {
    const d = blank()
    const t = {
      ...brilliant().tiers[0],
      angle: 45,
      indices: [0],
      offset: (1 - 2e-9) / Math.sqrt(2),
    }
    const cut = build({ ...d, tiers: [t] })!
    closed(cut)
    const bevel = cut.faces.find((face) => face.tier === t.id)!
    expect(bevel.points).toHaveLength(4)
    expect(cut.vertices).toHaveLength(10)
    expect(
      Math.min(...bevel.points.map((p, i) => Math.hypot(...sub(p, bevel.points[(i + 1) % 4])))),
    ).toBeCloseTo(2e-9 * Math.SQRT2, 14)
    const grazing = build({ ...d, tiers: [{ ...t, offset: 1 / Math.SQRT2 }] })!
    closed(grazing)
    expect(grazing.faces).toHaveLength(6)
  })
  it.each(examples.map((d) => [d.title, d] as const))('produces a closed %s', (_, d) => {
    const m = build(d)!
    closed(m)
    expect(m.faces.filter((f) => f.tier === ROUGH)).toHaveLength(0)
    expect(m.faces).toHaveLength(d.tiers.flatMap((t) => t.indices).length)
    expect(m.volume).toBeCloseTo(build({ ...d, tiers: [...d.tiers].reverse() })!.volume, 8)
  })
  it('recreates 57 facets plus a 16-sided girdle and the intended junctions', () => {
    const d = brilliant()
    const m = build(d)!
    expect(m.faces).toHaveLength(73)
    expect(m.sections[1]).toBeCloseTo(0.036)
    expect(m.table[0]).toBeCloseTo(0.56, 2)
    expect(carats(m, d)).toBeCloseTo((m.volume * 8 ** 3 * 2.72) / 200)
    for (const i of [2, 4, 5, 6]) {
      const before = build({ ...d, tiers: d.tiers.slice(0, i) })!
      const t = d.tiers[i]
      const jumps = contacts(
        before,
        planes(t, 96).map((p) => p.normal),
      )
      expect(jumps[1].offset).toBeCloseTo(t.offset, 8)
    }
  })
})
describe('gears and meets', () => {
  it('generates mirrored patterns and accepts fractional/custom positions', () => {
    const pattern = { base: 0, symmetry: 4, mirror: 2, round: false }
    const indices = generateIndices(96, pattern)
    expect(indices).toEqual([2, 22, 26, 46, 50, 70, 74, 94])
    expect(inferPattern(indices, 96)).toEqual(pattern)
    expect(parseIndices('96-02-22, 26.5', 96)).toEqual([0, 2, 22, 26.5])
    expect(parseIndices('97', 96)).toEqual([])
    expect(parseIndices('garbage', 96)).toEqual([])
  })
  it('constrains two vertex locks', () => {
    const a: Vec = [0, 0, 0.5],
      b: Vec = [0, -0.5, 0]
    expect(meetAngle(a, b, 0, 96, 'Crown', 20)).toBeCloseTo(45)
    expect(meetAngle(a, b, 0, 96, 'Pavilion', 20)).toBeNull()
  })
})
describe('affine edits', () => {
  const d = brilliant()
  const m = build(d)!
  it('preserves meetings when scaling outline and remapping gears', () => {
    const elongated = scaleOutline(d, 1, 1.5)
    const m2 = build(elongated)!
    closed(m2)
    expect(m2.volume).toBeCloseTo(m.volume * 1.5, 8)
    expect(m2.vertices).toHaveLength(m.vertices.length)
    expect(build(remap(elongated, 72))!.volume).toBeCloseTo(m2.volume, 8)
  })
  it('rotates, reverses and flips planes without volume loss', () => {
    for (const t of [rotate(d, 3), reverse(d), flip(d)]) {
      const after = build(t)!
      expect(after.volume).toBeCloseTo(m.volume, 8)
      closed(after)
    }
  })
  it('scales crown and pavilion independently around the girdle', () => {
    const after = build(tangentRatio(d, m, 1.15, 0.75, 0.01))!
    closed(after)
    expect(after.sections[0]).toBeCloseTo(m.sections[0] * 1.15, 8)
    expect(after.sections[1]).toBeCloseTo(m.sections[1] + 0.01, 8)
    expect(after.sections[2]).toBeCloseTo(m.sections[2] * 0.75, 8)
    expect(after.vertices).toHaveLength(m.vertices.length)
  })
})
it('keeps shared vertex identities through dense cutting and re-clipping', () => {
  const d = brilliant()
  const dense = {
    ...d,
    gear: 160,
    tiers: [d.tiers[0], d.tiers[1], d.tiers[3]].map((t) => ({
      ...t,
      indices: Array.from({ length: 160 }, (_, i) => i),
    })),
  }
  const shape = build(dense)!
  expect(shape.faces).toHaveLength(480)
  const ids = new Set(shape.vertices)
  expect(shape.faces.every((f) => f.points.every((p) => ids.has(p)))).toBe(true)
  closed(shape)
  const back = build({ ...dense, tiers: [...dense.tiers].reverse() })!
  expect(shape.volume).toBeCloseTo(back.volume, 8)
  expect(shape.sections[1]).toBeCloseTo(back.sections[1], 8)
})
