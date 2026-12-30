import { TAU } from './math'
import { tiltView } from './performance'
import type { View } from './types'

export const motions = ['Turntable', 'Tilt X', 'Tilt Y', 'Record drag'] as const
export type Motion = (typeof motions)[number]

export function frameView(
  view: View,
  motion: Motion,
  range: number,
  recording: View[],
  t: number,
): View {
  if (motion === 'Turntable') return { ...view, yaw: view.yaw + t * 360 }
  if (motion === 'Tilt X' || motion === 'Tilt Y') {
    return tiltView(range * Math.sin(TAU * t), motion === 'Tilt X' ? 'X' : 'Y')
  }
  if (recording.length < 2) return recording[0] ?? view
  const index = Math.min(1, Math.max(0, t)) * (recording.length - 1)
  const a = recording[Math.floor(index)],
    b = recording[Math.ceil(index)]
  const frac = index - Math.floor(index)
  return {
    ...a,
    yaw: a.yaw + (b.yaw - a.yaw) * frac,
    tilt: a.tilt + (b.tilt - a.tilt) * frac,
    roll: (a.roll ?? 0) + ((b.roll ?? 0) - (a.roll ?? 0)) * frac,
  }
}

/** The two extreme angles only occur once per loop. The reverse pass reuses
 * the rendered pixels, so neither quantization nor ray tracing drifts. */
export function degreeFrames(range: number, axis: 'X' | 'Y') {
  const n = Math.min(75, Math.max(1, Math.round(range)))
  return Array.from({ length: 2 * n + 1 }, (_, i) => tiltView(i - n, axis))
}
export function loopFrames(count: number) {
  if (count < 2) return [0]
  return Array.from({ length: 2 * (count - 1) }, (_, i) => (i < count ? i : 2 * (count - 1) - i))
}
/** Limit memory held for indexed previews in addition to the two GIF buffers. */
export function sweepLimit(range: number) {
  return Math.min(1080, Math.floor(Math.sqrt(48_000_000 / (2 * range + 1))))
}
