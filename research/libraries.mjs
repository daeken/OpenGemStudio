// Exercise the real, offline file pickers and downloads without mutating the source directory.
import { chromium } from '@playwright/test'
import { readdir, mkdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'

const args = process.argv.slice(2)
if (args.length !== 2)
  throw Error('Usage: node research/libraries.mjs "Gem Cut Studio" new-output-directory')
const [source, dest] = args.map((x) => resolve(x))
const folder = join(source, 'LightingModels')
const pngs = (await readdir(folder)).filter((n) => n.toLowerCase().endsWith('.png')).sort()
if (!pngs.length) throw Error('No LightingModels PNGs found.')
await mkdir(dest)
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  await page.goto(new URL('../dist/OpenGemStudio.html', import.meta.url).href)
  const choose = (name, role = 'button') => page.getByRole(role, { name, exact: true }).click()
  async function download(button, name) {
    const [item] = await Promise.all([page.waitForEvent('download'), choose(button)])
    await item.saveAs(join(dest, name))
  }
  await choose('Tools')
  await choose('Material and lighting', 'menuitem')
  await page.getByRole('dialog').getByRole('button', { name: 'Library', exact: true }).click()
  await page
    .getByLabel('Import materials XML', { exact: true })
    .setInputFiles(join(source, 'materials.xml'))
  await page.getByLabel('Imported material', { exact: true }).waitFor()
  await download('Download materials XML', 'materials.xml')
  await choose('Lighting')
  for (const file of pngs) {
    await page.getByLabel('Load GCS light PNG', { exact: true }).setInputFiles(join(folder, file))
    await page.getByText(file.slice(0, -4) + ' · 256', { exact: false }).waitFor()
    await download('RGB PNG', file)
  }
} finally {
  await browser.close()
}
