import { strToU8, Zip, ZipDeflate, ZipPassThrough } from 'fflate'
import type { Casting } from './solids'
import type { Assembly } from './scene'
import { clean } from '../core/math'
import type { Piece } from './model'

const xml = (s: string) =>
  s
    .replace(/[\x00-\x1f]/g, ' ')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const declaration = '<?xml version="1.0" encoding="UTF-8"?>'
const types =
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'
const relations =
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>'

/** Core 3MF package, one named object per rigid metal assembly. Preserve the
 * established layout between bodies and bring the lowest point onto Z=0. */
export function threeMF(c: Casting, title: string, progress?: (n: number) => void) {
  // Keep only the compressed output and one batch of XML in memory. A
  // multi-row necklace can exceed a million vertex and triangle records.
  // A slow export can span several ZIP time ticks. Strict 3MF readers
  // require the local headers and central directory to agree on the time.
  const mtime = new Date()
  const chunks: Uint8Array[] = []
  let bytes = 0,
    finished = false
  const zip = new Zip((error, data, final) => {
    if (error) throw error
    chunks.push(data)
    bytes += data.length
    finished = final
  })
  function metadata(path: string, xml: string) {
    const entry = new ZipPassThrough(path)
    entry.mtime = mtime
    zip.add(entry)
    entry.push(strToU8(declaration + xml), true)
  }
  metadata('[Content_Types].xml', types)
  metadata('_rels/.rels', relations)
  const model = new ZipDeflate('3D/3dmodel.model', { level: 4 })
  model.mtime = mtime
  zip.add(model)
  let triangles = 0
  function flush(final = false) {
    model.push(strToU8(parts.join('')), final)
    parts.length = 0
    if (!final) progress?.(triangles / Math.max(1, c.triangles))
  }
  const parts = [
    declaration,
    '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">',
    '<metadata name="Title">' +
      xml(title) +
      '</metadata><metadata name="Application">OpenGemStudio</metadata><resources>',
  ]
  let min = Infinity
  for (const [i, { name, positions: v, indices: t }] of c.bodies.entries()) {
    parts.push(
      '<object id="' + (i + 1) + '" type="model" name="' + xml(name) + '"><mesh><vertices>',
    )
    for (let j = 0; j < v.length; j += 3) {
      if (parts.length >= 2048) flush()
      min = Math.min(min, v[j + 2])
      parts.push('<vertex x="' + v[j] + '" y="' + v[j + 1] + '" z="' + v[j + 2] + '"/>')
    }
    parts.push('</vertices><triangles>')
    for (let j = 0; j < t.length; j += 3) {
      if (parts.length >= 2048) flush()
      triangles++
      parts.push('<triangle v1="' + t[j] + '" v2="' + t[j + 1] + '" v3="' + t[j + 2] + '"/>')
    }
    parts.push('</triangles></mesh></object>')
  }
  parts.push('</resources><build>')
  for (let i = 1; i <= c.bodies.length; i++)
    parts.push('<item objectid="' + i + '" transform="1 0 0 0 1 0 0 0 1 0 0 ' + -min + '"/>')
  parts.push('</build></model>')
  flush(true)
  zip.end()
  if (!finished) throw Error('The 3MF package could not be completed.')
  const result = new Uint8Array(bytes)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.length
  }
  progress?.(1)
  return result.buffer
}

function cell(x: string | number) {
  if (typeof x === 'number') return String(clean(x, 5))
  const v = /^\s*[=+@-]/.test(x) ? "'" + x : x
  return '"' + v.replaceAll('"', '""') + '"'
}
export function stoneList(s: Assembly, p: Piece) {
  return inventoryCsv([{ p, gems: s.gems }])
}
export function inventoryCsv(entries: { p: Piece; gems: Assembly['gems'] }[]) {
  const rows = [
    [
      'Piece',
      'Style',
      'Quantity',
      'Cut',
      'Designer',
      'Material',
      'Setting',
      'Width mm',
      'Length mm',
      'Depth mm',
      'Each ct',
      'Total ct',
    ],
    ...entries.flatMap(({ p, gems }) =>
      gems.map((g) => [
        p.name || p.kind,
        p.style,
        g.count,
        g.name,
        g.author,
        g.material,
        g.mount,
        ...g.size,
        g.ct,
        g.ct * g.count,
      ]),
    ),
  ]
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}
