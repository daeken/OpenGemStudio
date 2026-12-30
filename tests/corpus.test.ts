// Optional independent public samples, kept out of the app. See research/README.md.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it, afterAll } from 'vitest'
import { decode, roundtrip } from './optics-module'
import { type ExchangeFormat, formats, allFormats } from '../src/exchange/read'
import { build } from '../src/core/mesh'
import { sub, dist, mul } from '../src/core/math'
import type { Design } from '../src/core/types'
import { brilliant, examples } from '../src/core/designs'
import { rotate } from '../src/core/transform'
import { exchangeFile } from '../src/exchange/write'
import { reconstruct } from '../src/exchange/reconstruct'
import { surfaces, surfaceData } from '../src/exchange/surface'

function compare(a: Design, b: Design) {
  const p = build(a)!,
    q = build(b)!
  const toWidth = (m: typeof p) => m.vertices.map((v) => mul(sub(v, m.center), 1 / m.size[0]))
  const nearest = (x: typeof p, y: typeof p) => {
    const target = toWidth(y)
    return Math.max(...toWidth(x).map((v) => Math.min(...target.map((w) => dist(v, w)))))
  }
  const error = Math.max(nearest(p, q), nearest(q, p))
  const volume = Math.abs(1 - q.volume / q.size[0] ** 3 / (p.volume / p.size[0] ** 3))
  return { error, volume }
}
const source = process.env.OGS_SAMPLES
if (source) {
  const files: Record<string, unknown> = {},
    pairs: Record<string, unknown> = {},
    desktop: Record<string, unknown> = {}
  afterAll(() => {
    const output = process.env.OGS_SAMPLE_REPORT
    if (output) writeFileSync(output, JSON.stringify({ files, pairs, desktop }, null, 2))
  })
  if (process.env.OGS_PROBES)
    it('generates original test cuts for a desktop check', () => {
      const original = rotate(brilliant(), 2, 1)
      original.tiers[1].frosted = [original.tiers[1].indices[1]]
      for (const [name, cut] of [
        ['Arrow', rotate(examples[8], 8)],
        ['Twist', original],
        ['Pear', examples[8]],
        ['Round', brilliant()],
      ] as const) {
        for (const kind of formats) {
          const d = {
            ...cut,
            title: name + ' ' + kind.toUpperCase(),
            author: 'OpenGemStudio',
            notes: 'Asymmetric export check',
          }
          writeFileSync(
            join(process.env.OGS_PROBES!, name + '.' + kind),
            exchangeFile(d, kind).bytes,
          )
        }
      }
      console.log(original.tiers.map((t) => [t.label, t.side, t.indices]))
    })
  const saved = process.env.OGS_DESKTOP
  if (saved && process.env.OGS_MESH_DESKTOP)
    for (const kind of surfaces)
      it('fits a desktop ' + kind + ' back to planes', () => {
        const file = 'StudioRef.' + kind
        const input = readFileSync(join(saved, file))
        const polygons = surfaceData(kind, input).polygons
        const { design: d } = reconstruct(kind, input, file)
        const m = build(d)!
        const result = compare(rotate(examples[8], 8), d)
        desktop[kind] = {
          bytes: input.length,
          polygons: polygons.length,
          faces: m.faces.length,
          tiers: d.tiers.length,
          points: new Set(polygons.flat().map((p) => p.join(','))).size,
          modelWidth: m.size[0] * d.scale,
          ...result,
        }
        console.log(kind, desktop[kind])
        expect(m.faces).toHaveLength(61)
        expect(result.error).toBeLessThan(1e-4)
        expect(result.volume).toBeLessThan(1e-4)
      })
  if (saved)
    for (const kind of formats)
      it('checks the desktop return file in ' + kind, () => {
        const input = readFileSync(join(saved, 'StudioRef.' + kind))
        const { design: d, warnings } = decode(kind, input)
        const m = build(d)!
        const result = compare(rotate(examples[8], 8), d)
        desktop[kind] = {
          bytes: input.length,
          faces: m.faces.length,
          tiers: d.tiers.length,
          gear: d.gear,
          ratio: m.size[1] / m.size[0],
          warnings,
          ...result,
        }
        console.log(JSON.stringify({ kind, ...result, faces: m.faces.length, warnings }))
        expect(m.faces).toHaveLength(61)
        expect(result.volume).toBeLessThan(1e-5)
        expect(result.error).toBeLessThan(1e-4)
      })
  const read = (name: string) =>
    decode(name.split('.').pop()!.toLowerCase() as ExchangeFormat, readFileSync(join(source, name)))
  const samples = readdirSync(source).filter((s) => /\.(gem|asc|gcs|psdd)$/i.test(s))
  for (const name of samples)
    it('checks ' + name, () => {
      const { design: d, warnings } = read(name)
      const m = build(d)!
      const errors = allFormats.map((f) => compare(d, roundtrip(d, f).design))
      files[name] = {
        faces: m.faces.length,
        tiers: d.tiers.length,
        warnings: warnings.length,
        roundTrips: Object.fromEntries(allFormats.map((f, i) => [f, errors[i]])),
      }
      console.log(
        JSON.stringify({ name, faces: m.faces.length, tiers: d.tiers.length, warnings, errors }),
      )
      for (const result of errors) {
        expect(result.volume).toBeLessThan(1e-5)
        expect(result.error).toBeLessThan(1e-4)
      }
    })
  for (const name of samples.filter(
    (s) => s.endsWith('.gem') && samples.includes(s.replace(/\.gem$/, '.asc')),
  ))
    it('pairs ' + name, () => {
      const gem = read(name).design,
        asc = read(name.replace(/\.gem$/, '.asc')).design
      const result = compare(gem, asc)
      pairs[name] = result
      console.log(JSON.stringify({ pair: name, ...result }))
      expect(result.volume).toBeLessThan(1e-5)
      expect(result.error).toBeLessThan(1e-4)
    })
} else it.skip('requires OGS_SAMPLES for independent public examples', () => {})
