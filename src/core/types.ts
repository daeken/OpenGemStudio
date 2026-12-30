import type { Vec } from './math'

export type Side = 'Pavilion' | 'Crown'
export interface Tier {
  id: string
  label: string
  side: Side
  angle: number
  /** Signed perpendicular distance from the center of the original rough. */
  offset: number
  /** Canonical indices in [0, gear), where 0 is displayed as the gear tooth count. */
  indices: number[]
  frosted: number[]
  hidden: boolean
  preform: boolean
  note: string
}

export interface Material {
  name: string
  ri: number
  sg: number
  dispersion: number
  color: string
  clarity: number
  density: number
}

export type Lighting =
  'Studio' | 'Daylight' | 'Random' | 'Angle rings' | 'Isometric' | 'Cosine' | 'Panorama'
export interface Panorama {
  /** Base64-encoded, packed 256 × 128 RGB panorama in sRGB. */
  rgb: string
  rotation: number
  exposure: number
}
export interface RenderOptions {
  lighting: Lighting
  panorama?: Panorama
  background: string
  window: string
  showWindow: boolean
  headAngle: number
  headColor: string
  bounces: number
  resolution: number
  draft: number
}

export interface Design {
  title: string
  author: string
  notes: string
  gear: number
  rough: Vec
  /** Physical millimeters per internal geometry unit. */
  scale: number
  tiers: Tier[]
  material: Material
  render: RenderOptions
}

export interface Plane {
  normal: Vec
  offset: number
  tier: string
  index: number
  frosted: boolean
}

export interface Face extends Plane {
  points: Vec[]
}

export interface Mesh {
  faces: Face[]
  vertices: Vec[]
  min: Vec
  max: Vec
  center: Vec
  size: Vec
  volume: number
  area: number
  table: Vec
  /** Pavilion height, average girdle thickness, crown height. */
  sections: Vec
  /** Mean Z at the two girdle junctions. */
  belt: [number, number]
}

export interface View {
  yaw: number
  tilt: number
  zoom: number
  /** Screen-space navigation only. Saved images still frame the whole gem. */
  pan?: [number, number]
  perspective?: boolean
  roll?: number
}
export type Style = 'Render' | 'Solid' | 'Wireframe'
