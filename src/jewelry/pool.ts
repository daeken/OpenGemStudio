import { spectralPass } from './spectral'
import Thread from './preview.worker?worker&inline'
import type { Tile } from './preview.worker'
import { opticsModule } from '../optics/module'
import { Kernel, sceneData } from './kernel'
import { cameraData, frame, type Studio } from './camera'
import type { Assembly } from './scene'

export interface Picture {
  image: ImageData
  ids: Uint32Array
}
interface Request {
  signal: AbortSignal
  run: (w: Lane) => Promise<void>
  cancel: () => void
}
interface Lane {
  worker?: Worker
  local?: Kernel
  last?: Float32Array
  started: boolean
  busy: boolean
  stop?: () => void
}

const abort = () => new DOMException('Canceled', 'AbortError')
export class PreviewPool {
  private lanes: Lane[] = []
  private jobs: Request[] = []
  private inputs = new WeakMap<Assembly, Float32Array>()
  private closed = false
  private init() {
    const count = Math.min(4, Math.max(1, Math.floor((navigator.hardwareConcurrency || 4) / 2)))
    for (let i = 0; i < count; i++) {
      try {
        this.lanes.push({ worker: new Thread(), started: false, busy: false })
      } catch {
        if (!i) this.lanes.push({ started: false, busy: false })
        break
      }
    }
  }
  private pump() {
    for (const lane of this.lanes) {
      if (lane.busy) continue
      let job = this.jobs.shift()
      while (job?.signal.aborted) {
        job.cancel()
        job = this.jobs.shift()
      }
      if (!job) return
      lane.busy = true
      void job.run(lane).finally(() => {
        lane.busy = false
        this.pump()
      })
    }
  }
  private send(lane: Lane, t: Tile, module: WebAssembly.Module, scene: Float32Array) {
    return new Promise<ArrayBuffer>((resolve, reject) => {
      lane.stop = () => reject(abort())
      const worker = lane.worker
      function local() {
        if (!lane.local) {
          lane.local = new Kernel(module)
          lane.last = undefined
        }
        if (lane.last !== scene) {
          lane.local.load(scene)
          lane.last = scene
        }
        resolve(lane.local.draw(t.camera, t.width, t.y, t.rows, t.aa))
      }
      const runLocal = () =>
        setTimeout(() => {
          try {
            if (this.closed) reject(abort())
            else local()
          } catch (e) {
            reject(e)
          }
        }, 0)
      if (!worker) {
        runLocal()
        return
      }
      if (!lane.started) t.module = module
      if (lane.last !== scene) t.scene = scene
      worker.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
        lane.started = true
        lane.last = scene
        resolve(data)
      }
      const fallback = () => {
        worker.terminate()
        lane.worker = undefined
        runLocal()
      }
      worker.onerror = (e) => {
        e.preventDefault()
        fallback()
      }
      try {
        worker.postMessage(t)
      } catch {
        fallback()
      }
    })
  }
  close() {
    this.closed = true
    this.lanes.forEach((l) => {
      l.worker?.terminate()
      l.stop?.()
    })
    this.lanes = []
    this.jobs.splice(0).forEach((j) => j.cancel())
  }
  async render(
    s: Assembly,
    view: Studio,
    width: number,
    height: number,
    signal: AbortSignal,
    {
      quality = 2,
      aa = 1,
      fill = 0.83,
      progress,
      samples = 8,
    }: {
      samples?: number
      quality?: number
      aa?: number
      fill?: number
      progress?: (n: number) => void
    } = {},
  ): Promise<Picture> {
    const module = await opticsModule('jewelry')
    if (this.closed || signal.aborted) throw abort()
    if (!this.lanes.length) this.init()
    const scene = this.inputs.get(s) ?? sceneData(s)
    this.inputs.set(s, scene)
    const lens = frame(s, view, width, height, fill)
    const spectral = quality > 1 && view.display === 'Spectral'
    const camera = cameraData(lens, view, quality)
    const ids = new Uint32Array(width * height)
    const pixels = new Uint8ClampedArray(width * height * 4)
    const stride = Math.max(
      1,
      Math.min(Math.ceil(height / (3 * this.lanes.length)), Math.ceil(8500 / (width * aa))),
    )
    let done = 0
    const tasks: Promise<void>[] = []
    for (let y = 0; y < height; y += stride) {
      const rows = Math.min(stride, height - y)
      tasks.push(
        new Promise<void>((resolve, reject) => {
          this.jobs.push({
            signal,
            cancel: () => reject(abort()),
            run: async (lane) => {
              try {
                const data = await this.send(lane, { camera, width, y, rows, aa }, module, scene)
                if (signal.aborted) throw abort()
                pixels.set(new Uint8ClampedArray(data, 0, width * rows * 4), width * y * 4)
                ids.set(new Uint32Array(data, width * rows * 4), width * y)
                done += rows
                progress?.((done / height) * (spectral ? 0.25 : 1))
                resolve()
              } catch (e) {
                reject(e)
              }
            },
          })
        }),
      )
    }
    this.pump()
    await Promise.all(tasks)
    if (signal.aborted) throw abort()
    const result = { image: new ImageData(pixels, width, height), ids }
    if (spectral)
      await spectralPass(s, lens, result, signal, samples, (n) => progress?.(0.25 + 0.75 * n))
    return result
  }
}
