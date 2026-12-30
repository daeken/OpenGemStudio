import PleochromaWorker from '../workers/pleochroma.worker?worker&inline'
import { initSync, catalog } from './bindings/pleochroma.js'
import { opticsModule } from './module'
import type { Design } from '../core/types'
import type { Scene } from '../core/render'
import { defaultSpectrum, sceneFor } from './scene'
import type { SpectralScene, SpectralJob, SpectralResult, Catalog, Metrics } from './scene'

let optics: Catalog | undefined
export async function opticalCatalog(): Promise<Catalog> {
  if (optics) return optics
  const module = await opticsModule()
  initSync({ module })
  return (optics = JSON.parse(catalog()) as Catalog)
}

interface RenderTarget {
  canvas: HTMLCanvasElement
  scene: SpectralScene
  side: number
  samples: number
  metrics?: (m: Metrics) => void
  progress: (fraction: number) => void
  signal: AbortSignal
}

export async function spectralRender({
  scene,
  side,
  samples,
  metrics,
  progress,
  canvas,
  signal,
}: RenderTarget) {
  const module = await opticsModule()
  signal.throwIfAborted()
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('This browser could not create a drawing surface.')
  const workers = Math.max(
    1,
    Math.min(side > 768 || side <= 160 ? 2 : 4, (navigator.hardwareConcurrency || 3) - 1),
  )
  const pool: Worker[] = []
  let finished = 0,
    last = 0
  // Keep the last complete result behind the next pass until new rows arrive.
  if (canvas.width !== side || canvas.height !== side) {
    const previous = document.createElement('canvas')
    previous.width = canvas.width
    previous.height = canvas.height
    previous.getContext('2d')?.drawImage(canvas, 0, 0)
    canvas.width = canvas.height = side
    ctx.drawImage(previous, 0, 0, side, side)
  }
  let abort: () => void = () => {}
  try {
    await new Promise<void>((resolve, reject) => {
      let done = 0
      abort = () => reject(new DOMException('Stopped', 'AbortError'))
      signal.addEventListener('abort', abort, { once: true })
      for (let index = 0; index < workers; index++) {
        const worker = new PleochromaWorker()
        pool.push(worker)
        worker.onerror = (e) =>
          reject(new Error(e.message || 'The spectral worker could not start.'))
        worker.onmessageerror = () =>
          reject(new Error('The browser could not receive a spectral image.'))
        worker.onmessage = ({ data }: MessageEvent<SpectralResult>) => {
          if (signal.aborted) return
          try {
            if ('error' in data) throw Error(data.error)
            if ('metrics' in data) metrics?.(data.metrics)
            if ('row' in data) {
              const pixels = new ImageData(
                new Uint8ClampedArray(data.rgba.buffer, data.rgba.byteOffset, data.rgba.length),
                side,
                data.rows,
              )
              ctx.putImageData(pixels, 0, data.row)
              finished += data.rows * data.batch
              const now = performance.now()
              if (now - last > 70) {
                progress(finished / (side * samples))
                last = now
              }
            }
            if ('done' in data && ++done === workers) {
              progress(1)
              resolve()
            }
          } catch (e) {
            reject(e)
          }
        }
        worker.postMessage({
          module,
          side,
          samples,
          workers,
          index,
          scene,
          measure: !!metrics,
        } satisfies SpectralJob)
      }
    })
  } finally {
    signal.removeEventListener('abort', abort)
    for (const worker of pool) worker.terminate()
  }
}

// Viewports and exports share the user's saved spectral settings. The live
// render may be a pending cut, in which case the supplied mesh is authoritative.
export async function spectralFrame(
  design: Design,
  frame: Scene,
  side: number,
  samples: number,
  signal: AbortSignal,
  progress: (n: number) => void = () => {},
) {
  const spectrum = design.spectrum ?? defaultSpectrum(design, await opticalCatalog())
  signal.throwIfAborted()
  const scene = sceneFor(design, frame.mesh, frame.view, spectrum)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = side
  await spectralRender({ scene, canvas, side, samples, progress, signal })
  signal.throwIfAborted()
  return { canvas, name: spectrum.preset || 'Project · ' + design.material.name }
}
