import { parseBook } from '../jewelry/parse'
import { lights } from './designs'
import { skyLength } from './panorama'
import { approx } from './math'
import { build } from './mesh'
import { creditLabels } from './types'
import type {
  Design,
  DesignDetails,
  ExchangeMetadata,
  Material,
  RenderOptions,
  Tier,
  Spectrum,
} from './types'

export const limits = { tiers: 512, planes: 1536, gear: 512, bytes: 8_000_000 }
export const fileType = 'OpenGemStudio'
export const version = 1

function fits(text: string) {
  // JSON escaping ensures at most three UTF-8 bytes per UTF-16 code unit.
  return (
    text.length * 3 <= limits.bytes ||
    (text.length <= limits.bytes && new TextEncoder().encode(text).length <= limits.bytes)
  )
}

export function serialize(design: Design) {
  const project = { format: fileType, version, design }
  const text = JSON.stringify(project, null, 2) + '\n'
  if (fits(text)) return text
  // A compact file close to the limit may have arrived without indentation.
  const compact = JSON.stringify(project)
  if (fits(compact)) return compact
  throw new Error('The project would exceed 8 MB. Shorten notes or remove a lighting image first.')
}

function ensure(value: unknown, field: string): asserts value {
  if (!value) throw new Error('Invalid or missing ' + field + '.')
}
function object(x: unknown): Record<string, unknown> {
  ensure(x && typeof x === 'object' && !Array.isArray(x), 'object')
  return x as Record<string, unknown>
}
function str(x: unknown, field: string, length = 100) {
  ensure(typeof x === 'string' && x.length <= length, field)
  return x
}
function num(x: unknown, field: string, min: number, max: number, integer = false) {
  ensure(
    typeof x === 'number' &&
      Number.isFinite(x) &&
      x >= min &&
      x <= max &&
      (!integer || Number.isInteger(x)),
    field,
  )
  return x
}
function flag(x: unknown) {
  ensure(typeof x === 'boolean', 'switch')
  return x
}
function color(x: unknown) {
  ensure(typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x), 'color')
  return x
}

export function parseMaterial(raw: unknown): Material {
  const m = object(raw)
  return {
    name: str(m.name, 'material'),
    ri: num(m.ri, 'refractive index', 1.001, 4),
    sg: num(m.sg, 'specific gravity', 0.01, 30),
    dispersion: num(m.dispersion, 'dispersion', 0, 0.5),
    color: color(m.color),
    clarity: num(m.clarity, 'clarity', 0, 100),
    density: num(m.density, 'color density', 0, 10),
  }
}
function parseRender(raw: unknown): RenderOptions {
  const r = object(raw)
  let panorama: RenderOptions['panorama']
  if (r.panorama !== undefined) {
    const rawMap = object(r.panorama)
    const dome = rawMap.projection === 'dome'
    ensure(dome || rawMap.projection === undefined, 'map projection')
    const length = dome ? 2 * skyLength : skyLength
    const rgb = str(rawMap.rgb, 'panorama data', length)
    ensure(rgb.length === length && /^[A-Za-z0-9+/]+$/.test(rgb), 'panorama data')
    panorama = {
      rgb,
      ...(dome && { projection: 'dome' as const, name: str(rawMap.name, 'map name', 96) }),
      rotation: num(rawMap.rotation, 'panorama rotation', -180, 180),
      exposure: num(rawMap.exposure, 'panorama exposure', -4, 4),
    }
  }
  const lighting =
    panorama && r.lighting === 'Panorama' ? 'Panorama' : lights.find((l) => l === r.lighting)
  ensure(lighting, 'lighting model')
  return {
    lighting,
    ...(panorama ? { panorama } : {}),
    background: color(r.background),
    window: color(r.window),
    headColor: color(r.headColor),
    showWindow: flag(r.showWindow),
    headAngle: num(r.headAngle, 'head half-angle', 0, 90),
    bounces: num(r.bounces, 'bounce limit', 1, 64, true),
    resolution: num(r.resolution, 'resolution', 128, 2400, true),
    draft: num(r.draft, 'preview resolution', 64, 480, true),
  }
}
function parseTier(raw: unknown, gear: number): Tier {
  const t = object(raw)
  const { side } = t
  ensure(side === 'Pavilion' || side === 'Crown', 'tier side')
  const array = (v: unknown) => {
    ensure(Array.isArray(v) && v.length <= limits.gear, 'index list')
    return v.map((i) => num(i, 'index', 0, gear))
  }
  const id = str(t.id, 'tier ID', 64)
  ensure(/^[a-zA-Z0-9_.-]+$/.test(id), 'tier ID')
  const indices = array(t.indices)
  const frosted = array(t.frosted)
  ensure(
    indices.length > 0 && indices.every((x, i) => x < gear && (!i || x > indices[i - 1] + 1e-8)),
    'index order',
  )
  ensure(
    frosted.every((f) => indices.some((i) => approx(f, i))),
    'frosted facet',
  )
  const angle = num(t.angle, 'angle', 0, 90)
  ensure(angle > 0 || (indices.length === 1 && indices[0] === 0), 'horizontal facet')
  let named: Tier['named']
  if (t.named !== undefined) {
    ensure(Array.isArray(t.named) && t.named.length <= limits.gear, 'facet names')
    named = t.named
      .map((p): [number, string] => {
        ensure(Array.isArray(p) && p.length === 2, 'facet name')
        return [num(p[0], 'named index', 0, gear), str(p[1], 'facet name', 120)]
      })
      .filter(([i]) => indices.some((j) => approx(i, j)))
  }
  return {
    id,
    ...(named?.length && { named }),
    label: str(t.label, 'tier name', 24),
    side,
    angle,
    offset: num(t.offset, 'plane offset', -1000, 1000),
    indices,
    frosted,
    hidden: flag(t.hidden),
    preform: flag(t.preform),
    note: str(t.note, 'tier notes', 2000),
  }
}

const infoKeys = ['header1', 'date', 'shape', 'ri_min', 'ri_max', 'size_min', 'size_max'] as const
function parseDetails(raw: unknown): DesignDetails {
  const e = object(raw),
    info = object(e.info)
  const credits = e.credits === undefined ? {} : object(e.credits)
  ensure(Array.isArray(e.headers) && e.headers.length <= 8, 'headings')
  const attribution = Object.keys(creditLabels).filter((k) => credits[k])
  return {
    headers: e.headers.map((x) => str(x, 'heading', 2000)),
    info: Object.fromEntries(
      infoKeys
        .filter((k) => !!info[k])
        .map((k) => [k, str(info[k], k, k === 'header1' ? 2000 : 256)]),
    ),
    ...(attribution.length && {
      credits: Object.fromEntries(attribution.map((k) => [k, str(credits[k], k, 6000)])),
    }),
  }
}

function parseExchange(raw: unknown, allowPreform: boolean): ExchangeMetadata {
  const e = object(raw)
  const g = e.gcsIndex
  const surface = e.surface
  ensure(
    surface === undefined || surface === 'obj' || surface === 'stl' || surface === 'dxf',
    'mesh type',
  )
  ensure(allowPreform || e.preform === undefined, 'nested preform')
  ensure(
    e.warnings === undefined || (Array.isArray(e.warnings) && e.warnings.length <= 24),
    'import warnings',
  )
  ensure(g === undefined || (Array.isArray(g) && g.length === 3), 'saved gear settings')
  return {
    ...(e.warnings !== undefined && {
      warnings: e.warnings.map((w) => str(w, 'import note', 512)),
    }),
    ...(surface !== undefined && { surface }),
    ...(e.diameter !== undefined && {
      diameter: num(e.diameter, 'imported girdle diameter', 0.00001, 1e6),
    }),
    ...(e.preform !== undefined && { preform: parseBody(e.preform, false) }),
    ...(g !== undefined && {
      gcsIndex: [
        num(g[0], 'base', -1e5, 1e5),
        num(g[1], 'symmetry setting', 0, 1e5, true),
        num(g[2], 'mirror setting', 0, 1e5, true),
      ],
    }),
    ...(e.lightingModel !== undefined && {
      lightingModel: str(e.lightingModel, 'lighting name', 96),
    }),
    gear: num(e.gear, 'signed gear', -limits.gear, limits.gear, true),
    reference: num(e.reference, 'reference index', -100000, 100000),
    symmetry: num(e.symmetry, 'symmetry', 1, limits.gear, true),
    mirror: flag(e.mirror),
  }
}

export function parseSpectrum(raw: unknown): Spectrum {
  const s = object(raw),
    a = s.orientation
  ensure(a === null || (Array.isArray(a) && a.length === 3), 'crystal orientation')
  return {
    preset: str(s.preset, 'spectral material', 100),
    lighting: str(s.lighting, 'spectral lighting', 100),
    orientation:
      a === null
        ? null
        : [
            num(a[0], 'axis tilt', 0, 180),
            num(a[1], 'axis azimuth', 0, 360),
            num(a[2], 'rotation', 0, 360),
          ],
    exposure: num(s.exposure, 'exposure', -5, 5),
    strength: num(s.strength, 'absorption', 0, 10),
    lightYaw: num(s.lightYaw, 'light azimuth', 0, 360),
    lightPitch: num(s.lightPitch, 'light elevation', -90, 90),
  }
}

export function checkDesign(design: Design) {
  ensure(design.tiers.length <= limits.tiers, 'tier count')
  ensure(design.tiers.reduce((a, t) => a + t.indices.length, 0) <= limits.planes, 'facet count')
  ensure(new Set(design.tiers.map((t) => t.id)).size === design.tiers.length, 'unique tier IDs')
  ensure(build(design), 'stone geometry')
}

export function parseDesign(raw: unknown): Design {
  const design = parseBody(raw, true)
  // A second body, large notes or XML escaping can outgrow the original input.
  // Check the canonical file before accepting it into local history.
  serialize(design)
  return design
}
function parseBody(raw: unknown, allowPreform: boolean): Design {
  const d = object(raw)
  ensure(allowPreform || d.jewelry === undefined, 'nested project')
  const gear = num(d.gear, 'index gear', 3, limits.gear, true)
  ensure(Array.isArray(d.rough) && d.rough.length === 3, 'rough dimensions')
  const [x, y, z] = d.rough.map((i) => num(i, 'rough dimension', 0.001, 1000))
  ensure(Array.isArray(d.tiers) && d.tiers.length <= limits.tiers, 'tier list')
  const design: Design = {
    title: str(d.title, 'project name', 120),
    author: str(d.author, 'author', 180),
    notes: str(d.notes, 'notes', 12000),
    gear,
    rough: [x, y, z],
    scale: num(d.scale, 'scale', 1e-5, 1e6),
    tiers: d.tiers.map((t) => parseTier(t, gear)),
    material: parseMaterial(d.material),
    render: parseRender(d.render),
    ...(d.details !== undefined && { details: parseDetails(d.details) }),
    ...(d.exchange !== undefined && { exchange: parseExchange(d.exchange, allowPreform) }),
    ...(d.spectrum !== undefined && { spectrum: parseSpectrum(d.spectrum) }),
    ...(d.jewelry !== undefined && { jewelry: parseBook(d.jewelry, (x) => parseBody(x, false)) }),
  }
  checkDesign(design)
  return design
}

export function deserialize(text: string) {
  if (!fits(text)) throw new Error('This file exceeds the 8 MB project limit.')
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Open a valid OpenGemStudio .ogs project.')
  }
  const obj = object(data)
  if (obj.format !== fileType) throw new Error('Choose an OpenGemStudio .ogs project.')
  if (obj.version !== version) throw new Error('This version of the project format is unsupported.')
  return parseDesign(obj.design)
}
