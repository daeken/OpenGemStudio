import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'

test('offline document loads its own fonts, rendering and analysis workers', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(175000)
  const requests: string[] = []
  const errors: string[] = []
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) requests.push(req.url())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  const file = testInfo.outputPath('OpenGemStudio.html')
  await page.goto('./')
  const installLinks = page.locator('head link[rel=manifest],head link[rel=apple-touch-icon]')
  await expect(installLinks).toHaveCount(2)
  const manifestPath = await page.locator('link[rel=manifest]').getAttribute('href')
  const manifestUrl = new URL(manifestPath!, page.url())
  const info = await page.request.get(manifestUrl.href)
  expect(info.ok()).toBe(true)
  const manifest = await info.json()
  expect(manifest.name).toBe('OpenGemStudio')
  for (const path of [manifest.start_url, manifest.scope]) {
    expect(new URL(path, manifestUrl).href).toBe(new URL('./', page.url()).href)
  }
  const icons = new Map<string, number>()
  for (const icon of manifest.icons)
    icons.set(new URL(icon.src, manifestUrl).href, parseInt(icon.sizes))
  icons.set(
    new URL((await page.locator('link[rel=apple-touch-icon]').getAttribute('href'))!, page.url())
      .href,
    180,
  )
  expect([...icons.values()].sort()).toEqual([180, 192, 512])
  for (const [url, side] of icons) {
    const image = await page.request.get(url)
    expect(image.ok()).toBe(true)
    const pixels = await image.body()
    expect(pixels.toString('ascii', 1, 4)).toBe('PNG')
    expect(pixels.readUInt32BE(16)).toBe(side)
    expect(pixels.readUInt32BE(20)).toBe(side)
  }
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  const [app] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Download offline app' }).click(),
  ])
  await app.saveAs(file)
  await context.setOffline(true)
  requests.length = 0
  await page.goto(pathToFileURL(file).href)
  await expect(installLinks).toHaveCount(0)
  await expect(page.locator('link[rel=canonical], meta[property="og:image"]')).toHaveCount(0)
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
  await page.getByRole('button', { name: 'Pleochroma tilt' }).click()
  await expect(page.locator('.optical-values strong').first()).toContainText('%', {
    timeout: 45000,
  })
  const exportCurve = page.getByRole('button', { name: 'CSV', exact: true })
  await expect(exportCurve).toBeEnabled({ timeout: 92000 })
  const [curve] = await Promise.all([page.waitForEvent('download'), exportCurve.click()])
  const rows = (await readFile(await curve.path(), 'utf8')).trim().split(/\r?\n/)
  expect(rows[0]).toContain('tilt_deg')
  expect(rows).toHaveLength(42)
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
