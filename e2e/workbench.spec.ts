import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { octahedron, lineArt } from '../tests/illustrations'
import { initSync as initEditor } from '../src/optics/bindings/psdd.js'
import { PDFDocument } from 'pdf-lib'
import { deserialize } from '../src/core/project'
import { rotate } from '../src/core/transform'
import { examples } from '../src/core/designs'
import { exchangeFile } from '../src/exchange/write'
import { lightPng } from '../src/exchange/lighting'
import { packPanorama } from '../src/core/panorama'
import { crc32 } from '../src/exchange/crc'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const dialog = (p: Page) => p.getByRole('dialog')
const field = (p: Page, name: string) => p.getByRole('spinbutton', { name, exact: true })
async function input(p: Page, name: string, value: string) {
  const target = field(p, name)
  await target.fill(value)
  await target.press('Tab')
}
async function menu(p: Page, group: string, name: string) {
  await button(p, group).click()
  await p.getByRole('menuitem', { name, exact: true }).click()
}
async function file(p: Page, name: string) {
  // The event is emitted after rendering. Slow software WebAssembly and
  // GIF encoders can exceed the normal interaction timeout.
  const [f] = await Promise.all([
    p.waitForEvent('download', { timeout: 45000 }),
    button(p, name).click(),
  ])
  return {
    name: f.suggestedFilename(),
    buffer: await readFile(await f.path()),
    mimeType: 'application/octet-stream',
  }
}
const open = (p: Page) => p.getByLabel('Open project file', { exact: true })

const errors = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  const problems: string[] = []
  errors.set(page, problems)
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') problems.push(e.text())
  })
  await page.goto('./')
  await expect(page.locator('.orbit canvas.ready')).toBeVisible()
})
test.afterEach(async ({ page }) => expect(errors.get(page)).toEqual([]))

test('exports, reloads and edits all four exchange formats', async ({ page }) => {
  test.setTimeout(90000)
  const files = []
  for (const ext of ['gcs', 'gem', 'asc', 'psdd']) {
    await menu(page, 'File', 'Export design…')
    await dialog(page)
      .getByRole('button', { name: new RegExp('^\\.' + ext, 'i') })
      .click()
    const payload = await file(page, 'Download ' + ext.toUpperCase())
    expect(payload.name.endsWith('.' + ext)).toBe(true)
    expect(payload.buffer.length).toBeGreaterThan(300)
    files.push(payload)
  }
  for (const payload of files) {
    await open(page).setInputFiles(payload)
    await expect(page.locator('.toast')).toContainText(/Imported/)
    await menu(page, 'File', 'Design details')
    await expect(dialog(page).locator('.import-report h3')).toHaveText(payload.name)
    await button(page, 'Cancel').click()
    await expect(page.locator('.status')).toContainText('73 facets')
    await button(page, 'Edit C2').click()
    await expect(field(page, 'Angle')).toHaveValue('34.50')
    await input(page, 'Angle', '35')
    await button(page, 'Apply changes').click()
  }
  await open(page).setInputFiles({
    name: 'broken.gem',
    buffer: Buffer.from('unreadable'),
    mimeType: 'application/octet-stream',
  })
  await expect(page.locator('.toast')).not.toContainText('Reading')
  await expect(field(page, 'Angle')).toHaveValue('35.00')
})

test('indexes a mixed folder and opens a searched result', async ({ page }) => {
  initEditor({ module: await readFile('src/optics/bindings/psdd_bg.wasm') })
  const items = (
    [
      ['gcs', 8],
      ['gem', 2],
      ['asc', 6],
      ['psdd', 4],
    ] as const
  ).map(([kind, i]) => ({
    name: 'cut' + i + '.' + kind,
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(exchangeFile({ ...examples[i], author: 'Designer ' + i }, kind).bytes),
  }))
  await menu(page, 'File', 'Browse folder…')
  await page.getByLabel('Choose design files').setInputFiles(items)
  await expect(dialog(page).locator('.folder-stone svg path[d^=M]')).toHaveCount(4)
  await page.getByLabel('Search designs', { exact: true }).fill('pear designer 8')
  const cards = dialog(page).locator('.folder-stone')
  await expect(cards).toHaveCount(1)
  await cards.first().click()
  await expect(page.locator('.status')).toContainText('61 facets')
  await menu(page, 'File', 'Browse folder…')
  await expect(page.getByLabel('Search designs', { exact: true })).toHaveValue('pear designer 8')
  await button(page, 'Clear collection').click()
  await expect(cards).toHaveCount(0)
})

// Build a small, single-entry ZIP with a synthetic DataVue II store. No
// published cut, original catalog record or private collection is needed.
function collection() {
  const asc = Buffer.from(exchangeFile(examples[8], 'asc').bytes)
  const name = 'PC01003.ASC',
    path = 'library/GASC0101.STO'
  const pos = asc.length + 12
  const store = Buffer.alloc(pos + 12 + 18 + name.length)
  store.writeUInt32LE(0x01234567)
  store.writeUInt16LE(1001, 4)
  store.writeUInt32LE(pos, 6)
  store.writeUInt16LE(1, 10)
  store.copy(store, pos, 0, 12)
  asc.copy(store, 12)
  store.writeUInt32LE(12, pos + 12)
  store.writeUInt32LE(asc.length, pos + 16)
  store.writeUInt16LE(name.length, pos + 28)
  store.write(name, pos + 30)
  const local = Buffer.alloc(30 + path.length),
    toc = Buffer.alloc(46 + path.length),
    end = Buffer.alloc(22)
  local.writeUInt32LE(0x04034b50)
  local.writeUInt16LE(20, 4)
  local.writeUInt32LE(crc32(store), 14)
  local.writeUInt32LE(store.length, 18)
  local.writeUInt32LE(store.length, 22)
  local.writeUInt16LE(path.length, 26)
  local.write(path, 30)
  toc.writeUInt32LE(0x02014b50)
  toc.writeUInt16LE(20, 4)
  local.copy(toc, 6, 4, 30)
  toc.write(path, 46)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(toc.length, 12)
  end.writeUInt32LE(store.length + local.length, 16)
  return {
    name: 'library.zip',
    mimeType: 'application/zip',
    buffer: Buffer.concat([local, store, toc, end]),
  }
}
test('identifies a damaged archive and imports a valid DataVue store inside a ZIP', async ({
  page,
}) => {
  const bad = collection()
  bad.buffer[70] ^= 1
  await open(page).setInputFiles(bad)
  await expect(dialog(page).locator('.folder-stone')).toHaveAttribute('title', /Damaged ZIP/)
  await page.getByLabel('Choose design files').setInputFiles(collection())
  const card = dialog(page).locator('.folder-stone')
  await expect(card).toContainText('01.003')
  await expect(card).toContainText('61 facets')
  await card.click()
  await expect(page.locator('.status')).toContainText('61 facets')
})

test('imports material and lighting libraries and writes RGB PNG and XML', async ({ page }) => {
  await menu(page, 'Tools', 'Material and lighting')
  await dialog(page).getByRole('button', { name: 'Library', exact: true }).click()
  const xml =
    '<GemCutStudio_materials><material name="Garnet &amp; jade" ri="1.693" color="#DD7744" dispersion="0.027" density="2.5" clarity="90"/></GemCutStudio_materials>'
  const picker = page.getByLabel('Import materials XML')
  await picker.setInputFiles({
    name: 'materials.xml',
    mimeType: 'application/xml',
    buffer: Buffer.from(xml),
  })
  await expect(page.getByLabel('Imported material', { exact: true })).toContainText('Garnet & jade')
  const exportedXML = (await file(page, 'Download materials XML')).buffer.toString()
  expect(
    await page.evaluate(
      (raw) =>
        new DOMParser()
          .parseFromString(raw, 'application/xml')
          .querySelector('material')
          ?.getAttribute('name'),
      exportedXML,
    ),
  ).toBe('Garnet & jade')
  await button(page, 'Add library to my presets').click()
  await button(page, 'Add library to my presets').click()
  await expect(page.locator('.material-xml')).toContainText(/already available/)
  await button(page, 'Lighting').click()
  const light = new Uint8ClampedArray(256 * 256 * 4)
  for (let i = 0; i < light.length; i += 4) light.set([i % 256, 128, 90, 255], i)
  const png = await lightPng(packPanorama(light, 'Silver'))
  await page.getByLabel('Load GCS light PNG').setInputFiles({
    name: 'Silver.png',
    mimeType: 'image/png',
    buffer: Buffer.from(await png.arrayBuffer()),
  })
  await expect(dialog(page)).toContainText('Silver · 256')
  const exported = await file(page, 'RGB PNG')
  expect(exported.buffer[25]).toBe(2)
  expect(exported.buffer.readUInt32BE(16)).toBe(256)
  await button(page, 'Apply').click()
  await menu(page, 'File', 'Export design…')
  const archive = await file(page, 'Download design and light ZIP')
  expect(archive.buffer.toString('latin1')).toContain('LightingModels/Silver.png')
  await open(page).setInputFiles(archive)
  const entry = dialog(page).locator('.folder-stone')
  await expect(entry).toHaveCount(1)
  await expect(entry).toContainText('73 facets')
  await entry.click()
  await expect(dialog(page)).not.toBeVisible()
  const saved = deserialize((await file(page, 'Save project')).buffer.toString())
  expect(saved.render.panorama?.name).toEqual('Silver')
  expect(saved.render.panorama?.rgb).toEqual(packPanorama(light, 'Silver').rgb)
  expect(saved.exchange?.warnings?.join(' ') || '').not.toContain('Custom light')
})

test('renders a biaxial crystal, compares a reference and persists the settings', async ({
  page,
}) => {
  test.setTimeout(95000)
  await button(page, 'Open Pleochroma optics').click()
  const material = page.getByLabel('Spectral material', { exact: true })
  await material.selectOption('Tanzanite')
  await button(page, 'Normal to table').click()
  await expect(button(page, 'Pin image to compare')).toBeEnabled({ timeout: 30000 })
  await button(page, 'Pin image to compare').click()
  await button(page, 'In table plane').click()
  await input(page, 'Axis roll', '35')
  await expect(dialog(page).getByLabel('Compare reference')).toBeVisible()
  await expect(button(page, 'Download spectral PNG')).toBeEnabled({ timeout: 30000 })
  await expect(dialog(page).locator('.spec-metrics i')).toHaveCount(6)
  const png = await file(page, 'Download spectral PNG')
  expect(png.buffer.readUInt32BE(16)).toEqual(160)
  const comparison = await file(page, 'Download comparison PNG')
  expect(comparison.buffer.readUInt32BE(16)).toEqual(160)
  expect(comparison.buffer.equals(png.buffer)).toBe(false)
  const csv = await file(page, 'Download optical metrics CSV')
  expect(csv.buffer.toString()).toContain('"Pinned","Tanzanite"')
  expect(csv.buffer.toString()).toContain('"Live","Tanzanite"')
  expect(csv.buffer.toString()).toContain('brilliance_pct')
  await page.getByLabel('Spectral output size').selectOption('256 px')
  await input(page, 'Spectral samples', '1')
  await dialog(page).getByRole('button', { name: 'Render', exact: true }).click()
  await expect(dialog(page).locator('.spec-surface canvas')).toHaveAttribute('width', '256', {
    timeout: 30000,
  })
  await expect(button(page, 'Download spectral PNG')).toBeEnabled({ timeout: 30000 })
  await button(page, 'Save settings').click()
  const project = deserialize((await file(page, 'Save project')).buffer.toString())
  expect(project.spectrum?.preset).toBe('Tanzanite')
  expect(project.spectrum?.orientation).toEqual([90, 90, 35])
  await page.reload()
  await menu(page, 'Tools', 'Pleochroma optics')
  await expect(material).toHaveValue('Tanzanite')
  await expect(field(page, 'Axis roll')).toHaveValue('35')
  await button(page, 'Close').click()
})

test('links, rotates and resizes the split viewport', async ({ page }) => {
  await menu(page, 'View', 'Split design and render')
  const render = page.getByRole('region', { name: 'Live render' })
  await expect(render.locator('canvas.ready')).toBeVisible()
  const layout = page.getByRole('separator', { name: 'Resize design and render' })
  await layout.press('ArrowRight')
  await expect(layout).toHaveAttribute('aria-valuenow', '52')
  await menu(page, 'Render orientation', 'Profile')
  await expect(page.getByRole('button', { name: 'Orientation', exact: true })).not.toContainText(
    'Profile',
  )
  await button(page, 'Link cameras').click()
  await menu(page, 'Render orientation', 'Crown')
  await expect(page.getByRole('button', { name: 'Orientation', exact: true })).toContainText(
    'Crown',
  )
  await button(page, 'Unlink cameras').click()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(layout).toHaveAttribute('aria-orientation', 'horizontal')
  await expect(render).toBeVisible()
  await button(page, 'Show render only').click()
  await expect(layout).toHaveCount(0)
  await expect(page.locator('.orbit .stone')).toHaveAttribute('data-style', 'Render')
})

test('selects independent table curves and scrubs a finished tilt loop', async ({ page }) => {
  await menu(page, 'Tools', 'Tilt performance')
  await page.getByLabel(/Overlay table-only/).check()
  await button(page, 'Table Return').click()
  await expect(button(page, 'Table Return')).toHaveAttribute('aria-pressed', 'false')
  await expect(dialog(page).locator('.metrics button').first()).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await input(page, 'Range', '3')
  await button(page, 'Tilt GIF').click()
  await expect(page.getByLabel(/One frame per degree/)).toBeChecked()
  await input(page, 'GIF resolution', '128')
  await button(page, 'Render sweep').click()
  await expect(button(page, 'Pause animation')).toBeVisible({ timeout: 15000 })
  await button(page, 'Pause animation').click()
  await input(page, 'Jump to frame', '2')
  await expect(dialog(page).locator('.tilt-playback b')).toHaveText('-2°')
  const png = await file(page, 'Save frame PNG')
  expect(png.buffer.readUInt32BE(16)).toBe(128)
  const gif = await file(page, 'Download GIF')
  expect(gif.buffer.readUInt16LE(6)).toBe(128)
  expect(gif.buffer.at(-1)).toBe(59)
  await button(page, 'Edit settings').click()
  await expect(button(page, 'Render sweep')).toBeVisible()
})

test('edits cutting notes in place and creates a multipage vector sheet', async ({ page }) => {
  await button(page, 'Edit instruction for P2').click()
  const input = page.getByLabel('Instruction for P2', { exact: true })
  await input.fill('Use a fresh lap')
  await input.press('Enter')
  await button(page, 'Cutting instructions').click()
  await expect(dialog(page)).toContainText('Use a fresh lap')
  await dialog(page).getByRole('button', { name: 'Edit instruction for C2' }).click()
  const note = dialog(page).getByLabel('Instruction for C2', { exact: true })
  await note.fill('角度 • final polish ✦\n' + 'Check alignment.\n'.repeat(91))
  await note.press('Enter')
  await page.getByLabel('Sheet layout', { exact: true }).selectOption('Classic')
  await page.getByLabel('Starting block cuts').check()
  await page.getByLabel('PDF page size').selectOption('Letter')
  const payload = await file(page, 'Download PDF')
  const sheet = await PDFDocument.load(payload.buffer)
  expect(sheet.getPage(0).getSize()).toEqual({ width: 612, height: 792 })
  expect(sheet.getPageCount()).toBeGreaterThan(1)
})

async function memoryLink(page: Page, name: string) {
  // A RAM-only file handle lets every browser exercise permission and conflict UI.
  await page.addInitScript((name) => {
    let source = ''
    const handle = {
      name,
      async getFile() {
        return new File([source], this.name)
      },
      async createWritable() {
        let draft = ''
        return {
          async write(text: string) {
            draft = text
          },
          async close() {
            source = draft
          },
          async abort() {},
        }
      },
    }
    Object.defineProperties(window, {
      showSaveFilePicker: { value: async () => handle, configurable: true },
      showOpenFilePicker: { value: async () => [handle], configurable: true },
      studioTestFile: {
        value: (incoming?: string) => {
          if (incoming !== undefined) source = incoming
          return source
        },
      },
    })
  }, name)
  await page.reload()
  return (v?: string) =>
    page.evaluate(
      (s) => (window as unknown as { studioTestFile: (t?: string) => string }).studioTestFile(s),
      v,
    )
}
test('saves a linked project and refuses to overwrite conflicting disk changes', async ({
  page,
}) => {
  const mock = await memoryLink(page, 'Linked.ogs')
  await menu(page, 'File', 'Save as…')
  await expect(page.locator('.save-state')).toHaveText('Saved to file')
  const initial = await mock()
  await input(page, 'Angle', '41.75')
  await button(page, 'Apply changes').click()
  await expect(page.locator('.save-state')).toHaveText('Save to file')
  await button(page, 'Save project').click()
  await expect(page.locator('.save-state')).toHaveText('Saved to file')
  expect(deserialize(await mock()).tiers[2].angle).toBe(41.75)
  await mock(initial)
  await button(page, 'Save project').click()
  await expect(page.locator('.toast')).toContainText('disk file changed')
  expect(await mock()).toBe(initial)
  await menu(page, 'File', 'Link local file…')
  await expect(field(page, 'Angle')).toHaveValue('41.50')
})

test('changes pavilion index numbering across the editor and sheet', async ({ page }) => {
  const payload = Buffer.from(exchangeFile(rotate(examples[8], 8), 'gcs').bytes)
  await open(page).setInputFiles({
    name: 'Arrow.gcs',
    buffer: payload,
    mimeType: 'application/xml',
  })
  const indices = (tier: string) => button(page, 'Edit ' + tier).locator('.index-values')
  await expect(indices('G1')).toHaveText('02 08 14 20 26 32 80 86 92')
  await button(page, 'Preferences').click()
  await page.getByRole('switch', { name: 'GCS index numbering' }).click()
  await button(page, 'Apply').click()
  await expect(indices('G1')).toHaveText('04 10 16 64 70 76 82 88 94')
  await expect(indices('C1')).toHaveText('02 08 14 20 26 32 80 86 92')
  await button(page, 'Edit G1').click()
  await expect(page.getByLabel('Custom indices', { exact: true })).toHaveValue(
    '4 10 16 64 70 76 82 88 94',
  )
  await button(page, 'Cutting instructions').click()
  await expect(dialog(page)).toContainText('counterclockwise')
  const csv = await file(page, 'CSV')
  expect(csv.buffer.toString()).toContain('04 10 16 64 70 76 82 88 94')
})

test('requires review before replacing a GCS file and checks for intervening edits', async ({
  page,
}) => {
  const mock = await memoryLink(page, 'Reference.gcs')
  const source = new TextDecoder().decode(exchangeFile(examples[0], 'gcs').bytes)
  await mock(source)
  await menu(page, 'File', 'Link local file…')
  await expect(page.locator('.save-state')).toHaveText('Saved to file')
  await input(page, 'Angle', '41.75')
  await button(page, 'Apply changes').click()
  await button(page, 'Save project').click()
  await expect(dialog(page)).toContainText('Reference.gcs')
  await expect(dialog(page)).toContainText('original XML')
  await button(page, 'Cancel').click()
  expect(await mock()).toBe(source)
  await button(page, 'Save project').click()
  await button(page, 'Replace file').click()
  await expect(dialog(page)).not.toBeVisible()
  expect(await mock()).toContain('angle="138.25"')
  await mock(source)
  await button(page, 'Save project').click()
  await button(page, 'Replace file').click()
  await expect(dialog(page)).toContainText('disk file changed')
  expect(await mock()).toBe(source)
  await button(page, 'Cancel').click()
  await menu(page, 'File', 'Export design…')
  await expect(button(page, 'Save GCS as…')).toBeEnabled()
})

test('edits recommended ranges and credits and reopens the GCS headings', async ({ page }) => {
  await menu(page, 'File', 'Design details')
  const text = (name: string) => dialog(page).getByLabel(name, { exact: true })
  await text('Outline').fill('Rose')
  await text('Design date').fill('December 2026')
  await dialog(page).getByText('Suggested RI and size', { exact: true }).click()
  await text('Maximum RI').fill('1.5')
  await text('Minimum RI').fill('1.7')
  await expect(dialog(page).getByRole('alert')).toContainText('exceeds')
  await expect(button(page, 'Apply')).toBeDisabled()
  await text('Maximum RI').fill('1.9')
  await text('Minimum size (mm)').fill('8')
  await dialog(page).getByText('Headings and credits', { exact: true }).click()
  await text('Heading 1').fill('Revision B')
  await text('Publication or source').fill('Cutting club')
  await button(page, 'Apply').click()
  await button(page, 'Cutting instructions').click()
  await expect(dialog(page).locator('.sheet-title')).toContainText(
    'Suggested RI 1.7–1.9 · Suggested size from 8 mm',
  )
  await expect(dialog(page).locator('.sheet-notes')).toContainText('Cutting club')
  await page.keyboard.press('Escape')
  await menu(page, 'File', 'Export design…')
  await dialog(page)
    .getByRole('button', { name: /^\.gcs/i })
    .click()
  const payload = await file(page, 'Download GCS')
  await open(page).setInputFiles(payload)
  await expect(page.locator('.toast')).toContainText(/Imported/)
  await menu(page, 'File', 'Design details')
  await expect(text('Outline')).toHaveValue('Rose')
  await dialog(page).getByText('Headings and credits', { exact: true }).click()
  await expect(text('Heading 1')).toHaveValue('Revision B')
  await expect(text('Design notes')).toHaveValue(/Cutting club/)
})

test('renders the saved axes in the workspace, split view and image exports', async ({ page }) => {
  test.setTimeout(125000)
  await button(page, 'Open Pleochroma optics').click()
  await page.getByLabel('Spectral material', { exact: true }).selectOption('Tanzanite')
  await button(page, 'In table plane').click()
  await input(page, 'Axis roll', '37')
  await expect(button(page, 'Download spectral PNG')).toBeEnabled({ timeout: 30000 })
  const reference = await file(page, 'Download spectral PNG')
  await page.getByLabel('Preview in workspace').check()
  await button(page, 'Save settings').click()
  const marker = page.locator('.preview-state.ready')
  await expect(marker).toHaveText('Tanzanite', { timeout: 35000 })
  await menu(page, 'View', 'Split design and render')
  await expect(page.locator('.rendered-stage .preview-state.ready')).toHaveText('Tanzanite', {
    timeout: 35000,
  })
  await button(page, 'Pleochroma preview').click()
  await expect(page.locator('.preview-state')).toHaveCount(0)
  await menu(page, 'View', 'Pleochroma preview')
  await button(page, 'Save render').click()
  await expect(page.getByLabel('Renderer', { exact: true })).toHaveValue('Pleochroma')
  await page.getByLabel('Image orientation', { exact: true }).selectOption('Crown')
  await input(page, 'PNG resolution', '160')
  await input(page, 'Samples per pixel', '8')
  await page.getByText('Transparent background', { exact: true }).click()
  const image = await file(page, 'Download PNG')
  // Both routes use the same camera, seed and sample count. Compare decoded
  // pixels because metadata and PNG compression can differ within one engine.
  const same = await page.evaluate(
    async (sources) => {
      const decoded = await Promise.all(
        sources.map(async (s) => {
          const el = new Image()
          el.src = 'data:image/png;base64,' + s
          await el.decode()
          const c = document.createElement('canvas')
          c.width = el.width
          c.height = el.height
          const ctx = c.getContext('2d')!
          ctx.drawImage(el, 0, 0)
          return ctx.getImageData(0, 0, c.width, c.height).data
        }),
      )
      return (
        decoded[0].length === decoded[1].length && decoded[0].every((x, i) => x === decoded[1][i])
      )
    },
    [reference.buffer.toString('base64'), image.buffer.toString('base64')],
  )
  expect(same).toBe(true)
  await menu(page, 'Export', 'Animation · GIF')
  await input(page, 'Samples per pixel', '1')
  await input(page, 'GIF resolution', '96')
  await input(page, 'Frames', '4')
  const gif = await file(page, 'Download GIF')
  expect(gif.buffer.subarray(0, 6).toString()).toMatch(/^GIF8[79]a$/)
  expect(gif.buffer.readUInt16LE(6)).toEqual(96)
  expect(gif.buffer.at(-1)).toBe(59)
})

test('keeps archived reference drawings separate from editable schedules', async ({ page }) => {
  const payload = (name: string, b: Uint8Array) => ({
    name,
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(b),
  })
  const thumb = payload('PC01003.THB', octahedron({ extended: true }))
  await open(page).setInputFiles(thumb)
  const browse = dialog(page).locator('.folder-stone')
  await expect(browse).toHaveCount(1)
  await browse.click()
  await expect(page.getByLabel('DataVue 3D thumbnail')).toBeVisible()
  await expect(button(page, 'Open cut')).toHaveCount(0)
  await expect(dialog(page)).toContainText('No matching cutting instructions')
  const mark = dialog(page).locator('svg.archive-drawing path').first()
  const path = await mark.getAttribute('d')
  await button(page, 'Side').click()
  await expect(mark).not.toHaveAttribute('d', path!)
  await button(page, 'Bottom').click()
  await expect(button(page, 'Bottom')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Back to collection').click()
  await button(page, 'Close').click()
  await open(page).setInputFiles(payload('GX01001.WMF', lineArt(true, true)))
  await browse.click()
  const drawing = page.getByLabel('DataVue line drawing')
  await expect(drawing.locator('text')).toHaveText('<B>')
  await expect(drawing.locator('text')).toHaveAttribute('font-weight', '700')
  await expect(drawing.locator('path')).toHaveCount(3)
  await expect(drawing.locator('path').first()).toHaveAttribute('fill', '#4591cc')
  await expect(drawing.locator('path').last()).toHaveAttribute('fill-rule', 'nonzero')
  await button(page, 'Outlines').click()
  await expect(drawing.locator('path')).toHaveCount(1)
  await expect(drawing.locator('path')).toHaveAttribute('fill', 'none')
  const initial = await drawing.boundingBox()
  expect(initial!.width).toBeGreaterThan(200)
  expect(initial!.height).toBeGreaterThan(200)
  for (const level of [2, 4]) {
    await button(page, level + '×').click()
    const viewport = dialog(page).locator('.archive-canvas')
    await expect
      .poll(async () => Math.round((await drawing.boundingBox())!.width / initial!.width))
      .toBe(level)
    // All drawing edges must be reachable, even when the zoom exceeds the viewport.
    const errors = await viewport.evaluate((el) => {
      const origin = el.getBoundingClientRect()
      const sheet = el.firstElementChild!
      el.scrollTo(0, 0)
      const start = sheet.getBoundingClientRect()
      el.scrollTo(el.scrollWidth, el.scrollHeight)
      const end = sheet.getBoundingClientRect()
      return [
        start.left - origin.left - el.clientLeft,
        start.top - origin.top - el.clientTop,
        end.right - origin.left - el.clientLeft - el.clientWidth,
        end.bottom - origin.top - el.clientTop - el.clientHeight,
      ]
    })
    expect(
      errors.every((n) => Math.abs(n) < 1.6),
      errors.join(', '),
    ).toBe(true)
  }
  await button(page, 'Fit drawing').click()
  await button(page, 'Stored colors').click()
  await expect(drawing.locator('path').first()).toHaveAttribute('stroke', 'none')
  await expect(button(page, 'Open cut')).toHaveCount(0)
  await button(page, 'Back to collection').click()
  await page
    .getByLabel('Choose design files')
    .setInputFiles([thumb, payload('PC01003.ASC', exchangeFile(examples[8], 'asc').bytes)])
  await button(page, 'Drawings').click()
  await expect(browse).toContainText('View source drawing')
  await button(page, 'Designs').click()
  await button(page, 'View drawing PC01003.THB').click()
  await expect(dialog(page)).toContainText('PC01003.ASC')
  await button(page, 'Open cut').click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.locator('.status')).toContainText('61 facets')
})

test('turns saved solids back into editable facets without accepting open shells', async ({
  page,
}) => {
  test.setTimeout(90000)
  const files = []
  for (const format of ['OBJ', 'STL', 'DXF']) {
    await menu(page, 'Export', '3D model')
    await page.getByLabel('Mesh format').selectOption(format)
    const input = await file(page, 'Download ' + format)
    files.push(input)
    await open(page).setInputFiles(input)
    await expect(page.locator('.toast')).toContainText('Recovered editable facets')
    await expect(page.locator('.status')).toContainText('73 facets')
    const notice = page.locator('.project-title')
    await expect(notice).toHaveAccessibleDescription(/Review \d+ import note/)
    await expect(notice.locator('.import-mark')).toBeVisible()
    await notice.click()
    const info = dialog(page).locator('.import-report')
    await expect(info).toContainText('Reconstructed from ' + format)
    await expect(info).toContainText('cutting order')
    await expect(info).not.toContainText('8 mm.')
    await button(page, 'Cancel').click()
  }
  await button(page, 'Edit C2').click()
  await input(page, 'Angle', '35')
  await button(page, 'Apply changes').click()
  const broken = files[0].buffer.toString().replace(/^f .+$/m, '')
  await open(page).setInputFiles({ ...files[0], buffer: Buffer.from(broken) })
  await expect(page.locator('.toast')).toContainText(/mesh is open/)
  await expect(field(page, 'Angle')).toHaveValue('35.00')
  await menu(page, 'File', 'Browse folder…')
  await page.getByLabel('Choose design files').setInputFiles(files)
  await expect(dialog(page).locator('.folder-stone svg path[d^=M]')).toHaveCount(3)
})

test('fine tunes each tangent ratio with an optional spectral preview', async ({ page }) => {
  test.setTimeout(90000)
  await menu(page, 'Edit', 'Tangent ratio')
  await button(page, 'Fine pavilion ratio').click()
  const p = page.getByRole('slider', { name: 'Pavilion ratio slider' })
  await expect(p).toHaveAttribute('min', '99.5')
  await expect(p).toHaveAttribute('max', '100.5')
  await p.press('ArrowRight')
  await expect(field(page, 'Pavilion ratio')).toHaveValue('100.001')
  await expect(p).toHaveAttribute('max', '100.501')
  await button(page, 'Fine crown ratio').click()
  await input(page, 'Crown ratio', '90')
  await expect(field(page, 'Crown ratio')).toHaveValue('90.000')
  await button(page, 'Pleochroma transform preview').click()
  await expect(button(page, 'Pleochroma transform preview')).toContainText('Aquamarine', {
    timeout: 45000,
  })
  await button(page, 'Cancel').click()
  await expect(page.locator('.status')).toContainText('73 facets')
})

test('compares a grid of cuts in Pleochroma with the saved axes and exports face-up readings', async ({
  page,
}) => {
  test.setTimeout(165000)
  await button(page, 'Open Pleochroma optics').click()
  await page.getByLabel('Spectral material', { exact: true }).selectOption('Tanzanite')
  await button(page, 'In table plane').click()
  await input(page, 'Axis roll', '35')
  const readings = dialog(page).locator('.spec-metrics span')
  await expect(readings.first()).toContainText('%', { timeout: 30000 })
  const reference = await readings.allTextContents()
  await button(page, 'Save settings').click()
  await menu(page, 'Tools', 'Manual optimizer')
  await button(page, 'Pleochroma optimizer').click()
  const labels = page.getByLabel('Grid labels')
  await labels.selectOption('Brilliance')
  await page.getByLabel('Grid divisions').selectOption('3 × 3')
  const grid = dialog(page).locator('.opt-cells')
  await expect(grid.locator('.opt-number')).toHaveCount(9, { timeout: 45000 })
  await expect(button(page, 'Download grid CSV')).toBeEnabled()
  expect(await readings.allTextContents()).toEqual(reference)
  await expect(grid.locator('button[aria-pressed=true]')).toHaveText(reference[0])
  const csv = await file(page, 'Download grid CSV')
  const rows = csv.buffer.toString().trim().split(/\r?\n/)
  expect(rows).toHaveLength(10)
  expect(rows[0]).toContain('doubling_arcmin')
  expect(rows[5]).toContain('100,100,"Tanzanite"')
  expect(rows[5]).toContain(',90,90,35,')
  expect(rows[5]).toContain('"Measured"')
  expect(Number(rows[5].split(',')[12]).toFixed(1) + '%').toBe(reference[0])
  await expect(grid.locator('canvas.ready')).toHaveCount(9, { timeout: 96000 })
  await expect(dialog(page).locator('.opt-overlay [role=status]')).toHaveText('Ready')
  expect(await readings.allTextContents()).toEqual(reference)
  await grid.locator('button').first().click()
  await expect(grid.locator('button').first()).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Refine').click()
  await expect(button(page, 'Download grid CSV')).toBeDisabled()
  await button(page, 'Pleochroma optimizer').click()
  await expect(dialog(page).locator('.tilt-plot')).toBeVisible()
  await button(page, 'Apply ratios').click()
  await expect(field(page, 'Angle')).not.toHaveValue('41.50')
  const saved = deserialize((await file(page, 'Save project')).buffer.toString())
  expect(saved.spectrum?.orientation).toEqual([90, 90, 35])
})

test('remembers a read-only folder handle, rescans on demand and forgets it', async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Persistent local directory handles require File System Access.',
  )
  // Use real browser-local file handles and IndexedDB with an isolated
  // origin-private directory in place of the native OS picker.
  const design = new TextDecoder().decode(exchangeFile(examples[0], 'asc').bytes)
  const makeFile = async (name: string) =>
    page.evaluate(
      async ({ name, design }) => {
        const root = await navigator.storage.getDirectory()
        const dir = await root.getDirectoryHandle('Lapidary', { create: true })
        const folder = await dir.getDirectoryHandle('Cuts', { create: true })
        const handle = await folder.getFileHandle(name, { create: true })
        const output = await handle.createWritable()
        await output.write(design)
        await output.close()
      },
      { name, design },
    )
  await makeFile('one.asc')
  await page.evaluate(() => {
    Object.defineProperty(window, 'showDirectoryPicker', {
      configurable: true,
      value: async ({ mode }: { mode: string }) => {
        if (mode !== 'read') throw new Error('Unexpected write access')
        return (await navigator.storage.getDirectory()).getDirectoryHandle('Lapidary')
      },
    })
  })
  await menu(page, 'File', 'Browse folder…')
  await button(page, 'Remember a folder…').click()
  const cards = dialog(page).locator('.folder-stone')
  await expect(cards).toHaveCount(1)
  await expect(cards.first()).toContainText('one.asc')
  await makeFile('two.asc')
  await expect(cards).toHaveCount(1)
  await button(page, 'Refresh Lapidary').click()
  await expect(cards).toHaveCount(2)
  await page.reload()
  await menu(page, 'File', 'Browse folder…')
  await expect(button(page, 'Reopen Lapidary')).toBeVisible()
  await expect(cards).toHaveCount(0)
  await button(page, 'Reopen Lapidary').click()
  await expect(cards).toHaveCount(2)
  await button(page, 'Forget folder shortcut').click()
  await expect(button(page, 'Forget folder shortcut')).toHaveCount(0)
  await expect(cards).toHaveCount(2)
  await page.reload()
  await menu(page, 'File', 'Browse folder…')
  await expect(button(page, 'Remember a folder…')).toBeVisible()
  await expect(cards).toHaveCount(0)
})

test('sweeps a saved crystal through positive and negative tilts and plots optical units', async ({
  page,
}) => {
  test.setTimeout(150000)
  await button(page, 'Open Pleochroma optics').click()
  await page.getByLabel('Spectral material', { exact: true }).selectOption('Tanzanite')
  await button(page, 'In table plane').click()
  await input(page, 'Axis roll', '35')
  const readings = dialog(page).locator('.spec-metrics span')
  await expect(readings.first()).toContainText('%', { timeout: 45000 })
  const values = await readings.allTextContents()
  await button(page, 'Save settings').click()
  await menu(page, 'Tools', 'Tilt performance')
  await button(page, 'Pleochroma tilt').click()
  await input(page, 'Range', '22')
  const graph = dialog(page).locator('.tilt-plot canvas')
  await expect(graph).toHaveAttribute('aria-label', /Tilt X.*Tanzanite.*Optics.*22 degrees/, {
    timeout: 45000,
  })
  const plots = dialog(page).locator('.optical-values strong')
  await expect(plots.first()).toContainText('%', { timeout: 40000 })
  expect(await plots.allTextContents()).toEqual([values[0], values[1], values[2], values[4]])
  await button(page, 'Fire').click()
  await expect(plots).toHaveText(values[3])
  await button(page, 'Doubling').click()
  await expect(plots).toHaveText(values[5])
  await button(page, 'Angular zones').click()
  await expect(plots).toHaveCount(5)
  await expect(plots.first()).toContainText('%')
  await expect(button(page, 'CSV')).toBeEnabled({ timeout: 92000 })
  const csv = await file(page, 'CSV')
  const rows = csv.buffer.toString().trim().split(/\r?\n/)
  expect(rows).toHaveLength(42)
  expect(rows[0]).toContain('tilt_deg')
  expect(rows[0]).toContain('doubling_arcmin')
  expect(rows[1]).toContain('"X",-22,"Tanzanite"')
  expect(rows[21]).toContain('"X",0,"Tanzanite"')
  expect(rows[41]).toContain('"X",22,"Tanzanite"')
  expect(rows[41]).toContain(',90,90,35,')
  expect(Number(rows[21].split(',')[12]).toFixed(1) + '%').toBe(values[0])
  await graph.press('Home')
  await expect(graph).toHaveAttribute('aria-valuenow', '-22')
  await graph.press('End')
  await expect(graph).toHaveAttribute('aria-valuenow', '22')
  const png = await file(page, 'Graph PNG')
  expect(png.buffer.readUInt32BE(16)).toBe(1160)
  await button(page, 'Tilt Y').click()
  await expect(button(page, 'CSV')).toBeDisabled()
  await expect(graph).toHaveAttribute('aria-label', /Tilt Y.*Tanzanite/, { timeout: 45000 })
  await button(page, 'Tilt GIF').click()
  await expect(page.getByLabel('Renderer', { exact: true })).toHaveValue('Pleochroma')
  await expect(field(page, 'Tilt range')).toHaveValue('22')
})

test('chooses a default open shortcut and toggles native full screen where available', async ({
  page,
}) => {
  test.setTimeout(50000)
  await menu(page, 'Edit', 'Preferences')
  await page.getByLabel('Open shortcut').selectOption('Browse folder')
  await button(page, 'Apply').click()
  await page.reload()
  await expect(page.locator('.orbit canvas.ready')).toBeVisible()
  await page.keyboard.press('Control+o')
  await expect(button(page, 'Choose folder')).toBeVisible()
  await dialog(page).getByRole('button', { name: 'Close' }).last().click()
  if (await page.evaluate(() => document.fullscreenEnabled)) {
    await menu(page, 'View', 'Enter full screen')
    await expect
      .poll(() => page.evaluate(() => document.fullscreenElement === document.documentElement))
      .toBe(true)
    await menu(page, 'View', 'Exit full screen')
    await expect.poll(() => page.evaluate(() => !document.fullscreenElement)).toBe(true)
  }
  await menu(page, 'Edit', 'Preferences')
  await expect(page.getByLabel('Open shortcut')).toHaveValue('Browse folder')
  await button(page, 'Restore defaults').click()
  await expect(page.getByLabel('Open shortcut')).toHaveValue('System picker')
})

test('keeps a wrapped cutting note and its import alert when a project is reopened', async ({
  page,
}) => {
  const title = page.locator('.project-title')
  await expect(title.locator('.import-mark')).toHaveCount(0)
  const starter = await file(page, 'Save project')
  await open(page).setInputFiles({
    name: 'Wrapped.asc',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(
      [
        'GemCad 4.51',
        'g 96 0',
        'y 4 y',
        'I 1.54',
        'a -45 0.4 96 24 48 72 G ',
        'Align corner',
        'a 0 0.3 0',
        '',
      ].join('\r\n') + '\0'.repeat(35),
    ),
  })
  await expect(title.locator('.import-mark')).toBeVisible()
  const saved = await file(page, 'Save project')
  expect(deserialize(saved.buffer.toString()).tiers[0].note).toBe('Align corner')
  await open(page).setInputFiles(starter)
  await expect(title.locator('.import-mark')).toHaveCount(0)
  await open(page).setInputFiles(saved)
  await expect(title.locator('.import-mark')).toBeVisible()
  await title.click()
  const info = dialog(page).locator('.import-report')
  await expect(info).toContainText('wrapped tier note')
  await expect(info).toContainText('35 bytes of trailing NUL padding')
  await button(page, 'Cancel').click()
})
