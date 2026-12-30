// Keep the standalone app and hosted app on the same notices, even without
// a local Rust installation. Rebuild this list with the WebAssembly adapter.
import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'

const command = (name, args) =>
  execFileSync(name, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim()
const read = (...p) =>
  readFileSync(join(...p), 'utf8')
    .replaceAll('\r', '')
    .replace(/[ \t]+$/gm, '')
    .trim()
const { packages } = JSON.parse(
  command('cargo', [
    'metadata',
    '--locked',
    '--all-features',
    '--format-version',
    '1',
    '--filter-platform',
    'wasm32-unknown-unknown',
    '--manifest-path',
    'optics/Cargo.toml',
  ]),
)
const grouped = new Map()
for (const p of packages.filter((p) => p.source).sort((a, b) => (a.name < b.name ? -1 : 1))) {
  let root = dirname(p.manifest_path)
  // cut-core v0.12.4 omits the workspace license in the crate tarball.
  // The renderer tarball from the very same MIT workspace commit includes it.
  if (p.name === 'pleochroma-cut-core' && !existsSync(join(root, 'LICENSE'))) {
    const other = packages.find(
      (q) =>
        q.name === 'pleochroma' &&
        q.repository === p.repository &&
        q.version === p.version &&
        q.license === p.license,
    )
    const commit = (dir) => JSON.parse(read(dir, '.cargo_vcs_info.json')).git.sha1
    if (!other || !commit(root) || commit(root) !== commit(dirname(other.manifest_path)))
      throw Error('Verify the Pleochroma workspace license.')
    root = dirname(other.manifest_path)
  }
  if (!p.license?.includes('MIT')) throw Error('Review license for ' + p.name)
  const mit = read(
    root,
    ['LICENSE-MIT', 'LICENSE-MIT.md', 'LICENSE'].find((name) => existsSync(join(root, name))),
  )
  if (!/Permission is hereby granted/i.test(mit)) throw Error('Review license text for ' + p.name)
  const unicode = p.license.includes('Unicode-3.0') ? '\n\n' + read(root, 'LICENSE-UNICODE') : ''
  const license = mit + unicode
  if (!grouped.has(license)) grouped.set(license, [])
  grouped
    .get(license)
    .push(p.name + ' ' + p.version + '  https://crates.io/crates/' + p.name + '/' + p.version)
}
const std = read(
  command('rustc', ['--print', 'sysroot']),
  'share',
  'doc',
  'rust',
  'licenses',
  'MIT.txt',
).replace(
  '<year> <copyright holders>',
  'The Rust Project Developers (https://thanks.rust-lang.org)',
)
const version = command('rustc', ['--version']).split(' ')[1]
writeFileSync(
  'optics/NOTICES.txt',
  [
    'OpenGemStudio optics and design exchange',
    'Pleochroma, pleochroma-formats and pleochroma-cut-core by suitable-name\nhttps://github.com/suitable-name/pleochroma',
    'Rust Standard Library ' +
      version +
      '\nhttps://doc.rust-lang.org/' +
      version +
      '/std/\nIncludes Unicode data © 1991–2024 Unicode, Inc. See the Unicode license below.',
    std,
    ...Array.from(
      grouped,
      ([license, names]) => '--- ' + names.join('\n    ') + ' ---\n\n' + license,
    ),
  ].join('\n\n') + '\n',
)
