import {
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFOperator,
  PDFOperatorNames,
  PageSizes,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
  type RGB,
} from 'pdf-lib'
import { headings, sheetNotes } from './details'
import { diagramCodes, diagramLabels, sheetProfile } from './annotations'
import { camera, crownView, frontFace, localVector, pavilionView, project } from './camera'
import { direction } from './gear'
import { carats, edges, ROUGH, widthRatios } from './mesh'
import { criticalAngle } from './optics'
import {
  windingNote,
  additional,
  cuttingList,
  indexList,
  type SheetStyle,
  type PaperSize,
} from './sheet'
import type { Design, Mesh, View } from './types'

interface PdfOptions {
  precision: number
  style: SheetStyle
  paper: PaperSize
  block: boolean
  gcs?: boolean
}

/** PDF built in the browser. Standard fonts keep the diagrams and instructions
 * small and selectable. For other scripts use the browser's own font fallback
 * at print resolution and attach the Unicode source as marked ActualText. */
export async function cuttingPDF(d: Design, mesh: Mesh, options: PdfOptions) {
  const pdf = await PDFDocument.create()
  const { precision, style, paper, block } = options
  const classic = style === 'Classic',
    compact = style === 'Compact'
  const [width, height] = PageSizes[paper],
    margin = 35,
    content = width - 2 * margin,
    bottom = height - 50
  const { visible, tiers, hidden, removed } = cuttingList(d, mesh, block)
  const codes = diagramCodes(tiers)
  const [normal, strong, mono] = await Promise.all(
    [
      classic ? StandardFonts.TimesRoman : StandardFonts.Helvetica,
      classic ? StandardFonts.TimesRomanBold : StandardFonts.HelveticaBold,
      StandardFonts.Courier,
    ].map((name) => pdf.embedFont(name)),
  )
  pdf.setTitle(d.title + ' · Cutting instructions')
  pdf.setCreator('OpenGemStudio')
  if (d.author) pdf.setAuthor(d.author)
  const ink = classic ? rgb(0, 0, 0) : rgb(0.07, 0.14, 0.18),
    dim = classic ? rgb(0.23, 0.23, 0.23) : rgb(0.28, 0.37, 0.41)
  const accent = classic ? ink : rgb(0.01, 0.36, 0.36),
    pale = classic ? rgb(0.94, 0.94, 0.94) : rgb(0.92, 0.96, 0.96)
  const border = classic ? rgb(0.65, 0.65, 0.65) : rgb(0.76, 0.82, 0.83),
    white = rgb(1, 1, 1)
  let page: PDFPage = pdf.addPage([width, height]),
    y = margin
  const line = (x: number, a: number, x2: number, b: number, t = 0.5, color = border) =>
    page.drawLine({
      start: { x, y: height - a },
      end: { x: x2, y: height - b },
      thickness: t,
      color,
    })
  const box = (x: number, y: number, w: number, h: number, color: RGB) =>
    page.drawRectangle({ x, y: height - y - h, width: w, height: h, color })
  const characters = new Set(normal.getCharacterSet())
  const supported = (s: string) => Array.from(s).every((c) => characters.has(c.codePointAt(0)!))
  const clean = (s: string) => s.replace(/[\x00-\x09\x0b-\x1f\x7f]/g, ' ')
  let canvas: HTMLCanvasElement | undefined
  const context = (size: number) => {
    canvas ??= document.createElement('canvas')
    const ctx = canvas.getContext('2d')!
    ctx.font = size * 4 + 'px sans-serif'
    return ctx
  }
  const measure = (text: string, font: PDFFont, size: number) =>
    supported(text) ? font.widthOfTextAtSize(text, size) : context(size).measureText(text).width / 4
  const overlays: Promise<void>[] = []
  function text(
    str: string,
    x: number,
    top: number,
    size = 9,
    font = normal,
    color = ink,
    align: 'left' | 'center' | 'right' = 'left',
  ) {
    if (!str) return
    const s = clean(str).replaceAll('\n', ' ')
    const w = measure(s, font, size)
    x -= align === 'center' ? w / 2 : align === 'right' ? w : 0
    if (supported(s)) {
      page.drawText(s, { x, y: height - top - size, font, size, color })
    } else {
      const ctx = context(size)
      ctx.canvas.width = Math.ceil((w + 2) * 4)
      ctx.canvas.height = Math.ceil(size * 6)
      ctx.font = size * 4 + 'px sans-serif'
      ctx.fillStyle = '#11242d'
      ctx.fillText(s, 4, size * 4.5)
      const here = page,
        uri = ctx.canvas.toDataURL(),
        wImage = ctx.canvas.width / 4,
        hImage = ctx.canvas.height / 4
      overlays.push(
        pdf.embedPng(uri).then((img) => {
          const span = pdf.context.obj({ ActualText: PDFHexString.fromText(s) })
          here.pushOperators(
            PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [
              PDFName.of('Span'),
              span.toString(),
            ]),
          )
          here.drawImage(img, {
            x: x - 1,
            y: height - top - hImage + size * 0.125,
            width: wImage,
            height: hImage,
          })
          here.pushOperators(PDFOperator.of(PDFOperatorNames.EndMarkedContent))
        }),
      )
    }
  }
  function wrap(value: string, max: number, font: PDFFont, size: number) {
    const lines: string[] = []
    for (const para of clean(value).split('\n')) {
      let row = ''
      for (const word of para.trim().split(/\s+/u)) {
        if (row && measure(row + ' ' + word, font, size) > max) {
          lines.push(row)
          row = ''
        }
        if (measure(word, font, size) > max) {
          for (const c of word) {
            if (row && measure(row + c, font, size) > max) {
              lines.push(row)
              row = ''
            }
            row += c
          }
        } else row += (row ? ' ' : '') + word
      }
      lines.push(row)
    }
    return lines
  }
  function banner(first: boolean) {
    const tag =
      'OPENGEMSTUDIO   /   ' +
      style.toUpperCase() +
      '   /   ' +
      d.gear +
      ' INDEX' +
      (options.gcs ? '   /   GCS' : '')
    text(tag, margin, y, 8, strong, accent)
    text(
      mesh.faces.length + ' faces    ' + tiers.length + ' steps',
      width - margin,
      y,
      8,
      normal,
      dim,
      'right',
    )
    y += 16
    line(margin, y, width - margin, y, 1.2, accent)
    y += 6
    const size = first ? 21 : 11
    for (const row of wrap(d.title || 'Untitled design', content, strong, size)) {
      text(row, margin, y, size, strong)
      y += size + 3
    }
    if (first && d.author)
      for (const row of wrap(d.author, content, normal, 10)) {
        text(row, margin, y, 10, normal, dim)
        y += 13
      }
    y += 6
  }
  function next() {
    page = pdf.addPage([width, height])
    y = margin
    banner(false)
  }
  function paragraph(s: string, size = 9, font = normal, color = ink) {
    for (const row of wrap(s, content, font, size)) {
      if (y + size + 4 > bottom) next()
      text(row, margin, y, size, font, color)
      y += size + 3
    }
  }
  function diagram(
    view: View,
    caption: string,
    left: number,
    top: number,
    span: number,
    ring: boolean,
  ) {
    const f = camera(mesh, view)
    const radius = ring
      ? Math.max(
          ...mesh.vertices.map((p) => {
            const [x, y] = project(p, f)
            return Math.hypot(x, y) * 1000
          }),
        )
      : 0
    const k = (span - 8) / (ring ? Math.max(1250, (radius + 150) * 2) : 1030)
    const cx = left + span / 2,
      cy = top + span / 2
    if (ring) {
      const stepCount = [16, 12, 10, 8].find((n) => d.gear % n === 0)
      const step = stepCount ? d.gear / stepCount : Math.ceil(d.gear / 12)
      for (let i = 0; i < d.gear; i++) {
        const [a, b] = localVector(direction(i, d.gear, 90, 'Pavilion'), f)
        const major = i % step === 0 && d.gear - i >= step * 0.6
        const r = (radius + 18) * k,
          s = (radius + (major ? 58 : 35)) * k
        line(cx + a * r, cy - b * r, cx + a * s, cy - b * s, major ? 0.6 : 0.26, major ? ink : dim)
        const l = (radius + 101) * k
        if (major)
          text(
            String(i && options.gcs && view === pavilionView ? d.gear - i : i || d.gear),
            cx + a * l,
            cy - b * l - 3.5,
            compact ? 6.1 : 7.1,
            normal,
            dim,
            'center',
          )
      }
    }
    for (const [p, q] of edges(
      mesh,
      mesh.faces.filter((face) => frontFace(face, f)),
    )) {
      const [a, b] = project(p, f),
        [u, v] = project(q, f)
      line(cx + a * 1000 * k, cy - b * 1000 * k, cx + u * 1000 * k, cy - v * 1000 * k, 0.46, ink)
    }
    const map = ring
      ? codes
      : new Map(tiers.filter((t) => t.angle === 90).map((t) => [t.id, codes.get(t.id)!]))
    for (const l of diagramLabels(mesh.faces, f, map, radius)) {
      const x = cx + (l.x - 500) * k,
        yy = cy + (l.y - 500) * k
      const fs = Math.max(5.5, Math.min(8, k * 52))
      const w = measure(l.text, strong, fs) + 1
      if (l.leader)
        line(x, yy, cx + (l.leader[0] - 500) * k, cy + (l.leader[1] - 500) * k, 0.42, dim)
      box(x - w / 2, yy - fs * 0.55, w, fs * 1.15, white)
      text(l.text, x, yy - fs * 0.39, fs, strong, accent, 'center')
    }
    text(caption.toUpperCase(), cx, top + span + 1, 7.6, strong, dim, 'center')
  }
  banner(true)
  const dims = mesh.size.map((n) => (n * d.scale).toFixed(2)),
    stock = d.rough.map((n) => (n * d.scale).toFixed(2))
  paragraph(
    d.material.name +
      '    /    RI ' +
      d.material.ri.toFixed(4) +
      '    /    SG ' +
      d.material.sg.toFixed(3) +
      '    /    Critical angle ' +
      criticalAngle(d.material.ri).toFixed(2) +
      '°    /    Est. ' +
      carats(mesh, d).toFixed(3) +
      ' ct',
    9,
    strong,
  )
  paragraph(
    'Width × length × height   ' +
      dims.join(' × ') +
      ' mm      /      Stock   ' +
      stock.join(' × ') +
      ' mm',
    8.8,
    normal,
    dim,
  )
  const info = headings(d)
  if (info.length) paragraph(info.join('   ·   '), 8, normal, dim)
  const third = content / 3,
    side = compact ? third * 0.77 : third
  const profile = sheetProfile(mesh.faces)
  if (y + side + 61 > bottom) next()
  y += 5
  const views = classic ? [pavilionView, profile, crownView] : [crownView, profile, pavilionView]
  views.forEach((v, i) =>
    diagram(
      v,
      v === profile
        ? profile.yaw === 180
          ? 'Rear profile'
          : 'Profile'
        : v === crownView
          ? 'Crown'
          : 'Pavilion',
      margin + third * i + (third - side) / 2,
      y,
      side,
      v !== profile,
    ),
  )
  y += side + 20
  const ratios = Object.entries(widthRatios(mesh)),
    ww = content / ratios.length
  box(margin, y, content, 27, pale)
  ratios.forEach(([key, val], i) => {
    const x = margin + ww * (i + 0.5)
    text(key, x, y + 3, 7, strong, dim, 'center')
    text(val.toFixed(3), x, y + 12, 8.6, mono, ink, 'center')
  })
  y += 35
  if (visible.has(ROUGH))
    paragraph('Stock faces remain. Prepare the indicated block before starting.', 9, strong)
  if (hidden.length)
    paragraph('Hidden tiers omitted · ' + hidden.map((t) => t.label).join(', '), 8, normal, dim)
  if (removed.length)
    paragraph('Removed tiers omitted · ' + removed.map((t) => t.label).join(', '), 8, normal, dim)
  const point = compact ? 8.35 : classic ? 9.2 : 9.4
  const leading = point + 2.1,
    pad = compact ? 2.7 : classic ? 4.5 : 5
  const cellWidth = [0.091, 0.105, 0.094, 0.275, 0.114, 0.321].map((n) => n * content)
  const columns = cellWidth.map((w, i) => ({
    x: margin + cellWidth.slice(0, i).reduce((a, b) => a + b, 0),
    width: w,
    font: [2, 3, 4].includes(i) ? mono : i === 0 ? strong : normal,
  }))
  function heading() {
    if (!classic) box(margin, y, content, 18, pale)
    else line(margin, y, width - margin, y, 0.8, ink)
    ;['Tier', 'Side', 'Angle', 'Indices', 'Plane mm', 'Instruction'].forEach((label, i) =>
      text(label, columns[i].x + 4, y + 4, 8.2, strong, accent),
    )
    y += 18
    line(margin, y, width - margin, y, 0.65, accent)
  }
  function newTable() {
    next()
    heading()
  }
  if (y + 47 > bottom) next()
  heading()
  for (const t of tiers) {
    const code = codes.get(t.id)!
    const position = indexList(t, d.gear, options.gcs)
    const desc = [t.note, additional(t, d.gear, options.gcs)].filter(Boolean).join(' · ')
    const data = [
      code === t.label ? code : code + '\n' + t.label,
      t.side,
      t.angle.toFixed(precision) + '°',
      position,
      (t.offset * d.scale).toFixed(4),
      desc,
    ]
    const lines = data.map((s, i) => wrap(s, columns[i].width - 8, columns[i].font, point))
    const count = Math.max(...lines.map((a) => a.length))
    if (y + count * leading + pad * 2 > bottom && count * leading < bottom - 120) newTable()
    let start = 0
    while (start < count) {
      if (y + leading + 2 * pad > bottom) newTable()
      const capacity = Math.max(1, Math.floor((bottom - y - 2 * pad) / leading))
      const end = Math.min(start + capacity, count)
      const rowHeight = leading * (end - start) + 2 * pad
      if (t.id.startsWith('$block-')) box(margin, y, content, rowHeight, rgb(0.965, 0.966, 0.96))
      for (const [i, { x, font }] of columns.entries()) {
        const segment = lines[i].slice(start, end)
        if (i === 0 && start > 0 && !segment.length) segment.push(code)
        segment.forEach((s, j) =>
          text(s, x + 4, y + pad + j * leading, point, font, i === 0 ? accent : ink),
        )
      }
      start = end
      y += rowHeight
      line(margin, y, width - margin, y, 0.45, border)
    }
  }
  const notes = sheetNotes(d)
  if (notes) {
    if (y + 45 > bottom) next()
    y += 12
    paragraph('DESIGN NOTES', 8, strong, accent)
    y += 3
    paragraph(notes, 9)
  }
  if (y + 43 > bottom) next()
  y += 12
  paragraph(windingNote(d.gear, options.gcs), 8, normal, dim)
  paragraph(
    'Plane mm measures perpendicular distance from the block center. Set depth from the actual meets.',
    8,
    normal,
    dim,
  )
  if (options.style === 'Illustrated' && bottom - y >= 105) {
    y += 21
    text('BENCH NOTES', margin, y, 8, strong, accent)
    for (let j = 0; j < 4 && y + 33 < bottom; j++) {
      y += 28
      line(margin, y, width - margin, y, 0.4, border)
    }
  }
  const pages = pdf.getPages()
  pages.forEach((p, i) => {
    page = p
    line(margin, height - 36, width - margin, height - 36, 0.55)
    text('OpenGemStudio', margin, height - 28, 8, strong, accent)
    text(
      'Page ' + (i + 1) + ' / ' + pages.length,
      width - margin,
      height - 28,
      8,
      normal,
      dim,
      'right',
    )
  })
  await Promise.all(overlays)
  return new Uint8Array(await pdf.save())
}
