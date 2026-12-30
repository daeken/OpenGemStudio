// Optional local DataVue study. No designs or archive contents are bundled.
import { readFileSync, writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { decode, roundtrip } from './optics-module'
import { folderEntries } from '../src/exchange/catalog'
import { build, ROUGH } from '../src/core/mesh'
import { allFormats } from '../src/exchange/read'

import { dot, mul, sub } from '../src/core/math'
import type { Mesh } from '../src/core/types'

// Compare normalized convex bodies using the actual face directions in both
// meshes. A redundant vertex along a shared edge does not change the cut.
function excess(a: Mesh, b: Mesh) {
  const vertices = a.vertices.map((v) => mul(sub(v, a.center), 1 / a.size[0]))
  let worst = 0
  for (const f of b.faces) {
    const d = (f.offset - dot(f.normal, b.center)) / b.size[0]
    for (const p of vertices) worst = Math.max(worst, dot(p, f.normal) - d)
  }
  return worst
}

const filename = process.env.OGS_DATAVUE
if (filename)
  it('reconstructs the DataVue schedules in a local ZIP', async () => {
    const file = new File([new Uint8Array(readFileSync(filename))], 'collection.zip')
    const entries = await folderEntries([file], new AbortController().signal)
    const files = new Set<File>()
    const problems: Record<string, string[]> = {},
      review: Record<string, string[]> = {}
    const add = (why: string, path: string) => {
      ;(problems[why] ??= []).push(path)
    }
    let ok = 0,
      open = 0,
      warnings = 0,
      faces = 0,
      facets = 0,
      passes = 0
    const stamps = new Map<string, number>()
    const labels = new Set(entries.filter((e) => e.row?.description).map((e) => e.row))
    const outline43: Record<string, { ratio: number; facets: number }> = {}
    const maxError = { gcs: 0, asc: 0, gem: 0, psdd: 0 },
      maxExcess = { ...maxError }
    for (const entry of entries) {
      if (!entry.file) {
        if (entry.issue) add(entry.issue, entry.path)
        continue
      }
      if (files.has(entry.file)) continue
      files.add(entry.file)
      stamps.set(entry.file.name, Math.max(entry.stamp || 0, stamps.get(entry.file.name) || 0))
      try {
        const loaded = decode('asc', new Uint8Array(await entry.file.arrayBuffer()))
        const d = loaded.design,
          mesh = build(d)!
        if (loaded.warnings.length) {
          warnings++
          for (const w of loaded.warnings) (review[w] ??= []).push(entry.path)
        }
        if (mesh.faces.some((f) => f.tier === ROUGH)) open++
        if (/^PC43\d{3}\.ASC$/i.test(entry.file.name))
          outline43[entry.file.name] = {
            ratio: mesh.size[1] / mesh.size[0],
            facets: mesh.faces.length,
          }
        faces += mesh.faces.length
        facets += d.tiers.reduce((n, t) => n + t.indices.length, 0)
        ok++
        if (process.env.OGS_DV_ROUNDTRIP)
          for (const kind of allFormats) {
            try {
              const b = build(roundtrip(d, kind).design)!
              const error = Math.abs(
                1 - b.volume / b.size[0] ** 3 / (mesh.volume / mesh.size[0] ** 3),
              )
              maxError[kind] = Math.max(error, maxError[kind])
              const delta = Math.max(excess(mesh, b), excess(b, mesh))
              maxExcess[kind] = Math.max(maxExcess[kind], delta)
              if (!(error < 1e-5)) add(kind + ' volume', entry.path)
              else if (!(delta < 1e-5)) add(kind + ' half-space', entry.path)
              else passes++
            } catch (e) {
              add(kind + ' · ' + String(e), entry.path)
            }
          }
      } catch (e) {
        add(String(e), entry.path)
      }
    }
    const report = {
      entries: entries.length,
      headings: labels.size,
      files: files.size,
      distinct: stamps.size,
      catalogOnly: entries.filter((e) => !e.file && e.row).length,
      ok,
      open,
      warnings,
      faces,
      facets,
      passes,
      maxError,
      maxExcess,
    }
    console.log(JSON.stringify(report))
    if (process.env.OGS_DV_REPORT)
      writeFileSync(
        process.env.OGS_DV_REPORT,
        JSON.stringify({ report, problems, review, outline43 }, null, 2),
      )
    expect(files.size).toBeGreaterThan(0)
    expect(ok).toEqual(files.size)
    expect(Object.keys(problems)).toEqual([])
  }, 3600000)
else it.skip('requires OGS_DATAVUE for the legacy collection', () => {})
