// Optional comparisons with public schedules. No third-party designs ship with the studio.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { decode } from './optics-module'
import { folderEntries } from '../src/exchange/catalog'
import type { ExchangeFormat } from '../src/exchange/read'
import { build } from '../src/core/mesh'
import { deserialize, serialize } from '../src/core/project'
import type { Design } from '../src/core/types'
import { sub, dist, mul } from '../src/core/math'
import { assemble } from '../src/jewelry/build'
import { point } from '../src/jewelry/geometry'
import { kinds, lines, piece, restyle, initialBook, type Piece } from '../src/jewelry/model'

const styles = kinds.flatMap((k) => lines[k].map((s) => restyle(piece(k), s)))

function checkMounted(design: Design, pieces: Piece[]) {
  const { vertices } = build(design)!
  const reference = vertices.map((v) => mul(sub(v, vertices[0]), design.scale))
  let max = 0
  for (const p of pieces) {
    const jewelry = { ...initialBook(), pieces: [p] }
    const d = deserialize(serialize({ ...design, jewelry }))
    const s = assemble(d, d.jewelry!)
    const mount = s.stations.find((v) => v.id === 0)!
    const gem = s.parts[mount.part]
    const v = s.forms[gem.form].positions
    // Compare each vertex in the cut's local coordinates. Only the origin
    // shifts to the girdle, before the piece's world transform is applied.
    const origin = point(v, 0)
    const error = Math.max(...reference.map((target, i) => dist(sub(point(v, i), origin), target)))
    expect(gem.gem).toBe(true)
    expect(v.length).toBe(vertices.length * 3)
    expect(error, design.title + ' · ' + p.kind + ' · ' + p.style).toBeLessThan(1e-5)
    expect(s.box.size.every(Number.isFinite)).toBe(true)
    expect(s.carats).toBeGreaterThan(0)
    expect(s.metal).toBeGreaterThan(0)
    max = Math.max(max, error)
  }
  return max
}
const source = process.env.OGS_SAMPLES
const archive = process.env.OGS_DATAVUE
if (source) {
  const samples = readdirSync(source).filter((s) => /\.(gem|asc|gcs|psdd)$/i.test(s))
  for (const name of samples)
    it(
      'preserves the stone from ' + name + ' in every style',
      () => {
        const format = name.split('.').pop()!.toLowerCase() as ExchangeFormat
        const { design } = decode(format, readFileSync(join(source, name)))
        checkMounted(design, styles)
      },
      60000,
    )
}
if (archive)
  it('preserves archived cuts across a rotation of jewelry styles', async () => {
    const file = new File([new Uint8Array(readFileSync(archive))], 'collection.zip')
    const entries = await folderEntries([file], new AbortController().signal)
    const files = new Set(entries.flatMap((e) => (e.file ? [e.file] : [])))
    expect(files.size).toBeGreaterThan(0)
    let max = 0,
      index = 0
    for (const f of files) {
      const { design } = decode('asc', new Uint8Array(await f.arrayBuffer()))
      max = Math.max(max, checkMounted(design, [styles[index++ % styles.length]]))
    }
    console.log({ files: files.size, styles: styles.length, maxDisplacementMm: max })
  }, 3600000)
if (!source && !archive)
  it.skip('requires OGS_SAMPLES or OGS_DATAVUE to compare mounted cuts', () => {})
