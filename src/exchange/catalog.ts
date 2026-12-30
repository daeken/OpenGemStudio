import { fileKind, type Opened } from './read'
import { isArtwork } from './artwork'
import type { LightFiles } from './lighting'
import { readDirectory, type RecordFile } from './store'
import { readZip, type ArchivedFile } from './zip'

export interface CatalogRow {
  number: string
  title: string
  shape: string
  description: string
  image?: string
  author?: string
  reference?: string
  remarks?: string
  imageMatch?: boolean
  gear?: string
  ratio?: string
  facets?: string
}
export interface FolderEntry {
  file?: File
  artwork?: File
  artworkInferred?: boolean
  row?: CatalogRow
  path: string
  folder: string
  lights?: LightFiles
  issue?: string
  stamp?: number
  number?: string
  version?: string
}
const latin = new TextDecoder('windows-1252')
const lookup = (s: string) => s.replace(/\0/g, '').trim()
export function diagramNumber(text: string) {
  const match =
    text.match(/(?:^|\D)(\d\d)[.-](\d{3})([a-z]?)(?:[^a-z\d]|$)/i) ??
    text.match(/^(?:pc|gg|gx)(\d\d)(\d{3})([a-z\d]?)\.(?:asc|thb|wmf)$/i)
  return match ? match[1] + '.' + match[2] + (match[3] || '').toUpperCase() : ''
}
// Outline numbers are stable even in collections with no names for shapes.
const outlines = [
  'Round',
  'Oval',
  'Marquise / navette',
  'Emerald',
  'Pear',
  'Rectangle',
  'Square emerald',
  'Antique cushion',
  'Square antique cushion',
  'Heart',
  'Square',
  'Baguette',
  'Cushion triangle',
  'Triangle',
  'Old mine',
  'Cut corner triangle',
  'Barrel',
  'Kite',
  'Keystone',
  'Semi-navette',
  'Octagon',
  'Whistle',
  'Shield',
  'Trapeze',
  'Tapered pentagon',
  'Calf’s head',
  'Epaulette',
  'Hexagon',
  'Lozenge',
  'Pentagon',
  'Bullet',
  'Fan',
  'Rhomboid',
  'Star',
  'Window',
  'Navette oval',
  'Heptagon',
  'Nonagon',
  'Undecagon',
  'Long hexagon',
  'Long octagon',
  'Decagon',
  'Small freeform',
  'Large freeform',
  'Dodecagon',
  'Coffin',
]
const shapeCode = (id: string) => {
  if (!id) return 'Unclassified'
  const n = id.split('.')[0],
    name = outlines[Number(n) - 1]
  return name ? n + ' · ' + name : 'Outline ' + n
}

/** dBASE III/IV tables describe their columns in the header. Do not assume a
 * particular DataVue distribution, field order, record size or drive letter. */
export function readIndex(data: Uint8Array): CatalogRow[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  if (data.length < 33) throw new Error('Incomplete dBASE header.')
  const count = view.getUint32(4, true),
    start = view.getUint16(8, true),
    size = view.getUint16(10, true)
  if (
    start < 33 ||
    start > data.length ||
    size < 2 ||
    count > 60000 ||
    start + size * count > data.length
  )
    throw new Error('Invalid dBASE record sizes or count.')
  const fields: { name: string; offset: number; width: number; type: string }[] = []
  let offset = 1,
    cursor = 32
  for (; cursor < start && data[cursor] !== 13; cursor += 32) {
    if (cursor + 32 >= start || fields.length >= 255)
      throw new Error('Malformed dBASE field directory.')
    const name = lookup(latin.decode(data.subarray(cursor, cursor + 11))).toUpperCase()
    const width = data[cursor + 16],
      type = String.fromCharCode(data[cursor + 11])
    if (!width || offset + width > size) throw new Error('A column extends past its dBASE record.')
    fields.push({ name, width, offset, type })
    offset += width
  }
  if (!fields.length || data[cursor] !== 13) throw new Error('Missing dBASE field terminator.')
  const rows: CatalogRow[] = []
  for (let i = 0; i < count; i++) {
    const pos = start + size * i
    if (data[pos] === 42) continue
    const values = fields.map((f) => {
      const at = pos + f.offset
      if (f.type === 'I' && f.width === 4) return String(view.getInt32(at, true))
      return 'CNFD'.includes(f.type) ? lookup(latin.decode(data.subarray(at, at + f.width))) : ''
    })
    const pick = (pattern: RegExp) => values[fields.findIndex((f) => pattern.test(f.name))] || ''
    const description = values.filter(Boolean).join(' · ').slice(0, 600)
    if (!description) continue
    const shape = pick(/^(?:SHAPE|OUTLINE|CLASS|TYPE|SHP|SHAPENO|SHAPENUM|D_SHAPE)$/)
    const seq = pick(/^(?:SEQ|NUM|NO|DNO|DESIGNNO|NUMBER|DESIGNNUM|DESIGN_NO)$/)
    const code = pick(/^(?:D_CODE|PC|PCNO|P_C|PCNUM|ID|CODE|DNUM|DESIGNID)$/)
    const compact = code.match(/^\d{5}$/)?.[0]
    const number =
      diagramNumber(code) ||
      diagramNumber(description) ||
      (compact
        ? compact.slice(0, 2) + '.' + compact.slice(2)
        : /^\d{1,2}$/.test(shape) && /^\d{1,3}$/.test(seq)
          ? shape.padStart(2, '0') + '.' + seq.padStart(3, '0')
          : '')
    const title =
      pick(/^(?:NAME|TITLE|DESIGN|DNAME|DESNAME|DESIGNNAME|D_TITLE|CUTNAME|D_NAME)$/) ||
      values.find((v) => v.length > 5 && /[a-zA-Z]/.test(v)) ||
      number ||
      'Record ' + (i + 1)
    rows.push({
      number,
      title,
      description,
      shape: shape && !/^\d+$/.test(shape) ? shape : shapeCode(number),
      image: pick(/^BMP_FILE$/),
      author: pick(/^D_DESIGNER$/),
      reference: pick(/^(D_REFERENC|REFERENCE)$/),
      remarks: pick(/^D_REMARKS$/),
      gear: pick(/^D_INDEX$/),
      facets: pick(/^D_FACETS$/),
      ratio: pick(/^D_LW$/),
    })
  }
  return rows
}

/** Some catalog folders have no cutting data. Only expose recognizable text
 * schedules from a store. Never infer missing facets from a DBF heading. */
export function readStore(data: Uint8Array): RecordFile[] {
  const records = readDirectory(data)
  if (records) return records.filter((r) => /\.asc$/i.test(r.name))
  const text = latin.decode(data)
  const banner = /GemCad[ \t]+\d+(?:\.\d+)?[^\r\n\0]{0,50}[\n\r]/gi
  const gear = /(?:^|[\r\n\x00-\x1f])([gG]\s*-?\d{1,4}\s+[-+\d.]+[ \t]*[\n\r])/g
  const offsets: number[] = []
  for (const m of text.matchAll(banner)) {
    if (offsets.length > 20000) throw new Error('Too many text records in this archive.')
    offsets.push(m.index)
  }
  const bare = !offsets.length
  if (bare)
    for (const m of text.matchAll(gear)) {
      if (offsets.length > 20000) throw new Error('Too many text records in this archive.')
      offsets.push(m.index + m[0].length - m[1].length)
    }
  const header = new TextEncoder().encode('GemCad 5.0\r\n')
  const cuts: { bytes: Uint8Array; name: string }[] = []
  offsets.forEach((start, i) => {
    const end = offsets[i + 1] ?? data.length
    if (end - start > 8_000_000) return
    const raw = text.slice(start, end).split(/[\x00-\x08\x0b\x0c\x0e-\x1f]/, 1)[0]
    if (!/(?:^|[\n\r])\s*a\s+[-+.\d]/i.test(raw)) return
    const first = raw.match(/(?:^|[\n\r])H[ \t]+([^\n\r]+)/i)?.[1]?.trim()
    const original = data.subarray(start, start + raw.length)
    const bytes = new Uint8Array(original.length + (bare ? header.length : 0))
    if (bare) bytes.set(header)
    bytes.set(original, bare ? header.length : 0)
    cuts.push({
      bytes,
      name: (first?.slice(0, 100).replace(/[\\/]/g, '-') || 'Design ' + (i + 1)) + '.asc',
    })
  })
  return cuts
}

const storedFile = (name: string) =>
  !!fileKind(name) || isArtwork(name) || /^(?:dlist\.dbf|[^/]+\.sto)$/i.test(name)
const companion = (path: string) => /(?:^|\/)LightingModels\/[^/]+\.png$/i.test(path)
// A File obtained via FileSystemFileEntry.file has no webkitRelativePath.
// Keep its relative path locally without changing the File or serializing a path.
const relativePaths = new WeakMap<File, string>()
const pathOf = (file: File) => file.webkitRelativePath || relativePaths.get(file) || ''
const supported = (name: string, path: string) =>
  !name.startsWith('._') &&
  (storedFile(name) || /\.zip$/i.test(name) || (path ? companion(path) : /\.png$/i.test(name)))
export const isCandidate = (file: File) => supported(file.name, pathOf(file))

export type DesignFolder = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemFileHandle | DesignFolder>
  requestPermission?(options: { mode: 'read' }): Promise<PermissionState>
}

/** Only enumerate after the user explicitly opens a saved shortcut. Keep
 * relative paths for catalog joins and per-design lighting lookups. */
export async function directoryFiles(root: DesignFolder, signal: AbortSignal) {
  const folders = [{ dir: root, path: root.name }]
  const files: File[] = []
  let batch: FileSystemFileHandle[] = []
  for (const { dir, path } of folders) {
    const flush = async () => {
      signal.throwIfAborted()
      const loaded = await Promise.all(
        batch.map(async (entry) => {
          const file = await entry.getFile()
          relativePaths.set(file, path + '/' + entry.name)
          return file
        }),
      )
      files.push(...loaded)
      batch = []
    }
    signal.throwIfAborted()
    for await (const entry of dir.values()) {
      signal.throwIfAborted()
      if (entry.name.startsWith('.')) continue
      const local = path + '/' + entry.name
      if (entry.kind === 'directory') folders.push({ dir: entry, path: local })
      else if (supported(entry.name, local)) batch.push(entry)
      if (files.length + batch.length > 50000 || folders.length > 50000)
        throw Error('Choose a smaller folder with fewer than 50,000 files.')
      if (batch.length >= 32) await flush()
    }
    if (batch.length) await flush()
  }
  signal.throwIfAborted()
  if (!files.length) throw Error('This folder contains no supported designs.')
  return files
}

/** Snapshot file system entries synchronously. Browser data stores become
 * unavailable after the drop handler returns. Some readers give 100 at a time. */
export async function droppedCollection(transfer: DataTransfer, signal: AbortSignal) {
  const files = Array.from(transfer.files)
  const items = Array.from(transfer.items || []).filter((i) => i.kind === 'file')
  const roots = items.map((i) => i.webkitGetAsEntry?.())
  if (!roots.some((e) => e?.isDirectory)) return { files, folder: false }
  const collected: File[] = []
  const folders: { dir: FileSystemDirectoryEntry; path: string }[] = []
  for (const [i, root] of roots.entries()) {
    if (root?.isDirectory) folders.push({ dir: root as FileSystemDirectoryEntry, path: root.name })
    else {
      const file = items[i].getAsFile() || files[i]
      if (file && isCandidate(file)) collected.push(file)
    }
  }
  for (const { dir, path } of folders) {
    signal.throwIfAborted()
    const reader = dir.createReader()
    while (true) {
      const chunk = await new Promise<FileSystemEntry[]>((ok, fail) => reader.readEntries(ok, fail))
      signal.throwIfAborted()
      if (!chunk.length) break
      const wanted: FileSystemFileEntry[] = []
      for (const e of chunk) {
        if (e.name.startsWith('.')) continue
        const local = path + '/' + e.name
        if (e.isDirectory) folders.push({ dir: e as FileSystemDirectoryEntry, path: local })
        else if (e.isFile && supported(e.name, local)) wanted.push(e as FileSystemFileEntry)
      }
      if (collected.length + wanted.length > 50000 || folders.length > 50000)
        throw Error('Choose a smaller folder with fewer than 50,000 files.')
      for (let offset = 0; offset < wanted.length; offset += 32) {
        signal.throwIfAborted()
        const batch = await Promise.all(
          wanted.slice(offset, offset + 32).map(async (e) => {
            const file = await new Promise<File>((ok, fail) => e.file(ok, fail))
            relativePaths.set(file, path + '/' + e.name)
            return file
          }),
        )
        collected.push(...batch)
      }
    }
  }
  if (!collected.length)
    throw Error('This folder contains no supported designs. Try File → Browse folder.')
  return { files: collected, folder: true }
}
export async function folderEntries(
  files: File[],
  signal: AbortSignal,
  drawings: FolderEntry[] = [],
): Promise<FolderEntry[]> {
  const key = (folder: string, id: string) => folder + '\0' + id
  const images = new Map<string, FolderEntry[]>()
  function addPicture(scope: string, folder: string, path: string, artwork: File, stamp?: number) {
    if (drawings.length >= 60000) throw Error('Choose fewer than 60,000 reference drawings.')
    const id = key(scope, artwork.name.toUpperCase())
    const group = images.get(id) ?? []
    const number = diagramNumber(artwork.name)
    const item = { artwork, folder, path, stamp, number }
    locations.set(item, scope)
    group.push(item)
    images.set(id, group)
    drawings.push(item)
  }
  const items: FolderEntry[] = [],
    catalog: { row: CatalogRow; folder: string; path: string }[] = []
  const locations = new Map<FolderEntry, string>()
  const paths: ArchivedFile[] = []
  let remaining = 128_000_000
  for (const file of files.filter(isCandidate)) {
    signal.throwIfAborted()
    const origin = pathOf(file) || file.name
    if (/\.zip$/i.test(file.name)) {
      try {
        const entries = await readZip(
          file,
          (name, path) => storedFile(name) || companion(path),
          signal,
          remaining,
        )
        for (const entry of entries) {
          remaining -= entry.file.size
          paths.push({ file: entry.file, path: origin + '/' + entry.path })
        }
      } catch (e) {
        items.push({
          path: origin,
          folder: '',
          issue: e instanceof Error ? e.message : 'Could not open ZIP.',
        })
      }
    } else paths.push({ file, path: origin })
    if (paths.length > 50000)
      throw new Error('Choose a smaller folder with fewer than 50,000 files.')
  }
  const lighting = new Map<string, LightFiles>()
  for (const { file, path } of paths) {
    if (!/\.png$/i.test(file.name)) continue
    const scope = path.includes('/') ? path.split('/').slice(0, -2).join('/') : ''
    const group = lighting.get(scope) ?? new Map<string, File | null>()
    const key = file.name.toLowerCase()
    group.set(key, group.has(key) ? null : file)
    lighting.set(scope, group)
  }
  let total = 0
  for (const { file, path } of paths) {
    signal.throwIfAborted()
    const folder = path.split('/').slice(0, -1).join('/')
    if (isArtwork(file.name)) {
      addPicture(folder, folder, path, file)
      continue
    }
    if (fileKind(file.name)) {
      const item: FolderEntry = { path, folder, file }
      if (fileKind(file.name) === 'gcs') {
        const parents = folder ? folder.split('/') : []
        do {
          const lights = lighting.get(parents.join('/'))
          if (lights) {
            item.lights = lights
            break
          }
          if (!parents.length || /\.zip$/i.test(parents.at(-1)!)) break
          parents.pop()
        } while (parents.length)
      }
      items.push(item)
      locations.set(item, folder)
      continue
    }
    if (!/(?:^|\/)DLIST\.dbf$/i.test(path) && !file.name.toLowerCase().endsWith('.sto')) continue
    try {
      if (file.size > 32_000_000 || (total += file.size) > 128_000_000)
        throw new Error('This catalog exceeds the local scan limit.')
      const input = new Uint8Array(await file.arrayBuffer())
      if (file.name.toLowerCase().endsWith('.dbf')) {
        const rows = readIndex(input)
        if (catalog.length + rows.length > 60000)
          throw new Error('Select one collection at a time.')
        for (const row of rows) catalog.push({ row, folder, path })
      } else {
        const records = readDirectory(input)
        const pictures = records?.filter((r) => isArtwork(r.name)) ?? []
        for (const pic of pictures)
          addPicture(
            folder,
            path,
            path + '/' + pic.name,
            new File([pic.bytes.slice()], pic.name),
            pic.stamp,
          )
        const cuts = records ? records.filter((r) => /\.asc$/i.test(r.name)) : readStore(input)
        if (!cuts.length && pictures.length) continue
        if (!cuts.length)
          throw new Error(
            'No plain GemCad schedules found. The archive may be a placeholder or use an unsupported encoding.',
          )
        if (cuts.length + items.length > 60000) throw new Error('Select fewer design archives.')
        for (const cut of cuts) {
          const item = {
            path: path + '/' + cut.name,
            folder: path,
            stamp: cut.stamp,
            file: new File([cut.bytes.slice()], cut.name),
          }
          locations.set(item, folder)
          items.push(item)
        }
      }
    } catch (e) {
      items.push({
        path,
        folder,
        issue: e instanceof Error ? e.message : 'Could not read this archive.',
      })
    }
  }
  // Two independent catalogs can reuse the same PC numbers. Match within
  // their own directory, including any revision letter and ZIP prefix.
  const byStamp = new Map<string, FolderEntry>()
  const stampKey = (id: string, stamp: number) => id + '\0' + stamp
  for (const [id, group] of images) {
    group.sort((a, b) => (b.stamp ?? 0) - (a.stamp ?? 0))
    group.forEach((picture, i) => {
      if (group.length > 1) picture.version = i ? 'Variant ' + i : 'Latest'
      if (picture.stamp !== undefined) byStamp.set(stampKey(id, picture.stamp), picture)
    })
  }
  function attachPicture(item: FolderEntry, folder: string) {
    const specified = item.row?.image?.toUpperCase()
    const named = specified?.replace(/^GG(?=\d)/, 'PC')
    const guessed = item.file?.name.toUpperCase().replace(/\.ASC$/, '.THB')
    // A same-stem thumbnail saved with this exact revision is stronger
    // evidence than a catalog picture shared by several different cuts.
    const own =
      guessed && item.stamp !== undefined
        ? byStamp.get(stampKey(key(folder, guessed), item.stamp))
        : undefined
    const choices = own ? [guessed, named, specified] : [named, specified, guessed]
    for (const name of choices) {
      if (!name) continue
      const id = key(folder, name)
      const group = images.get(id)
      if (!group) continue
      const picture =
        (item.stamp === undefined ? undefined : byStamp.get(stampKey(id, item.stamp))) ?? group[0]
      item.artwork ??= picture.artwork
      // Retain the explicit catalog link even when a dated THB is used
      // for the cut card. The WMF may also be browsed independently.
      if (!picture.row) picture.row = item.row
      if (!picture.file) picture.file = item.file
    }
  }
  const index = new Map<string, FolderEntry[]>()
  for (const item of items) {
    const n = diagramNumber(item.file?.name || '')
    if (!n) continue
    item.number = n
    const id = key(locations.get(item) || '', n)
    const group = index.get(id) || []
    group.push(item)
    index.set(id, group)
  }
  for (const group of index.values())
    if (group.length > 1) {
      group.sort((a, b) => (b.stamp ?? 0) - (a.stamp ?? 0))
      group.forEach((e, i) => {
        e.version = i === 0 ? 'Latest' : 'Variant ' + i
      })
    }
  // Handle exact rows first so an earlier alias cannot displace the
  // primary title. Multiple catalog citations can reference the same file.
  const direct = ({ row, folder }: (typeof catalog)[number]) => index.get(key(folder, row.number))
  catalog.sort((a, b) => Number(!!direct(b)) - Number(!!direct(a)))
  for (const entry of catalog) {
    const { row, folder, path } = entry
    const imageId = diagramNumber(row.image || '')
    const lookup = imageId && row.image?.toLowerCase().endsWith('.wmf') ? imageId + 'W' : imageId
    const exact = direct(entry)
    const candidates = exact ?? index.get(key(folder, lookup))
    if (!candidates) {
      const item = { path, folder: 'Catalog only', row, number: row.number }
      items.push(item)
      locations.set(item, folder)
      continue
    }
    if (!exact) row.imageMatch = true
    const match = candidates[0]
    if (match.row) {
      const shared = { ...match, row, number: row.number, version: 'Shared source' }
      items.push(shared)
      locations.set(shared, folder)
    } else
      for (const e of candidates) {
        e.row = row
        e.number = row.number
      }
  }
  for (const e of items)
    if (e.number && !e.row)
      e.row = {
        number: e.number,
        title: e.file?.name || e.path,
        description: '',
        shape: shapeCode(e.number),
      }
  for (const item of items) attachPicture(item, locations.get(item) || '')
  // The reverse lookup must handle *every* drawing, even if an update
  // store contains a second copy with the same file name.
  const schedules = new Map<string, FolderEntry>()
  for (const e of items) {
    if (!e.file || !/\.asc$/i.test(e.file.name)) continue
    const id = key(locations.get(e) || '', e.file.name.toUpperCase())
    if (e.stamp !== undefined) {
      const dated = stampKey(id, e.stamp)
      if (!schedules.has(dated)) schedules.set(dated, e)
    }
  }
  for (const group of images.values()) {
    const linked = group.find((e) => e.file)
    const cataloged = group.some((e) => e.row)
    for (const item of group) {
      const folder = locations.get(item) || ''
      const name = item.artwork!.name.toUpperCase()
      let match: FolderEntry | undefined
      if (name.endsWith('.THB') && item.stamp !== undefined) {
        const file = name.replace(/\.THB$/, '.ASC')
        match = schedules.get(stampKey(key(folder, file), item.stamp))
      } else if (name.endsWith('.WMF') && item.number && !item.file) {
        match = linked
        if (!match && !cataloged && /^GX\d{5}\.WMF$/.test(name)) {
          const stem = 'PC' + name.slice(2, -4)
          const candidates = [stem + '.ASC', stem + 'W.ASC'].flatMap(
            (file) =>
              index
                .get(key(folder, diagramNumber(file)))
                ?.filter((c) => c.file?.name.toUpperCase() === file) ?? [],
          )
          if (candidates.length === 1) {
            match = candidates[0]
            item.artworkInferred = true
          }
        }
      }
      if (match) {
        item.row = match.row
        item.file = match.file
        item.lights = match.lights
      }
      if (item.number && !item.row)
        item.row = {
          number: item.number,
          title: item.artwork!.name,
          shape: shapeCode(item.number),
          description: '',
        }
    }
  }
  if (!items.length) return drawings
  if (catalog.length)
    items.sort(
      (a, b) =>
        Number(!!b.file) - Number(!!a.file) ||
        Number(!!b.number) - Number(!!a.number) ||
        (a.number || '').localeCompare(b.number || '') ||
        (b.stamp ?? 0) - (a.stamp ?? 0),
    )
  return items
}

// A GemCad H2 is a free heading and often contains a publication, not a name.
// Use the catalog author only on an exact diagram match, retaining H2 as text.
export function applyCatalog(result: Opened, fileName: string, row: CatalogRow) {
  const d = result.design
  if (!row.description || !d.details || !d.exchange || fileKind(fileName) !== 'asc') return
  const details = d.details
  if (
    row.title &&
    (d.title === fileName.replace(/\.[^.]+$/, '') || /^PC\s*\d\d[.-]?\d{3}[A-Z]?$/i.test(d.title))
  )
    d.title = row.title.slice(0, 120)
  if (row.shape && !details.info.shape) details.info.shape = row.shape.slice(0, 256)
  const citation = ['DataVue II ' + row.number, row.reference]
  if (row.imageMatch) {
    const warning =
      'The DataVue diagram ' +
      row.number +
      ' was matched to ' +
      fileName +
      ' through the image name. Verify the cut and attribution before using it.'
    result.warnings.unshift(warning.slice(0, 512))
    d.exchange.warnings = result.warnings.slice(0, 24).map((w) => w.slice(0, 512))
    if (d.author && d.author !== row.author && !details.info.header1) {
      details.info.header1 = d.author
      d.author = ''
    }
    if (row.author) citation.push('Catalog designer ' + row.author)
    citation.push('Inferred match to ' + fileName)
  } else if (row.author) {
    if (
      d.author &&
      d.author !== row.author &&
      d.author !== row.reference &&
      !details.headers.includes(d.author)
    ) {
      if (!details.info.header1) details.info.header1 = d.author
      else citation.push(d.author)
    }
    d.author = row.author.slice(0, 180)
  }
  if (row.remarks) citation.push('Catalog note · ' + row.remarks)
  const source = [details.credits?.source_citation, ...citation].filter(Boolean).join(' · ')
  details.credits = { ...details.credits, source_citation: source.slice(0, 6000) }
}
