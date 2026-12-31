import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, FolderOpen, Images, Plus, TriangleAlert } from 'lucide-react'
import type { Design } from '../../core/types'
import { limits, deserialize, serialize } from '../../core/project'
import { clean } from '../../core/math'
import type { Workspace } from '../../ui/workspace'
import { Dialog } from '../../ui/controls'
import { alloys, capacity, sourceColor, sourceCut, type Book } from '../model'
import { compactCuts, examplesBook, importPieces } from '../collection'
import { assemble } from '../build'
import { studio } from '../camera'
import { PreviewPool } from '../pool'
import { PieceIcon } from './PieceIcon'
import { Toggle } from './Fields'

interface Props {
  ws: Workspace
  book: Book
  initial: 'project' | 'samples'
  close: () => void
}
const examples = examplesBook()
type Preview = { name: string; error?: string; info?: string; issues?: number; image?: string }

/** Render progressively in one shared worker pool. Release each assembly before
 * building the next one so opening 24 complex models doesn't require 24 scenes. */
function useCards(design: Design, book: Book) {
  const [cards, set] = useState<Preview[]>([])
  useEffect(() => {
    const pool = new PreviewPool(),
      controller = new AbortController()
    const { signal } = controller
    set([])
    async function render() {
      for (const [active, p] of book.pieces.entries()) {
        if (signal.aborted) break
        const preview: Preview = { name: p.name || p.kind }
        try {
          const s = assemble(design, { ...book, active })
          preview.info =
            s.quantity +
            (s.quantity === 1 ? ' stone' : ' stones') +
            ' · ' +
            clean(s.carats, 2) +
            ' ct'
          preview.issues = s.checks.length
          const result = await pool.render(s, studio(p.kind), 344, 216, signal, {
            quality: 1,
            aa: 2,
            fill: 0.85,
          })
          const canvas = document.createElement('canvas')
          canvas.width = 344
          canvas.height = 216
          canvas.getContext('2d')!.putImageData(result.image, 0, 0)
          preview.image = canvas.toDataURL()
        } catch (e) {
          preview.error = e instanceof Error ? e.message : 'No preview'
        }
        if (!signal.aborted) set((before) => [...before, preview])
      }
    }
    void render()
    return () => {
      controller.abort()
      pool.close()
    }
  }, [design, book])
  return cards
}

export function Collection({ ws, book, initial, close }: Props) {
  const [key, pick] = useState<string>(initial)
  const [refit, fit] = useState(initial === 'samples')
  const [file, opened] = useState<Design>()
  const [error, fail] = useState('')
  const [busy, loading] = useState(false)
  const chooser = useRef<HTMLInputElement>(null)
  const recent = ws.library.filter((r) => r.id !== ws.currentId && r.design.jewelry)
  const project = key === 'project'
  const other =
    key === 'samples' ? examples : key === 'file' ? file : recent.find((o) => o.id === key)?.design
  const source = other?.jewelry
  const current = ws.design
  const useHere = project || refit || !source
  const gallery = useMemo(() => {
    if (project || !other || !source) return book
    if (!refit) return source
    const pieces = source.pieces.map((p) => ({
      ...p,
      main: { ...p.main, cut: sourceCut, size: 0, material: sourceColor },
    }))
    return { ...source, pieces }
  }, [book, project, other, source, refit])
  const cards = useCards(useHere ? current : other!, gallery)
  const compact = useMemo(() => compactCuts(book), [book])
  const unused = book.cuts.length - compact.cuts.length
  const count = gallery.pieces.length
  const room = capacity.pieces - book.pieces.length
  function view(key: string) {
    pick(key)
    fit(key === 'samples')
    fail('')
  }
  async function open(f: File) {
    loading(true)
    try {
      if (f.size > limits.bytes) throw Error('This project is larger than 8 MB.')
      const d = deserialize(await f.text())
      if (!d.jewelry)
        throw Error('There are no pieces in this project. Use Stones to import the cut.')
      opened(d)
      view('file')
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Choose an .ogs project.')
    } finally {
      loading(false)
    }
  }
  function choose(ids: number[]) {
    try {
      const next = project ? { ...book, active: ids[0] } : importPieces(book, other!, ids, refit)
      serialize({ ...current, jewelry: next })
      if ((project && ids[0] === book.active) || ws.editJewelry(next)) close()
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not copy this piece.')
    }
  }
  return (
    <Dialog
      title="Jewelry collection"
      icon={<Images />}
      className="j-collection"
      onClose={close}
      footer={
        <>
          <span className="j-room">
            {book.pieces.length} of {capacity.pieces} pieces
          </span>
          {project && unused > 0 && (
            <button
              className="btn"
              onClick={() => {
                if (
                  window.confirm(
                    'Remove ' +
                      unused +
                      ' unused embedded ' +
                      (unused === 1 ? 'cut' : 'cuts') +
                      '? This only changes the current project.',
                  )
                )
                  ws.editJewelry(compact)
              }}
            >
              Remove unused cuts ({unused})
            </button>
          )}
          {project ? (
            <button className="btn primary" onClick={() => view('samples')}>
              Try examples
            </button>
          ) : (
            <button
              className="btn primary"
              disabled={busy || room < count}
              onClick={() => choose(gallery.pieces.map((_, i) => i))}
            >
              Add all {count}
            </button>
          )}
        </>
      }
    >
      <div className="j-browser">
        <div className="select">
          <select
            aria-label="Browse collection"
            value={key}
            disabled={busy}
            onChange={(e) => view(e.target.value)}
          >
            <option value="project">This project · {book.name?.trim() || current.title}</option>
            <option value="samples">Examples · Lagoon</option>
            {file && (
              <option value="file">From file · {file.jewelry?.name?.trim() || file.title}</option>
            )}
            {recent.length > 0 && (
              <optgroup label="Copy from recent projects">
                {recent.map((r) => (
                  <option value={r.id} key={r.id}>
                    {r.design.jewelry?.name?.trim() || r.design.title} ·{' '}
                    {r.design.jewelry!.pieces.length} pieces
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <ChevronDown />
        </div>
        <button className="btn" onClick={() => chooser.current?.click()} disabled={busy}>
          <FolderOpen />
          From file
        </button>
        <input
          type="file"
          accept=".ogs,.json"
          aria-label="Copy jewelry from file"
          hidden
          ref={chooser}
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void open(f)
          }}
        />
      </div>
      {project ? (
        <p>Choose a piece to edit. Browse examples or another project to copy a design here.</p>
      ) : (
        <>
          <Toggle
            label="Fit the main stones to my current cut"
            value={refit}
            onChange={(v) => {
              fit(v)
              fail('')
            }}
          />
          <p>
            {!room
              ? 'This project is full. Delete a piece to make room.'
              : refit
                ? 'Uses your cut at its current size and material. Check each setting after fitting.'
                : 'Preserves the source stones and embeds a copy of any linked cuts.'}
          </p>
        </>
      )}
      {error && (
        <p role="alert" className="j-caution">
          {error}
        </p>
      )}
      <div className="j-cards" aria-busy={cards.length !== count}>
        {gallery.pieces.map((p, i) => {
          const v = cards[i]
          const current = project && i === book.active
          const title = p.name || p.kind
          return (
            <button
              key={key + i}
              className="j-card"
              disabled={busy || (!project && room === 0)}
              aria-current={current}
              onClick={() => choose([i])}
            >
              <span className="j-thumb">
                {v?.image ? (
                  <img width="344" height="216" src={v.image} alt="" />
                ) : (
                  <PieceIcon kind={p.kind} />
                )}
                {v?.issues || v?.error ? (
                  <span className="j-alert" title={v.error ?? 'Check the design in Details'}>
                    <TriangleAlert />
                  </span>
                ) : null}
              </span>
              <strong>
                <span className="j-card-action">{project ? 'Edit ' : 'Add '}</span>
                {title}
                {current ? <Check /> : !project && <Plus />}
              </strong>
              <span>
                {p.kind} · {p.style}
              </span>
              <span>{v?.error ? 'Review in editor' : (v?.info ?? alloys[p.metal].label)}</span>
            </button>
          )
        })}
      </div>
    </Dialog>
  )
}
