import { expect, it } from 'vitest'
import { diagramCodes, diagramLabels, sheetProfile } from '../src/core/annotations'
import { camera, crownView, pavilionView } from '../src/core/camera'
import { brilliant, examples } from '../src/core/designs'
import { build } from '../src/core/mesh'

it('uses distinct compact diagram codes for long and duplicate names', () => {
  const d = brilliant()
  const names = ['Pavilion break facets', 'A', 'A', 'C1', '#1', 'C3', 'T']
  const refs = diagramCodes(d.tiers.map((t, i) => ({ ...t, label: names[i] })))
  expect([...refs.values()]).toEqual(['#1', '#2', '#3', 'C1', '#5', 'C3', 'T'])
})

it.each(examples.map((d) => [d.title, d] as const))(
  'places non-overlapping tier references on %s',
  (_, design) => {
    const mesh = build(design)!
    const seen = new Set<string>()
    const profileView = sheetProfile(mesh.faces)
    for (const view of [crownView, profileView, pavilionView]) {
      const frame = camera(mesh, view)
      const faces = mesh.faces
      const map = diagramCodes(design.tiers)
      if (view === profileView) for (const t of design.tiers) if (t.angle !== 90) map.delete(t.id)
      const placed = diagramLabels(faces, frame, map, view === profileView ? 0 : 480)
      for (const label of placed) {
        expect(seen.has(label.tier)).toBe(false)
        seen.add(label.tier)
        for (const other of placed) {
          if (other === label) continue
          expect(
            Math.abs(other.y - label.y) >= 62 ||
              Math.abs(other.x - label.x) >= (label.width + other.width) / 2,
          ).toBe(true)
        }
      }
    }
    expect([...seen].sort()).toEqual(design.tiers.map((t) => t.id).sort())
  },
)
