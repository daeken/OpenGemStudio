// Assemble the same compiled studio as a single portable document. Vite
// inlines the render, analysis and export workers. No runtime fetch, eval or server is needed.
import { readFile, writeFile } from 'node:fs/promises'

const dist = new URL('../dist/', import.meta.url)
const read = async (name) => readFile(new URL(name, dist))
const base64 = (type, buffer) => 'data:' + type + ';base64,' + buffer.toString('base64')
let html = String(await read('index.html'))
const [moduleTag, scriptPath] = html.match(/<script [^>]*src="([^"]+)"[^>]*><\/script>/) ?? []
const [cssTag, cssPath] = html.match(/<link rel="stylesheet" [^>]*href="([^"]+)"[^>]*>/) ?? []
if (!scriptPath || !cssPath) throw new Error('Unexpected Vite entry point')
let css = String(await read(cssPath))
const js = String(await read(scriptPath))
for (const [match, path] of css.matchAll(/url\(["']?([^"')]+\.woff2)["']?\)/g)) {
  const file = await readFile(new URL(path, new URL(cssPath, dist)))
  css = css.replaceAll(match, () => 'url(' + base64('font/woff2', file) + ')')
}
const license = String(await readFile(new URL('../LICENSE', dist)))
await writeFile(new URL('LICENSE.txt', dist), license)
const notices = String(await read('THIRD_PARTY_NOTICES.txt'))
const icon = base64('image/svg+xml', await read('gem.svg'))
html = html
  .replace('<head>', () => '<head>\n    <meta name="ogs-portable" content="true" />')
  .replace(cssTag, () => '<style>' + css + '</style>')
  .replace(
    moduleTag,
    () => '<script type="module">' + js.replaceAll(/<\/script/gi, '<\\/script') + '</script>',
  )
  .replaceAll('./gem.svg', () => icon)
  .replaceAll('./THIRD_PARTY_NOTICES.txt', () =>
    base64('text/plain', Buffer.from(license + '\n' + notices)),
  )
  .replace(
    '</body>',
    () => '<!--\n' + (license + '\n' + notices).replaceAll('--', '—') + '\n-->\n</body>',
  )
if (html.includes('src="./assets/') || html.includes('href="./assets/') || css.includes('url(./'))
  throw new Error('Unresolved dependency in the portable app')
await writeFile(new URL('OpenGemStudio.html', dist), html)
console.log('Built dist/OpenGemStudio.html for offline use.')
