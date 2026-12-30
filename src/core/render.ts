import { clamp, hexToRgb, RAD, type Vec } from './math'
import { panoramaLight } from './panorama'
import { Tracer } from './optics'
import type { Material, Mesh, RenderOptions, View } from './types'

export interface Scene {
  mesh: Mesh
  view: View
  material: Material
  render: RenderOptions
}

/** Rectangular light cards projected on a sphere. The rim is softened by
 * 'edge', while the gradient across a panel imitates a studio diffuser. */
function card(u: number, v: number, w: number, halfW: number, halfH: number, edge: number) {
  if (w <= 0) return 0
  const x = u / w / halfW,
    y = v / w / halfH
  const m = Math.max(Math.abs(x), Math.abs(y))
  if (m > 1 + edge) return 0
  return (1 + 0.29 * x - 0.24 * y) * clamp((1 + edge - m) / (2 * edge), 0, 1)
}

function studio(x: number, y: number, z: number, channel: number) {
  const rim = 0.5 + 0.5 * Math.sin(12 * x + 15 * y + 8 * z) * Math.cos(9 * x - 6 * y + 7 * z)
  const cool = channel === 0 ? 0.78 : channel === 1 ? 0.94 : 1.04
  let value = cool * (0.04 + 0.35 * rim * rim + 0.055 * y)
  // Key, fill, rim and narrow accent panels. Keep a mix of luminous
  // and very dark regions so planar reflections remain distinguishable.
  value += card(0.8 * x + 0.6 * z, y - 0.37, 0.8 * z - 0.6 * x, 0.38, 0.57, 0.22) * 3.4
  value += card(0.45 * x - 0.893 * z, y + 0.1, 0.893 * x + 0.45 * z, 0.195, 0.75, 0.11) * 3.6 * cool
  value += card(0.25 * x + 0.968 * y, z - 0.04, 0.968 * x - 0.25 * y, 0.4, 0.18, 0.12) * 1.5
  value += card(x + 0.14, 0.36 * y + 0.933 * z, 0.933 * y - 0.36 * z, 0.62, 0.21, 0.17) * 1.7 * cool
  value += card(x + 0.4, 0.47 * y - 0.88 * z, -0.88 * y - 0.47 * z, 0.59, 0.34, 0.16) * 1.4
  value += card(0.3 * x - 0.954 * z, y - 0.24, -0.954 * x - 0.3 * z, 0.33, 0.65, 0.12) * 2.2
  value += card(0.8 * x - 0.6 * y + 0.18, 0.6 * x + 0.8 * y - 0.04, -z, 0.59, 0.16, 0.075) * 2.35
  value +=
    card(0.74 * x - 0.67 * y - 0.6, 0.67 * x + 0.74 * y + 0.08, -z, 0.065, 1.1, 0.33) * 2.7 * cool
  value += card(0.8 * x + 0.6 * y + 0.22, -0.6 * x + 0.8 * y + 0.1, z, 0.16, 0.42, 0.12) * 1.3
  value += card(0.9 * x + 0.43 * y - 0.24, -0.43 * x + 0.9 * y - 0.3, z, 0.36, 0.045, 0.08) * 3.9
  if (z < 0) value += cool * 0.25 * (1 + x) * Math.max(0, -z)
  // Slender strips and ceiling baffles.
  const slats = Math.max(0, Math.cos((0.33 * x + 0.9 * y - 0.44 * z) * 38))
  value += slats ** 4 * (0.21 + 0.26 * Math.sin(5 * x)) * (0.5 + 0.5 * z)
  value += card(0.92 * x + 0.39 * y + 0.08, -0.39 * x + 0.92 * y - 0.54, -z, 0.86, 0.055, 0.1) * 4.4
  value += card(0.65 * x + 0.76 * y - 0.42, -0.76 * x + 0.65 * y + 0.12, -z, 0.09, 0.38, 0.24) * 2.8
  value += card(0.3 * x + 0.954 * z + 0.35, y - 0.12, -0.954 * x + 0.3 * z, 0.08, 0.62, 0.09) * 4.65
  value += card(0.8 * x - 0.6 * z + 0.44, y + 0.3, 0.6 * x + 0.8 * z, 0.04, 1.2, 0.12) * 3.8
  value += card(x - 0.18, 0.53 * y + 0.85 * z - 0.26, 0.85 * y - 0.53 * z, 0.45, 0.17, 0.2) * 1.9
  return Math.max(0.055, value)
}

function daylight(x: number, y: number, z: number, c: number) {
  const sky = clamp((y + 0.4) * 1.3, 0, 1)
  const haze = Math.max(0, 1 - 6 * Math.abs(y + 0.15))
  const sun = Math.max(0, -0.5 * x + 0.7 * y + 0.51 * z)
  return (
    0.13 + 0.17 * Math.abs(x) + sky * (c === 0 ? 0.77 : 1.05) + haze * 0.8 + Math.pow(sun, 25) * 5
  )
}

function randomRoom(x: number, y: number, z: number, c: number) {
  if (z < 0) return 0.08
  const patch = 0.5 + 0.5 * Math.cos(13 * x - 15 * y + 8 * z) * Math.sin(8 * x + 11 * y)
  return (0.1 + 1.4 * patch ** 2 + 7 * Math.max(0, patch - 0.75)) * (c === 0 ? 0.94 : 1)
}

export class Renderer {
  readonly tracer: Tracer
  readonly scene: Scene
  readonly tint: Vec
  readonly head: Vec
  readonly window: Vec
  readonly headZ: number
  readonly analytic: boolean
  readonly environment: typeof studio

  constructor(scene: Scene) {
    this.scene = scene
    this.tracer = new Tracer(scene.mesh, scene.view)
    this.tint = hexToRgb(scene.material.color)
    this.head = hexToRgb(scene.render.headColor)
    this.window = hexToRgb(scene.render.showWindow ? scene.render.window : scene.render.background)
    this.headZ = Math.cos(scene.render.headAngle * RAD)
    const lighting = scene.render.lighting
    this.analytic = lighting === 'Angle rings' || lighting === 'Isometric' || lighting === 'Cosine'
    this.environment =
      lighting === 'Panorama' && scene.render.panorama
        ? panoramaLight(scene.render.panorama)
        : lighting === 'Random'
          ? randomRoom
          : lighting === 'Daylight'
            ? daylight
            : studio
  }

  // Account for finite-distance studio lights. Intersect a unit sphere
  // around the stone so near reflections vary even on a perfectly flat facet.
  sampleLight(x: number, y: number, z: number, dx: number, dy: number, dz: number, c: number) {
    if (this.scene.render.lighting !== 'Studio') return this.environment(dx, dy, dz, c)
    const radius = 1.24
    const b = x * dx + y * dy + z * dz
    const t = Math.sqrt(b * b + radius * radius - x * x - y * y - z * z) - b
    return studio((x + t * dx) / radius, (y + t * dy) / radius, (z + t * dz) / radius, c)
  }

  shade(c: number) {
    const t = this.tracer,
      r = t.ray,
      h = t.hit
    const { material: m, render: o } = this.scene
    const tint = this.tint[c]
    if (this.analytic) {
      if (r.end === 'Limit') return 0
      if (r.end === 'Diffuse' || t.faces[h.face].frosted) return 0.5
      if (t.leakage) return this.window[c]
      if (r.z > this.headZ) return this.head[c]
      if (o.lighting === 'Isometric') return 1
      if (o.lighting === 'Cosine') return r.z
      if (r.z > 0.9659258) return c === 0 ? 1 : 0
      if (r.z > 0.8660254) return c === 0 ? 0 : 1
      if (r.z > 0.6427876) return c < 2 ? 1 : 0
      return c === 1 ? 0 : 1
    }
    if (t.faces[h.face].frosted) {
      const data = t.data,
        k = h.face * 4
      return (
        (0.38 + 0.53 * clamp(-0.44 * data[k] + 0.68 * data[k + 1] + 0.62 * data[k + 2], 0, 1)) *
        (0.52 + 0.48 * tint)
      )
    }
    if (t.leakage && o.showWindow) return this.window[c]
    let light: number
    if (r.end === 'Limit') light = 0.13
    else if (r.end === 'Diffuse') light = 0.79
    else if (r.z > this.headZ) light = this.head[c]
    else if (
      t.leakage &&
      o.lighting !== 'Studio' &&
      (o.lighting !== 'Panorama' || o.panorama?.projection === 'dome')
    )
      light = this.window[c]
    else light = this.sampleLight(r.px, r.py, r.pz, r.x, r.y, r.z, c)
    const reflected = this.sampleLight(h.x, h.y, h.z, h.rx, h.ry, h.rz, c)
    const f0 = ((m.ri - 1) / (m.ri + 1)) ** 2
    const reflection = f0 + (1 - f0) * (1 - h.cos) ** 5
    const absorption = Math.pow(Math.max(0.003, tint), Math.min(8, r.distance * m.density))
    const clear = m.clarity * 0.01
    const transmitted = (light * absorption * clear + (1 - clear) * tint * 0.78) * (1 - r.loss)
    const specular = reflection * reflected * (0.68 + 0.32 * tint)
    const brightness = transmitted + specular * 1.48 + (1 - tint) * 0.012
    return 1 - Math.exp(-brightness * 1.28)
  }

  /** Paint rows of a centered, square, transparent RGBA tile. */
  render(width: number, y0 = 0, y1 = width, draft = false, samples = 1) {
    const pixels = new Uint8ClampedArray(width * (y1 - y0) * 4)
    const { material: m, render: o } = this.scene
    const dispersion = draft || this.analytic ? 0 : m.dispersion
    const t = this.tracer
    const bounces = draft ? Math.min(8, o.bounces) : o.bounces
    const inv = 1 / width
    let k = 0
    for (let y = y0; y < y1; y++) {
      for (let x = 0; x < width; x++) {
        let red = 0,
          green = 0,
          blue = 0,
          alpha = 0
        for (let a = 0; a < samples; a++)
          for (let b = 0; b < samples; b++) {
            if (
              !t.enter((x + (a + 0.5) / samples) * inv - 0.5, 0.5 - (y + (b + 0.5) / samples) * inv)
            )
              continue
            t.follow(Math.max(1.0001, m.ri - dispersion * 0.5), bounces)
            red += this.shade(0)
            if (dispersion) t.follow(m.ri, bounces)
            green += this.shade(1)
            if (dispersion) t.follow(m.ri + dispersion * 0.5, bounces)
            blue += this.shade(2)
            alpha++
          }
        if (alpha) {
          const scale = 255 / alpha
          pixels[k] = red * scale
          pixels[k + 1] = green * scale
          pixels[k + 2] = blue * scale
          pixels[k + 3] = (255 * alpha) / (samples * samples)
        }
        k += 4
      }
    }
    return pixels
  }
}
