import { camera } from '../core/camera'
import { add, centroid, dot, hexToRgb, mul, sub, type Vec } from '../core/math'
import type { Design, Mesh, Spectrum, View } from '../core/types'

export interface SpectralMaterial {
  name: string
  kind: 'Isotropic' | 'Uniaxial' | 'Biaxial'
  ri: number
  delta: number
  dispersion: number
  axis: Vec
  orientation: Vec
}
export interface Catalog {
  materials: SpectralMaterial[]
  lights: string[]
}
export interface Metrics {
  brilliance: number
  fire: number
  scintillation: number
  window: number
  extinction: number
  doubling: number
  // red, green, blue, leakage, lost, contrast
  aset: [number, number, number, number, number, number] | null
}
export interface SpectralScene {
  geometry: Float32Array
  settings: string
  camera: Float32Array
  yaw: number
  pitch: number
}

export const initialSpectrum = (): Spectrum => ({
  preset: '',
  orientation: null,
  lighting: 'Light tent + black cards',
  exposure: 0.5,
  strength: 1,
  lightYaw: 32,
  lightPitch: 52,
})

// Use the same starting material when there is a name match. Imported and
// modified materials remain available through the scalar model at all times.
export function defaultSpectrum(d: Design, { materials }: Catalog) {
  const name =
    ({ 'Blue sapphire': 'Sapphire', 'Garnet · pyrope': 'Pyrope Garnet' } as Record<string, string>)[
      d.material.name
    ] || d.material.name
  const match = materials.find(
    (m) => m.name.toLowerCase() === name.toLowerCase() && Math.abs(m.ri - d.material.ri) < 0.02,
  )
  return { ...initialSpectrum(), preset: match?.name ?? '' }
}

// Rotate the basis, never mirror it. Studio +Z (table) -> +Y and -Y -> +Z.
const yUp = ([x, y, z]: Vec): Vec => [x, z, -y]

// Directly over the table, yaw and roll rotate around the same axis.
// Combine them so both tilt series have exactly the same center sample.
export const observer = (view: View) => ({
  yaw: -(view.yaw + (view.tilt === 0 ? (view.roll ?? 0) : 0)),
  pitch: 90 - view.tilt,
})

export function sceneFor(
  design: Design,
  mesh: Mesh,
  view: View,
  spectrum: Spectrum,
): SpectralScene {
  // The average of a convex solid's vertices is strictly interior even if
  // the original cutting origin or the center of its bounding box falls outside.
  const inside = centroid(mesh.vertices)
  const scale = 2 / Math.max(...mesh.size)
  const geometry = new Float32Array(
    mesh.faces.flatMap((f) => [
      ...yUp(f.normal),
      (dot(f.normal, inside) - f.offset) * scale,
      Number(f.frosted),
    ]),
  )
  const { material: m, render: r } = design
  const settings = JSON.stringify({
    ...spectrum,
    ri: m.ri,
    dispersion: m.dispersion,
    // Three broad absorption bands from the studio's illustrative transmission
    // tint. No inferred crystal axes, measured spectra or clarity scattering.
    absorption: hexToRgb(m.color).map((c) => -Math.log(Math.max(0.003, c)) * m.density),
    widthMm: mesh.size[0] * design.scale,
    modelWidth: mesh.size[0] * scale,
    shadow: r.headAngle,
    bounces: r.bounces,
  })
  const f = camera(mesh, view)
  const span = f.span * scale
  const eyeDistance = f.inverseDistance ? span / f.inverseDistance : 0
  const shift = add(mul(f.right, span * f.shift[0]), mul(f.up, span * f.shift[1]))
  const center = mul(sub(f.center, inside), scale)
  const origin = add(center, mul(f.eye, eyeDistance || 4))
  const forward = mul(f.eye, -1)
  // For perspective, shift the projection plane, keeping the lens fixed.
  // In parallel projection, translate the origin of each ray instead.
  const lens = eyeDistance ? origin : add(origin, shift)
  const direction = eyeDistance ? add(forward, mul(shift, 1 / eyeDistance)) : forward
  return {
    geometry,
    settings,
    ...observer(view),
    camera: new Float32Array([
      ...yUp(lens),
      ...yUp(mul(f.right, span)),
      ...yUp(mul(f.up, -span)),
      ...yUp(direction),
      eyeDistance,
    ]),
  }
}

export interface SpectralJob {
  module: WebAssembly.Module
  scene: SpectralScene
  side: number
  samples: number
  workers: number
  index: number
  measure?: boolean
}
export type SpectralResult =
  | { metrics: Metrics }
  | { error: string }
  | { done: true }
  | { row: number; batch: number; rows: number; rgba: Uint8Array<ArrayBuffer> }

// Start with a complete low-sample pass. Short interleaved stripes balance
// uneven work near the corners and bound how often the UI gets progress.
export function* stripes({ side, samples, index, workers }: Omit<SpectralJob, 'module' | 'scene'>) {
  const step = Math.max(1, Math.min(16, Math.floor(2048 / side)))
  for (let s = 0; s < samples;) {
    const batch = Math.min(samples - s, s === 0 ? Math.min(samples, 2) : s < 8 ? 4 : 12)
    for (let row = index * step; row < side; row += workers * step) {
      yield { row, rows: Math.min(step, side - row), sample: s, batch }
    }
    s += batch
  }
}
