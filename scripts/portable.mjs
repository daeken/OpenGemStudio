// Assemble the same compiled studio as a single portable document. Vite
// inlines the render, analysis and export workers. No runtime fetch, eval or server is needed.
import { build } from 'vite'
import { readFile, writeFile, readdir } from 'node:fs/promises'

const dist = new URL('../dist/', import.meta.url)
const read = async (name) => readFile(new URL(name, dist))
const base64 = (type, buffer) => 'data:' + type + ';base64,' + buffer.toString('base64')
let html = String(await read('index.html'))
const [moduleTag, scriptPath] = html.match(/<script [^>]*src="([^"]+)"[^>]*><\/script>/) ?? []
const [cssTag, cssPath] = html.match(/<link rel="stylesheet" [^>]*href="([^"]+)"[^>]*>/) ?? []
if (!scriptPath || !cssPath) throw new Error('Unexpected Vite entry point')
let css = String(await read(cssPath))
// Hosted builds load the PDF module (and other optional tools) lazily.
// Re-bundle to a single in-memory entry point so file:// needs no imports.
const built = await build({
  logLevel: 'error',
  build: { write: false, rolldownOptions: { output: { codeSplitting: false } } },
})
const chunks = (Array.isArray(built) ? built : [built])
  .flatMap((out) => out.output)
  .filter((s) => s.type === 'chunk')
if (chunks.length !== 1 || chunks[0].dynamicImports.length)
  throw Error('Offline app must have one self-contained script.')
const js = chunks[0].code
for (const [match, path] of css.matchAll(/url\(["']?([^"')]+\.woff2)["']?\)/g)) {
  const file = await readFile(new URL(path, new URL(cssPath, dist)))
  css = css.replaceAll(match, () => 'url(' + base64('font/woff2', file) + ')')
}
const license = String(await readFile(new URL('../LICENSE', dist)))
await writeFile(new URL('LICENSE.txt', dist), license)
await writeFile(
  new URL('interoperability.pdf', dist),
  await readFile(new URL('../research/OpenGemStudio-interoperability.pdf', import.meta.url)),
)
const paper = base64('application/pdf', await read('interoperability.pdf'))
const notices = String(await read('THIRD_PARTY_NOTICES.txt'))
const icon = base64('image/svg+xml', await read('gem.svg'))
const assets = await readdir(new URL('assets/', dist))
for (const [engine, name] of [
  ['optics', 'pleochroma'],
  ['psdd', 'psdd'],
  ['jewelry', 'jewelry'],
  ['manifold', 'manifold'],
]) {
  const wasm = assets.find(
    (f) => f.startsWith(name + (engine === 'manifold' ? '-' : '_bg-')) && f.endsWith('.wasm'),
  )
  if (!wasm) throw new Error(name + ' missing from build')
  const bytes = (await read('assets/' + wasm)).toString('base64')
  html = html.replace(
    '<head>',
    () =>
      '<head>\n    <script type="application/octet-stream" id="ogs-' +
      engine +
      '">' +
      bytes +
      '</script>',
  )
}
html = html
  .replace(/<link[^>]+rel="modulepreload"[^>]*>/g, '')
  .replace('<head>', () => '<head>\n    <meta name="ogs-portable" content="true" />')
  .replace(cssTag, () => '<style>' + css + '</style>')
  .replace(
    moduleTag,
    () => '<script type="module">' + js.replaceAll(/<\/script/gi, '<\\/script') + '</script>',
  )
  .replaceAll('./gem.svg', () => icon)
  .replaceAll('./interoperability.pdf', () => paper)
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

// Keep install links and absolute sharing metadata out of the file:// copy.
// A fork or a subdirectory build can set its own URL, or simply omit it.
const head = [
  '<link rel="manifest" href="./site.webmanifest" />',
  '<link rel="apple-touch-icon" sizes="180x180" href="./icon-180.png" />',
  '<meta name="apple-mobile-web-app-title" content="OpenGemStudio" />',
]
if (process.env.OGS_SITE_URL) {
  const site = new URL(process.env.OGS_SITE_URL)
  if (
    site.protocol !== 'https:' ||
    site.username ||
    site.password ||
    site.search ||
    site.hash ||
    !site.pathname.endsWith('/')
  )
    throw new Error('Set OGS_SITE_URL to an HTTPS directory URL ending with a slash.')
  const attr = (value) =>
    value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
  const preview = await readFile(new URL('../docs/studio.png', import.meta.url))
  await writeFile(new URL('preview.png', dist), preview)
  head.push(
    '<link rel="canonical" href="' + attr(site.href) + '" />',
    '<meta name="twitter:card" content="summary_large_image" />',
  )
  const graph = {
    type: 'website',
    url: site.href,
    title: 'OpenGemStudio',
    description:
      'Design gemstones and jewelry, compare crystal optics with Pleochroma and print cutting sheets. Free and open source in your browser.',
    image: new URL('preview.png', site).href,
    'image:type': 'image/png',
    'image:width': String(preview.readUInt32BE(16)),
    'image:height': String(preview.readUInt32BE(20)),
    'image:alt': 'OpenGemStudio showing a faceted stone, its cutting sequence and mast controls.',
  }
  for (const [key, value] of Object.entries(graph)) {
    head.push('<meta property="og:' + key + '" content="' + attr(value) + '" />')
  }
}
const hosted = String(await read('index.html'))
await writeFile(
  new URL('index.html', dist),
  hosted.replace('</head>', () => head.join('\n    ') + '\n  </head>'),
)
