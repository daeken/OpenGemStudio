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
  /** Individual diagram labels keyed by tooth, used by GemCad. */
  named?: [number, string][]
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
  /** Packed RGB. Equirectangular, 256 × 128 sRGB by default. A GCS map
   * is 256 × 256, has a circular footprint and treats 128 as white. */
  rgb: string
  projection?: 'dome'
  name?: string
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

export interface ExchangeMetadata {
  /** Import-time findings, even after saving and reopening the .ogs. */
  warnings?: string[]
  diameter?: number
  surface?: 'obj' | 'stl' | 'dxf'
  gcsIndex?: Vec
  preform?: Design
  lightingModel?: string
  /** Preserve a signed GemCad gear and reference tooth on round trips. */
  gear: number
  reference: number
  symmetry: number
  mirror: boolean
}

export const creditLabels = {
  designer_info: 'Designer information',
  source_citation: 'Publication or source',
  source_url: 'Source URL',
  copyright: 'Copyright',
  license: 'License',
} as const
export interface DesignDetails {
  headers: string[]
  credits?: Partial<Record<keyof typeof creditLabels, string>>
  info: Partial<
    Record<'header1' | 'date' | 'shape' | 'size_min' | 'size_max' | 'ri_min' | 'ri_max', string>
  >
}
export interface Spectrum {
  preset: string
  lighting: string
  orientation: Vec | null
  strength: number
  exposure: number
  lightYaw: number
  lightPitch: number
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
  details?: DesignDetails
  exchange?: ExchangeMetadata
  spectrum?: Spectrum
  jewelry?: import('../jewelry/model').Book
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
