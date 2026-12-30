import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { deserialize } from '../src/core/project'
import { build } from '../src/core/mesh'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
async function menu(page: Page, group: string, name: string) {
  await button(page, group).click()
  await page.getByRole('menuitem', { name, exact: true }).click()
}
async function input(page: Page, name: string, value: string) {
  const target = field(page, name)
  await target.fill(value)
  await target.press('Tab')
}
async function download(page: Page, name: string) {
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, name).click()])
  const path = await file.path()
  return { name: file.suggestedFilename(), bytes: await readFile(path) }
}
const failed = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  const problems: string[] = []
  failed.set(page, problems)
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') problems.push(e.text())
  })
  await page.goto('./')
  await expect(page.locator('.orbit canvas.ready')).toBeVisible()
})
test.afterEach(async ({ page }) => expect(failed.get(page)).toEqual([]))

test('starter project, view tools and undo across an edit', async ({ page }) => {
  await expect(page.locator('.status')).toContainText('73 facets')
  await expect(field(page, 'Angle')).toHaveValue('41.50')
  const size = await page
    .locator('.editor-scroll,.sequence-list')
    .evaluateAll((els) => els.map((el) => el.scrollHeight - el.clientHeight))
  expect(size).toEqual([0, 0])
  await button(page, 'Solid').click()
  await button(page, 'Wireframe').click()
  await expect(page.locator('.orbit .backface').first()).toBeVisible()
  await button(page, 'Zoom in').click()
  await expect(page.locator('.zoom-level')).toHaveText('115%')
  await button(page, 'Fit to view').click()
  await menu(page, 'Orientation', 'Profile')
  await button(page, 'Edit C2').click()
  await input(page, 'Angle', '35.1')
  await expect(page.locator('.save-state')).toHaveText('Cut preview')
  await button(page, 'Apply changes').click()
  await expect(page.locator('.save-state')).toHaveText('Saved locally')
  await button(page, 'Undo').click()
  await expect(field(page, 'Angle')).toHaveValue('34.50')
  await button(page, 'Redo').click()
  await expect(field(page, 'Angle')).toHaveValue('35.10')
  await page.reload()
  await button(page, 'Edit C2').click()
  await expect(field(page, 'Angle')).toHaveValue('35.10')
})

test('starts a blank project, creates mirrored facets and reopens the actual saved file', async ({
  page,
}) => {
  await menu(page, 'File', 'New design')
  await page.getByLabel('Design name', { exact: true }).fill('Mirror test')
  await button(page, 'Create design').click()
  await expect(page.locator('.status')).toContainText('6 facets')
  await input(page, 'Symmetry', '4')
  await input(page, 'Mirror', '2')
  await input(page, 'Angle', '45')
  await input(page, 'Depth', '24')
  await button(page, 'Cut tier').click()
  await expect(button(page, 'Edit P1')).toContainText('02 22 26 46 50 70 74 94')
  const file = await download(page, 'Save project')
  expect(file.name).toBe('Mirror test.ogs')
  const model = deserialize(file.bytes.toString())
  expect(model.tiers).toHaveLength(1)
  expect(build(model)!.volume).toBeLessThan(1)
  await menu(page, 'File', 'Design library')
  await page.locator('.design-card').nth(2).click()
  await expect(page.locator('.project-title')).toHaveText('Octagon Step')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: file.name, mimeType: 'application/json', buffer: file.bytes })
  await expect(page.locator('.project-title')).toHaveText('Mirror test')
  await expect(button(page, 'Edit P1')).toContainText('45.00°')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'bad.ogs', mimeType: 'application/json', buffer: Buffer.from('broken') })
  await expect(page.locator('.toast')).toContainText('valid OpenGemStudio')
  await expect(page.locator('.project-title')).toHaveText('Mirror test')
})

test('gear remapping, custom indices, jump and meet locks', async ({ page }) => {
  await menu(page, 'Edit', 'Change index gear')
  await input(page, 'Gear teeth', '80')
  await expect(dialog(page)).toContainText('fractional index')
  await button(page, 'Apply').click()
  await expect(page.locator('.gear-choice')).toHaveText('80 teeth')
  await button(page, 'New cut').click()
  await button(page, 'Enter custom indices').click()
  await page.getByLabel('Custom indices', { exact: true }).fill('07-23-44-51')
  await input(page, 'Angle', '53')
  await button(page, 'Jump').click()
  await button(page, 'Lock meet').click()
  await expect(field(page, 'Depth')).toBeDisabled()
  await button(page, 'Clear 1 meet').click()
  await input(page, 'Depth', '15')
  await button(page, 'Cut tier').click()
  await expect(page.locator('.tier-row.chosen')).toContainText('07 23 44 51')
})

test('plays, reorders and edits tiers with a printable cutting sheet', async ({ page }) => {
  await button(page, 'Cutting assistant').click()
  await button(page, 'Next facet').click()
  await expect(dialog(page)).toContainText('1/73')
  await button(page, 'Next tier').click()
  await expect(dialog(page)).toContainText('16/73')
  await button(page, 'Last cut').click()
  await expect(dialog(page)).toContainText('73/73')
  await button(page, 'Move P2 up').click()
  await button(page, 'Save order').click()
  await expect(page.locator('.tier-row').nth(1)).toContainText('P2')
  await button(page, 'Edit P1').hover()
  await menu(page, 'P1 actions', 'Frost tier')
  await button(page, 'Cutting instructions').click()
  await expect(dialog(page)).toContainText('Frost all')
  const file = await download(page, 'CSV')
  expect(file.bytes.toString()).toContain('Frost all')
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.print-only')).toBeVisible()
  await expect(page.locator('.print-only tbody tr')).toHaveCount(7)
})

test('changes material, transforms the outline and calculates a target weight', async ({
  page,
}) => {
  await button(page, 'Aquamarine').click()
  await page.getByLabel('Material preset', { exact: true }).selectOption('Diamond')
  await button(page, 'Lighting').click()
  await page.getByLabel('Lighting model').selectOption('Angle rings')
  await page.getByRole('switch', { name: 'Highlight leakage' }).click()
  await button(page, 'Apply').click()
  await expect(page.locator('.material-block')).toContainText('2.417')
  await menu(page, 'Edit', 'Scale outline')
  await input(page, 'Length / width', '1.27')
  await button(page, 'Apply').click()
  await expect(page.locator('.status')).toContainText('10.16 × 8.00')
  await menu(page, 'Tools', 'Size and yield')
  const density = page.getByRole('combobox', { name: 'Density preset' })
  await density.selectOption('Rose quartz')
  await expect(density).toHaveValue('Rose quartz')
  await density.selectOption('Diamond')
  await input(page, 'Weight', '4')
  await button(page, 'Apply size').click()
  await expect(page.locator('.status')).toContainText('4.00 ct')
})

test('exports a PNG, GIF and solid models', async ({ page }) => {
  await button(page, 'Save render').click()
  await input(page, 'PNG resolution', '240')
  await page.getByText('Transparent background', { exact: true }).click()
  const png = await download(page, 'Download PNG')
  expect(png.bytes.subarray(1, 4).toString()).toBe('PNG')
  expect(png.bytes.readUInt32BE(16)).toBe(240)
  const alpha = await page.evaluate(async (src) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + src
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 240
    const c = canvas.getContext('2d')!
    c.drawImage(image, 0, 0)
    return [c.getImageData(0, 0, 1, 1).data[3], c.getImageData(120, 120, 1, 1).data[3]]
  }, png.bytes.toString('base64'))
  expect(alpha).toEqual([0, 255])
  await menu(page, 'Export', 'Animation · GIF')
  await input(page, 'Frames', '6')
  await input(page, 'GIF resolution', '128')
  const gif = await download(page, 'Download GIF')
  expect(gif.bytes.subarray(0, 6).toString()).toMatch(/^GIF8[79]a$/)
  expect(gif.bytes.readUInt16LE(6)).toBe(128)
  expect(gif.bytes.at(-1)).toBe(59)
  const animation = await page.evaluate(async (src) => {
    const image = new Image()
    image.src = 'data:image/gif;base64,' + src
    await image.decode()
    if (typeof ImageDecoder === 'undefined' || !(await ImageDecoder.isTypeSupported('image/gif')))
      return null
    const decoder = new ImageDecoder({
      type: 'image/gif',
      data: Uint8Array.from(atob(src), (ch) => ch.charCodeAt(0)),
    })
    await decoder.tracks.ready
    await decoder.completed
    const count = decoder.tracks.selectedTrack!.frameCount
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const c = canvas.getContext('2d')!
    const unique = new Set<string>()
    for (let i = 0; i < count; i++) {
      const { image: frame } = await decoder.decode({ frameIndex: i })
      c.drawImage(frame, 0, 0)
      frame.close()
      unique.add(canvas.toDataURL())
    }
    decoder.close()
    return { count, unique: unique.size }
  }, gif.bytes.toString('base64'))
  if (animation) {
    expect(animation.count).toBe(6)
    expect(animation.unique).toBeGreaterThan(1)
  }
  for (const [format, head] of [
    ['OBJ', '# OpenGemStudio'],
    ['STL', 'solid Gem'],
    ['DXF', '0\nSECTION'],
  ]) {
    await menu(page, 'Export', '3D model')
    await page.getByLabel('Mesh format').selectOption(format)
    const file = await download(page, 'Download ' + format)
    expect(file.bytes.toString().startsWith(head)).toBeTruthy()
  }
})
test('computes tilt, chooses an optimizer cell and traces multiple paths', async ({ page }) => {
  await menu(page, 'Tools', 'Tilt performance')
  await expect(dialog(page).locator('.computing')).toHaveCount(0)
  await expect(dialog(page).locator('.metrics button').first()).toContainText('%')
  await button(page, 'Tilt Y').click()
  await input(page, 'Range', '25')
  await expect(dialog(page).locator('.computing')).toHaveCount(0)
  const graph = await download(page, 'Graph PNG')
  expect(graph.bytes.readUInt32BE(16)).toBe(1160)
  const table = await download(page, 'CSV')
  expect(table.bytes.toString().trim().split('\n')).toHaveLength(42)
  await button(page, 'Done').click()
  await menu(page, 'Tools', 'Manual optimizer')
  await expect(dialog(page).locator('.opt-cells canvas.ready')).toHaveCount(25)
  await dialog(page).locator('.opt-cells button').nth(13).click()
  await expect(dialog(page).locator('.opt-current')).toContainText('107.50%')
  await expect(dialog(page).locator('.computing')).toHaveCount(0)
  await expect(dialog(page).locator('.opt-readout')).toContainText('%')
  const plot = dialog(page).locator('.tilt-plot canvas')
  await expect(plot).toHaveAttribute('aria-label', /Tilt Y.*25 degrees/)
  const preview = dialog(page).locator('.opt-current canvas[width="320"]')
  const pixels = () => preview.evaluate((c: HTMLCanvasElement) => c.toDataURL())
  const before = await pixels()
  await plot.press('End')
  await expect(plot).toHaveAttribute('aria-valuenow', '25')
  await expect(dialog(page).locator('.opt-readout')).toContainText('Tilt 25°')
  await expect.poll(async () => (await pixels()) !== before).toBe(true)
  await button(page, 'Tilt 25°').click()
  await expect(plot).toHaveAttribute('aria-valuenow', '0')
  await button(page, 'Apply ratios').click()
  await expect(field(page, 'Angle')).not.toHaveValue('41.50')
  await menu(page, 'Tools', 'Light paths')
  await expect(dialog(page).locator('.interactions')).toContainText('Enter')
  await button(page, 'Top').click()
  await button(page, 'Fire ray').click()
  await page.locator('.ray-target').click({ position: { x: 120, y: 104 } })
  await expect(dialog(page).locator('.ray-tags button')).toHaveCount(2)
  await page.getByRole('switch', { name: 'Critical angle cone' }).click()
  await button(page, 'Clear rays').click()
  await expect(dialog(page).locator('.interactions')).toHaveCount(0)
})
test('supports phone navigation, the guide and a saved custom cut', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await button(page, 'Sequence').click()
  await button(page, 'Edit T').click()
  await expect(field(page, 'Angle')).toHaveValue('0.00')
  await input(page, 'Depth', '35')
  await button(page, 'Apply changes').click()
  await expect(page.locator('.mobile-nav button[aria-pressed=true]')).toHaveText('View')
  await menu(page, 'Main menu', 'Studio guide')
  await button(page, 'Indices and meets').click()
  await expect(dialog(page)).toContainText('Lock meet')
  await button(page, 'Done').click()
  await menu(page, 'Main menu', 'Preferences')
  await button(page, 'Light').click()
  await button(page, 'Apply').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'Light')
  await expect(page.locator('.workspace')).toHaveJSProperty('scrollWidth', 390)
  await menu(page, 'Main menu', 'Design library')
  await button(page, 'Recent').click()
  await expect(dialog(page).locator('.design-card').first()).toContainText('Round Brilliant')
})
test('changes side, picks a vertex and locks an edge without altering the project', async ({
  page,
}) => {
  await button(page, 'New cut').click()
  await page.locator('.sides').getByRole('button', { name: 'Crown', exact: true }).click()
  await input(page, 'Symmetry', '1')
  await button(page, 'Add meet').click()
  await page.locator('.targets line').nth(2).dispatchEvent('click')
  await expect(dialog(page)).toContainText('Meet on edge')
  await button(page, '¼').click()
  await button(page, 'Lock meet').click()
  await expect(field(page, 'Depth')).toBeDisabled()
  await button(page, 'Add meet').click()
  await page.locator('.targets circle').first().dispatchEvent('click')
  await expect(field(page, 'Angle')).toBeDisabled()
  await button(page, 'Cancel changes').click()
  await expect(page.locator('.save-state')).toHaveText('Saved locally')
  await expect(page.locator('.status')).toContainText('73 facets')
})
test('keeps the right tier and unsaved preview when a menu change is declined', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 540 })
  await input(page, 'Angle', '41.2')
  await button(page, 'Edit T').hover()
  await button(page, 'T actions').click()
  const remove = page.getByRole('menuitem', { name: 'Delete tier', exact: true })
  await expect(remove).toBeInViewport({ ratio: 0.99 })
  let prompts = 0
  page.on('dialog', async (dialog) => {
    prompts++
    await dialog.dismiss()
  })
  await remove.click()
  await expect(dialog(page)).toHaveCount(0)
  expect(prompts).toBe(1)
  await expect(field(page, 'Angle')).toHaveValue('41.20')
  await expect(button(page, 'Edit P2')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Cancel changes').click()
  await button(page, 'Edit T').hover()
  await menu(page, 'T actions', 'Delete tier')
  await expect(dialog(page)).toContainText('Delete T?')
  await button(page, 'Delete tier').click()
  await expect(button(page, 'Edit T')).toHaveCount(0)
  await button(page, 'Undo').click()
  await expect(button(page, 'Edit T')).toHaveCount(1)
})

test('phone cut controls show a live, independently rotatable model', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 790 })
  await button(page, 'Cut').click()
  const preview = page.getByRole('region', { name: 'Live cut preview' })
  await expect(preview).toBeVisible()
  const active = preview.locator('.surface.active').first()
  const points = await active.getAttribute('points')
  await input(page, 'Angle', '40.8')
  await expect(active).not.toHaveAttribute('points', points!)
  const changed = await active.getAttribute('points')
  const box = (await preview.boundingBox())!
  await page.mouse.move(box.x + 50, box.y + 50)
  await page.mouse.down()
  await page.mouse.move(box.x + 110, box.y + 75, { steps: 5 })
  await page.mouse.up()
  await expect(active).not.toHaveAttribute('points', changed!)
  await button(page, 'Cancel changes').click()
  await expect(field(page, 'Angle')).toHaveValue('41.50')
  await expect(page.locator('.editor-scroll')).toHaveJSProperty('scrollLeft', 0)
})

test.describe('two-finger navigation', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  test('pinches to zoom without selecting a facet', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'The multitouch input driver uses Chromium CDP.')
    const driver = await page.context().newCDPSession(page)
    const touches = (spread: number) => [
      { id: 0, x: 195 - spread, y: 320 },
      { id: 1, x: 195 + spread, y: 320 },
    ]
    await driver.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touches(48) })
    await driver.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touches(72) })
    await driver.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(page.locator('.zoom-level')).toHaveText('150%')
    await expect(page.locator('.mobile-nav button[aria-pressed=true]')).toHaveText('View')
  })
})
test('follows the Studio Guide to cut a 73-face brilliant from a blank', async ({ page }) => {
  await menu(page, 'Help', 'Studio guide')
  await button(page, 'Cut a round').click()
  const rows = await dialog(page)
    .locator('.recipe tbody tr')
    .evaluateAll((rows) =>
      rows.map((row) => Array.from(row.querySelectorAll('td'), (td) => td.innerText)),
    )
  expect(rows).toHaveLength(7)
  await button(page, 'Done').click()
  await menu(page, 'File', 'New design')
  await button(page, 'Create design').click()
  for (const [label, index, symmetry, angle, depth] of rows) {
    if (label !== 'P1') await button(page, 'New cut').click()
    if (label === 'C1')
      await page.locator('.sides').getByRole('button', { name: 'Crown', exact: true }).click()
    await input(page, 'Angle', angle.replace('°', ''))
    if (index !== '—') {
      await button(page, 'Set base index').click()
      await input(page, 'Base index', index)
      await input(page, 'Symmetry', symmetry)
    }
    if (depth === 'Jump') await button(page, 'Jump').click()
    else await input(page, 'Depth', depth.replace('%', ''))
    await button(page, 'Cut tier').click()
    await expect(button(page, 'Edit ' + label)).toHaveAttribute('aria-pressed', 'true')
  }
  await expect(page.locator('.status')).toContainText('73 facets')
  const project = deserialize((await download(page, 'Save project')).bytes.toString())
  const mesh = build(project)!
  expect(project.tiers).toHaveLength(7)
  expect(mesh.faces).toHaveLength(73)
  expect(mesh.sections[1] / mesh.size[0]).toBeCloseTo(0.034, 3)
})
test('keeps the gear orientation consistent and renders an independent inset', async ({ page }) => {
  await menu(page, 'View', 'Render inset')
  await expect(page.locator('.render-inset canvas.ready')).toBeVisible()
  const ring = page.locator('.orbit .graduations')
  await menu(page, 'Orientation', 'Pavilion')
  await expect(ring.locator('line')).toHaveCount(96)
  await expect(ring.locator('.marked circle')).toHaveCount(8)
  const zero = ring.getByText('96', { exact: true })
  expect(Number(await zero.getAttribute('y'))).toBeLessThan(0)
  await menu(page, 'Orientation', 'Crown')
  expect(Number(await zero.getAttribute('y'))).toBeGreaterThan(1000)
  await menu(page, 'View', 'Face-on index ring')
  await expect(ring).toHaveCount(0)
  await button(page, 'Hide render inset').click()
  await expect(page.locator('.render-inset')).toHaveCount(0)
})
test('replaces an optimizer grid while it is rendering and applies only the final settings', async ({
  page,
}) => {
  await menu(page, 'Tools', 'Manual optimizer')
  const grid = page.getByLabel('Grid divisions')
  const rendered = page.locator('.opt-cells canvas.ready')
  await grid.selectOption('9 × 9')
  await expect(rendered.first()).toBeVisible()
  await grid.selectOption('3 × 3')
  await input(page, 'Pavilion minimum', '92')
  await input(page, 'Preview RI', '1.705')
  await page.getByLabel('Preview lighting').selectOption('Cosine')
  await expect(rendered).toHaveCount(9)
  await page.locator('.opt-cells button').first().click()
  await expect(page.locator('.opt-current')).toContainText('92.00%')
  await button(page, 'Refine').click()
  await expect(rendered).toHaveCount(9)
  await expect(page.locator('.opt-current')).toContainText('92.00%')
  await page.getByText('Also apply RI and lighting', { exact: true }).click()
  await button(page, 'Apply ratios').click()
  const project = deserialize((await download(page, 'Save project')).bytes.toString())
  expect(project.material.ri).toBe(1.705)
  expect(project.render.lighting).toBe('Cosine')
  expect(project.tiers[2].angle).toBeCloseTo(
    (Math.atan(0.92 * Math.tan((41.5 * Math.PI) / 180)) * 180) / Math.PI,
    7,
  )
})
test('keeps an active cut through gear changes and supports fine wheel steps', async ({ page }) => {
  await button(page, 'New cut').click()
  await input(page, 'Symmetry', '4')
  await input(page, 'Mirror', '3')
  await input(page, 'Depth', '2.45')
  await menu(page, 'Edit', 'Change index gear')
  await input(page, 'Gear teeth', '80')
  await expect(dialog(page)).toContainText('stay in preview')
  await button(page, 'Apply').click()
  await expect(field(page, 'Mirror')).toHaveValue('2.500')
  await expect(field(page, 'Depth')).toHaveValue('2.45')
  await expect(page.locator('.save-state')).toHaveText('Cut preview')
  await page.getByTitle('Fine angle adjustment', { exact: true }).click()
  const track = page.getByRole('slider', { name: 'Angle slider', exact: true })
  await track.dispatchEvent('wheel', { deltaY: -36 })
  await expect(field(page, 'Angle')).toHaveValue('41.501')
  await button(page, 'Enter custom indices').click()
  await expect(page.getByLabel('Custom indices')).toHaveValue(
    '2.5 17.5 22.5 37.5 42.5 57.5 62.5 77.5',
  )
  await button(page, 'Cut tier').click()
  const project = deserialize((await download(page, 'Save project')).bytes.toString())
  expect(project.tiers.at(-1)?.angle).toBeCloseTo(41.501, 7)
  expect(project.gear).toBe(80)
})

test('marks edge endpoints, moves the edge dialog and locks a physical distance', async ({
  page,
}) => {
  await button(page, 'New cut').click()
  await button(page, 'Add meet').click()
  const targets = page.locator('.targets circle')
  const front = await targets.count()
  await button(page, 'Front only').click()
  expect(await targets.count()).toBeGreaterThan(front)
  await page.locator('.targets line').nth(3).dispatchEvent('click')
  await expect(page.locator('.edge-mark text')).toHaveText(['A', 'B'])
  const box = (await dialog(page).boundingBox())!
  await page.mouse.move(box.x + 28, box.y + 24)
  await page.mouse.down()
  await page.mouse.move(box.x - 250, box.y + 40, { steps: 6 })
  await page.mouse.up()
  expect((await dialog(page).boundingBox())!.x).toBeLessThan(box.x - 150)
  await button(page, '¼').click()
  const a = Number(await field(page, 'From A').inputValue())
  const b = Number(await field(page, 'From B').inputValue())
  expect(b).toBeCloseTo(3 * a, 3)
  await input(page, 'From B', '0')
  await expect(field(page, 'Distance along edge')).toHaveValue('100.00')
  await button(page, 'Lock meet').click()
  await expect(field(page, 'Depth')).toBeDisabled()
  await button(page, 'Cancel changes').click()
})
test('edits both color models and retains a custom preset independently of the project', async ({
  page,
}) => {
  await button(page, 'Aquamarine').click()
  await button(page, 'HSL').click()
  await input(page, 'Saturation', '0')
  await input(page, 'Lightness', '50')
  await input(page, 'Hue', '240')
  await input(page, 'Saturation', '100')
  await expect(page.getByLabel('Stone color hex')).toHaveValue('#0000FF')
  await button(page, 'RGB').click()
  await input(page, 'Green', '128')
  await expect(page.getByLabel('Stone color hex')).toHaveValue('#0080FF')
  await button(page, 'Save material preset').click()
  await page.getByLabel('Preset name').fill('Ocean blue')
  await dialog(page).getByRole('button', { name: 'Save', exact: true }).click()
  await button(page, 'Cancel').click()
  await page.reload()
  await button(page, 'Aquamarine').click()
  await page.getByRole('combobox', { name: 'Material preset' }).selectOption('Ocean blue')
  await expect(page.getByLabel('Stone color hex')).toHaveValue('#0080FF')
  await button(page, 'Lighting').click()
  await page.getByLabel('Background hex').fill('#FFFFFF')
  await button(page, 'Apply').click()
  await expect(page.locator('.stage')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await button(page, 'Ocean blue').click()
  page.once('dialog', (d) => d.accept())
  await button(page, 'Remove material preset').click()
  await expect(dialog(page)).toContainText('Preset removed')
  await button(page, 'Cancel').click()
  const project = deserialize((await download(page, 'Save project')).bytes.toString())
  expect(project.material.color).toBe('#0080ff')
})

test('opens the asymmetric pear and includes its rear girdle labels on the cutting sheet', async ({
  page,
}) => {
  await menu(page, 'File', 'Design library')
  await expect(dialog(page).locator('.design-card')).toHaveCount(12)
  await dialog(page).locator('.design-card').filter({ hasText: 'Pear Fan' }).click()
  await expect(page.locator('.status')).toContainText('61 facets')
  await button(page, 'Edit G1').click()
  await expect(page.getByLabel('Custom indices', { exact: true })).toHaveValue(
    '96 6 12 18 24 72 78 84 90',
  )
  await button(page, 'Cutting instructions').click()
  await expect(dialog(page)).toContainText('Profile · rear')
  await expect(dialog(page).locator('.tier-reference text')).toHaveCount(18)
})
test('inspects and edits one facet from the expanded viewport and reopens its finish', async ({
  page,
}) => {
  await button(page, 'Expand viewport').click()
  await button(page, 'Solid').click()
  await menu(page, 'Orientation', 'Crown')
  const faces = page.locator('.orbit .selectable[data-tier=C2]')
  await expect(faces).toHaveCount(8)
  await faces.first().click()
  await expect(page.locator('.floating-facet')).toContainText('mm²')
  await button(page, 'Frost facet').click()
  await expect(button(page, 'Polish facet')).toHaveAttribute('aria-pressed', 'true')
  const file = await download(page, 'Save project')
  const original = deserialize(file.bytes.toString())
  expect(original.tiers.find((t) => t.id === 'C2')?.frosted).toHaveLength(1)
  await button(page, 'Delete facet').click()
  await expect(faces).toHaveCount(7)
  await button(page, 'Undo').click()
  await expect(faces).toHaveCount(8)
  const restored = deserialize((await download(page, 'Save project')).bytes.toString())
  expect(restored).toEqual(original)
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: file.name, mimeType: 'application/json', buffer: file.bytes })
  await button(page, 'Solid').click()
  await menu(page, 'Orientation', 'Crown')
  await faces.first().click()
  await expect(button(page, 'Polish facet')).toBeVisible()
  await button(page, 'Polish facet').click()
  await expect(button(page, 'Frost facet')).toBeVisible()
})
test('recenters fine adjustment while preserving the full numeric entry range', async ({
  page,
}) => {
  const angle = page.getByRole('slider', { name: 'Angle slider', exact: true })
  await page.getByTitle('Fine angle adjustment', { exact: true }).click()
  await expect(angle).toHaveAttribute('min', '41')
  await input(page, 'Angle', '47.125')
  await expect(field(page, 'Angle')).toHaveValue('47.125')
  await expect(angle).toHaveAttribute('min', '46.625')
  const box = (await angle.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.85, box.y + box.height / 2, { steps: 10 })
  await page.mouse.up()
  const value = Number(await field(page, 'Angle').inputValue())
  expect(value).toBeGreaterThan(47.4)
  expect(value).toBeLessThan(47.58)
  await expect.poll(async () => Number(await angle.getAttribute('min'))).toBeCloseTo(value - 0.5, 4)
  await angle.press('ArrowRight')
  await expect(field(page, 'Angle')).toHaveValue((value + 0.001).toFixed(3))
  await button(page, 'Cancel changes').click()
})
test('keeps cutting instructions readable on a small phone and preserves the print layout', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 695 })
  await menu(page, 'Main menu', 'Cutting instructions')
  const sheet = dialog(page).locator('.sheet')
  const content = dialog(page).locator('.dialog-content')
  await expect(sheet.locator('figure:visible')).toHaveCount(1)
  await sheet.getByRole('button', { name: 'Pavilion', exact: true }).click()
  await expect(sheet.locator('figure:visible')).toContainText('Pavilion')
  await expect(sheet.locator('tbody tr')).toHaveCount(7)
  expect(await content.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.print-only .sheet figure:visible')).toHaveCount(3)
  await expect(page.locator('.print-only .sheet-views')).toBeHidden()
})
test('keeps editing and downloads a project when browser storage is blocked', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage disabled', 'SecurityError')
      },
    })
  })
  await page.reload()
  await expect(page.locator('.save-state')).toHaveText('Download to save')
  await input(page, 'Angle', '41.135')
  await button(page, 'Apply changes').click()
  await expect(page.locator('.save-state')).toHaveText('Download to save')
  const file = await download(page, 'Save project')
  const design = deserialize(file.bytes.toString())
  expect(design.tiers.find((t) => t.label === 'P2')?.angle).toBeCloseTo(41.135, 4)
})
test('loads a lighting panorama, saves only its RGB values and can remove it', async ({ page }) => {
  const fixture = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 64
    c.height = 32
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#f97b35'
    ctx.fillRect(0, 0, 32, 32)
    ctx.fillStyle = '#3283fe'
    ctx.fillRect(32, 0, 32, 32)
    return c.toDataURL().split(',')[1]
  })
  await menu(page, 'Tools', 'Material and lighting')
  await button(page, 'Lighting').click()
  const file = page.getByLabel('Panorama image', { exact: true })
  await file.setInputFiles({
    name: 'bad.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('bad file'),
  })
  await expect(dialog(page).getByRole('alert')).toContainText('Could not read')
  await file.setInputFiles({
    name: 'private filename.png',
    mimeType: 'image/png',
    buffer: Buffer.from(fixture, 'base64'),
  })
  await expect(dialog(page).getByRole('combobox', { name: 'Lighting model' })).toHaveValue(
    'Panorama',
  )
  await expect(dialog(page).getByRole('img', { name: 'Lighting panorama' })).toBeVisible()
  await input(page, 'Light rotation', '-55')
  await input(page, 'Exposure', '1.25')
  await button(page, 'Apply').click()
  const project = await download(page, 'Save project')
  const content = project.bytes.toString()
  expect(content).not.toContain('private filename')
  const d = deserialize(content)
  expect(d.render.lighting).toBe('Panorama')
  expect(d.render.panorama?.rgb.length).toBe(131072)
  expect(d.render.panorama?.rotation).toBe(-55)
  expect(d.render.panorama?.exposure).toBe(1.25)
  await page.reload()
  await menu(page, 'Tools', 'Material and lighting')
  await button(page, 'Lighting').click()
  await expect(field(page, 'Light rotation')).toHaveValue('-55')
  await page.setViewportSize({ width: 320, height: 695 })
  expect(
    await dialog(page)
      .locator('.dialog-content')
      .evaluate((e) => e.scrollWidth - e.clientWidth),
  ).toBe(0)
  await button(page, 'Remove panorama').click()
  await expect(dialog(page).getByRole('combobox', { name: 'Lighting model' })).toHaveValue('Studio')
  await button(page, 'Apply').click()
  const [cleared] = await Promise.all([
    page.waitForEvent('download'),
    menu(page, 'Export', 'Project · OGS'),
  ])
  expect(deserialize(await readFile(await cleared.path(), 'utf8')).render.panorama).toBeUndefined()
})
test('locks a meet and edits a tier without leaving the expanded view', async ({ page }) => {
  await button(page, 'Expand viewport').click()
  await button(page, 'Solid').click()
  await menu(page, 'Orientation', 'Pavilion')
  await button(page, 'Add meet').click()
  await page.locator('.orbit .targets circle').first().click()
  await expect(field(page, 'Depth')).toBeDisabled()
  await button(page, 'Clear 1 meet').click()
  await expect(field(page, 'Depth')).toBeEditable()
  await button(page, 'Cancel changes').click()
  await button(page, 'Close controls').click()
  await button(page, 'Cut controls').click()
  await input(page, 'Angle', '41.25')
  await button(page, 'Apply changes').click()
  await expect(field(page, 'Angle')).toHaveValue('41.25')
  await button(page, 'Restore workspace').click()
  await expect(button(page, 'Edit P2')).toContainText('41.25°')
})
test('zooms about the pointer, pans to an adjacent facet and recenters', async ({ page }) => {
  await button(page, 'Solid').click()
  const stone = page.locator('.orbit>.stone')
  const before = (await stone.boundingBox())!
  const pointer = { x: before.x + before.width * 0.66, y: before.y + before.height * 0.54 }
  await page.mouse.move(pointer.x, pointer.y)
  await page.mouse.wheel(0, -170)
  await expect(button(page, 'Pan view')).toBeEnabled()
  // Native wheel coordinates and layout bounds may be snapped to CSS pixels.
  const zoomed = (await stone.boundingBox())!
  expect(Math.abs(zoomed.x + zoomed.width * 0.66 - pointer.x)).toBeLessThan(1)
  expect(Math.abs(zoomed.y + zoomed.height * 0.54 - pointer.y)).toBeLessThan(1)
  const points = await stone.locator('.surface').first().getAttribute('points')
  await button(page, 'Pan view').click()
  const enlarged = (await stone.boundingBox())!
  await page.mouse.move(pointer.x, pointer.y)
  await page.mouse.down()
  await page.mouse.move(pointer.x + 50, pointer.y + 15, { steps: 6 })
  await page.mouse.up()
  const shifted = (await stone.boundingBox())!
  expect(Math.abs(shifted.x - enlarged.x - 50)).toBeLessThanOrEqual(1)
  expect(Math.abs(shifted.y - enlarged.y - 15)).toBeLessThanOrEqual(1)
  await expect(stone.locator('.surface').first()).toHaveAttribute('points', points!)
  await button(page, 'Fit to view').click()
  await expect(button(page, 'Pan view')).toBeDisabled()
  const restored = (await stone.boundingBox())!
  expect(restored.x).toBeCloseTo(before.x, 2)
  expect(restored.y).toBeCloseTo(before.y, 2)
})
test('keeps two competing edits in separate recovery copies', async ({ page, context }) => {
  const second = await context.newPage()
  await second.goto('./')
  await expect(second.locator('.orbit canvas.ready')).toBeVisible()
  await page.bringToFront()
  await input(page, 'Angle', '41.22')
  await button(page, 'Apply changes').click()
  await expect(page.locator('.save-state')).toHaveText('Saved locally')
  await second.bringToFront()
  await input(second, 'Angle', '41.33')
  await button(second, 'Apply changes').click()
  await expect(second.locator('.project-title')).toHaveText('Round Brilliant (copy)')
  await second.reload()
  await expect(field(second, 'Angle')).toHaveValue('41.33')
  await menu(second, 'File', 'Design library')
  await button(second, 'Recent').click()
  const cards = dialog(second).locator('.design-card')
  await expect(cards).toHaveCount(2)
  await cards.nth(1).click()
  await expect(field(second, 'Angle')).toHaveValue('41.22')
  await second.close()
})
test('makes an independent copy, downloads an earlier design and removes only the chosen recent entry', async ({
  page,
}) => {
  await menu(page, 'File', 'Make a copy')
  await expect(page.locator('.project-title')).toHaveText('Round Brilliant (copy)')
  await input(page, 'Angle', '40.9')
  await button(page, 'Apply changes').click()
  await menu(page, 'File', 'Design library')
  await button(page, 'Recent').click()
  const cards = dialog(page).locator('.design-card')
  await expect(cards).toHaveCount(2)
  const previous = await download(page, 'Download Round Brilliant')
  expect(deserialize(previous.bytes.toString()).tiers[2].angle).toBeCloseTo(41.5)
  page.once('dialog', (d) => d.dismiss())
  await button(page, 'Remove Round Brilliant from Recent').click()
  await expect(cards).toHaveCount(2)
  page.once('dialog', (d) => d.accept())
  await button(page, 'Remove Round Brilliant from Recent').click()
  await expect(cards).toHaveCount(1)
  await page.reload()
  await expect(field(page, 'Angle')).toHaveValue('40.90')
  await menu(page, 'File', 'Design library')
  await button(page, 'Recent').click()
  await expect(cards).toHaveCount(1)
  await button(page, 'Copy Round Brilliant (copy)').click()
  await expect(page.locator('.project-title')).toHaveText('Round Brilliant (copy 2)')
})
