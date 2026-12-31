import {
  PDFHexString,
  PDFName,
  PDFOperator,
  PDFOperatorNames,
  type PDFDocument,
  type PDFFont,
  type PDFPage,
  type RGB,
} from 'pdf-lib'

/** Draw selectable text with a high-resolution browser fallback for other scripts. */
export function pdfText(
  pdf: PDFDocument,
  getPage: () => PDFPage,
  height: number,
  normal: PDFFont,
  ink: RGB,
) {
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
      getPage().drawText(s, { x, y: height - top - size, font, size, color })
    } else {
      const ctx = context(size)
      ctx.canvas.width = Math.ceil((w + 2) * 4)
      ctx.canvas.height = Math.ceil(size * 6)
      ctx.font = size * 4 + 'px sans-serif'
      ctx.fillStyle = '#11242d'
      ctx.fillText(s, 4, size * 4.5)
      const here = getPage(),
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
  return { text, measure, wrap, overlays }
}
