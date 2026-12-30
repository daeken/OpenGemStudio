import { isSurface } from './surface'
import { initialSpectrum } from '../optics/scene'
import { blank, lights, materials } from '../core/designs'
import { materialHint } from './materials'
import { normalize, tierLabel, uniqueIndices } from '../core/gear'
import { clamp, type Vec } from '../core/math'
import { build, ROUGH } from '../core/mesh'
import { limits, parseDesign, serialize } from '../core/project'
import type { Design, DesignDetails, Tier } from '../core/types'

export const formats = ['gcs', 'asc', 'gem'] as const
export const allFormats = [...formats, 'psdd'] as const
export type ExchangeFormat = (typeof allFormats)[number]
export const projectTypes = '.ogs,.gcs,.asc,.gem,.psdd,.obj,.stl,.dxf'
export function fileKind(name: string) {
  const ext = name.split('.').pop()?.toLowerCase()
  return ext === 'ogs' || isSurface(ext) ? ext : allFormats.find((f) => f === ext)
}

interface ExternalTier {
  angle: number
  pavilion: boolean
  offset: number
  label: string
  indices: number[]
  names?: [number, string][]
  note: string
  hidden?: boolean
  preform?: boolean
  frosted?: number[]
}
interface Schedule {
  gear: number
  rough?: Vec
  diameter?: number
  preset?: string
  orientation?: Vec | null
  sg?: number
  gcsIndex?: Vec
  reference?: number
  symmetry?: number
  mirror?: boolean
  headers: (string | null)[]
  footnotes: (string | null)[]
  info?: DesignDetails['info']
  credits?: DesignDetails['credits']
  ri?: number
  tiers: ExternalTier[]
  warnings: string[]
  preform?: Schedule
  vertexScale?: number
  render?: {
    name: string
    dispersion: number
    clarity: number
    density: number
    lighting: string
    color: Vec
  }
}
export interface Opened {
  design: Design
  warnings: string[]
  preform?: Design
}

function prepareTier(t: ExternalTier, gear: number, previous: Tier[], warnings: Set<string>): Tier {
  if (
    !Number.isFinite(t.angle) ||
    t.angle < 0 ||
    t.angle > 90.00001 ||
    !Number.isFinite(t.offset) ||
    Math.abs(t.offset) > 1000
  )
    throw new Error('A cutting plane has an invalid angle or mast.')
  const angle = Math.abs(t.angle - 90) < 1e-7 ? 90 : t.angle < 1e-7 ? 0 : t.angle
  const side = t.pavilion ? 'Pavilion' : 'Crown'
  const snap = (i: number) => {
    if (!Number.isFinite(i)) throw new Error('A facet has an invalid index.')
    return normalize(Math.abs(i - Math.round(i)) < 1e-7 ? Math.round(i) : i, gear)
  }
  const indices = angle === 0 ? [0] : uniqueIndices(t.indices.map(snap), gear)
  if (!indices.length) throw new Error('A non-horizontal tier is missing its indices.')
  const frosted =
    angle === 0 && t.frosted?.length ? [0] : uniqueIndices((t.frosted || []).map(snap), gear)
  const label = t.label.trim() || tierLabel(previous, side, angle)
  const named = t.names
    ?.filter(([j]) => j >= 0 && j < t.indices.length)
    .map(([j, name]): [number, string] => [angle ? snap(t.indices[j]) : 0, name.slice(0, 120)])
  if (label.length > 24 || t.note.length > 2000)
    warnings.add('Some long tier text was shortened to the project limits.')
  return {
    id: 'cut-' + (previous.length + 1),
    angle,
    side,
    offset: t.offset,
    label: label.slice(0, 24),
    indices,
    frosted,
    note: t.note.slice(0, 2000),
    hidden: t.hidden ?? false,
    preform: t.preform ?? false,
    ...(named?.length && { named }),
  }
}

function sizeStock(d: Design, warnings: Set<string>) {
  // Files contain cutting planes, not the original block. Expand a probe until
  // no stock remains. Avoid mistaking a too-small block for the finished shape.
  const support = Math.max(0.01, ...d.tiers.filter((t) => !t.hidden).map((t) => Math.abs(t.offset)))
  const initial = Math.min(1000, support * 3)
  for (let factor = 1; factor <= 64; factor *= 4) {
    const span = Math.min(1000, initial * factor)
    const mesh = build({ ...d, rough: [span, span, span] })
    if (mesh && !mesh.faces.some((f) => f.tier === ROUGH)) {
      d.rough = mesh.min.map((v, i) =>
        Math.min(1000, Math.max(0.001, 2.12 * Math.max(Math.abs(v), Math.abs(mesh.max[i])))),
      ) as Vec
      // Canonical width for dimensionless files. The sizing tool can set the intended mm.
      d.scale = 8 / mesh.size[0]
      return
    }
    if (span === 1000) break
  }
  d.rough = [initial, initial, initial]
  const incomplete = build(d)
  if (!incomplete) throw new Error('These planes do not enclose a cuttable stone.')
  d.scale = 8 / incomplete.size[0]
  warnings.add('The file does not enclose a complete stone. Starting stock fills the open sides.')
}

export function fromSchedule(s: Schedule, filename: string): Opened {
  const gear = Math.abs(s.gear)
  if (!Number.isInteger(gear) || gear < 3 || gear > limits.gear)
    throw new Error('This index gear is outside the 3 to 512 tooth range.')
  if (!s.tiers.length && !s.rough) throw new Error('No cutting tiers were found.')
  if (
    s.tiers.length > limits.tiers ||
    s.tiers.reduce((n, t) => n + Math.max(1, t.indices.length), 0) > limits.planes
  )
    throw new Error('This file exceeds the studio tier or facet limit.')
  const warnings = new Set(s.warnings.slice(0, 12).map((x) => x.slice(0, 340)))
  const d = blank(gear)
  for (const t of s.tiers) d.tiers.push(prepareTier(t, gear, d.tiers, warnings))
  const [title, author, ...other] = s.headers
  d.title = (title?.trim() || filename.replace(/\.[^.]+$/, '') || 'Imported cut').slice(0, 120)
  d.author = (author || '').slice(0, 180)
  d.notes = s.footnotes
    .map((x) => x || '')
    .join('\n')
    .trimEnd()
    .slice(0, 12000)
  if (
    (title?.length || 0) > 120 ||
    (author?.length || 0) > 180 ||
    s.footnotes.join('\n').trimEnd().length > 12000
  )
    warnings.add('Some long headings or footnotes were shortened to the project limits.')
  d.exchange = {
    ...(s.gcsIndex && { gcsIndex: s.gcsIndex }),
    gear: s.gear,
    reference: s.reference ?? 0,
    mirror: s.mirror ?? false,
    symmetry: s.symmetry || 1,
  }
  if (other.length > 8 || other.some((x) => (x?.length || 0) > 2000))
    warnings.add('Extra headings were limited to eight lines of 2,000 characters.')
  d.details = {
    credits: s.credits,
    headers: other.slice(0, 8).map((x) => (x || '').slice(0, 2000)),
    info: s.info ?? {},
  }
  const r = s.render
  const match =
    materialHint(r?.name || '') ??
    materials.find((m) => r?.name?.toLowerCase().endsWith(m.name.toLowerCase()))
  const validRi = s.ri && s.ri >= 1.001 && s.ri <= 4
  const ri = validRi ? s.ri! : match?.ri || 1.54
  if (!validRi)
    warnings.add(
      'The file ' +
        (s.ri ? 'lists RI ' + s.ri.toFixed(2) : 'has no usable RI') +
        '. Preview RI ' +
        ri.toFixed(3) +
        ' is assumed. Select a material before evaluating the cut.',
    )
  const color = r
    ? '#' +
      r.color
        .map((c) =>
          Math.round(clamp(c, 0, 1) * 255)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    : '#ffffff'
  d.material = {
    name: r?.name?.slice(0, 100) || (validRi ? 'Imported material' : 'Preview · assumed RI'),
    sg: s.sg && s.sg > 0 && s.sg <= 30 ? s.sg : match?.sg || 2.65,
    ri,
    dispersion: clamp(r?.dispersion || 0, 0, 0.5),
    clarity: clamp(r?.clarity ?? 100, 0, 100),
    density: clamp(r?.density ?? 1, 0, 10),
    color,
  }
  const light = lights.find((l) => l.toLowerCase() === r?.lighting?.toLowerCase())
  if (!light && r?.lighting) {
    d.exchange.lightingModel = r.lighting.slice(0, 96)
    warnings.add(
      'Custom light “' +
        d.exchange.lightingModel +
        '” was not embedded. Load its PNG in Material and lighting. Random lighting is active for now.',
    )
  }
  if (s.preset)
    d.spectrum = { ...initialSpectrum(), preset: s.preset, orientation: s.orientation ?? null }
  d.render = { ...d.render, lighting: light || 'Random' }
  if (s.vertexScale !== undefined && Math.abs(s.vertexScale - 1) > 0.0001)
    warnings.add('Stored vertices use a different scale. The facet planes define this design.')
  if (s.rough) {
    d.rough = s.rough
    const cut = build(d)
    if (!cut) throw Error('The PSDD planes remove the full preform.')
    d.scale = 8 / cut.size[0]
  } else sizeStock(d, warnings)
  if (s.diameter && Number.isFinite(s.diameter) && s.diameter > 0) {
    const cut = build(d)!
    d.scale = s.diameter / Math.min(cut.size[0], cut.size[1])
    d.exchange.diameter = s.diameter
  }
  const result: Opened = { design: parseDesign(d), warnings: [...warnings] }
  if (s.preform) {
    try {
      result.preform = fromSchedule(s.preform, filename).design
      if (!s.preform.headers[0]?.trim())
        result.preform.title = (d.title.slice(0, 107) + ' · Preform').slice(0, 120)
      result.design.exchange!.preform = result.preform
    } catch {
      result.warnings.push('The additional GemCad preform could not be reconstructed.')
    }
  }
  if (result.warnings.length)
    result.design.exchange!.warnings = result.warnings.slice(0, 24).map((s) => s.slice(0, 512))
  if (result.preform || result.warnings.length) serialize(result.design)
  return result
}
