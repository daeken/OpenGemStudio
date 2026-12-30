import { readFileSync } from 'node:fs'
import { initSync as initEditor, decode_psdd } from '../src/optics/bindings/psdd.js'
import { initSync, decode_file } from '../src/optics/bindings/pleochroma.js'
import { fromSchedule, type ExchangeFormat } from '../src/exchange/read'
import { exchangeFile } from '../src/exchange/write'
import type { Design } from '../src/core/types'
initSync({ module: readFileSync('src/optics/bindings/pleochroma_bg.wasm') })
initEditor({ module: readFileSync('src/optics/bindings/psdd_bg.wasm') })
export const decode = (kind: ExchangeFormat, bytes: Uint8Array) =>
  fromSchedule(
    JSON.parse(kind === 'psdd' ? decode_psdd(bytes) : decode_file(kind, bytes)),
    'Test.' + kind,
  )
export const roundtrip = (d: Design, kind: ExchangeFormat) =>
  decode(kind, exchangeFile(d, kind).bytes)
