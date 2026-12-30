import { decode_file, initSync } from '../optics/bindings/pleochroma.js'
import { isSurface, type SurfaceFormat } from '../exchange/surface'
import { reconstruct } from '../exchange/reconstruct'
import { fromSchedule, type ExchangeFormat } from '../exchange/read'
import { thumbnail } from '../exchange/thumbnail'
import { deserialize } from '../core/project'

import { decode_psdd, initSync as initEditor } from '../optics/bindings/psdd.js'
self.onmessage = ({
  data,
}: {
  data: {
    module?: WebAssembly.Module
    name: string
    kind: 'ogs' | ExchangeFormat | SurfaceFormat
    bytes: ArrayBuffer
    summary: boolean
  }
}) => {
  try {
    const { kind, bytes, name } = data
    if (data.module) (kind === 'psdd' ? initEditor : initSync)({ module: data.module })
    const result =
      kind === 'ogs'
        ? { design: deserialize(new TextDecoder().decode(bytes)), warnings: [] }
        : isSurface(kind)
          ? reconstruct(kind, new Uint8Array(bytes), name)
          : fromSchedule(
              JSON.parse(
                kind === 'psdd'
                  ? decode_psdd(new Uint8Array(bytes))
                  : decode_file(kind, new Uint8Array(bytes)),
              ),
              name,
            )
    self.postMessage({ result: data.summary ? thumbnail(result.design) : result })
  } catch (error) {
    self.postMessage({
      error: String(error instanceof Error ? error.message : error).slice(0, 500),
    })
  }
}
