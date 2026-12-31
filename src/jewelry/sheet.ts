import {
  PageSizes,
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFImage,
  type PDFPage,
  type RGB,
} from 'pdf-lib'
import { pdfText } from '../core/pdfText'
import { clean } from '../core/math'
import type { Design } from '../core/types'
import { canvasToBlob } from '../core/export'
import { composite } from './backdrop'
import { frame, look, studio, type Studio, type ViewName } from './camera'
import type { Casting } from './solids'
import { assemble } from './build'
import { alloys, type Piece } from './model'
import { PreviewPool } from './pool'
import { dimensions, millimeters, type Assembly } from './scene'

interface SheetOptions {
  report?: Casting
  paper: 'A4' | 'Letter'
  signal: AbortSignal
  progress: (n: number) => void
}
export async function designSheet(
  d: Design,
  p: Piece,
  s: Assembly,
  v: Studio,
  options: SheetOptions,
) {
  const { signal, progress } = options
  const doc = await PDFDocument.create()
  const [font, bold] = await Promise.all([
    doc.embedFont(StandardFonts.Helvetica),
    doc.embedFont(StandardFonts.HelveticaBold),
  ])
  const [W, H] = PageSizes[options.paper]
  const m = 35,
    w = W - 2 * m,
    ink = rgb(0.068, 0.13, 0.15),
    muted = rgb(0.28, 0.36, 0.39),
    brand = rgb(0.02, 0.36, 0.33),
    line = rgb(0.77, 0.82, 0.82),
    pale = rgb(0.926, 0.962, 0.955)
  const title = (p.name || p.kind) + ' · ' + p.style
  doc.setTitle(title + ' · Jewelry design')
  doc.setCreator('OpenGemStudio')
  if (d.author) doc.setAuthor(d.author)
  let page: PDFPage
  const { text, measure, wrap, overlays } = pdfText(doc, () => page, H, font, ink)
  const rect = (x: number, y: number, b: number, h: number, color: RGB) =>
    page.drawRectangle({ x, y: H - y - h, width: b, height: h, color })
  const rule = (x: number, y: number, b: number, color = line) => rect(x, y, b, 0.55, color)
  const short = (t: string, width: number, size = 10, f = font) => {
    const line = t.replace(/[\r\n]/g, ' ')
    if (measure(line, f, size) <= width) return line
    const parts = Array.from(line)
    while (parts.length && measure(parts.join('') + '…', f, size) > width) parts.pop()
    return parts.join('') + '…'
  }
  function header(name: string, subtitle: string) {
    page = doc.addPage([W, H])
    text('OPENGEMSTUDIO     /     JEWELRY', m, m, 8.5, bold, brand)
    text(
      p.kind.toUpperCase() + '     /     ' + p.style.toUpperCase(),
      W - m,
      m,
      8.5,
      bold,
      muted,
      'right',
    )
    rule(m, m + 16, w, brand)
    text(short(name, w, 19, bold), m, m + 24, 19, bold)
    text(short(subtitle, w, 9.5), m, m + 49, 9.5, font, muted)
  }
  function image(img: PDFImage, x: number, y: number, b: number, h: number) {
    page.drawImage(img, { x, y: H - y - h, width: b, height: h })
  }
  async function render(
    view: Studio,
    x: number,
    y: number,
    quality: number,
    aa: number,
    alpha: boolean,
    a: number,
    b: number,
  ) {
    const result = await pool.render(s, view, x, y, signal, {
      quality,
      aa,
      fill: 0.88,
      progress: (n) => progress(a + (b - a) * n),
    })
    const canvas = composite(s, view, result.image, alpha, 0.88)
    return doc.embedPng(await (await canvasToBlob(canvas)).arrayBuffer())
  }
  const pool = new PreviewPool()
  try {
    const heroH = H - 515
    const hero = await render(
      {
        ...studio(p.kind),
        display: v.display === 'Spectral' ? 'Spectral' : 'Studio',
        background: v.background,
        lighting: v.lighting,
        exposure: v.exposure,
      },
      1392,
      Math.round((1392 * heroH) / w),
      2,
      2,
      false,
      0,
      0.55,
    )
    const point = 72 / 25.4
    const projections: { name: ViewName; img: PDFImage; mm: number; dims: string }[] = []
    const names: ViewName[] = ['Top', 'Front', 'Side']
    for (let i = 0; i < names.length; i++) {
      const name = names[i]
      const view = {
        ...studio(p.kind),
        ...look(p.kind, name),
        perspective: false,
        roll: 0,
        display: 'Clay' as const,
      }
      const [x, y, z] = s.box.size
      const dims =
        [
          [x, y],
          [x, z],
          [y, z],
        ][i]
          .map((n) => clean(n, 2))
          .join(' × ') + ' mm'
      const l = frame(s, view, 820, 820, 0.88)
      const img = await render(view, 820, 820, 0, 2, true, 0.55 + i * 0.135, 0.685 + i * 0.135)
      projections.push({ name, img, mm: l.step * 820, dims })
    }
    header(title, (d.title || 'Untitled cut') + (d.author ? '   /   ' + d.author : ''))
    image(hero, m, 108, w, heroH)
    const y0 = 108 + heroH + 16
    const cell = w / 3
    for (const [i, q] of projections.entries()) {
      const mid = m + cell * (i + 0.5)
      text(q.name.toUpperCase(), mid, y0, 8, bold, brand, 'center')
      image(q.img, mid - 57, y0 + 10, 114, 114)
      text(q.dims, mid, y0 + 126, 9, font, muted, 'center')
    }
    rule(m, y0 + 150, w)
    function data(x: number, heading: string, rows: string[][]) {
      text(heading, x, y0 + 165, 11.5, bold, brand)
      for (const [i, [k, val]] of rows.entries()) {
        text(k, x, y0 + 187 + i * 19, 9, font, muted)
        text(
          short(val, w / 2 - 97, 9, bold),
          x + w / 2 - 13,
          y0 + 187 + i * 19,
          9,
          bold,
          ink,
          'right',
        )
      }
    }
    data(m, 'Construction', [
      ['Base', alloys[p.metal].label],
      [
        'Setting',
        p.mount + (p.mount === 'Prong' || p.mount === 'Halo' ? ' · ' + p.prongs + ' claws' : ''),
      ],
      ['Setting metal', p.head === 'Match' ? alloys[p.metal].label : alloys[p.head].label],
      ['Finish', p.finish],
      ['Nominal gauge', millimeters(p.gauge)],
    ])
    const weight = options.report?.grams ?? s.metal
    data(m + w / 2 + 13, 'Dimensions and weight', [
      ['Overall XYZ', dimensions(s.box.size)],
      ['Stone count', String(s.quantity)],
      ['Stones', clean(s.carats, 3) + ' ct'],
      [options.report ? 'Fitted metal' : 'Metal estimate', '~' + clean(weight, 2) + ' g'],
      ['Total estimate', '~' + clean(weight + s.carats / 5, 2) + ' g'],
    ])
    text(
      options.report
        ? 'Metal estimate uses the joined model with zero extra seat allowance. Each view is scaled to fit.'
        : 'Metal estimates include overlap before union and seating. The views above are scaled to fit.',
      m,
      y0 + 290,
      8.5,
      font,
      muted,
    )
    const name = title + '   /   ' + d.title
    header('Stone list and specifications', name)
    let top = 114
    const base = H - 75
    function reserve(need: number) {
      if (top + need <= base) return false
      header('Specifications, continued', name)
      top = 114
      return true
    }
    const cols = [7, 42, 173, 265, 335, w - 74, w - 8]
    function table() {
      rect(m, top, w, 21, pale)
      ;['Qty', 'Cut', 'Material', 'Setting', 'W × L × D (mm)', 'Each ct', 'Total ct'].forEach(
        (h, i) => {
          text(h, m + cols[i], top + 5, 8.3, bold, brand, i > 4 ? 'right' : 'left')
        },
      )
      top += 21
    }
    table()
    for (const g of s.gems) {
      const fields = [
        String(g.count),
        g.name,
        g.material,
        g.mount,
        g.size.map((n) => clean(n, 2)).join(' × '),
        clean(g.ct, 3) + '',
        clean(g.ct * g.count, 3) + '',
      ]
      const rows = fields.map((v, i) =>
        wrap(v, [33, 127, 88, 65, w - 432, 43, 57][i], i === 1 ? bold : font, 8.5),
      )
      const h = Math.max(...rows.map((a) => a.length)) * 11 + 11
      if (reserve(h)) table()
      rows.forEach((lines, i) =>
        lines.forEach((v, j) =>
          text(
            v,
            m + cols[i],
            top + 5 + j * 11,
            8.5,
            i === 1 ? bold : font,
            ink,
            i > 4 ? 'right' : 'left',
          ),
        ),
      )
      top += h
      rule(m, top, w)
    }
    function label(str: string) {
      reserve(46)
      top += 17
      text(str, m, top, 12, bold, brand)
      top += 21
    }
    function paragraph(str: string) {
      for (const row of wrap(str, w, font, 9.5)) {
        reserve(14)
        text(row, m, top, 9.5)
        top += 14
      }
    }
    label('Layout')
    for (const [k, v] of [
      ...s.details,
      ['Side clearance', millimeters(p.clearance)],
      ['Base density', p.density + ' g/cm³'],
    ]) {
      reserve(17)
      text(k, m, top, 9, font, muted)
      text(v, m + 145, top, 9, bold)
      top += 16
    }
    if (options.report) {
      const r = options.report
      label('Fitted metal')
      paragraph(
        [
          r.bodies.length + (r.bodies.length === 1 ? ' rigid group' : ' rigid groups'),
          r.shells + (r.shells === 1 ? ' solid shell' : ' solid shells'),
          clean(r.volume, 2) + ' mm³ of metal',
          clean(r.seatVolume, 3) + ' mm³ removed for seats',
        ].join('   /   '),
      )
      paragraph(
        'The setting alloy includes shared joints. Moving parts are counted separately in this pose.',
      )
      for (const t of r.messages) paragraph(t)
    }
    if (p.notes.trim()) {
      label('Design notes')
      paragraph(p.notes)
    }
    const authors = [
      ...new Set(s.gems.filter((g) => g.author).map((g) => g.name + ' · ' + g.author)),
    ]
    if (authors.length) {
      label('Cut credits')
      for (const a of authors) paragraph(a)
    }
    label('Bench review')
    for (const check of s.checks) paragraph(check)
    paragraph(
      'Check stone seats, bearing surfaces, clearances, links, wall thickness and finishing allowances before fabrication. The rendering and dimensions describe a concept.',
    )
    const projection = projections[p.kind === 'Ring' || p.kind === 'Bangle' ? 1 : 0]
    const available = w - 30
    const divisor =
      [1, 2, 3, 4, 5, 8, 10, 20].find((n) => (projection.mm * point) / n <= available) ?? 20
    const dim = (projection.mm * point) / divisor
    reserve(dim + 85)
    label('Scale reference')
    text(
      projection.name +
        ' view   /   1 to ' +
        divisor +
        '   /   Print at 100% and check the 20 mm bar.',
      m,
      top,
      9,
      font,
      muted,
    )
    top += 15
    image(projection.img, (W - dim) / 2, top, dim, dim)
    top += dim + 6
    rule(m, top, 20 * point, ink)
    for (const i of [0, 5, 10, 15, 20]) rect(m + i * point, top - 3, 0.65, 6, ink)
    text('20 mm', m + 20 * point + 8, top - 5, 8, bold)
    const pages = doc.getPages()
    pages.forEach((p, i) => {
      page = p
      rule(m, H - 47, w)
      text(
        'OpenGemStudio    /    Design concept    /    Confirm fit with a jeweler',
        m,
        H - 37,
        8,
        font,
        muted,
      )
      text(i + 1 + '   /   ' + pages.length, W - m, H - 37, 8, bold, brand, 'right')
    })
    await Promise.all(overlays)
    signal.throwIfAborted()
    const result = new Uint8Array(await doc.save()).buffer
    progress(1)
    return result
  } finally {
    pool.close()
  }
}

/** A compact presentation of every saved piece, with a wide first photograph
 * on odd pages. Build and release one assembly at a time to bound memory. */
export async function collectionSheet(d: Design, v: Studio, options: SheetOptions) {
  const book = d.jewelry
  if (!book) throw Error('Save a piece before presenting a collection.')
  const { signal, progress } = options
  const doc = await PDFDocument.create()
  const [font, bold] = await Promise.all([
    doc.embedFont(StandardFonts.Helvetica),
    doc.embedFont(StandardFonts.HelveticaBold),
  ])
  const [W, H] = PageSizes[options.paper]
  const ink = rgb(0.06, 0.12, 0.15),
    muted = rgb(0.27, 0.33, 0.36),
    accent = rgb(0.012, 0.37, 0.34),
    line = rgb(0.77, 0.82, 0.82)
  const margin = 34,
    w = W - 2 * margin,
    gap = 16,
    cell = (w - gap) / 2
  const count = book.pieces.length
  let page: PDFPage
  const { text, measure, overlays } = pdfText(doc, () => page, H, font, ink)
  const title = book.name?.trim() || d.title || 'Untitled collection'
  doc.setTitle(title + ' · Jewelry collection')
  doc.setCreator('OpenGemStudio')
  if (d.author) doc.setAuthor(d.author)
  const rule = (y: number) =>
    page.drawLine({
      start: { x: margin, y: H - y },
      end: { x: W - margin, y: H - y },
      color: line,
      thickness: 0.65,
    })
  function label(
    str: string,
    left: number,
    top: number,
    width: number,
    size: number,
    face = font,
    color = ink,
  ) {
    const chars = Array.from(str.replace(/[\r\n]/g, ' '))
    const n = chars.length
    while (
      chars.length &&
      measure(chars.join('') + (chars.length < n ? '…' : ''), face, size) > width
    )
      chars.pop()
    text(chars.join('') + (chars.length < n ? '…' : ''), left, top, size, face, color)
  }
  const pool = new PreviewPool()
  const pages = Math.ceil(count / 4)
  let index = 0
  try {
    for (let n = 1; n <= pages; n++) {
      signal.throwIfAborted()
      page = doc.addPage([W, H])
      const remaining = count - index
      const take = remaining <= 4 ? remaining : remaining % 2 === 1 ? 3 : 4
      const rows = take > 1 ? 2 : 1
      const slot = (H - 160) / rows
      const photo = slot - 72
      text('OPENGEMSTUDIO     /     COLLECTION', margin, margin, 8.5, bold, accent)
      text(
        count + ' PIECES     /     ' + n + ' OF ' + pages,
        W - margin,
        margin,
        8.5,
        bold,
        muted,
        'right',
      )
      rule(margin + 16)
      label(title, margin, margin + 23, w, 19, bold)
      label(
        [book.name?.trim() ? d.title : '', d.author].filter(Boolean).join('   /   ') ||
          'Jewelry design studies',
        margin,
        margin + 49,
        w,
        9.5,
        font,
        muted,
      )
      for (let j = 0; j < take; j++, index++) {
        signal.throwIfAborted()
        const p = book.pieces[index]
        let s: Assembly
        try {
          s = assemble(d, { ...book, active: index })
        } catch (e) {
          throw Error(
            'Check ' +
              (p.name || p.kind) +
              '. ' +
              (e instanceof Error ? e.message : 'Could not assemble piece.'),
          )
        }
        const wide = take <= 2 || (take === 3 && j === 0)
        const row = take === 3 ? Number(j > 0) : take <= 2 ? j : Math.floor(j / 2)
        const col = wide ? 0 : (j + (take === 3 ? 1 : 0)) % 2
        const x = margin + col * (cell + gap),
          y = 108 + row * slot,
          width = wide ? w : cell
        const view = {
          ...studio(p.kind),
          background: v.background,
          lighting: v.lighting,
          exposure: v.exposure,
        }
        const px = Math.ceil(width * 2.4),
          py = Math.ceil(photo * 2.4)
        const pic = await pool.render(s, view, px, py, signal, {
          quality: 2,
          aa: 2,
          fill: 0.85,
          progress: (k) => progress((index + 0.96 * k) / count),
        })
        const canvas = composite(s, view, pic.image, false, 0.85)
        const jpeg = await canvasToBlob(canvas, 'image/jpeg', 0.97)
        const img =
          jpeg.type === 'image/jpeg'
            ? await doc.embedJpg(await jpeg.arrayBuffer())
            : await doc.embedPng(await jpeg.arrayBuffer())
        page.drawImage(img, { x, y: H - y - photo, width, height: photo })
        const caption = y + photo + 8
        label(p.name || p.kind, x, caption, width - 56, 12, bold)
        text(String(index + 1).padStart(2, '0'), x + width, caption + 1, 9, bold, accent, 'right')
        label(
          p.kind + ' · ' + p.style + ' · ' + alloys[p.metal].label,
          x,
          caption + 18,
          width,
          9,
          bold,
          muted,
        )
        label(
          s.quantity +
            (s.quantity === 1 ? ' stone' : ' stones') +
            '   /   ' +
            clean(s.carats, 2) +
            ' ct   /   ' +
            dimensions(s.box.size),
          x,
          caption + 32,
          width,
          8.5,
          font,
          muted,
        )
        if (s.checks.length)
          label('Check layout in the studio', x, caption + 44, width, 8, bold, accent)
      }
      rule(H - 47)
      text(
        'OpenGemStudio    /    Design concepts    /    Views scaled individually',
        margin,
        H - 37,
        8,
        font,
        muted,
      )
      text(n + '   /   ' + pages, W - margin, H - 37, 8, bold, accent, 'right')
    }
    await Promise.all(overlays)
    signal.throwIfAborted()
    const bytes = new Uint8Array(await doc.save()).buffer
    progress(1)
    return bytes
  } finally {
    pool.close()
  }
}
