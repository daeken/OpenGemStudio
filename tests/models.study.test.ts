// Optional boundary-recovery study. Read the archived cuts, write _our_
// surfaces, then infer schedules without reading any of the original tiers.
import { readFileSync, writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { decode } from './optics-module'
import { folderEntries } from '../src/exchange/catalog'
import { exportMesh } from '../src/core/export'
import { build } from '../src/core/mesh'
import { reconstruct } from '../src/exchange/reconstruct'
import { surfaces } from '../src/exchange/surface'
import { dot, mul, sub } from '../src/core/math'
import type { Mesh } from '../src/core/types'

function excess(a: Mesh, b: Mesh) {
  const points = a.vertices.map((v) => mul(sub(v, a.center), 1 / a.size[0]))
  let worst = 0
  for (const face of b.faces) {
    const offset = (face.offset - dot(face.normal, b.center)) / b.size[0]
    for (const p of points) worst = Math.max(worst, dot(p, face.normal) - offset)
  }
  return worst
}
const filename = process.env.OGS_DATAVUE
if (filename && process.env.OGS_SURFACES)
  it('fits own surface exports from a local collection', async () => {
    const file = new File([new Uint8Array(readFileSync(filename))], 'collection.zip')
    const entries = await folderEntries([file], new AbortController().signal)
    const files = new Set(entries.flatMap((e) => (e.file ? [e.file] : [])))
    const stats = () => ({ ok: 0, faceMatches: 0, exceptions: 0, volume: 0, excess: 0 })
    const summary = { obj: stats(), stl: stats(), dxf: stats() }
    const problems: Record<string, string[]> = {}
    const encoder = new TextEncoder()
    let i = 0
    for (const cut of files) {
      const { design: d } = decode('asc', new Uint8Array(await cut.arrayBuffer()))
      const a = build(d)!
      for (const kind of surfaces) {
        try {
          const bytes = encoder.encode(exportMesh(a, d.scale, kind))
          const { design: recovered } = reconstruct(kind, bytes, 'Temp.' + kind)
          const b = build(recovered)!
          const volume = Math.abs(1 - (b.volume * recovered.scale ** 3) / (a.volume * d.scale ** 3))
          const e = Math.max(excess(a, b), excess(b, a))
          const stat = summary[kind]
          stat.excess = Math.max(stat.excess, e)
          stat.volume = Math.max(stat.volume, volume)
          stat.faceMatches += Number(a.faces.length === b.faces.length)
          stat.ok++
        } catch (e) {
          const issue = e instanceof Error ? e.message : String(e)
          summary[kind].exceptions++
          ;(problems[issue] ??= []).push(cut.name + '-' + kind)
        }
      }
      if (++i % 500 === 0) console.log(i, JSON.stringify(summary))
    }
    console.log('Totals', JSON.stringify(summary))
    const path = process.env.OGS_SURFACE_REPORT
    if (path) writeFileSync(path, JSON.stringify({ files: files.size, summary, problems }, null, 2))
    expect(files.size).toBeGreaterThan(0)
    for (const slot of Object.values(summary)) {
      expect(slot.exceptions).toBe(0)
      expect(slot.ok).toBe(files.size)
      expect(slot.faceMatches).toBe(files.size)
      expect(slot.excess).toBeLessThan(1e-4)
      expect(slot.volume).toBeLessThan(2e-4)
    }
  }, 7200000)
else it.skip('requires OGS_DATAVUE and OGS_SURFACES for surface reconstruction', () => {})
