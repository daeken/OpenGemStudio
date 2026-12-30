import { add, clamp, dot, mul, RAD, sub, type Vec } from './math'
import type { Face, Mesh, Plane, View } from './types'

export const crownView: View = { yaw: 0, tilt: 0, zoom: 1 }
export const pavilionView: View = { yaw: 0, tilt: 180, zoom: 1 }
export const profileView: View = { yaw: 0, tilt: 90, zoom: 1 }
export const studioView: View = { yaw: 29, tilt: 61, roll: 14, zoom: 1, perspective: true }
export const orientations: Record<string, View> = {
  '3D view': studioView,
  Crown: crownView,
  Pavilion: pavilionView,
  Profile: profileView,
  'Right side': { tilt: 90, yaw: -90, zoom: 1 },
  Isometric: { tilt: 54.736, yaw: 45, zoom: 1 },
}
export interface Frame {
  right: Vec
  up: Vec
  eye: Vec
  center: Vec
  /** Plane coordinates in units of the viewport span. */
  span: number
  shift: Vec
  inverseDistance: number
}
export function axes({ tilt, yaw, roll = 0 }: View) {
  const t = tilt * RAD,
    s = yaw * RAD
  const a = Math.sin(t),
    b = Math.cos(t),
    c = Math.cos(s),
    d = Math.sin(s)
  const right: Vec = [c, -d, 0]
  const up: Vec = [d * b, c * b, a]
  const eye: Vec = [-d * a, -c * a, b]
  const co = Math.cos(roll * RAD),
    si = Math.sin(roll * RAD)
  return { right: add(mul(right, co), mul(up, -si)), up: add(mul(right, si), mul(up, co)), eye }
}
export const localVector = (v: Vec, frame: Frame): Vec => [
  dot(v, frame.right),
  dot(v, frame.up),
  dot(v, frame.eye),
]
export function localPlane(plane: Plane, frame: Frame): Plane {
  return {
    ...plane,
    normal: localVector(plane.normal, frame),
    offset: (plane.offset - dot(plane.normal, frame.center)) / frame.span,
  }
}
export function project(p: Vec, frame: Frame): Vec {
  const [x, y, z] = localVector(sub(p, frame.center), frame)
  const d = frame.span - z * frame.inverseDistance
  return [x / d - frame.shift[0], y / d - frame.shift[1], z / frame.span]
}
export function world(p: Vec, frame: Frame) {
  const local = add(add(mul(frame.right, p[0]), mul(frame.up, p[1])), mul(frame.eye, p[2]))
  return add(frame.center, mul(local, frame.span))
}
export function frontFace(f: Face, frame: Frame) {
  return (
    dot(frame.eye, f.normal) >
    ((f.offset - dot(frame.center, f.normal)) * frame.inverseDistance) / frame.span + 1e-8
  )
}

export function camera(mesh: Mesh, view: View): Frame {
  const frame: Frame = {
    ...axes(view),
    center: mesh.center,
    span: Math.max(...mesh.size),
    shift: [0, 0, 0],
    inverseDistance: view.perspective ? 0.19 : 0,
  }
  // Midpoint of the projected bounding box, including perspective foreshortening.
  const projected = mesh.vertices.map((v) => project(v, frame))
  const x = projected.map((p) => p[0]),
    y = projected.map((p) => p[1])
  const w = Math.max(...x) - Math.min(...x),
    h = Math.max(...y) - Math.min(...y)
  const k = Math.max(w, h, 0.85) * 1.045
  frame.shift = [
    (Math.max(...x) + Math.min(...x)) / (2 * k),
    (Math.max(...y) + Math.min(...y)) / (2 * k),
    0,
  ]
  frame.span *= k
  frame.inverseDistance *= k
  return frame
}

export function screenSize(mesh: Mesh, frame: Frame) {
  const p = mesh.vertices.map((v) => project(v, frame))
  return [
    2 * Math.max(...p.map((v) => Math.abs(v[0]))),
    2 * Math.max(...p.map((v) => Math.abs(v[1]))),
  ]
}
export type ScreenPoint = [number, number]

/** Keep the point beneath the cursor (or pinch center) stationary as the
 * viewport scales. Constrain the edges so that zooming out always recenters. */
export function navigate(
  view: View,
  extent: ScreenPoint,
  zoom: number,
  anchor: ScreenPoint = [0, 0],
  shift: ScreenPoint = [0, 0],
): View {
  const next = clamp(zoom, 0.4, 5)
  if (next <= 1) return { ...view, zoom: next, pan: undefined }
  const scale = next / view.zoom
  const pan = extent.map((radius, i) => {
    const bound = radius * (next - 1)
    const last = clamp(
      view.pan?.[i] ?? 0,
      -radius * Math.max(0, view.zoom - 1),
      radius * Math.max(0, view.zoom - 1),
    )
    return clamp(anchor[i] + (last - anchor[i]) * scale + shift[i], -bound, bound)
  }) as ScreenPoint
  return { ...view, zoom: next, pan }
}
