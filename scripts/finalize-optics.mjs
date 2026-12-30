import { readFile, writeFile } from 'node:fs/promises'
// Our worker receives a compiled module. Bundlers should never resolve a
// second copy of it relative to the inline worker's blob URL.
const name = process.argv[2]
if (!['pleochroma', 'psdd'].includes(name)) throw Error('Unknown module')
const file = new URL('../src/optics/bindings/' + name + '.js', import.meta.url)
const src = await readFile(file, 'utf8')
const out = src.replace(
  "module_or_path = new URL('" + name + "_bg.wasm', import.meta.url);",
  "throw new Error('Pass the compiled module.');",
)
if (src === out) throw new Error('Unexpected wasm-bindgen wrapper. Inspect the default loader.')
await writeFile(file, out)
