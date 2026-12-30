import type { Tile } from './render.worker'
import { Renderer, type Scene } from '../core/render'

interface Job {
  tile: Tile
  priority: number
  signal?: AbortSignal
  resolve: (pixels: Uint8ClampedArray) => void
  reject: (reason: Error) => void
}

const queue: Job[] = []
const idle: Worker[] = []
let started = false
let fallback = false
function launch() {
  if (started) return
  started = true
  try {
    const n = Math.min(4, Math.max(1, Math.floor((navigator.hardwareConcurrency || 4) / 2)))
    for (let i = 0; i < n; i++) {
      idle.push(new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' }))
    }
  } catch {
    fallback = true
  }
}

function runLocal(job: Job) {
  const { scene, width, start, end, draft, samples } = job.tile
  try {
    job.resolve(new Renderer(scene).render(width, start, end, draft, samples))
  } catch (error) {
    job.reject(error as Error)
  }
}

function dispatch() {
  while (queue.length && (idle.length || fallback)) {
    const job = queue.shift()!
    if (job.signal?.aborted) {
      job.reject(new DOMException('Cancelled', 'AbortError'))
      continue
    }
    if (fallback) {
      setTimeout(() => {
        runLocal(job)
        dispatch()
      }, 0)
      return
    }
    const worker = idle.pop()!
    worker.onmessage = ({ data }: MessageEvent<Uint8ClampedArray>) => {
      job.resolve(data)
      idle.push(worker)
      dispatch()
    }
    worker.onerror = (e) => {
      e.preventDefault()
      worker.terminate()
      fallback = true
      runLocal(job)
      dispatch()
    }
    worker.postMessage(job.tile)
  }
}

/** Cancellable scanline jobs. Fast interaction tiles get priority over stills. */
export async function renderFrame(
  scene: Scene,
  width: number,
  options: {
    draft?: boolean
    signal?: AbortSignal
    samples?: number
    priority?: number
  } = {},
) {
  launch()
  const { draft = false, samples = 1, priority = draft ? 10 : 1, signal } = options
  const out = new Uint8ClampedArray(width * width * 4)
  const rows = draft ? Math.ceil(width / 3) : Math.max(8, Math.ceil(16000 / width))
  const jobs: Promise<void>[] = []
  for (let y = 0; y < width; y += rows) {
    const tile: Tile = { scene, width, start: y, end: Math.min(width, y + rows), draft, samples }
    jobs.push(
      new Promise<void>((resolve, reject) => {
        queue.push({
          tile,
          priority,
          signal,
          reject,
          resolve: (pixels) => {
            out.set(pixels, y * width * 4)
            resolve()
          },
        })
      }),
    )
  }
  queue.sort((a, b) => b.priority - a.priority)
  dispatch()
  await Promise.all(jobs)
  signal?.throwIfAborted()
  return new ImageData(out, width, width)
}
