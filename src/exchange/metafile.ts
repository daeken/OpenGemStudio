// The MS-WMF subset used for DataVue reference drawings. Convert a bounded
// set of numerical drawing records to plain data for the viewer. Never pass
// a document to a platform interpreter, evaluate commands or load fonts.
type Pen = { kind: 'pen'; color: string; width: number }
type Brush = { kind: 'brush'; color: string }
type Typeface = { kind: 'font'; size: number; weight: number; italic: boolean }
type Resource = Pen | Brush | Typeface

type Line = {
  path: string
  stroke: string
  width: number
  fill: string
  rule: 'evenodd' | 'nonzero'
}
type Label = {
  x: number
  y: number
  value: string
  size: number
  color: string
  weight: number
  italic: boolean
  anchor: 'start' | 'end' | 'middle'
  baseline: 'alphabetic' | 'text-before-edge' | 'text-after-edge'
}
export type Metafile = {
  kind: 'wmf'
  marks: (Line | Label)[]
  bounds: string
  records: number
  placed: boolean
  skipped: number
}
function unsupported(): never {
  throw Error('This is not a supported DataVue WMF line drawing.')
}

export function readMetafile(data: Uint8Array): Metafile {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const short = (offset: number) => v.getInt16(offset, true),
    word = (offset: number) => v.getUint16(offset, true),
    dword = (offset: number) => v.getUint32(offset, true),
    color = (offset: number) =>
      '#' + [0, 1, 2].map((i) => data[offset + i].toString(16).padStart(2, '0')).join('')
  if (data.length < 24 || data.length > 4_000_000) unsupported()
  const placed = dword(0) === 0x9ac6cdd7,
    h = placed ? 22 : 0
  if (placed) {
    let checksum = 0
    for (let i = 0; i < 22; i += 2) checksum ^= word(i)
    if (checksum) unsupported()
  }
  if (
    h + 24 > data.length ||
    ![1, 2].includes(word(h)) ||
    word(h + 2) !== 9 ||
    ![0x100, 0x300].includes(word(h + 4)) ||
    h + 2 * dword(h + 6) !== data.length
  )
    unsupported()

  // MS-WMF object table. The lowest free table index is reused on creation.
  // Only selection changes what subsequent drawing records use.
  const capacity = word(h + 10)
  if (capacity > 1024) unsupported()
  const objects: (Resource | undefined)[] = []
  function allocate(item: Resource) {
    const free = objects.indexOf(undefined)
    if (free !== -1) objects[free] = item
    else if (objects.length < capacity) objects.push(item)
    else unsupported()
  }
  let pen: Pen = { kind: 'pen', color: '#000000', width: 0 }
  let brush: Brush = { kind: 'brush', color: '#ffffff' }
  let font: Typeface = { kind: 'font', size: 0, weight: 400, italic: false }
  let alignment = 0,
    textColor = '#000000'
  let rule: Line['rule'] = 'evenodd'

  let cursor = h + 18,
    records = 0,
    done = false,
    total = 0,
    labels = 0,
    skipped = 0
  let x0 = placed ? short(6) : 0,
    y0 = placed ? short(8) : 0
  let w = placed ? short(10) - x0 : 0,
    hgt = placed ? short(12) - y0 : 0
  const x = (offset: number) => (short(offset) - x0) * Math.sign(w)
  const y = (offset: number) => (short(offset) - y0) * Math.sign(hgt)
  const decoder = new TextDecoder('windows-1252')
  const marks: Metafile['marks'] = []
  while (cursor + 6 <= data.length) {
    const end = cursor + 2 * dword(cursor),
      op = word(cursor + 4),
      p = cursor + 6
    if (++records > 100000 || end < p || end > data.length) unsupported()
    cursor = end
    if (op === 0) {
      done = end === p
      break
    }
    if (op === 0x020b || op === 0x020c) {
      if (p + 4 !== end || marks.length) unsupported()
      if (op === 0x020b) {
        x0 = short(p + 2)
        y0 = short(p)
      } else {
        w = short(p + 2)
        hgt = short(p)
      }
    } else if (op === 0x02fa) {
      // CREATEPENINDIRECT. A zero-width pen is one display pixel wide.
      if (p + 10 > end) unsupported()
      const style = word(p) & 15
      if (style !== 0 && style !== 5) skipped++
      allocate({
        kind: 'pen',
        color: style === 5 ? 'none' : color(p + 6),
        width: Math.abs(short(p + 2)),
      })
    } else if (op === 0x02fc) {
      if (p + 8 > end) unsupported()
      const style = word(p)
      if (style > 1) skipped++
      allocate({ kind: 'brush', color: style === 0 ? color(p + 2) : 'none' })
    } else if (op === 0x02fb) {
      if (p + 18 > end) unsupported()
      const weight = word(p + 8)
      if (short(p + 4) || short(p + 6) || data[p + 11] || data[p + 12]) skipped++
      allocate({
        kind: 'font',
        size: Math.abs(short(p)),
        weight: weight && weight <= 1000 ? weight : 400,
        italic: !!data[p + 10],
      })
    } else if (op === 0x012d || op === 0x01f0) {
      if (p + 2 !== end) unsupported()
      const id = word(p),
        item = objects[id]
      if (!item) unsupported()
      if (op === 0x01f0) objects[id] = undefined
      else if (item.kind === 'pen') pen = item
      else if (item.kind === 'brush') brush = item
      else font = item
    } else if (op === 0x0106) {
      if (p + 2 !== end || ![1, 2].includes(word(p))) unsupported()
      rule = word(p) === 1 ? 'evenodd' : 'nonzero'
    } else if (op === 0x0209) {
      if (p + 4 !== end) unsupported()
      textColor = color(p)
    } else if (op === 0x012e) {
      if (p + 2 !== end) unsupported()
      alignment = word(p)
      if (alignment & ~0x1e) skipped++
    } else if (op === 0x0102 || op === 0x0103 || op === 0x0104) {
      // Transparent background, anisotropic map and source pen copy.
      if (p + 2 !== end) unsupported()
      if (word(p) !== (op === 0x0102 ? 1 : op === 0x0103 ? 8 : 13)) skipped++
    } else if (op === 0x0521) {
      if (p + 6 > end || !w || !hgt || ++labels > 4096) unsupported()
      const n = word(p)
      if (n > 2048 || p + 6 + n + (n % 2) !== end) unsupported()
      const value = decoder.decode(data.subarray(p + 2, p + 2 + n)).replace(/[\u0000-\u001f]/g, '')
      if (value)
        marks.push({
          x: x(end - 2),
          y: y(end - 4),
          value,
          size: font.size || Math.abs(hgt) / 26,
          color: textColor,
          weight: font.weight,
          italic: font.italic,
          anchor: (alignment & 6) === 6 ? 'middle' : alignment & 2 ? 'end' : 'start',
          baseline:
            (alignment & 24) === 24
              ? 'alphabetic'
              : alignment & 8
                ? 'text-after-edge'
                : 'text-before-edge',
        })
    } else if (op === 0x0324 || op === 0x0325 || op === 0x0538) {
      if (p + 2 > end || !w || !hgt) unsupported()
      const many = op === 0x0538,
        groups = many ? word(p) : 1
      let pos = p + 2 + (many ? 2 * groups : 0)
      if (!groups || pos > end) unsupported()
      const parts: string[] = []
      for (let loop = 0; loop < groups; loop++) {
        const n = word(many ? p + 2 + 2 * loop : p)
        if (n < 2 || pos + 4 * n > end || (total += n) > 160000) unsupported()
        const values: string[] = []
        for (let j = 0; j < n; j++, pos += 4) values.push(x(pos) + ' ' + y(pos + 2))
        parts.push('M' + values.join('L') + (op === 0x0325 ? '' : 'Z'))
      }
      if (pos !== end) unsupported()
      // Keep grouped polygons in one path so holes respect the fill rule.
      marks.push({
        path: parts.join(''),
        stroke: pen.color,
        width: pen.width,
        fill: op === 0x0325 ? 'none' : brush.color,
        rule,
      })
    } else skipped++
    if (marks.length > 8192) unsupported()
  }
  if (!done || cursor !== data.length || !marks.length) unsupported()
  const pad = Math.max(Math.abs(w), Math.abs(hgt)) * 0.035
  const bounds = [-pad, -pad, Math.abs(w) + 2 * pad, Math.abs(hgt) + 2 * pad].join(' ')
  return { kind: 'wmf', marks, bounds, records, placed, skipped }
}
