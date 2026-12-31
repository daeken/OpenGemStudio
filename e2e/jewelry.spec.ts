import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { strFromU8, unzipSync } from 'fflate'
import { PDFDocument } from 'pdf-lib'
import { deserialize, serialize } from '../src/core/project'
import { examples } from '../src/core/designs'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const format = (p: Page, label: string) =>
  p.getByRole('button', { name: new RegExp('^' + label + ' ') })
const select = (p: Page, name: string) => p.getByRole('combobox', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('spinbutton', { name, exact: true })
const ready = (p: Page) =>
  expect(p.locator('.j-stage')).toHaveAttribute('data-render', 'Ready', { timeout: 55000 })
const canvas = (p: Page) => p.getByRole('region', { name: 'Jewelry preview' }).locator('canvas')

async function enter(p: Page, name: string, value: string) {
  const input = field(p, name)
  await input.fill(value)
  await input.press('Tab')
}
async function download(p: Page, name: string) {
  const [file] = await Promise.all([
    p.waitForEvent('download', { timeout: 82000 }),
    button(p, name).click(),
  ])
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }
}
async function inspect(p: Page) {
  await select(p, 'Display mode').selectOption('Metal')
  await expect(p.locator('.j-stage')).toHaveAttribute('data-metal', 'fitted', { timeout: 30000 })
  await ready(p)
  await expect(p.locator('.j-totals')).toContainText('g net')
}
async function signature(page: Page) {
  return canvas(page).evaluate((c: HTMLCanvasElement) => {
    const ctx = c.getContext('2d')!
    const pixels = ctx.getImageData(0, 0, c.width, c.height).data
    let count = 0,
      total = 0
    for (let k = 3; k < pixels.length; k += 4)
      if (pixels[k]) {
        count++
        total += pixels[k - 3] * 2 + pixels[k - 2] * 3 + pixels[k - 1]
      }
    return { count, total }
  })
}
const problems = new WeakMap<Page, string[]>()
test.beforeEach(({ page }) => {
  test.setTimeout(130000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text().slice(0, 300))
  })
  problems.set(page, errors)
})
test.afterEach(({ page }) => expect(problems.get(page)).toEqual([]))

test('carries a cut into jewelry, remembers measurements and returns to the cut', async ({
  page,
}) => {
  await page.goto('./')
  await button(page, 'Jewelry').click()
  await expect(page.getByRole('main', { name: 'Jewelry studio' })).toBeVisible()
  await expect(page).toHaveURL(/#jewelry$/)
  await button(page, 'Cathedral').click()
  await select(page, 'US ring size').selectOption('9')
  await expect(field(page, 'Inside diameter')).toHaveValue('18.95')
  await enter(page, 'Band width', '2.7')
  await button(page, '18k rose gold').click()
  await button(page, 'Setting').click()
  await button(page, 'Half bezel').click()
  await select(page, 'Setting metal').selectOption('Platinum')
  await button(page, 'Stones').click()
  await expect(field(page, 'Stone width')).toHaveValue('8.00')
  await button(page, 'Back to cut studio').click()
  await expect(page).not.toHaveURL(/#jewelry/)
  await button(page, 'Aquamarine').click()
  await select(page, 'Material preset').selectOption('Diamond')
  await button(page, 'Apply').click()
  await button(page, 'Tools').click()
  await page.getByRole('menuitem', { name: 'Size and yield' }).click()
  await enter(page, 'Weight', '4')
  await button(page, 'Apply size').click()
  await button(page, 'Jewelry').click()
  await expect(button(page, 'Cathedral')).toHaveAttribute('aria-pressed', 'true')
  await expect(field(page, 'Band width')).toHaveValue('2.70')
  await expect(button(page, '18k rose gold')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Setting').click()
  await expect(button(page, 'Half bezel')).toHaveAttribute('aria-pressed', 'true')
  await expect(select(page, 'Setting metal')).toHaveValue('Platinum')
  await button(page, 'Stones').click()
  await expect(field(page, 'Stone width')).not.toHaveValue('8.00')
  await expect(page.locator('.j-totals')).toContainText('4 ct')
  await page.goBack()
  await expect(button(page, 'Jewelry')).toBeVisible()
  await page.goForward()
  await expect(button(page, 'Cathedral')).toHaveAttribute('aria-pressed', 'true')
  await ready(page)
  expect((await signature(page)).count).toBeGreaterThan(3000)
})

test('fits compact screens and retains all seven kinds in one project', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./#jewelry')
  const variations = [
    ['Ring', 'Split shank', 'Shoulder split', '4.6'],
    ['Pendant', 'Drop', 'Bail opening', '5.5'],
    ['Earrings', 'Hoop', 'Hoop diameter', '15.5'],
    ['Bracelet', 'Tennis', 'Length', '170'],
    ['Anklet', 'Charms', 'Drop length', '7.5'],
    ['Bangle', 'Cuff', 'Cuff gap', '25'],
    ['Necklace', 'Festoon', 'Swag rows', '3'],
  ]
  for (const [name, style, key, value] of variations) {
    await button(page, name).click()
    await button(page, style).click()
    await enter(page, key, value)
    expect(Number(await field(page, key).inputValue())).toBe(Number(value))
    if (style === 'Hoop') {
      await button(page, 'Curb').click()
      await expect(button(page, 'Curb')).toHaveAttribute('aria-pressed', 'true')
    }
    if (style === 'Tennis') {
      await expect(button(page, 'Curb')).toHaveCount(0)
      await expect(field(page, 'Link length')).toHaveCount(0)
      await enter(page, 'Joint gauge', '0.6')
      await button(page, 'Details').click()
      await expect(page.getByText('Pin diameter', { exact: true })).toBeVisible()
      await button(page, 'Design').click()
    }
    await expect(canvas(page)).toBeVisible()
    await expect(button(page, 'Export jewelry')).toBeEnabled()
  }
  await expect(select(page, 'Saved pieces').locator('option')).toHaveCount(7)
  await button(page, 'Studio lighting').click()
  await select(page, 'Background').selectOption('Slate')
  await button(page, 'Studio lighting').click()
  await ready(page)
  expect((await signature(page)).count).toBeGreaterThan(300)
  await page.reload()
  await expect(button(page, 'Festoon')).toHaveAttribute('aria-pressed', 'true')
  await expect(field(page, 'Swag rows')).toHaveValue('3')
  await button(page, 'Ring').click()
  await expect(field(page, 'Shoulder split')).toHaveValue('4.6')
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
    [1024, 640],
  ]) {
    await page.setViewportSize({ width, height })
    const overflow = await page.evaluate(() => [
      document.documentElement.scrollWidth - innerWidth,
      ...['.j-camera', '.j-rail', '.j-header', '.j-body', '.j-studio'].map((s) => {
        const el = document.querySelector(s)!
        const r = el.getBoundingClientRect()
        return Math.max(el.scrollWidth - el.clientWidth, r.right - innerWidth, -r.x)
      }),
    ])
    expect(Math.max(...overflow)).toBeLessThanOrEqual(1)
    await expect(button(page, 'Split shank')).toBeInViewport()
  }
  await button(page, 'Expand preview').click()
  await expect(button(page, 'Show controls')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Expand preview')).toBeVisible()
})

test('embeds a cut, edits a reflected pair, undoes a change and reopens an .ogs', async ({
  page,
}) => {
  await page.goto('./#jewelry')
  await button(page, 'Three stone').click()
  await button(page, 'Stones').click()
  await select(page, 'Individual stone').selectOption('1')
  await page.getByLabel('Import stone file').setInputFiles({
    name: 'cut.ogs',
    mimeType: 'application/json',
    buffer: Buffer.from(serialize({ ...examples[8], title: 'A pear', author: 'Lucía' })),
  })
  await expect(select(page, 'Stone cut')).toHaveValue('@0')
  await button(page, 'Ruby').click()
  await enter(page, 'Rotation', '23')
  await select(page, 'Local setting').selectOption('Bezel')
  await select(page, 'Individual stone').selectOption('-1')
  await expect(select(page, 'Stone cut')).toHaveValue('@0')
  expect(Number(await field(page, 'Rotation').inputValue())).toBe(-23)
  await expect(select(page, 'Stone material')).toHaveValue('Ruby')
  await expect(select(page, 'Local setting')).toHaveValue('Bezel')
  await button(page, 'Undo jewelry edit').click()
  await expect(select(page, 'Local setting')).toHaveValue('Prong')
  await button(page, 'Redo jewelry edit').click()
  await expect(select(page, 'Local setting')).toHaveValue('Bezel')
  await button(page, 'Piece actions').click()
  await page.getByRole('menuitem', { name: 'Duplicate piece' }).click()
  await button(page, 'Details').click()
  await page.getByLabel('Piece name').fill('Pear shoulders')
  await page.getByLabel('Piece notes').fill('Match the girdles.')
  await page.getByLabel('Collection name').fill('Summer')
  const saved = await download(page, 'Save .ogs')
  const d = deserialize(saved.bytes.toString())
  expect(d.jewelry?.cuts.map((x) => x.author)).toEqual(['Lucía'])
  expect(d.jewelry?.pieces.map((x) => x.name)).toEqual(['Ring', 'Pear shoulders'])
  await page.evaluate(() => localStorage.clear())
  await page.goto('./')
  await page
    .getByLabel('Open project file')
    .setInputFiles({ name: saved.name, mimeType: 'application/json', buffer: saved.bytes })
  await expect(select(page, 'Saved pieces')).toHaveValue('1')
  await button(page, 'Details').click()
  await expect(page.getByLabel('Piece name')).toHaveValue('Pear shoulders')
  await expect(page.getByLabel('Piece notes')).toHaveValue('Match the girdles.')
  await expect(page.getByLabel('Collection name')).toHaveValue('Summer')
  await expect(page.locator('.j-inventory').filter({ hasText: 'A pear' })).toContainText('2 × Ruby')
  await button(page, 'Stones').click()
  await select(page, 'Individual stone').selectOption('-1')
  await button(page, 'Reset override').click()
  await expect(select(page, 'Stone material')).toHaveValue('Diamond')
  await select(page, 'Saved pieces').selectOption('0')
  await select(page, 'Individual stone').selectOption('1')
  await expect(select(page, 'Stone material')).toHaveValue('Ruby')
})

test('selects by ray hit, edits with handles, measures, renders spectra and inspects seats', async ({
  page,
}) => {
  await page.goto('./#jewelry')
  await select(page, 'View angle').selectOption('Top')
  await ready(page)
  const box = (await canvas(page).boundingBox())!
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await button(page, 'Point to point').click()
  await page.mouse.click(x - 10, y)
  await expect(page.locator('.j-reading')).toContainText('second point')
  await page.mouse.click(x + 10, y)
  await expect(page.locator('.j-reading')).toHaveText(/0\.\d+ mm/)
  await button(page, 'Clear measurement').click()
  await expect(page.locator('.j-reading')).toContainText('surface point')
  await button(page, 'Stop measuring').click()
  await page.mouse.click(x, y)
  const handle = (await page.getByRole('slider', { name: 'Resize stone' }).boundingBox())!
  await page.mouse.move(handle.x + 14, handle.y + 14)
  await page.mouse.down()
  await page.mouse.move(handle.x + 45, handle.y + 37, { steps: 7 })
  await page.mouse.up()
  expect(Number(await field(page, 'Stone width').inputValue())).toBeGreaterThan(8)
  await page.getByRole('slider', { name: 'Rotate stone' }).press('ArrowRight')
  await expect(field(page, 'Rotation')).toHaveValue('1')
  await button(page, 'Overall dimensions').click()
  await expect(page.getByRole('img', { name: /Overall .* mm by .* mm/ })).toBeVisible()
  await button(page, 'Reset view').click()
  await ready(page)
  const s = await signature(page)
  await select(page, 'Display mode').selectOption('Spectral')
  await ready(page)
  const v = await signature(page)
  expect(v.count).toBe(s.count)
  expect(v.total).not.toBe(s.total)
  await inspect(page)
  await button(page, 'Details').click()
  await expect(page.locator('.j-body')).toContainText('Seat removal')
  await expect(page.locator('.j-body')).toContainText('Net metal')
})

test('exports the assembled design, measured sheet, shopping list and metal geometry', async ({
  page,
}) => {
  test.setTimeout(210000)
  await page.goto('./#jewelry')
  await button(page, 'Three stone').click()
  await button(page, 'Export jewelry').click()
  async function get(kind: string) {
    await format(page, kind).click()
    const file = await download(page, 'Download ' + kind)
    expect(file.name.endsWith('.' + kind.toLowerCase())).toBe(true)
    return file.bytes
  }
  await select(page, 'Long edge').selectOption('800')
  await select(page, 'Image shape').selectOption('Portrait')
  await page.getByText('Transparent background', { exact: true }).click()
  const png = await get('PNG')
  expect(png.toString('ascii', 1, 4)).toBe('PNG')
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([640, 800])
  const csv = (await get('CSV')).toString('utf8')
  expect(csv.trim().split(/\r?\n/)).toHaveLength(3)
  expect(csv).toContain('"Diamond"')
  expect(csv).toContain('"Aquamarine"')
  const glb = await get('GLB')
  expect(glb.toString('ascii', 0, 4)).toBe('glTF')
  expect(glb.readUInt32LE(8)).toBe(glb.byteLength)
  const stl = await get('STL')
  expect(stl.length).toBe(84 + 50 * stl.readUInt32LE(80))
  const model = unzipSync(await get('3MF'))
  expect(strFromU8(model['3D/3dmodel.model'])).toContain('unit="millimeter"')
  await format(page, 'PDF').click()
  await select(page, 'Paper size').selectOption('Letter')
  const pdf = await PDFDocument.load(await get('PDF'))
  expect(pdf.getPageCount()).toBeGreaterThanOrEqual(2)
  expect(pdf.getPage(0).getSize()).toEqual({ width: 612, height: 792 })
})

test('runs the mounted optics and solid tools without network access', async ({
  page,
  context,
}, info) => {
  await page.goto('./')
  await button(page, 'Help').click()
  const [app] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Download offline app' }).click(),
  ])
  const path = info.outputPath('jewelry.html')
  await app.saveAs(path)
  await context.setOffline(true)
  const requests: string[] = []
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url())
  })
  await page.goto(pathToFileURL(path).href + '#jewelry')
  await button(page, 'Earrings').click()
  await select(page, 'Display mode').selectOption('Spectral')
  await ready(page)
  expect((await signature(page)).count).toBeGreaterThan(1000)
  await inspect(page)
  await button(page, 'Export jewelry').click()
  await format(page, '3MF').click()
  const data = unzipSync((await download(page, 'Download 3MF')).bytes)
  expect(strFromU8(data['3D/3dmodel.model']).match(/<item /g)).toHaveLength(4)
  expect(requests).toEqual([])
})

test('previews a collection, fits a design, then copies the original cut into another project', async ({
  page,
}) => {
  await page.goto('./#jewelry')
  await button(page, 'Collection').click()
  await button(page, 'Try examples').click()
  await expect(page.locator('.j-thumb img')).toHaveCount(7, { timeout: 50000 })
  await page.getByRole('button', { name: /^Add Tidepool Ring / }).click()
  await button(page, 'Stones').click()
  await expect(select(page, 'Stone cut')).toHaveValue('Current cut')
  await button(page, 'Collection').click()
  await select(page, 'Browse collection').selectOption('samples')
  await page.getByText('Fit the main stones to my current cut').click()
  await page.getByRole('button', { name: /^Add Tidepool Ring / }).click()
  await button(page, 'Stones').click()
  await expect(select(page, 'Stone cut')).toHaveValue('@0')
  const { bytes, name } = await download(page, 'Save .ogs')
  const copy = deserialize(bytes.toString())
  expect(copy.jewelry?.pieces.map((p) => p.name)).toEqual(['Ring', 'Tidepool', 'Tidepool 2'])
  expect(copy.jewelry?.cuts[0].title).toBe('Octagon Step')
  await button(page, 'Collection').click()
  await page
    .getByLabel('Copy jewelry from file')
    .setInputFiles({ name, mimeType: 'application/json', buffer: bytes })
  await page.getByRole('button', { name: /^Add Tidepool 2 Ring / }).click()
  await button(page, 'Stones').click()
  await expect(select(page, 'Stone cut')).toHaveValue('@0')
  await expect(select(page, 'Saved pieces').locator('option')).toHaveCount(4)
  await button(page, 'Export jewelry').click()
  await format(page, 'CSV').click()
  await page.getByText('Include every piece').click()
  const list = (await download(page, 'Download CSV')).bytes.toString()
  expect(list).toContain('"Ring"')
  expect(list).toContain('"Tidepool 2"')
  expect(list).toContain('"Octagon Step"')
  await format(page, 'PDF').click()
  const sheet = await download(page, 'Download PDF')
  expect((await PDFDocument.load(sheet.bytes)).getPageCount()).toBe(1)
})

test('edits a mounted example as a new linked project and keeps the original in recents', async ({
  page,
}) => {
  await page.goto('./#jewelry')
  await page.getByRole('region', { name: 'Jewelry preview' }).press('?')
  await expect(page.getByRole('dialog', { name: 'Jewelry guide' })).toBeVisible()
  await page.keyboard.press('Escape')
  await button(page, 'Three stone').click()
  await button(page, 'Stones').click()
  await button(page, 'Accents').click()
  await select(page, 'Stone cut').selectOption('Cushion')
  const size = await field(page, 'Stone width').inputValue()
  await button(page, 'Edit facets in a new project').click()
  await expect(page).toHaveTitle(/Cushion/)
  await button(page, 'Jewelry').click()
  await button(page, 'Stones').click()
  await expect(select(page, 'Stone cut')).toHaveValue('@0')
  await button(page, 'Accents').click()
  await expect(select(page, 'Stone cut')).toHaveValue('Current cut')
  await expect(field(page, 'Stone width')).toHaveValue(size)
  await button(page, 'Collection').click()
  await expect(select(page, 'Browse collection').locator('option')).toHaveCount(3)
})

test.describe('jewelry on touch screens', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  test('inspects both contacts in a crowded bracelet, then clears them by refitting', async ({
    page,
    browserName,
  }) => {
    await page.goto('./#jewelry')
    await button(page, 'Bracelet').tap()
    await enter(page, 'Pairs', '1')
    await enter(page, 'Spacing', '6')
    await inspect(page)
    const contacts = page.locator('.j-joints circle')
    await expect(contacts).toHaveCount(2)
    await button(page, 'Inspect overlaps (2)').tap()
    await expect(contacts.first()).toHaveAttribute('r', '14')
    await button(page, '1 / 2 · Next overlap').tap()
    await expect(contacts.last()).toHaveAttribute('r', '14')
    await button(page, '2 / 2 · Fit piece').tap()
    await enter(page, 'Spacing', '0')
    await expect(contacts).toHaveCount(0)
    await inspect(page)
    await expect(contacts).toHaveCount(0)
    if (browserName === 'chromium') {
      // Dispatch two simultaneous touches using Chromium's multi-touch driver.
      const driver = await page.context().newCDPSession(page)
      const box = (await canvas(page).boundingBox())!
      const points = (spread: number) =>
        [-1, 1].map((dir, id) => ({
          id,
          x: box.x + box.width / 2 + dir * spread,
          y: box.y + box.height / 2,
        }))
      await driver.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(48) })
      await driver.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(72) })
      await driver.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await expect(page.locator('.j-mag')).toHaveText('150%')
    }
    await button(page, 'Overall dimensions').tap()
    await expect(page.getByRole('img', { name: /Overall .* mm by .* mm/ })).toBeVisible()
  })
})

test('uses visible labels and lets keyboard users scroll the guide on a small screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 568 })
  await page.goto('./#jewelry')
  await expect(page.getByRole('heading', { name: 'Ring style', level: 2 })).toBeVisible()
  await expect(button(page, 'Save .ogs')).toBeVisible()
  await page.getByRole('region', { name: 'Jewelry preview' }).press('?')
  const instructions = page.getByRole('region', { name: 'Jewelry instructions' })
  await instructions.focus()
  const scroller = page.locator('.j-guide .dialog-content')
  await page.keyboard.press('PageDown')
  await expect.poll(() => scroller.evaluate((e) => e.scrollTop)).toBeGreaterThan(0)
  await page.keyboard.press('Escape')
  await expect(instructions).not.toBeVisible()
})
