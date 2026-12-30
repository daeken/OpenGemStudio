/** Small vector operations in right-handed stone coordinates. +Z points at the crown. */
export type Vec = [number, number, number]
export const RAD = Math.PI / 180
export const EPS = 1e-8
export const TAU = 2 * Math.PI
export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))
export const mod = (x: number, n: number) => ((x % n) + n) % n
export const approx = (x: number, y: number) => Math.abs(x - y) < EPS
export const clean = (x: number, precision = 4) => Number(x.toFixed(precision))
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: Vec, t: number): Vec => [a[0] * t, a[1] * t, a[2] * t]
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const length = (a: Vec) => Math.sqrt(dot(a, a))
export const dist = (a: Vec, b: Vec) => length(sub(a, b))
export const unit = (a: Vec): Vec => mul(a, 1 / (length(a) || 1))
export const lerp = (a: Vec, b: Vec, t: number) => add(a, mul(sub(b, a), t))
export const centroid = (points: Vec[]): Vec =>
  mul(points.reduce(add, [0, 0, 0]), 1 / points.length)
export function basis(n: Vec): [Vec, Vec] {
  const u = unit(cross(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], n))
  return [u, cross(n, u)]
}
export function hexToRgb(hex: string): Vec {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
