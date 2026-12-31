import { axes } from '../core/camera'
import { RAD, dot, sub, type Vec } from '../core/math'
import type { View } from '../core/types'
import type { Kind } from './model'
import type { Assembly } from './scene'
import { boxCorners, at } from './geometry'

export interface Studio extends View {
  focus?: number
  joint?: Vec
  background: 'Pearl' | 'Slate' | 'White'
  lighting: number
  exposure: number
  display: 'Studio' | 'Spectral' | 'Clay' | 'Metal' | 'Stones'
}
export const cameraViews = ['Beauty', 'Top', 'Front', 'Side', 'Back', 'Base'] as const
export type ViewName = (typeof cameraViews)[number]
export function look(kind: Kind, name: ViewName): View {
  if (name === 'Beauty') {
    if (kind === 'Ring') return { tilt: 43, yaw: 34, roll: 15, zoom: 1, perspective: true }
    if (kind === 'Bangle') return { tilt: 39, yaw: 17, roll: 10, zoom: 1, perspective: true }
    if (kind === 'Earrings' || kind === 'Pendant')
      return { tilt: 19, yaw: -25, roll: 24, zoom: 1, perspective: true }
    return { tilt: 20, yaw: 12, roll: -11, zoom: 1, perspective: true }
  }
  const [tilt, yaw] = {
    Top: [0, 0],
    Front: [90, 0],
    Side: [90, 90],
    Back: [90, 180],
    Base: [180, 0],
  }[name]
  return { tilt, yaw, zoom: 1 }
}
export function studio(kind: Kind): Studio {
  return {
    ...look(kind, 'Beauty'),
    lighting: 0,
    exposure: 0,
    background: 'Pearl',
    display: 'Studio',
  }
}
export interface Lens extends ReturnType<typeof axes> {
  center: Vec
  step: number
  focal: number
  depth: number
  x: number
  y: number
  width: number
  height: number
}
export function screen(p: Vec, f: Lens): [number, number] {
  const d = sub(p, f.center)
  const k = 1 / (f.step * (f.focal ? 1 - dot(d, f.eye) / f.focal : 1))
  return [f.x + dot(d, f.right) * k, f.y - dot(d, f.up) * k]
}
export function frame(
  scene: Assembly,
  view: Studio,
  width: number,
  height: number,
  fill = 0.83,
): Lens {
  const basis = axes(view)
  const focus =
    view.display === 'Metal' && view.joint
      ? { origin: view.joint, radius: 2.1 }
      : scene.stations.find((s) => s.id === view.focus)
  const center = focus?.origin ?? scene.box.center
  const depth = Math.max(...scene.box.size) * 2.2
  const focal = view.perspective ? depth * 1.9 : 0
  const f = { ...basis, center, depth, focal, x: 0, y: 0, step: 1, width, height }
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity
  if (focus) {
    const r = focus.radius * 1.28
    x0 = y0 = -r
    x1 = y1 = r
  } else
    for (const part of scene.parts) {
      if ((view.display === 'Stones' && !part.gem) || (view.display === 'Metal' && part.gem))
        continue
      const form = scene.forms[part.form]
      // Project small forms by their local bounds, long sweeps by samples.
      const include = (p: Vec) => {
        const [x, y] = screen(p, f)
        x0 = Math.min(x0, x)
        y0 = Math.min(y0, y)
        x1 = Math.max(x1, x)
        y1 = Math.max(y1, y)
      }
      if (form.positions.length < 1200 && Math.max(...form.box.size) < depth * 0.095) {
        for (const p of boxCorners(form.box)) include(at(part.frame, ...p))
      } else {
        const a = form.positions
        const stride = Math.max(1, Math.floor(a.length / 3600)) * 3
        for (let i = 0; i < a.length; i += stride) include(at(part.frame, a[i], a[i + 1], a[i + 2]))
      }
    }
  f.step = Math.max((x1 - x0) / width, (y1 - y0) / height) / (view.zoom * fill)
  f.x = (0.5 + (view.pan?.[0] ?? 0)) * width - (x0 + x1) / (2 * f.step)
  f.y = (0.5 + (view.pan?.[1] ?? 0)) * height - (y0 + y1) / (2 * f.step)
  return f
}
export function cameraData(f: Lens, view: Studio, quality: number) {
  const hide = view.display === 'Metal' ? 1 : view.display === 'Stones' ? 2 : 0
  return Float32Array.of(
    ...f.right,
    ...f.up,
    ...f.eye,
    ...f.center,
    f.step,
    f.focal,
    f.depth,
    f.x,
    f.y,
    hide,
    view.display === 'Clay' || view.display === 'Metal' ? 1 : 0,
    quality,
    2 ** view.exposure,
    Math.sin(view.lighting * RAD),
    Math.cos(view.lighting * RAD),
  )
}
