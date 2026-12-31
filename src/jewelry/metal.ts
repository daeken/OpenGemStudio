import MetalWorker from './metal.worker?worker&inline'
import type { MetalRequest, MetalResponse } from './metal.worker'
import { type Part, totalBox, type Assembly } from './scene'
import { type Form, axis } from './geometry'
import type { Casting } from './solids'
import { add, mul, sub, type Vec } from '../core/math'

export function buildMetal(t: MetalRequest, signal: AbortSignal, progress: (n: number) => void) {
  return new Promise<MetalResponse>((resolve, reject) => {
    signal.throwIfAborted()
    const worker = new MetalWorker()
    const stop = () => {
      worker.terminate()
      reject(new DOMException('Canceled', 'AbortError'))
    }
    function finish() {
      signal.removeEventListener('abort', stop)
      worker.terminate()
    }
    signal.addEventListener('abort', stop, { once: true })
    worker.onerror = (e) => {
      e.preventDefault()
      finish()
      reject(Error(e.message || 'Solid modeling worker failed to start.'))
    }
    worker.onmessage = ({ data }: MessageEvent<MetalResponse>) => {
      if (data.progress !== undefined) {
        progress(data.progress)
        return
      }
      finish()
      if (data.error) reject(Error(data.error))
      else resolve(data)
    }
    try {
      worker.postMessage(t)
    } catch (e) {
      finish()
      reject(e)
    }
  })
}

/** Render the same unioned and seat-cut mesh as a zero-allowance STL.
 * Reuse visual forms for unmodified individual chain links. */
export function inspectModel(s: Assembly, result: Casting): Assembly {
  const parts: Part[] = [],
    forms: Form[] = []
  const existing = new Map<string, Part>()
  for (const o of s.parts)
    if (o.name === 'Cable link' || o.name === 'Curb link') existing.set(o.group, o)
  for (const b of result.bodies) {
    const prev = existing.get(b.name)
    if (prev && Math.abs(b.volume - s.forms[prev.form].volume) < 1e-5) {
      const g = s.forms[prev.form]
      let i = forms.indexOf(g)
      if (i < 0) i = forms.push(g) - 1
      parts.push({ ...prev, form: i })
      continue
    }
    const { name, positions, indices, volume } = b
    const min: Vec = [Infinity, Infinity, Infinity],
      max: Vec = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < positions.length; i++) {
      const k = i % 3
      min[k] = Math.min(min[k], positions[i])
      max[k] = Math.max(max[k], positions[i])
    }
    const box = { min, max, size: sub(max, min), center: mul(add(max, min), 0.5) }
    const form = forms.push({ positions, indices, normals: null, box, volume }) - 1
    parts.push({
      name,
      form,
      surface: 0,
      frame: axis(),
      group: name,
      station: null,
      gem: false,
      box,
    })
  }
  return {
    ...s,
    box: totalBox(parts),
    forms,
    parts,
    metal: result.grams,
    gems: [],
    carats: 0,
    quantity: 0,
  }
}
