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
