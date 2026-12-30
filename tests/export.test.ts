import { expect, it } from 'vitest'
import { degreeFrames, frameView, loopFrames, sweepLimit } from '../src/core/animation'
import { studioView } from '../src/core/camera'
import { examples } from '../src/core/designs'
import { exportMesh } from '../src/core/export'
import { cross, dot, type Vec } from '../src/core/math'
import { build } from '../src/core/mesh'

// Walk the text actually handed to a CAD or slicing program.
function inspect(faces: Vec[][], expectedVertices: number, mm3: number) {
  const vertices = new Set<string>()
  const oriented: string[] = []
  const reverse: string[] = []
  let volume = 0
  for (const face of faces) {
    const keys = face.map((p) => p.join(' '))
    expect(new Set(keys).size).toBeGreaterThanOrEqual(3)
    for (let i = 0; i < keys.length; i++) {
      const a = keys[i],
        b = keys[(i + 1) % keys.length]
      vertices.add(a)
      oriented.push(a + '|' + b)
      reverse.push(b + '|' + a)
    }
    for (let i = 2; i < face.length; i++) volume += dot(face[0], cross(face[i - 1], face[i])) / 6
  }
  expect(vertices.size).toBe(expectedVertices)
  expect(new Set(oriented).size).toBe(oriented.length)
  expect(oriented.sort()).toEqual(reverse.sort())
  expect(volume).toBeCloseTo(mm3, 5)
}

it.each(examples.map((d) => [d.title, d] as const))(
  'writes watertight OBJ, STL and DXF for %s',
  (_, d) => {
    const mesh = build(d)!
    const v = mesh.vertices.length,
      mm3 = mesh.volume * d.scale ** 3
    const obj = exportMesh(mesh, d.scale, 'obj').trim().split('\n')
    const points = obj
      .filter((s) => s.startsWith('v '))
      .map((s) => s.slice(2).split(' ').map(Number) as Vec)
    const polygons = obj
      .filter((s) => s.startsWith('f '))
      .map((s) =>
        s
          .slice(2)
          .split(' ')
          .map((key) => points[Number(key) - 1]),
      )
    expect(polygons).toHaveLength(mesh.faces.length)
    inspect(polygons, v, mm3)
    const stl = exportMesh(mesh, d.scale, 'stl')
      .split('facet normal ')
      .slice(1)
      .map((f) =>
        Array.from(f.matchAll(/vertex ([^\n]+)/g), (m) => m[1].split(' ').map(Number) as Vec),
      )
    expect(stl).toHaveLength(2 * v - 4)
    inspect(stl, v, mm3)
    const dxf = exportMesh(mesh, d.scale, 'dxf')
      .split('0\n3DFACE\n8\nGem\n')
      .slice(1)
      .map((f) => {
        const parts = f.split('\n')
        const corners = Array.from(
          { length: 4 },
          (_, i) =>
            [0, 1, 2].map((j) => {
              const k = 6 * i + 2 * j
              if (Number(parts[k]) !== 10 * (j + 1) + i)
                throw new Error('Unexpected DXF coordinate')
              return Number(parts[k + 1])
            }) as Vec,
        )
        expect(corners[3]).toEqual(corners[2])
        return corners.slice(0, 3)
      })
    expect(dxf).toEqual(stl)
  },
)
it('interpolates recorded animation and produces periodic tilt and spin', () => {
  const start = { ...studioView, roll: 14 },
    end = { ...studioView, yaw: start.yaw + 100, tilt: start.tilt + 40, roll: -22 }
  expect(frameView(start, 'Record drag', 0, [start, end], 0.25)).toEqual({
    ...start,
    yaw: start.yaw + 25,
    tilt: start.tilt + 10,
    roll: 5,
  })
  expect(frameView(start, 'Tilt X', 24, [], 0.25).tilt).toBeCloseTo(24)
  expect(frameView(start, 'Tilt Y', 24, [], 0.75).tilt).toBeCloseTo(-24)
  expect(frameView(start, 'Turntable', 0, [], 0.5).yaw).toBeCloseTo(start.yaw + 180)
})

it('covers every degree and retraces the same angles without holding either end', () => {
  for (const r of [1, 5, 30, 75]) {
    const views = degreeFrames(r, 'Y'),
      loop = loopFrames(views.length)
    expect(views).toHaveLength(2 * r + 1)
    expect(views[r].tilt).toBe(0)
    expect(views[0].tilt).toBe(-r)
    expect(views[2 * r].tilt).toBe(r)
    expect(loop.length).toEqual(r * 4)
    expect(loop.every((i, j) => Math.abs(i - loop[(j + 1) % loop.length]) === 1)).toBe(true)
    expect(views.length * sweepLimit(r) ** 2).toBeLessThanOrEqual(48_000_000)
  }
})
