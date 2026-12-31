import { solidsEngine, joinMetal, stl, type Casting, type SolidOptions } from './solids'
import { threeMF } from './package'
import type { Assembly } from './scene'

export interface MetalRequest extends SolidOptions {
  scene: Assembly
  module: WebAssembly.Module
  title: string
  format: 'STL' | '3MF' | 'Inspect'
}
export interface MetalResponse {
  casting?: Casting
  grams?: number
  progress?: number
  bytes?: ArrayBuffer
  error?: string
  volume?: number
  bodies?: number
  shells?: number
  triangles?: number
  messages?: string[]
}
self.onmessage = async ({ data }: MessageEvent<MetalRequest>) => {
  try {
    const engine = await solidsEngine(data.module)
    let last = 0
    const share = data.format === '3MF' ? 0.8 : 1
    const progress = (n: number) => {
      if (n >= last + 0.02 || n === 1) {
        last = n
        self.postMessage({ progress: n })
      }
    }
    const c = joinMetal(engine, data.scene, data, (n) => progress(n * share))
    if (data.format === 'Inspect') {
      self.postMessage({ casting: c })
      return
    }
    const bytes =
      data.format === 'STL'
        ? stl(c)
        : threeMF(c, data.title, (n) => progress(share + n * (1 - share)))
    self.postMessage(
      {
        bytes,
        grams: c.grams,
        volume: c.volume,
        bodies: c.bodies.length,
        shells: c.shells,
        triangles: c.triangles,
        messages: c.messages,
      },
      { transfer: [bytes] },
    )
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : 'Could not build solid metal.' })
  }
}
