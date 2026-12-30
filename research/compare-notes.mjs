// One-off regression control for the ASC adapter. Run from the full git
// checkout with a local directory of the uncompressed DataVue stores.
// Only aggregate measurements are emitted.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual as equal } from 'node:util'
import { readDirectory } from '../src/exchange/store.ts'
import * as before from '../src/optics/bindings/pleochroma.js?reference'
import * as after from '../src/optics/bindings/pleochroma.js'

const source = process.argv[2]
if (!source) throw Error('Specify the directory containing GA*.STO files.')
const root = new URL('../', import.meta.url)
const version = 'be7f8270c975ccc0178e7a4aa0b585327d18264c'
const wasm = 'src/optics/bindings/pleochroma_bg.wasm'
const original = execFileSync('git', ['show', version + ':' + wasm], {
  cwd: root,
  maxBuffer: 8_000_000,
})
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
if (digest(original) !== 'a2bd74140d2b1e3adbe5aae72c6a0f439b375440f99e86faaafe956609f40bab')
  throw Error('Unexpected baseline adapter.')
const current = readFileSync(new URL(wasm, root))
// Both binaries use the same JS bindings. The separate ES module identities
// ensure that initSync does not return its cached instance to the other read.
before.initSync({ module: original })
after.initSync({ module: current })
const decoder = new TextDecoder('windows-1252')
const counts = {
  baseline: version,
  before: digest(original),
  after: digest(current),
  schedules: 0,
  diagnostics: 0,
  restored: 0,
}
for (const name of readdirSync(source)
  .filter((n) => /^GA.*\.STO$/i.test(n))
  .sort()) {
  const files = readDirectory(readFileSync(join(source, name)))
  if (!files) throw Error('Expected a packed design store.')
  for (const { name, bytes } of files) {
    if (!name.toLowerCase().endsWith('.asc')) continue
    const old = JSON.parse(before.decode_file('asc', bytes))
    const next = JSON.parse(after.decode_file('asc', bytes))
    counts.schedules++
    if (!equal(old.warnings, next.warnings)) counts.diagnostics++
    delete old.warnings
    delete next.warnings
    for (const [i, tier] of next.tiers.entries()) {
      if (old.tiers[i]?.note === '' && tier.note) {
        if (
          !decoder
            .decode(bytes)
            .split(/\r?\n/)
            .some((line) => line.trim() === tier.note)
        )
          throw Error('A recovered note has no exact source line.')
        counts.restored++
        delete old.tiers[i].note
        delete tier.note
      }
    }
    if (!equal(old, next)) throw Error('Unexpected change to schedule ' + counts.schedules)
  }
}
if (!counts.schedules) throw Error('No ASC schedules found.')
console.log(JSON.stringify(counts, null, 2))
