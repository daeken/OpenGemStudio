import { expect, it } from 'vitest'
import {
  applyCatalog,
  droppedCollection,
  diagramNumber,
  folderEntries,
  readIndex,
  readStore,
} from '../src/exchange/catalog'
import { decode } from './optics-module'
import { octahedron, lineArt } from './illustrations'
import { exchangeFile } from '../src/exchange/write'
import { brilliant } from '../src/core/designs'

function syntheticIndex() {
  const header = 32 * 4 + 1,
    size = 1 + 6 + 20 + 15
  const buf = new Uint8Array(header + size * 3 + 1)
  const view = new DataView(buf.buffer)
  buf[0] = 3
  view.setUint16(8, header, true)
  view.setUint16(10, size, true)
  view.setUint32(4, 3, true)
  const put = (i: number, s: string) => buf.set(new TextEncoder().encode(s), i)
  for (const [i, name] of ['PCNO', 'NAME', 'SHAPE'].entries()) {
    const pos = 32 + i * 32
    put(pos, name)
    buf[pos + 11] = 67
    buf[pos + 16] = [6, 20, 15][i]
  }
  buf[header - 1] = 13
  buf[buf.length - 1] = 26
  for (const [i, name] of ['Amber', 'Garnet', 'Spinel'].entries())
    put(
      header + i * size,
      (i === 1 ? '*' : ' ') + '01.00' + (i + 1) + name.padEnd(20) + 'Round'.padEnd(15),
    )
  return buf
}
const text = (s: string) => new TextEncoder().encode(s)
const schedule = (number: string) =>
  exchangeFile({ ...brilliant(), title: number + ' Test' }, 'asc').bytes
it('parses a synthetic dBASE III table in field order and skips deleted rows', () => {
  const rows = readIndex(syntheticIndex())
  expect(rows).toHaveLength(2)
  expect(rows[0]).toMatchObject({ title: 'Amber', number: '01.001', shape: 'Round' })
  expect(rows[1].title).toBe('Spinel')
  expect(diagramNumber('Stone 02-011.asc')).toBe('02.011')
  expect(diagramNumber('Stone 102-011.asc')).toBe('')
})
it('rejects truncated field directories and records', () => {
  const bytes = syntheticIndex()
  expect(() => readIndex(bytes.slice(0, 42))).toThrow()
  bytes[48] = 255
  expect(() => readIndex(bytes)).toThrow(/column/)
})
it('extracts only recognizable text schedules from a synthetic store', () => {
  const a = schedule('01.001'),
    b = schedule('01.003')
  const bytes = Uint8Array.from([3, 156, 0, ...a, 0, 0, 255, ...b, 0, 123])
  const cuts = readStore(bytes)
  expect(cuts.map((c) => c.name)).toEqual(['01.001 Test.asc', '01.003 Test.asc'])
  expect(decode('asc', cuts[0].bytes).design.title).toBe('01.001 Test')
  expect(readStore(text('g 96 0\r\na -45 0.4 1 2 3\r\n'))).toHaveLength(1)
  expect(readStore(text('placeholder'))).toHaveLength(0)
})
it('keeps catalog-only rows separate from available cuts and opaque archives', async () => {
  const entries = await folderEntries(
    [
      new File([syntheticIndex()], 'DLIST.DBF'),
      new File([schedule('01.001')], 'GASC0101.STO'),
      new File([text('placeholder')], 'GASC0201.STO'),
      new File([text('')], 'irrelevant.txt'),
    ],
    new AbortController().signal,
  )
  expect(entries).toHaveLength(3)
  expect(entries[0].row?.title).toBe('Amber')
  expect(entries[0].file?.name).toBe('01.001 Test.asc')
  expect(entries.find((e) => !!e.issue)?.issue).toMatch(/placeholder/)
  const catalog = entries.find((e) => e.row?.title === 'Spinel')
  expect(catalog?.row?.number).toBe('01.003')
  expect(catalog?.file).toBeUndefined()
})
import { readDirectory } from '../src/exchange/store'
import { storedZip } from '../src/exchange/zip'

// Synthetic store built without any archived designs or copied directory data.
function makeStore(
  cuts = ['PC01002.ASC', 'PC01002A.ASC'].map((name, i) => ({
    name,
    body: schedule('01.002' + (i ? 'A' : '')),
  })),
) {
  const toc = 12 + cuts.reduce((t, c) => t + c.body.length, 0)
  const buf = new Uint8Array(toc + 12 + cuts.reduce((t, c) => t + c.name.length + 18, 0))
  const v = new DataView(buf.buffer)
  v.setUint32(0, 0x01234567, true)
  v.setUint16(4, 1001, true)
  v.setUint32(6, toc, true)
  v.setUint16(10, cuts.length, true)
  buf.set(buf.subarray(0, 12), toc)
  let pos = 12,
    index = toc + 12
  for (const { name, body } of cuts) {
    buf.set(body, pos)
    v.setUint32(index, pos, true)
    v.setUint32(index + 4, body.length, true)
    v.setUint32(index + 8, 0x23451234, true)
    v.setUint16(index + 16, name.length, true)
    buf.set(text(name), index + 18)
    pos += body.length
    index += 18 + name.length
  }
  return { buf, toc }
}
it('uses DataVue II record boundaries including variant suffixes', () => {
  const { buf } = makeStore()
  const cuts = readStore(buf)
  expect(cuts.map((c) => c.name)).toEqual(['PC01002.ASC', 'PC01002A.ASC'])
  expect(cuts.map((c) => diagramNumber(c.name))).toEqual(['01.002', '01.002A'])
  expect(diagramNumber('01.002a')).toBe('01.002A')
  expect(cuts[0].bytes).toEqual(schedule('01.002'))
  expect(cuts[1].stamp).toBe(0x23451234)
})
it('rejects malformed stores without falling through to text heuristics', () => {
  const { buf, toc } = makeStore()
  expect(() => readDirectory(buf.slice(0, -1))).toThrow()
  const copy = buf.slice()
  copy[toc] ^= 1
  expect(() => readStore(copy)).toThrow(/inconsistent/)
  new DataView(buf.buffer).setUint32(toc + 16, 0x7fffffff, true)
  expect(() => readStore(buf)).toThrow(/boundaries/)
})

it('keeps an earlier shared image and repeated citations under separate headings', async () => {
  const db = syntheticIndex()
  db.fill(0, 96, 107)
  db.set(text('BMP_FILE'), 96)
  const size = 42,
    start = 129
  for (const i of [0, 1, 2]) {
    db[start + size * i] = 32
    db.set(text('GG01003.THB'.padEnd(15)), start + 27 + size * i)
  }
  db.set(text('01.003'), start + size + 1)
  const entries = await folderEntries(
    [new File([db], 'DLIST.DBF'), new File([schedule('01.003')], 'PC01003.ASC')],
    new AbortController().signal,
  )
  expect(entries.map((e) => e.row?.title)).toEqual(['Amber', 'Garnet', 'Spinel'])
  expect(entries.map((e) => e.version)).toEqual(['Shared source', undefined, 'Shared source'])
  expect(entries.every((e) => e.file === entries[0].file)).toBe(true)
  expect(entries.map((e) => e.row?.imageMatch)).toEqual([true, undefined, undefined])
})
it('does not assign an unrelated folder’s title to a design or drop its outline', async () => {
  const file = (path: string, data: Uint8Array<ArrayBuffer>) =>
    Object.assign(new File([data], path.split('/').at(-1)!), { webkitRelativePath: path })
  const entries = await folderEntries(
    [
      file('A/DLIST.DBF', syntheticIndex()),
      file('B/PC01001.ASC', schedule('01.001')),
      file('B/PC46002.ASC', schedule('46.002')),
    ],
    new AbortController().signal,
  )
  expect(entries).toHaveLength(4)
  expect(entries.find((e) => e.row?.title === 'Amber')?.file).toBeUndefined()
  expect(entries.find((e) => e.file?.name === 'PC46002.ASC')?.row?.shape).toEqual('46 · Coffin')
})

it('binds a custom light only within its collection and handles duplicate names', async () => {
  const bundle = (name: string, duplicate: boolean) => {
    const archive = storedZip([
      { path: 'Designs/Cut.gcs', bytes: text('data') },
      { path: 'LightingModels/Flûte.png', bytes: text(name) },
      ...(duplicate ? [{ path: 'LightingModels/FLÛTE.png', bytes: text('other') }] : []),
    ])
    return new File([archive], name + '.zip')
  }
  const [a, b] = await folderEntries(
    [bundle('A', false), bundle('B', true)],
    new AbortController().signal,
  )
  expect(await a.lights?.get('flûte.png')?.text()).toBe('A')
  expect(b.lights?.get('flûte.png')).toBeNull()
  expect(() => storedZip([{ path: '../path', bytes: text('bad') }])).toThrow()
})

it('uses the dBASE attribution only on a direct match and retains the original heading', () => {
  const source = exchangeFile(
    { ...brilliant(), title: 'PC01003', author: 'February issue' },
    'asc',
  ).bytes
  const row = {
    number: '01.003',
    shape: 'Round',
    title: 'Sunrise',
    author: 'A. Cutter',
    reference: 'Journal 57',
    remarks: 'Use quartz',
    description: 'Entry',
  }
  const direct = decode('asc', source),
    inferred = decode('asc', source)
  applyCatalog(direct, 'PC01003.ASC', row)
  expect(direct.design.author).toBe('A. Cutter')
  expect(direct.design.details?.info.header1).toBe('February issue')
  expect(direct.design.details?.credits?.source_citation).toBe(
    'DataVue II 01.003 · Journal 57 · Catalog note · Use quartz',
  )
  applyCatalog(inferred, 'PC01003.ASC', { ...row, number: '01.004', imageMatch: true })
  expect(inferred.design.author).toBe('')
  expect(inferred.design.details?.info.header1).toBe('February issue')
  expect(inferred.design.details?.credits?.source_citation).toContain('Catalog designer A. Cutter')
  expect(inferred.design.exchange?.warnings?.[0]).toContain('image name')
  expect(inferred.warnings[0]).toContain('01.004')
})

it('consumes all batches of a dropped folder and preserves relative light names', async () => {
  const candidate = (name: string) => {
    const file = new File(['data'], name)
    return { name, isFile: true, file: (ok: (f: File) => void) => ok(file) }
  }
  const many = Array.from({ length: 100 }, (_, i) => candidate('ignore-' + i + '.txt'))
  const dir = (name: string, batches: unknown[][]) => ({
    name,
    isDirectory: true,
    createReader: () => ({
      readEntries: (cb: (entries: unknown[]) => void) => cb(batches.shift() ?? []),
    }),
  })
  const root = dir('Cutting', [
    many,
    [
      dir('Designs', [[candidate('Gem.gcs')]]),
      dir('LightingModels', [[candidate('Dawn.png')]]),
      candidate('ignored.png'),
    ],
  ])
  const transfer = {
    files: [],
    items: [{ kind: 'file', webkitGetAsEntry: () => root }],
  } as unknown as DataTransfer
  const { files, folder } = await droppedCollection(transfer, new AbortController().signal)
  expect(folder).toBe(true)
  expect(files.map((f) => f.name)).toEqual(['Gem.gcs', 'Dawn.png'])
  const [entry] = await folderEntries(files, new AbortController().signal)
  expect(entry.path).toEqual('Cutting/Designs/Gem.gcs')
  expect(entry.lights?.get('dawn.png')?.name).toEqual('Dawn.png')
})
it('keeps regular drops usable without the folder entry API', async () => {
  const file = new File(['data'], 'gem.asc')
  const transfer = { files: [file], items: [{ kind: 'file' }] } as unknown as DataTransfer
  const { files, folder } = await droppedCollection(transfer, new AbortController().signal)
  expect(files[0]).toBe(file)
  expect(folder).toBe(false)
})

it('pairs original stored drawings with their cuts and retains drawings for rows with no cut', async () => {
  const db = syntheticIndex()
  db.fill(0, 96, 107)
  db.set(text('BMP_FILE'), 96)
  db.set(text('GG01001.THB'.padEnd(15)), 129 + 27)
  db.set(text('GX01003.WMF'.padEnd(15)), 129 + 27 + 2 * 42)
  const { buf } = makeStore([
    { name: 'PC01001.THB', body: octahedron() },
    { name: 'GX01003.WMF', body: lineArt(true) },
  ])
  const images: import('../src/exchange/catalog').FolderEntry[] = []
  const entries = await folderEntries(
    [
      new File([db], 'DLIST.DBF'),
      new File([buf], 'GTHB.STO'),
      new File([schedule('01.001')], 'PC01001.ASC'),
    ],
    new AbortController().signal,
    images,
  )
  expect(entries).toHaveLength(2)
  expect(images).toHaveLength(2)
  expect(entries[0].artwork?.name).toBe('PC01001.THB')
  expect(images[0].file).toBe(entries[0].file)
  expect(images[0].row?.title).toBe('Amber')
  expect(entries[1].artwork?.name).toBe('GX01003.WMF')
  expect(entries[1].file).toBeUndefined()
  expect(images[1].row?.title).toBe('Spinel')
  expect(images[1].file).toBeUndefined()
  const standalone = await folderEntries(
    [new File([buf], 'store.sto')],
    new AbortController().signal,
  )
  expect(standalone.map((e) => e.artwork?.name)).toEqual(['PC01001.THB', 'GX01003.WMF'])
  expect(standalone.every((e) => !e.file)).toBe(true)
})

it('matches drawing revisions by stamp and keeps the catalog WMF link independent', async () => {
  const db = syntheticIndex()
  db.fill(0, 96, 107)
  db.set(text('BMP_FILE'), 96)
  db.set(text('GX01001.WMF'.padEnd(15)), 129 + 27)
  const files = [new File([db], 'DLIST.DBF')]
  for (const revision of [0, 1]) {
    const { buf, toc } = makeStore([
      { name: 'PC01001.ASC', body: schedule('01.001') },
      { name: 'PC01001.THB', body: octahedron() },
      { name: 'GX01001.WMF', body: lineArt(true) },
    ])
    const view = new DataView(buf.buffer)
    let cursor = toc + 12
    for (let i = 0; i < 3; i++) {
      view.setUint32(cursor + 8, 0x23451234 + revision, true)
      cursor += 18 + view.getUint16(cursor + 16, true)
    }
    files.push(new File([buf], 'Store' + revision + '.sto'))
  }
  const images: import('../src/exchange/catalog').FolderEntry[] = []
  const entries = await folderEntries(files, new AbortController().signal, images)
  expect(images).toHaveLength(4)
  const latest = entries.find((e) => e.version === 'Latest')!
  for (const pic of images) {
    const byStamp = entries.find((e) => e.stamp === pic.stamp)!
    expect(pic.row?.title).toBe('Amber')
    expect(pic.file).toBe(byStamp.file)
    if (pic.artwork?.name.endsWith('.THB')) expect(byStamp.artwork).toBe(pic.artwork)
  }
  expect(latest.stamp).toEqual(0x23451235)
})
it('marks a single inferred WMF match and leaves ambiguous alternatives unlinked', async () => {
  const pictures: import('../src/exchange/catalog').FolderEntry[] = []
  const files = [
    new File([lineArt(true)], 'GX01001.WMF'),
    new File([schedule('01.001W')], 'PC01001W.ASC'),
  ]
  await folderEntries(files, new AbortController().signal, pictures)
  expect(pictures[0].file).toBe(files[1])
  expect(pictures[0].artworkInferred).toBe(true)
  pictures.length = 0
  files.push(new File([schedule('01.001')], 'PC01001.ASC'))
  await folderEntries(files, new AbortController().signal, pictures)
  expect(pictures[0].file).toBeUndefined()
})

it('enumerates only relevant files, preserves lighting scope and honors cancellation', async () => {
  const { directoryFiles } = await import('../src/exchange/catalog')
  const reads: string[] = []
  const file = (name: string) => ({
    kind: 'file',
    name,
    getFile: async () => {
      reads.push(name)
      return new File([name], name)
    },
  })
  const dir = (name: string, entries: unknown[]) => ({
    kind: 'directory',
    name,
    async *values() {
      yield* entries
    },
  })
  const root = dir('Gems', [
    dir('.hidden', [file('hidden.gcs')]),
    file('unrelated.txt'),
    file('photo.png'),
    dir('Designs', [file('Study.gcs')]),
    dir('LightingModels', [file('Sky.png')]),
  ]) as unknown as import('../src/exchange/catalog').DesignFolder
  const abort = new AbortController()
  const files = await directoryFiles(root, abort.signal)
  expect(reads).toEqual(['Study.gcs', 'Sky.png'])
  const [entry] = await folderEntries(files, abort.signal)
  expect(entry.path).toBe('Gems/Designs/Study.gcs')
  expect(entry.lights?.get('sky.png')).toBe(files[1])
  abort.abort()
  await expect(directoryFiles(root, abort.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(reads).toHaveLength(2)
})
