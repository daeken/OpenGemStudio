import { lights } from './designs'
import { skyLength } from './panorama'
import { approx } from './math'
import { build } from './mesh'
import type { Design, Material, RenderOptions, Tier } from './types'

export const limits = { tiers: 512, planes: 1536, gear: 512, bytes: 8_000_000 }
export const fileType = 'OpenGemStudio'
export const version = 1

export function serialize(design: Design) {
  return JSON.stringify({ format: fileType, version, design }, null, 2) + '\n'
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
    const rgb = str(rawMap.rgb, 'panorama data', skyLength)
    ensure(rgb.length === skyLength && /^[A-Za-z0-9+/]+$/.test(rgb), 'panorama data')
    panorama = {
      rgb,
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
  return {
    id,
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

export function checkDesign(design: Design) {
  ensure(design.tiers.length <= limits.tiers, 'tier count')
  ensure(design.tiers.reduce((a, t) => a + t.indices.length, 0) <= limits.planes, 'facet count')
  ensure(new Set(design.tiers.map((t) => t.id)).size === design.tiers.length, 'unique tier IDs')
  ensure(build(design), 'stone geometry')
}

export function parseDesign(raw: unknown): Design {
  const d = object(raw)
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
  }
  checkDesign(design)
  return design
}

export function deserialize(text: string) {
  if (text.length > limits.bytes || new TextEncoder().encode(text).byteLength > limits.bytes)
    throw new Error('This file exceeds the 8 MB project limit.')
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
