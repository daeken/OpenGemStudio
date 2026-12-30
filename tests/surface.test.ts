import { expect, it } from 'vitest'
import { examples, blank } from '../src/core/designs'
import { exportMesh } from '../src/core/export'
import { mul, dist, type Vec } from '../src/core/math'
import { build, triangles } from '../src/core/mesh'
import { deserialize, serialize } from '../src/core/project'
import { fileKind, projectTypes } from '../src/exchange/read'
import { surfaces, surfaceData } from '../src/exchange/surface'
import { reconstruct } from '../src/exchange/reconstruct'
import { roundtrip } from './optics-module'
import { folderEntries } from '../src/exchange/catalog'

const bytes = (s: string) => new TextEncoder().encode(s)
for (const kind of surfaces) {
  it.each(examples.map((e) => [e.title, e] as const))(
    'reconstructs an editable ' + kind.toUpperCase() + ' for %s with the same scale',
    (_, d) => {
      const before = build(d)!
      const file = d.title + '.' + kind.toUpperCase()
      const text = exportMesh(before, d.scale, kind)
      expect(fileKind(file)).toBe(kind)
      expect(projectTypes).toContain('.' + kind)
      const { design, warnings } = reconstruct(kind, bytes(text), file)
      expect(design.title).toBe(d.title)
      expect(design.exchange?.surface).toBe(kind)
      expect(warnings.join(' ')).toContain('inferred')
      expect(deserialize(serialize(design))).toEqual(design)
      const after = build(design)!
      expect(after.faces).toHaveLength(before.faces.length)
      expect(after.volume * design.scale ** 3).toBeCloseTo(before.volume * d.scale ** 3, 4)
      for (const p of before.vertices)
        expect(
          Math.min(...after.vertices.map((v) => dist(mul(v, design.scale), mul(p, d.scale)))),
        ).toBeLessThan(1e-5)
      const asCut = roundtrip(design, 'gcs').design
      expect(build(asCut)!.faces).toHaveLength(before.faces.length)
    },
  )
}

const cube = build(blank())!
const cubeObj = exportMesh(cube, 10, 'obj')
const objTetra = [
  'v 1000 0 0',
  'v 1001 0 0',
  'v 1000 1 0',
  'v 1000 0 1',
  'f -4 -3 -2',
  'f 1/1/2 2/2/2 4/3/2',
  'f 1//1 3//1 4//1',
  'f 2 3 4',
].join('\n')
it('keeps negative references, ignores shading normals and recenters a translated OBJ', () => {
  const loaded = reconstruct('obj', bytes(objTetra), 'model.obj')
  expect(loaded.warnings.join(' ')).toContain('origin')
  expect(build(loaded.design)!.volume).toBeCloseTo(1 / 6, 10)
  const crlf = cubeObj
    .replaceAll('\n', '\r\n')
    .replace('f 1 2', 'f 1 ' + String.fromCharCode(92) + '\r\n2')
  expect(reconstruct('obj', bytes(crlf), 'Cube.obj').design.tiers).toHaveLength(3)
})
function binaryStl() {
  const tris = build(examples[1])!.faces.flatMap((f) => Array.from(triangles(f)))
  const buf = new Uint8Array(84 + 50 * tris.length)
  buf.set(bytes('solid as first word even though this is binary'))
  const view = new DataView(buf.buffer)
  view.setUint32(80, tris.length, true)
  for (const [i, tri] of tris.entries()) {
    const at = 84 + i * 50
    // Leave normals zero and reverse alternate triangles.
    const points = i % 2 === 1 ? tri.slice().reverse() : tri
    points.flat().forEach((x, j) => view.setFloat32(at + 12 + 4 * j, x * 8, true))
  }
  return buf
}
it('handles binary STL, matching its declared length before the ASCII header', () => {
  const data = binaryStl()
  const { design } = reconstruct('stl', data, 'binary STL.stl')
  expect(build(design)!.faces).toHaveLength(build(examples[1])!.faces.length)
  expect(design.scale).toBeCloseTo(8 * Math.max(...build(examples[1])!.size), 5)
  expect(() => surfaceData('stl', data.slice(1))).toThrow()
  new DataView(data.buffer).setFloat32(96, NaN, true)
  expect(() => reconstruct('stl', data, 'broken.stl')).toThrow(/coordinate/)
})
it('supports DXF drawing units, signed polyface references and 3DFACE triangles', () => {
  const dxf = exportMesh(cube, 2, 'dxf')
  const inch = dxf.replace('$INSUNITS\n70\n4', '$INSUNITS\n70\n1')
  const d = reconstruct('dxf', bytes(inch), 'inch.dxf').design
  expect(build(d)!.size[0] * d.scale).toBeCloseTo(50.8)
  const polyface = [
    0,
    'SECTION',
    2,
    'ENTITIES',
    0,
    'POLYLINE',
    70,
    64,
    ...[
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 0],
      [1, 0, 0],
    ].flatMap(([x, y, z]) => [0, 'VERTEX', 70, 192, 10, x, 20, y, 30, z]),
    ...[
      [1, -2, 3],
      [1, 2, 4],
      [3, 1, 4],
      [4, 3, -2],
    ].flatMap(([i, j, k]) => [0, 'VERTEX', 70, 128, 71, i, 72, j, 73, k, 74, 0]),
    0,
    'SEQEND',
    0,
    'ENDSEC',
    0,
    'EOF',
  ].join('\r\n')
  const poly = reconstruct('dxf', bytes(polyface), 'poly.dxf')
  expect(build(poly.design)!.volume).toBeCloseTo(1 / 6)
  expect(() => surfaceData('dxf', bytes(inch.replace('3DFACE', 'INSERT')))).toThrow()
  expect(() => surfaceData('dxf', bytes(inch.replace('EOF', '')))).toThrow()
})
it('rejects open, non-manifold, concave and disconnected surfaces without inventing planes', () => {
  const faces = cubeObj
    .trim()
    .split('\n')
    .filter((s) => s.startsWith('f '))
  const invalid = [
    cubeObj.replace(faces[0], ''),
    cubeObj + faces[0],
    objTetra.replace('f 2 3 4', 'f 2 3 8'),
  ]
  for (const s of invalid) expect(() => reconstruct('obj', bytes(s), 'x.obj')).toThrow()
  const pyramid = (tip: Vec) =>
    [
      'v 0 0 0',
      'v 2 0 0',
      'v 2 2 0',
      'v 0 2 0',
      'v 1 1 -1',
      'v ' + tip.join(' '),
      ...[1, 2, 3, 4].flatMap((k) => [
        'f ' + k + ' ' + ((k % 4) + 1) + ' 5',
        'f ' + k + ' ' + ((k % 4) + 1) + ' 6',
      ]),
    ].join('\n')
  expect(() => reconstruct('obj', bytes(pyramid([1, 1, -0.5])), 'dent.obj')).toThrow(/concave/)
  const pair =
    objTetra +
    '\n' +
    objTetra
      .split('\n')
      .slice(0, 4)
      .join('\n')
      .replaceAll('1000', '2000')
      .replaceAll('1001', '2001') +
    '\nf 5 6 7\nf 5 6 8\nf 5 7 8\nf 6 7 8'
  expect(() => reconstruct('obj', bytes(pair), 'pair.obj')).toThrow(/connected/)
  const incomplete = exportMesh(cube, 1, 'stl').replace(/endsolid Gem/, '')
  expect(() => surfaceData('stl', bytes(incomplete))).toThrow()
})
it('lists meshes alongside cuts in a folder', async () => {
  const files = surfaces.map((f) => new File([bytes(exportMesh(cube, 2, f))], 'Cube.' + f))
  const list = await folderEntries(files, new AbortController().signal)
  expect(list.map((entry) => entry.file)).toEqual(files)
})
