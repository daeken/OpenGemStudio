import { sheetNotes } from '../core/details'
import { lightName } from './lighting'
import { encode_psdd } from '../optics/bindings/psdd.js'
import { stockTiers } from '../core/sheet'
import { build, ROUGH } from '../core/mesh'
import { direction, normalize } from '../core/gear'
import { approx, centroid, dot, hexToRgb, mod, mul, sub, TAU, type Vec } from '../core/math'
import type { Design, Face, Mesh, Tier } from '../core/types'
import type { ExchangeFormat } from './read'

export interface ExchangeFile {
  bytes: Uint8Array<ArrayBuffer>
  mime: string
  warnings: string[]
}

const fmt = (n: number) => String(+n.toFixed(12))
const single = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()

// The Windows formats use a one-byte character set. Never silently truncate a
// multi-byte string or emit variable-length UTF-8 under a byte-length prefix.
const extended = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ'
function encode(text: string, warnings: Set<string>) {
  const result: number[] = []
  for (const ch of text) {
    const n = ch.charCodeAt(0)
    if (n < 128 || (n >= 160 && n <= 255)) result.push(n)
    else if (extended.includes(ch)) result.push(128 + extended.indexOf(ch))
    else {
      result.push(63)
      warnings.add(
        'Windows-1252 cannot represent some characters. They will become question marks.',
      )
    }
  }
  return Uint8Array.from(result)
}
function labeled(t: Tier, index: number) {
  const names = t.named?.filter(([i]) => t.indices.some((v) => approx(i, v)))
  return names?.length
    ? names.find(([i]) => approx(i, index))?.[1] || ''
    : index === t.indices[0]
      ? t.label
      : ''
}
function info(d: Design, warnings: Set<string>, gcs = false) {
  const remaining = d.details?.headers?.slice() || []
  // GCS stores author and header1 separately. GemCad has only four lines.
  const extra = gcs ? undefined : d.details?.info.header1
  if (extra && d.author && extra !== d.author) remaining.unshift(extra)
  const notes = sheetNotes(d)
  const lines = notes ? notes.split(/\r?\n/) : []
  if (!gcs && d.details && Object.entries(d.details.info).some(([k, v]) => k !== 'header1' && v))
    warnings.add(
      'Outline, date and recommended ranges have no dedicated GemCad fields. Keep these in .gcs or .ogs.',
    )
  if (remaining.length > 2 || lines.length > 4)
    warnings.add('Only four headings and four footnotes fit. Extra lines are joined.')
  const headers = [
    d.title,
    d.author || extra || '',
    remaining[0] || '',
    remaining.slice(1).join(' '),
  ].map(single)
  const footnotes = [lines[0] || '', lines[1] || '', lines[2] || '', lines.slice(3).join(' ')].map(
    single,
  )
  const saved = d.exchange
  const gear = saved && Math.abs(saved.gear) === d.gear ? saved.gear : d.gear
  const reference = saved && saved.gear === gear ? saved.reference : 0
  const symmetry = saved?.symmetry || symmetryOf(d)
  const mirror = saved?.mirror ?? mirrored(d)
  return { headers, footnotes, gear, reference, symmetry, mirror }
}
function mirrored(d: Design) {
  return d.tiers
    .filter((t) => !t.hidden && t.angle)
    .every((t) => t.indices.every((i) => t.indices.some((j) => approx(j, normalize(-i, d.gear)))))
}
function symmetryOf(d: Design) {
  const tiers = d.tiers.filter((t) => t.angle > 0 && !t.hidden)
  if (!tiers.length) return 1
  for (let n = Math.min(...tiers.map((t) => t.indices.length)); n >= 2; n--) {
    if (
      tiers.every(
        (t) =>
          t.indices.length % n === 0 &&
          t.indices.every((i) =>
            t.indices.some((j) => approx(j, normalize(i + d.gear / n, d.gear))),
          ),
      )
    )
      return n
  }
  return 1
}

// Recenter only when the GemCad equation p·x=1 could not represent a face.
// Translating a cut can split an equal-height tier into several distinct masts.
function centerFor(d: Design, mesh: Mesh, warnings: Set<string>): Vec {
  if (!d.tiers.some((t) => !t.hidden && t.offset <= 1e-9)) return [0, 0, 0]
  warnings.add(
    'Off-center planes require a new origin. Equal-angle cuts with different masts are split.',
  )
  return centroid(mesh.vertices)
}
function groups(t: Tier, gear: number, origin: Vec) {
  const result: { offset: number; indices: number[] }[] = []
  for (const i of t.indices) {
    const offset = t.offset - dot(origin, direction(i, gear, t.angle, t.side))
    const same = result.find((v) => Math.abs(v.offset - offset) < 1e-11)
    if (same) same.indices.push(i)
    else result.push({ offset, indices: [i] })
  }
  return result
}
function writeAsc(d: Design, mesh: Mesh, tiers: Tier[], warnings: Set<string>) {
  const { gear, reference, symmetry, mirror, headers, footnotes } = info(d, warnings)
  const origin = centerFor(d, mesh, warnings)
  const lines = [
    'GemCad 5.0',
    'g ' + gear + ' ' + fmt(reference),
    'y ' + symmetry + ' ' + (mirror ? 'y' : 'n'),
    'I ' + fmt(d.material.ri),
  ]
  const fields = (prefix: string, values: string[]) => {
    for (let i = 0; i < values.length; i++)
      if (values.slice(i).some(Boolean)) lines.push(prefix + ' ' + values[i])
  }
  fields('H', headers)
  for (const t of tiers.filter((t) => !t.hidden)) {
    const pavilion = t.side === 'Pavilion'
    for (const group of groups(t, d.gear, origin)) {
      if (group.offset <= 0)
        throw new Error('A mast would be non-positive. Save an .ogs or .gcs copy instead.')
      const culet = pavilion && t.angle === 0
      const tokens = [
        'a',
        (pavilion ? '-' : '') + fmt(t.angle),
        (culet ? '-' : '') + fmt(group.offset),
      ]
      for (const i of group.indices) {
        tokens.push(fmt(i || gear))
        const name = labeled(t, i)
        if (name) {
          if (/\s/u.test(name))
            warnings.add('Spaces in GemCad tier labels are replaced with underscores.')
          tokens.push('n', single(name).replace(/\s+/gu, '_'))
        }
      }
      if (t.note) tokens.push('G', single(t.note))
      lines.push(tokens.join(' '))
    }
  }
  fields('F', footnotes)
  return encode(lines.join('\r\n') + '\r\n', warnings)
}

function attr(s: string | number | boolean) {
  // ASCII XML also opens in readers which assume a legacy Windows code page.
  return Array.from(String(s))
    .map((c) => {
      const code = c.codePointAt(0)!
      if (code < 32 && ![9, 10, 13].includes(code)) return ''
      return code < 32 || code > 126 || '<>&"'.includes(c) ? '&#' + code + ';' : c
    })
    .join('')
}
const attrs = (fields: Record<string, string | number | boolean | undefined>) =>
  Object.entries(fields)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => ' ' + k + '="' + attr(v!) + '"')
    .join('')
const vector = (v: Vec, key = '') =>
  attrs({ [key + 'x']: fmt(v[0]), [key + 'y']: fmt(v[1]), [key + 'z']: fmt(v[2]) })
function writeGcs(d: Design, mesh: Mesh, tiers: Tier[], warnings: Set<string>) {
  const { headers, footnotes } = info(d, warnings, true)
  const origin: Vec = [0, 0, mesh.center[2]]
  const scale =
    1 /
    Math.max(
      Math.abs(mesh.min[0]),
      Math.abs(mesh.min[1]),
      Math.abs(mesh.max[0]),
      Math.abs(mesh.max[1]),
    )
  const [base, symmetry, mirror] = (d.exchange?.gear === d.gear && d.exchange.gcsIndex) || [0, 1, 0]
  const lines = [
    '<GemCutStudio version="1000">',
    '  <index' + attrs({ gear: d.gear, base, symmetry, mirror }) + '/>',
  ]
  for (const t of tiers) {
    const polar = t.side === 'Pavilion' ? 180 - t.angle : t.angle
    const depth = (t.offset - dot(origin, direction(0, d.gear, t.angle, t.side))) * scale
    const all = t.frosted.length === t.indices.length
    lines.push(
      '  <tier' +
        attrs({
          angle: fmt(polar),
          depth: fmt(depth),
          name: t.label,
          instructions: t.note,
          visible: !t.hidden,
          guide: t.preform,
          frosting: all ? 0.5 : 0,
        }) +
        '>',
    )
    for (const i of t.indices) {
      const normal = direction(i, d.gear, t.angle, t.side)
      const a = mod(((polar >= 90 ? -1 : 1) * i * 360) / d.gear, 360)
      const face = matchingFace(d, mesh, t, i)
      const frost = !all && t.frosted.some((j) => approx(i, j))
      const tag =
        '    <facet' +
        vector(normal, 'n') +
        attrs({ index_angle: fmt(a), frosting: frost ? 0.5 : undefined })
      if (!face) lines.push(tag + '/>')
      else {
        lines.push(tag + '>')
        for (const v of face.points)
          lines.push('      <vertex' + vector(mul(sub(v, origin), scale)) + '/>')
        lines.push('    </facet>')
      }
    }
    lines.push('  </tier>')
  }
  const m = d.material
  const [r, g, b] = hexToRgb(m.color).map(fmt)
  const light = d.render.lighting
  const model =
    light === 'Panorama'
      ? lightName(d.render.panorama)
      : light === 'Angle rings'
        ? 'Angle Rings'
        : light === 'Random' && d.exchange?.lightingModel
          ? d.exchange.lightingModel
          : light === 'Daylight' || light === 'Studio'
            ? 'Random'
            : light
  if (light === 'Panorama')
    warnings.add(
      'GCS stores only the name ' +
        model +
        '. Choose the ZIP to include LightingModels/' +
        model +
        '.png.',
    )
  if (light === 'Studio' || light === 'Daylight')
    warnings.add('The studio lighting preset will be replaced by Random in the GCS file.')
  if (d.tiers.some((t) => t.named && t.named.length > 1))
    warnings.add('GCS uses one name per tier. Individual GemCad facet names will be combined.')
  lines.push(
    '  <render' +
      attrs({
        material: m.name,
        refractive_index: m.ri,
        dispersion: m.dispersion,
        clarity: m.clarity,
        density: m.density,
        lighting_model: model,
      }) +
      '>',
    '    <color' + attrs({ r, g, b }) + '/>',
    '  </render>',
    '  <info' +
      attrs({
        ...d.details?.info,
        title: headers[0],
        author: headers[1],
        header2: headers[2],
        header3: headers[3],
        footer1: footnotes[0],
        footer2: footnotes[1],
        footer3: footnotes[2],
        footer4: footnotes[3],
      }) +
      '/>',
    '</GemCutStudio>',
  )
  return new TextEncoder().encode(lines.join('\r\n') + '\r\n')
}

function matchingFace(d: Design, mesh: Mesh, t: Tier, i: number): Face | undefined {
  if (!t.id.startsWith('$block-'))
    return mesh.faces.find((f) => f.tier === t.id && approx(f.index, i))
  // Use a normal comparison for unsliced stock. It has no original tier IDs.
  return mesh.faces.find(
    (f) => f.tier === ROUGH && dot(f.normal, direction(i, d.gear, t.angle, t.side)) > 1 - 1e-10,
  )
}

class Binary {
  bytes: number[] = []
  scratch = new DataView(new ArrayBuffer(8))
  warnings: Set<string>
  constructor(warnings: Set<string>) {
    this.warnings = warnings
  }
  i(n: number) {
    this.scratch.setInt32(0, n, true)
    this.bytes.push(...new Uint8Array(this.scratch.buffer, 0, 4))
  }
  f(n: number) {
    this.scratch.setFloat64(0, n, true)
    this.bytes.push(...new Uint8Array(this.scratch.buffer))
  }
  string(s: string) {
    const a = encode(s, this.warnings)
    if (a.length > 127)
      this.warnings.add('Some GemCad labels or notes exceed 127 bytes and will be shortened.')
    this.bytes.push(Math.min(a.length, 127), ...a.slice(0, 127))
  }
}

function writeGem(buf: Binary, d: Design, mesh: Mesh, tiers: Tier[], includePreform = true) {
  const { headers, footnotes, symmetry, mirror, gear, reference } = info(d, buf.warnings)
  const sign = Math.sign(gear),
    a = (reference * TAU) / Math.abs(gear),
    c = Math.cos(a),
    s = Math.sin(a)
  const transform = ([x, y, z]: Vec): Vec => [sign * (x * c + y * s), x * s - y * c, z]
  const origin = centerFor(d, mesh, buf.warnings)
  let id = 0,
    written = 0
  for (const t of tiers.filter((t) => !t.hidden))
    for (const group of groups(t, d.gear, origin)) {
      const faces = group.indices
        .map((index) => ({ index, face: matchingFace(d, mesh, t, index) }))
        .filter((p) => p.face)
      if (!faces.length) continue
      id++
      for (const { index, face } of faces) {
        if (!face) continue
        const normal = transform(face.normal)
        // The sign of a horizontal component at the girdle carries the original side.
        if (t.angle === 90) normal[2] = t.side === 'Pavilion' ? -0 : 0
        const mast = face.offset - dot(origin, face.normal)
        if (!(mast > 0))
          throw new Error('A facet touches the GemCad origin. Recenter the design first.')
        for (const v of normal) buf.f(v / mast)
        buf.i(id)
        const name =
          labeled(t, index) ||
          (!faces.some((p) => labeled(t, p.index)) && index === faces[0].index ? t.label : '')
        buf.string(single(name) + '\t' + single(t.note))
        // The standard positive gear reflects Y, reversing polygon winding.
        const loop = sign > 0 ? [...face.points].reverse() : face.points
        for (const p of loop) {
          buf.i(1)
          for (const v of transform(sub(p, origin))) buf.f(v)
        }
        buf.i(0)
        written++
      }
    }
  if (written !== mesh.faces.length)
    throw new Error('Some face records could not be matched to the cutting sequence.')
  buf.f(-99999)
  buf.i(symmetry)
  buf.i(Number(mirror))
  buf.i(gear)
  buf.f(d.material.ri)
  buf.i(0x7fff)
  buf.f(reference)
  for (const text of [...headers, ...footnotes]) buf.string(text)
  if (includePreform) {
    const end = d.tiers.map((t) => t.preform && !t.hidden).lastIndexOf(true)
    if (end < 0 && d.exchange?.preform) {
      const p = d.exchange.preform,
        rough = build(p)
      if (!rough) throw Error('The embedded preform is invalid.')
      buf.string('preform')
      writeGem(buf, p, rough, [...stockTiers(p, rough), ...p.tiers], false)
      buf.warnings.add(
        'The original embedded preform is included unchanged by edits to the main cut.',
      )
    } else if (end >= 0) {
      const earlier = { ...d, tiers: d.tiers.slice(0, end + 1) }
      const rough = build(earlier)
      if (rough) {
        buf.string('preform')
        writeGem(buf, earlier, rough, [...stockTiers(earlier, rough), ...earlier.tiers], false)
        buf.warnings.add(
          'The embedded preform is the cutting sequence up to the last marked preform tier.',
        )
      }
    }
  }
}

function writePsdd(d: Design, mesh: Mesh, warnings: Set<string>): ExchangeFile {
  const tiers = d.tiers.filter((t) => !t.hidden)
  if (tiers.length !== d.tiers.length) warnings.add('Hidden tiers are omitted from this PSDD.')
  if (d.exchange?.preform) warnings.add('The separate GemCad preform requires a .gem or .ogs copy.')
  if (tiers.some((t) => t.preform))
    warnings.add('Preform tiers are written as ordinary fixed cuts.')
  if (tiers.some((t) => t.named?.length)) warnings.add('PSDD stores a single name per tier.')
  warnings.add(
    'This file carries project RI, specific gravity and the axes of any selected Pleochroma preset. Set lighting and custom absorption in Pleochroma.',
  )
  const material =
    d.spectrum?.preset ||
    ({ 'Blue sapphire': 'Sapphire', 'Garnet · pyrope': 'Pyrope Garnet' } as Record<string, string>)[
      d.material.name
    ] ||
    d.material.name
  const details = d.details
  const extra = details?.info.header1
  if (
    details &&
    Object.entries(details.info).some(([k, v]) => k !== 'header1' && k !== 'shape' && v)
  )
    warnings.add('Date and recommended ranges require a .gcs or .ogs copy.')
  const data = {
    rough: d.rough,
    gear: d.gear,
    diameter: Math.min(mesh.size[0], mesh.size[1]) * d.scale,
    sg: d.material.sg,
    material,
    spectral: !!d.spectrum?.preset,
    orientation: d.spectrum?.orientation ?? null,
    ri: d.material.ri,
    symmetry: symmetryOf(d),
    mirror: mirrored(d),
    title: d.title,
    author: d.author,
    shape: d.details?.info.shape || '',
    credits: details?.credits,
    headers: [d.title, d.author, ...(extra ? [extra] : []), ...(details?.headers || [])],
    footnotes: d.notes ? d.notes.split(/\r?\n/) : [],
    tiers,
  }
  const bytes = new TextEncoder().encode(encode_psdd(JSON.stringify(data)))
  if (bytes.length > 8_000_000) throw Error('This PSDD exceeds the 8 MB file limit.')
  return { bytes, mime: 'application/vnd.pleochroma.design+toml', warnings: [...warnings] }
}

export function exchangeFile(d: Design, kind: ExchangeFormat): ExchangeFile {
  const mesh = build(d)
  if (!mesh) throw new Error('The stone has no volume.')
  const stock = stockTiers(d, mesh),
    tiers = [...stock, ...d.tiers],
    warnings = new Set<string>()
  if (d.jewelry)
    warnings.add(
      'This file contains the loose stone only. Save an .ogs project to keep all jewelry and embedded cuts.',
    )
  if (kind === 'psdd') return writePsdd(d, mesh, warnings)
  if (stock.length) warnings.add('Remaining starting-block faces will be written as cuts.')
  if (kind !== 'gem' && d.exchange?.preform)
    warnings.add('The separate GemCad preform requires a .gem or .ogs copy.')
  if (kind !== 'gcs') {
    if (d.tiers.some((t) => t.hidden)) warnings.add('Hidden tiers are omitted from GemCad exports.')
    if (d.tiers.some((t) => t.frosted.length)) warnings.add('GemCad does not carry facet frosting.')
    if (kind === 'asc' && d.tiers.some((t) => t.preform))
      warnings.add('Preform cuts are included without a preform flag.')
    if (
      kind === 'gem' &&
      d.tiers.some((t) => !t.hidden && t.indices.some((i) => !matchingFace(d, mesh, t, i)))
    )
      warnings.add('The GemCad body contains only faces that survive the cutting sequence.')
  }
  let bytes: Uint8Array<ArrayBuffer>
  if (kind === 'gcs') bytes = writeGcs(d, mesh, tiers, warnings)
  else if (kind === 'asc') bytes = writeAsc(d, mesh, tiers, warnings)
  else {
    const binary = new Binary(warnings)
    writeGem(binary, d, mesh, tiers)
    bytes = Uint8Array.from(binary.bytes)
  }
  if (bytes.length > 8_000_000) throw new Error('This export would exceed the 8 MB design limit.')
  return {
    bytes,
    mime:
      kind === 'gem'
        ? 'application/octet-stream'
        : kind === 'gcs'
          ? 'application/xml'
          : 'text/plain;charset=windows-1252',
    warnings: [...warnings],
  }
}
