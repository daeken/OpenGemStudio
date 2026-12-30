// Render the studio's source SVG at each required size. The opaque margin
// leaves room for platform icon masks. The PNGs are committed so regular
// builds need neither a browser binary nor an online image service.
import { chromium } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'

const assets = new URL('../public/', import.meta.url)
const mark = await readFile(new URL('gem.svg', assets), 'utf8')
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 })
  await page.setContent(
    '<style>body{margin:0;background:#101319;display:grid;place-items:center;height:100vh}svg{width:78%;height:auto}</style>' +
      mark,
  )
  for (const side of [180, 192, 512]) {
    await page.setViewportSize({ width: side, height: side })
    const png = await page.screenshot({ type: 'png' })
    await writeFile(new URL('icon-' + side + '.png', assets), png)
  }
} finally {
  await browser.close()
}
