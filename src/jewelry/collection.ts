import { examples } from '../core/designs'
import type { Design } from '../core/types'
import {
  alloys,
  capacity,
  initialBook,
  piece,
  restyle,
  snapshot,
  snapshotId,
  snapshotKey,
  sourceColor,
  sourceCut,
  type Book,
  type Kind,
  type Piece,
  type Style,
  type Override,
} from './model'

export function uniquePiece(p: Piece, book: Book) {
  const used = new Set(book.pieces.map((x) => x.name))
  const name = p.name.trimEnd() || p.kind
  let next = name
  for (let i = 2; used.has(next); i++) next = name.slice(0, 76).trimEnd() + ' ' + i
  return { ...p, name: next }
}

/** A coordinated starter set. Its main stones can all follow one cut, while the
 * smaller diamonds, colored accents and asymmetrical overrides retain their sizes. */
export function examplesBook(): Design & { jewelry: Book } {
  function make(
    kind: Kind,
    style: Style,
    name: string,
    opts: Partial<Piece>,
    size = 0,
    side?: Override,
  ): Piece {
    const p = restyle(piece(kind), style)
    const metal = opts.metal ?? 'Yellow gold'
    return {
      ...p,
      name,
      ...opts,
      metal,
      density: alloys[metal].sg,
      main: { ...p.main, size },
      accent: { ...p.accent, ...side },
    }
  }
  return {
    ...examples[2],
    jewelry: {
      ...initialBook(),
      name: 'Lagoon',
      pieces: [
        make('Ring', 'Three stone', 'Tidepool', { head: 'Platinum', prongs: 6, width: 2.5 }, 0, {
          cut: 'Cushion',
          size: 3.3,
        }),
        make('Pendant', 'Drop', 'Dewdrop', { drop: 6, head: 'White gold', prongs: 4 }, 0, {
          size: 4.3,
        }),
        make(
          'Earrings',
          'Hoop',
          'Sunrise',
          { metal: 'Rose gold', mount: 'Half bezel', hoop: 18, drop: 5.5 },
          5.4,
        ),
        make(
          'Bracelet',
          'Tennis',
          'Marina',
          {
            length: 175,
            metal: 'White gold',
            pairs: 14,
            edits: {
              '-4': { material: 'Blue sapphire' },
              4: { material: 'Blue sapphire' },
              '-9': { material: 'Blue sapphire' },
              9: { material: 'Blue sapphire' },
            },
          },
          5.5,
          { size: 3.35 },
        ),
        make(
          'Anklet',
          'Charms',
          'Seaspray',
          { pairs: 3, length: 235, drop: 5, clasp: 'Toggle', links: 'Curb' },
          5.2,
          { cut: 'Pear Fan', size: 3.5, material: 'Blue sapphire' },
        ),
        make(
          'Bangle',
          'Cuff',
          'Horizon',
          { width: 4.5, shape: 'Flat', finish: 'Satin', head: 'White gold', pairs: 3 },
          0,
          { size: 2.8 },
        ),
        make(
          'Necklace',
          'Festoon',
          'Crescent',
          {
            pairs: 3,
            length: 420,
            drop: 14,
            depth: 11,
            swags: 2,
            spacing: 22,
            edits: {
              40: { size: 6, material: 'Emerald' },
              '-2': { size: 4, material: 'Emerald' },
              2: { size: 4, material: 'Emerald' },
            },
          },
          10,
          { size: 4.5 },
        ),
      ],
    },
  }
}

function mapReferences(p: Piece, resolve: (key: string) => string) {
  const edits: Record<string, Override> = {}
  for (const [k, v] of Object.entries(p.edits)) edits[k] = v.cut ? { ...v, cut: resolve(v.cut) } : v
  return {
    ...p,
    main: { ...p.main, cut: resolve(p.main.cut) },
    accent: { ...p.accent, cut: resolve(p.accent.cut) },
    halo: { ...p.halo, cut: resolve(p.halo.cut) },
    edits,
  }
}

/** Compact only on an explicit request. The user may be keeping an unmounted
 * stone in the palette to use later. */
export function compactCuts(book: Book): Book {
  const map = new Map<string, string>()
  const cuts: Design[] = []
  const pieces = book.pieces.map((p) =>
    mapReferences(p, (k) => {
      if (!k.startsWith('@')) return k
      if (!map.has(k)) {
        map.set(k, snapshotId(cuts.length))
        cuts.push(book.cuts[Number(k.slice(1))])
      }
      return map.get(k)!
    }),
  )
  return { ...book, pieces, cuts }
}

/** Copy only referenced cuts. Project-local @indices must never be reused in
 * another book. A linked source is frozen unless the user refits the piece. */
export function importPieces(target: Book, source: Design, ids: number[], refit: boolean): Book {
  const origin = source.jewelry
  if (!origin || !ids.length) throw Error('This file has no jewelry to copy.')
  if (target.pieces.length + ids.length > capacity.pieces)
    throw Error('A project holds up to 24 pieces. Delete a piece to make room.')
  const pieces = target.pieces.slice(),
    cuts = target.cuts.slice()
  const result: Book = { ...target, pieces, cuts, active: pieces.length }
  const references = new Map<string, string>()
  const seen = new Map(cuts.map((d, index) => [snapshotKey(d), snapshotId(index)]))
  function ref(key: string) {
    if (key !== sourceCut && !key.startsWith('@')) return key
    if (refit && key === sourceCut) return key
    const value = references.get(key)
    if (value !== undefined) return value
    const d = snapshot(key === sourceCut ? source : origin!.cuts[Number(key.slice(1))])
    const hash = snapshotKey(d)
    let id = seen.get(hash)
    if (!id) {
      if (cuts.length >= capacity.cuts)
        throw Error(
          'This would exceed 16 embedded cuts. Remove any unused cuts from the collection first.',
        )
      id = snapshotId(cuts.length)
      cuts.push(d)
      seen.set(hash, id)
    }
    references.set(key, id)
    return id
  }
  for (const id of ids) {
    let p = origin.pieces[id]
    if (!p) throw Error('Choose a piece to copy.')
    if (refit) p = { ...p, main: { ...p.main, cut: sourceCut, material: sourceColor, size: 0 } }
    pieces.push(uniquePiece(mapReferences(p, ref), result))
  }
  return result
}

/** Make an embedded or example cut editable without mutating the original
 * project. Swap the live source with the selected reference everywhere in the
 * book, including any temporarily hidden per-stone overrides. */
export function editCutCopy(current: Design, book: Book, key: string): Design {
  if (key === sourceCut) return current
  const embedded = key.startsWith('@') ? Number(key.slice(1)) : -1
  const source = embedded < 0 ? examples.find((e) => e.title === key) : book.cuts[embedded]
  if (!source) throw Error('Select a cut in this collection.')
  const prior = snapshot(current)
  const cuts = book.cuts.slice()
  let i = embedded
  if (i < 0) {
    const hash = snapshotKey(prior)
    i = cuts.findIndex((item) => snapshotKey(item) === hash)
    if (i < 0) i = cuts.length
  }
  if (i >= capacity.cuts)
    throw Error('Make room for the current cut by removing unused cuts in Collection.')
  cuts[i] = prior
  const pieces = book.pieces.map((p) =>
    mapReferences(p, (v) => (v === key ? sourceCut : v === sourceCut ? snapshotId(i) : v)),
  )
  return { ...snapshot(source), jewelry: { ...book, cuts, pieces } }
}
