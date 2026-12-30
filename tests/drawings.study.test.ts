// Optional paired study. Outputs counts only, never geometry or designer data.
import { readFileSync, writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { decode } from './optics-module'
import { folderEntries, type FolderEntry } from '../src/exchange/catalog'
import { readArtwork, thumbFaces } from '../src/exchange/artwork'
import { build } from '../src/core/mesh'
import { crownView } from '../src/core/camera'
import { TAU, type Vec } from '../src/core/math'

function tally() {
  return { exact: 0, within1: 0, within2: 0, within5: 0 }
}
function record(t: ReturnType<typeof tally>, squared: number) {
  t.exact += Number(squared === 0)
  t.within1 += Number(squared <= 1)
  t.within2 += Number(squared <= 4)
  t.within5 += Number(squared <= 25)
}

// Squared, directed vertex Hausdorff distances in the drawing's integer grid.
// One pass over the pairs yields nearest distances for both vertex sets.
function compare(a: Vec[], b: Vec[]) {
  const distances = new Float64Array(b.length).fill(Infinity)
  let ab = 0
  for (const p of a) {
    let best = Infinity
    for (let j = 0; j < b.length; j++) {
      const q = b[j],
        d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2
      if (d < best) best = d
      if (d < distances[j]) distances[j] = d
    }
    ab = Math.max(ab, best)
  }
  let ba = 0
  for (const d of distances) ba = Math.max(ba, d)
  return { ab, ba, both: Math.max(ab, ba) }
}

// Also compare the multiset of undirected edge multisets, one per face.
// This preserves face boundaries and multiplicities even at coincident points.
function edgeSet(loop: Vec[], omitZero: boolean) {
  const vertices = loop.map((v) => v.join(','))
  return vertices
    .map((p, i) => {
      const q = vertices[(i + 1) % vertices.length]
      if (omitZero && p === q) return ''
      return p < q ? p + '/' + q : q + '/' + p
    })
    .filter(Boolean)
    .sort()
    .join('|')
}

const filename = process.env.OGS_DATAVUE
if (filename)
  it('reads every illustration in an optional DataVue II archive', async () => {
    const file = new File([new Uint8Array(readFileSync(filename))], 'collection.zip')
    const images: FolderEntry[] = []
    const entries = await folderEntries([file], new AbortController().signal, images)
    const cuts = new Map<string, FolderEntry[]>(),
      seen = new Set<File>()
    const report = {
      thumbs: 0,
      linkedThumbnails: 0,
      linkedWmf: 0,
      inferredWmf: 0,
      wmf: 0,
      small: 0,
      polygons: 0,
      points: 0,
      empty: 0,
      wide: 0,
      placed: 0,
      skippedRecords: 0,
      filled: 0,
      stroked: 0,
      labels: 0,
      records: 0,
      previews: 0,
      byImage: 0,
      missingWithDrawing: 0,
      paired: 0,
      sameStamp: 0,
      faceCount: 0,
      faceEdges: 0,
      nonzeroEdges: 0,
      toMesh: tally(),
      fromMesh: tally(),
      both: tally(),
      nearest: tally(),
      editorAxes: tally(),
    }
    const failures: string[] = []
    for (const entry of entries) {
      if (entry.artwork) report.previews++
      if (entry.row?.imageMatch) report.byImage++
      if (!entry.file) {
        if (entry.row && entry.artwork) report.missingWithDrawing++
        continue
      }
      if (seen.has(entry.file)) continue
      seen.add(entry.file)
      const key = entry.file.name.toUpperCase()
      const group = cuts.get(key) ?? []
      group.push(entry)
      cuts.set(key, group)
    }
    for (const group of cuts.values()) group.sort((a, b) => (b.stamp ?? 0) - (a.stamp ?? 0))
    const quantize = ([x, y, z]: Vec): Vec => [
      Math.trunc(x * 100 + 0.5),
      Math.trunc(y * 100 + 0.5),
      Math.trunc(z * 100 + 0.5),
    ]
    const round = ([x, y, z]: Vec): Vec => [
      Math.round(x * 100),
      Math.round(y * 100),
      Math.round(z * 100),
    ]
    for (const [i, e] of images.entries()) {
      try {
        const image = e.artwork!
        const a = await readArtwork(image)
        if (a.kind === 'thb') {
          report.thumbs++
          report.polygons += a.loops.length
          report.points += a.points.length - 1
          report.empty += a.empty
          report.wide += a.wide
          if (!a.wide) report.small++
          if (!thumbFaces(a, crownView).length) throw Error('no visible faces')
          const group = cuts.get(image.name.toUpperCase().replace(/\.THB$/, '.ASC')) ?? []
          const match = group.find((x) => x.stamp !== undefined && x.stamp === e.stamp)
          const cut = match ?? group[0]
          if (!cut?.file) continue
          report.paired++
          if (match) {
            report.sameStamp++
            if (group.some((c) => c.stamp === e.stamp && c.file === e.file))
              report.linkedThumbnails++
            else throw new Error('Drawing does not link to the dated schedule')
          }
          const { design: d } = decode('asc', new Uint8Array(await cut.file.arrayBuffer()))
          const m = build(d)!
          const sign = Math.sign(d.exchange!.gear),
            r = (d.exchange!.reference * TAU) / d.gear,
            c = Math.cos(r),
            s = Math.sin(r)
          const orient = ([x, y, z]: Vec): Vec => [sign * (x * c + y * s), x * s - y * c, z]
          const vertices = m.vertices.map(orient),
            points = a.points.slice(1)
          const { ab, ba, both } = compare(points, vertices.map(quantize))
          record(report.toMesh, ab)
          record(report.fromMesh, ba)
          record(report.both, both)
          record(report.nearest, compare(points, vertices.map(round)).both)
          record(report.editorAxes, compare(points, m.vertices.map(quantize)).both)
          if (m.faces.length === a.loops.length) {
            report.faceCount++
            if (!both) {
              const model = m.faces.map((f) => f.points.map(orient).map(quantize))
              const drawing = a.loops.map((l) => l.indices.map((k) => a.points[k]))
              function sameEdges(omitZero: boolean) {
                const mesh = model.map((loop) => edgeSet(loop, omitZero)).sort()
                const stored = drawing.map((loop) => edgeSet(loop, omitZero)).sort()
                return mesh.every((face, j) => face === stored[j])
              }
              if (sameEdges(false)) report.faceEdges++
              if (sameEdges(true)) report.nonzeroEdges++
            }
          }
        } else {
          report.wmf++
          if (e.file) report.linkedWmf++
          if (e.artworkInferred) report.inferredWmf++
          report.placed += Number(a.placed)
          report.records += a.records
          report.skippedRecords += a.skipped
          for (const mark of a.marks) {
            if ('path' in mark) {
              report.filled += Number(mark.fill !== 'none')
              report.stroked += Number(mark.stroke !== 'none')
            } else report.labels++
          }
        }
      } catch (error) {
        failures.push('Picture ' + (i + 1) + ' ' + String(error))
      }
    }
    console.log(JSON.stringify(report), failures.length, failures.slice(0, 3))
    if (process.env.OGS_DRAWINGS_REPORT)
      writeFileSync(process.env.OGS_DRAWINGS_REPORT, JSON.stringify({ report, failures }, null, 2))
    expect(images.length).toBeGreaterThan(0)
    expect(failures).toEqual([])
    expect(report.thumbs + report.wmf).toBe(images.length)
  }, 3600000)
else it.skip('requires OGS_DATAVUE for original drawings', () => {})
