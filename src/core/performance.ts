import { crownView } from './camera'
import { RAD } from './math'
import { Tracer } from './optics'
import type { Scene } from './render'

export interface Metrics {
  iso: number
  cos: number
  window: number
  head: number
  other: number
  samples: number
}
export interface Performance {
  all: Metrics
  table: Metrics
}

function empty(): Metrics {
  return { iso: 0, cos: 0, window: 0, head: 0, other: 0, samples: 0 }
}

/** Projected-area sample fractions, independent of material tint and exposure.
 * ISO denotes unobstructed return. COS weights those returns by direction.
 * Trapped and diffuse samples are counted separately, never silently dropped. */
export function performanceAt(scene: Scene, n: number): Performance {
  const { mesh, material, render, view } = scene
  const tracer = new Tracer(mesh, view)
  const all = empty(),
    table = empty()
  const headZ = Math.cos(render.headAngle * RAD)
  function record(m: Metrics) {
    m.samples++
    const r = tracer.ray
    if (r.end !== 'Exit' || tracer.faces[tracer.hit.face].frosted) m.other++
    else if (tracer.leakage) m.window++
    else if (r.z > headZ) m.head++
    else {
      m.iso++
      m.cos += r.z
    }
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (!tracer.enter((x + 0.5) / n - 0.5, 0.5 - (y + 0.5) / n)) continue
      tracer.follow(material.ri, render.bounces)
      record(all)
      if (tracer.faces[tracer.hit.face].normal[2] > 0.99999999) record(table)
    }
  for (const m of [all, table])
    if (m.samples) {
      for (const key of ['iso', 'cos', 'head', 'window', 'other'] as const)
        m[key] *= 100 / m.samples
    }
  return { all, table }
}

export type TiltAxis = 'X' | 'Y'
export interface TiltSettings {
  range: number
  axis: TiltAxis
  table: boolean
  tableKeys: Exclude<keyof Metrics, 'samples'>[]
  keys: Exclude<keyof Metrics, 'samples'>[]
  fine: boolean
}
export const defaultTilt: TiltSettings = {
  range: 30,
  axis: 'X',
  table: false,
  tableKeys: ['iso', 'cos', 'window', 'head', 'other'],
  keys: ['iso', 'cos', 'window', 'head', 'other'],
  fine: false,
}
export function tiltView(angle: number, axis: TiltAxis) {
  const yaw = axis === 'X' ? 0 : 90
  return { ...crownView, yaw, tilt: angle, roll: -yaw }
}

export interface TiltSample extends Performance {
  angle: number
}
export function sweep(scene: Scene, range: number, axis: TiltAxis, samples = 64, steps = 31) {
  const result: TiltSample[] = []
  for (let i = 0; i < steps; i++) {
    const angle = range * ((2 * i) / (steps - 1) - 1)
    result.push({ ...performanceAt({ ...scene, view: tiltView(angle, axis) }, samples), angle })
  }
  return result
}
