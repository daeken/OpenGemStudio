import { expect, it } from 'vitest'
import { readThumb, readMetafile, thumbFaces, readArtwork } from '../src/exchange/artwork'
import { crownView, profileView, pavilionView } from '../src/core/camera'
import { octahedron, lineArt } from './illustrations'

it('orients polygons with mixed winding for all three orthographic views', () => {
  const mesh = readThumb(octahedron())
  expect(mesh.points).toHaveLength(7)
  expect(mesh.points.at(-1)).toEqual([0, 0, -80])
  expect(mesh.loops).toHaveLength(8)
  for (const { normal, octant } of mesh.loops) {
    for (let axis = 0; axis < 3; axis++) expect(normal[axis] < 0).toBe(!!(octant & (1 << axis)))
    expect(Math.hypot(...normal)).toBeCloseTo(1)
  }
  for (const v of [crownView, pavilionView, profileView]) {
    const faces = thumbFaces(mesh, v)
    expect(faces).toHaveLength(4)
    for (const f of faces) expect(f.d).toMatch(/^M[.\d ]+L[.\d ]+L[.\d ]+Z$/)
  }
})
it('distinguishes extended indices, empty slots and the final marker', async () => {
  const bytes = octahedron({ extended: true, empty: true })
  const drawing = await readArtwork(new File([bytes], 'sample.ThB'))
  expect(drawing).toMatchObject({ kind: 'thb', wide: 8, empty: 1 })
  const pad = new Uint8Array(bytes.length + 2)
  pad.set(bytes, 1)
  const a = readThumb(pad.subarray(1, bytes.length + 1))
  expect(a.loops[0].indices).toEqual([256, 3, 5])
  expect(a.loops.length).toBe(8)
  expect(thumbFaces(a, crownView)).toEqual(thumbFaces(readThumb(octahedron()), crownView))
})
it('rejects broken counts, origin, face codes, indices, closures and trailers', () => {
  const data = octahedron()
  for (const [i, v] of [
    [0, 0],
    [1, 254],
    [2, 0],
    [4, 127],
    [25, 8],
    [33, 7],
    [33, 0],
    [34, 1],
    [35, 3],
    [36, 0],
    [64, 255],
    [65, 0],
  ]) {
    const b = data.slice()
    b[i] = v
    expect(() => readThumb(b)).toThrow(/thumbnail/)
  }
  for (let n = 0; n < data.length; n++) expect(() => readThumb(data.slice(0, n))).toThrow()
  expect(() => readThumb(Uint8Array.from([...data, 255]))).toThrow()
})
it.each([true, false])(
  'previews polygons, polylines, grouped polygons and plain label text with placeable = %s',
  async (placed) => {
    const data = lineArt(placed)
    const shape = readMetafile(data)
    expect(shape.records).toBe(10)
    expect(shape.placed).toBe(placed)
    expect(shape.marks.map((m) => ('path' in m ? m.path : '')).join('')).toBe(
      'M50 3L94 62L6 62ZM6 62L50 104L94 62M10 60L50 8L40 60ZM90 60L50 8L60 60Z',
    )
    expect(shape.marks.at(-1)).toMatchObject({
      x: 42,
      y: 117,
      size: 9,
      value: '<B>',
      weight: 400,
      anchor: 'start',
      baseline: 'alphabetic',
    })
    expect(await readArtwork(new File([data], 'view.WMF'))).toEqual(shape)
  },
)
it('rejects incorrect WMF checksums, lengths and incomplete records', async () => {
  const b = lineArt(true)
  b[8] ^= 1
  expect(() => readMetafile(b)).toThrow(/WMF/)
  const bytes = lineArt(false)
  for (const [i, v] of [
    [0, 3],
    [2, 5],
    [6, 0],
    [18, 0],
    [28, 250],
    [44, 12],
    [bytes.length - 2, 7],
  ]) {
    const data = bytes.slice()
    data[i] = v
    expect(() => readMetafile(data)).toThrow(/WMF/)
  }
  for (let n = 0; n < bytes.length; n++) expect(() => readMetafile(bytes.slice(0, n))).toThrow()
  await expect(readArtwork(new File([bytes], 'view.txt'))).rejects.toThrow(/drawing/)
})

it('uses selected objects in paint order, reuses slots and keeps holes in one path', () => {
  const drawing = readMetafile(lineArt(true, true))
  expect(drawing.skipped).toBe(0)
  expect(drawing.marks).toHaveLength(4)
  expect(drawing.marks[0]).toMatchObject({ fill: '#4591cc', stroke: 'none', rule: 'evenodd' })
  expect(drawing.marks[1]).toMatchObject({ fill: 'none', stroke: '#142135', width: 2 })
  expect(drawing.marks[2]).toMatchObject({
    fill: '#dc8328',
    stroke: '#142135',
    width: 2,
    rule: 'nonzero',
    path: 'M10 60L50 8L40 60ZM90 60L50 8L60 60Z',
  })
  expect(drawing.marks[3]).toMatchObject({
    value: '<B>',
    size: 9,
    weight: 700,
    color: '#000000',
    anchor: 'middle',
    baseline: 'alphabetic',
  })
})

it('checks object table bounds, record sizes and selection of missing resources', () => {
  const original = lineArt(false, true)
  const view = new DataView(original.buffer)
  const records: number[] = []
  for (let start = 18; start < original.length; start += 2 * view.getUint32(start, true))
    records.push(start)
  for (const [pos, value] of [
    [10, 1],
    [10, 3000],
    [records[2], 5],
    [records[3] + 6, 4],
    [records[5] + 6, 2],
    [records[9] + 6, 99],
    [records[13] + 6, 3],
  ]) {
    const data = original.slice()
    new DataView(data.buffer).setUint16(pos, value, true)
    expect(() => readMetafile(data)).toThrow(/WMF/)
  }
  const odd = original.slice()
  new DataView(odd.buffer).setUint16(records[2] + 6, 2, true)
  expect(readMetafile(odd).skipped).toBe(1)
})
