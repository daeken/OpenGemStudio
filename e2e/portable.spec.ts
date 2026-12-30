import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'

test('offline document loads its own fonts, rendering and analysis workers', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(85000)
  const requests: string[] = []
  const errors: string[] = []
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) requests.push(req.url())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  const file = testInfo.outputPath('OpenGemStudio.html')
  await page.goto('./')
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  const [app] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Download offline app' }).click(),
  ])
  await app.saveAs(file)
  await context.setOffline(true)
  requests.length = 0
  await page.goto(pathToFileURL(file).href)
  await expect(page.locator('.orbit canvas.ready')).toBeVisible()
  await expect(page.locator('.orbit canvas')).toHaveJSProperty('width', 900)
  expect(
    await page.locator('.brand img').evaluate((el: HTMLImageElement) => el.naturalWidth),
  ).toBeGreaterThan(0)
  expect(
    await page.evaluate(async () => {
      await document.fonts.ready
      return document.fonts.check('12px Inter')
    }),
  ).toBe(true)
  await page.getByRole('button', { name: 'Tools', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Tilt performance' }).click()
  await expect(page.locator('.metrics button').first()).toContainText('%')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Tools', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Manual optimizer' }).click()
  await expect(page.locator('.opt-cells canvas.ready')).toHaveCount(25)
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Animation · GIF' }).click()
  await page.getByRole('spinbutton', { name: 'Frames', exact: true }).fill('4')
  await page.getByRole('spinbutton', { name: 'GIF resolution' }).fill('100')
  const [gif] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download GIF' }).click(),
  ])
  expect(gif.suggestedFilename()).toContain('.gif')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('Export')
  await page.getByRole('menuitem', { name: 'Gem Cut Studio · GCS' }).click()
  const [cut] = await Promise.all([page.waitForEvent('download'), click('Download GCS')])
  await page.getByLabel('Open project file', { exact: true }).setInputFiles({
    name: 'offline.gcs',
    mimeType: 'application/xml',
    buffer: await readFile(await cut.path()),
  })
  await expect(page.locator('.toast')).toContainText('Imported')
  await click('Open Pleochroma optics')
  await expect(page.getByRole('button', { name: 'Download spectral PNG' })).toBeEnabled({
    timeout: 35000,
  })
  await click('Close')
  await click('Export')
  await page.getByRole('menuitem', { name: 'Pleochroma · PSDD' }).click()
  const [native] = await Promise.all([page.waitForEvent('download'), click('Download PSDD')])
  await page.getByLabel('Open project file', { exact: true }).setInputFiles({
    name: 'offline.psdd',
    mimeType: 'application/octet-stream',
    buffer: await readFile(await native.path()),
  })
  await expect(page.locator('.toast')).toContainText(/physical size/)
  await click('Cutting instructions')
  const [sheet] = await Promise.all([page.waitForEvent('download'), click('Download PDF')])
  expect((await readFile(await sheet.path())).toString('ascii', 0, 5)).toBe('%PDF-')
  await click('Close Cutting instructions')
  await click('Help')
  await page.getByRole('menuitem', { name: 'About OpenGemStudio' }).click()
  const [paper] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: /Download research paper/ }).click(),
  ])
  expect(
    (await readFile(await paper.path())).equals(
      await readFile('research/OpenGemStudio-interoperability.pdf'),
    ),
  ).toBe(true)
  expect(requests).toEqual([])
  expect(errors).toEqual([])
})
