import { clamp } from '../core/math'
import type { Assembly } from './scene'
import { frame, screen, type Studio } from './camera'
import { at } from './geometry'

const palette = {
  Pearl: ['#f8f8f6', '#e1e2df', '#c2c6c8'],
  Slate: ['#40494e', '#262e34', '#151a1f'],
  White: ['#ffffff', '#ffffff', '#ffffff'],
}
export function gradient(background: Studio['background']) {
  const [start, mid, end] = palette[background]
  return (
    'radial-gradient(ellipse farthest-corner at 44% 36%, ' +
    start +
    ', ' +
    mid +
    ' 65%, ' +
    end +
    ')'
  )
}

/** Rasterize the object's projection onto a soft studio floor. The penumbra
 * is wider for tall parts than for points in contact with the floor. */
function mask(scene: Assembly, view: Studio, w: number, h: number, fill: number) {
  const f = frame(scene, view, w, h, fill)
  const depth = Math.max(...scene.box.size)
  const side = f.eye[2] < 0 ? -1 : 1
  const ground = side > 0 ? scene.box.min[2] : scene.box.max[2]
  const opacity = new Float32Array(w * h)
  for (const part of scene.parts) {
    const g = scene.forms[part.form]
    const p = g.positions,
      t = g.indices,
      v = new Float32Array(p.length)
    for (let i = 0; i < p.length; i += 3) {
      const q = at(part.frame, p[i], p[i + 1], p[i + 2])
      const dz = (q[2] - ground) * side
      const xy = screen([q[0] + 0.26 * dz, q[1] + 0.18 * dz, ground], f)
      v[i] = xy[0]
      v[i + 1] = xy[1]
      v[i + 2] = 1 / (1 + (12 * dz) / depth)
    }
    for (let i = 0; i < t.length; i += 3) {
      const a = t[i] * 3,
        b = t[i + 1] * 3,
        c = t[i + 2] * 3
      const x0 = v[a],
        x1 = v[b],
        x2 = v[c],
        y0 = v[a + 1],
        y1 = v[b + 1],
        y2 = v[c + 1]
      const top = Math.max(0, Math.ceil(Math.min(y0, y1, y2)))
      const end = Math.min(h, Math.ceil(Math.max(y0, y1, y2)))
      if (end <= top) continue
      const level = (v[a + 2] + v[b + 2] + v[c + 2]) / 3
      for (let y = top; y < end; y++) {
        const xab = x0 + ((y - y0) * (x1 - x0)) / (y1 - y0)
        const xbc = x1 + ((y - y1) * (x2 - x1)) / (y2 - y1)
        const xca = x2 + ((y - y2) * (x0 - x2)) / (y0 - y2)
        const hit = y < y0 !== y < y1 ? xab : xca
        const other = y < y1 !== y < y2 ? xbc : xca
        const lo = Math.max(0, Math.floor(Math.min(hit, other)))
        const hi = Math.min(w, Math.ceil(Math.max(hit, other)))
        for (let x = lo; x < hi; x++) {
          const j = y * w + x
          if (opacity[j] < level) opacity[j] = level
        }
      }
    }
  }
  return { opacity, f }
}
function soften(values: Float32Array, w: number, h: number, r: number) {
  const t = new Float32Array(values.length),
    out = new Float32Array(values.length)
  function blur(
    src: Float32Array,
    dst: Float32Array,
    outer: number,
    inner: number,
    dx: number,
    dy: number,
  ) {
    const k = 1 / (2 * r + 1)
    for (let i = 0; i < outer; i++) {
      const start = i * dy
      let value = 0
      for (let j = -r; j < inner; j++) {
        if (j + r < inner) value += src[start + (j + r) * dx]
        if (j > r) value -= src[start + (j - r - 1) * dx]
        if (j >= 0) dst[start + j * dx] = k * value
      }
    }
  }
  blur(values, t, h, w, 1, w)
  blur(t, out, w, h, w, 1)
  blur(out, t, h, w, 1, w)
  blur(t, out, w, h, w, 1)
  return out
}
export function floor(scene: Assembly, view: Studio, width: number, height: number, fill = 0.83) {
  const ratio = Math.min(1, 600 / Math.max(width, height))
  const w = Math.max(1, Math.round(width * ratio)),
    h = Math.max(1, Math.round(height * ratio))
  const { opacity, f } = mask(scene, view, w, h, fill)
  const result = document.createElement('canvas')
  result.width = w
  result.height = h
  const ctx = result.getContext('2d')!
  const image = ctx.createImageData(w, h)
  const size = Math.min(w, h)
  const a = soften(opacity, w, h, Math.max(1, Math.round(0.006 * size)))
  const b = soften(opacity, w, h, Math.max(1, Math.round(0.032 * size)))
  const strength = clamp(Math.abs(f.eye[2]) * 3, 0, 1) * (view.background === 'Slate' ? 1.5 : 1)
  for (let i = 0; i < a.length; i++) {
    image.data[i * 4] = 16
    image.data[i * 4 + 1] = 16
    image.data[i * 4 + 2] = 21
    image.data[i * 4 + 3] = strength * (a[i] * a[i] * 110 + b[i] * 138)
  }
  ctx.putImageData(image, 0, 0)
  return result
}
export function composite(
  scene: Assembly,
  view: Studio,
  image: ImageData,
  transparent = false,
  fill = 0.83,
) {
  const { width, height } = image
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  if (transparent) {
    ctx.putImageData(image, 0, 0)
    return canvas
  }
  const [start, mid, end] = palette[view.background]
  ctx.save()
  ctx.scale(width, height)
  const bg = ctx.createRadialGradient(0.44, 0.36, 0, 0.44, 0.36, 0.85)
  bg.addColorStop(0, start)
  bg.addColorStop(0.65, mid)
  bg.addColorStop(1, end)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 1, 1)
  ctx.restore()
  ctx.drawImage(floor(scene, view, width, height, fill), 0, 0, width, height)
  const layer = document.createElement('canvas')
  layer.width = width
  layer.height = height
  layer.getContext('2d')!.putImageData(image, 0, 0)
  ctx.drawImage(layer, 0, 0)
  return canvas
}
