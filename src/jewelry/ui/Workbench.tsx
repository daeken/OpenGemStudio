import { JewelryGuide } from './Guide'
import { Collection } from './Collection'
import { uniquePiece } from '../collection'
import { useInspection } from './useInspection'
import { adjust } from '../edit'
import { JewelryExport } from './Export'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  Images,
  FolderOpen,
  ArrowLeft,
  ArrowUpFromLine,
  Check,
  ChevronDown,
  CloudOff,
  Copy,
  Download,
  FilePlus2,
  MoreHorizontal,
  PenLine,
  Plus,
  Redo2,
  RotateCcw,
  Trash2,
  TriangleAlert,
  Undo2,
  X,
} from 'lucide-react'
import { download, filename } from '../../core/export'
import { serialize } from '../../core/project'
import { clean } from '../../core/math'
import { IconButton, Menu, Dialog } from '../../ui/controls'
import type { ToolProps } from '../../ui/Projects'
import { assemble } from '../build'
import { capacity, piece, initialBook, kinds, type Kind, type Piece } from '../model'
import { studio } from '../camera'
import { PieceIcon } from './PieceIcon'
import { DesignFields, SettingFields, hasSides } from './Design'
import { Stones, type Target } from './Stones'
import { Details } from './Details'
import { Stage } from './Stage'
import type { Update } from './Fields'

const tabs = ['Design', 'Setting', 'Stones', 'Details'] as const
type Tab = (typeof tabs)[number]

export default function Workbench({ ws }: ToolProps) {
  const [blank] = useState(initialBook)
  const book = ws.design.jewelry ?? blank
  const { pieces, active } = book,
    p = pieces[active]
  const [tab, show] = useState<Tab>('Design')
  const [target, targetSet] = useState<Target>('main')
  const [guide, help] = useState(false)
  const [exporting, openExport] = useState(false)
  const [gallery, browse] = useState<'project' | 'samples'>()
  const [large, expand] = useState(false)
  const [view, set] = useState(() => studio(p.kind))
  const [mark, markSet] = useState(false)
  const inspector = useRef<HTMLDivElement>(null)
  const projectFile = useRef<HTMLInputElement>(null)
  const previous = useRef({ active, kind: p.kind })
  const remembered = useRef(new Map<Kind, Piece>())
  const { design } = ws
  // Names and notes can change while inspecting a fitted model. Keep the
  // assembly and its worker result when only text has changed.
  const { name: pieceName, notes: pieceNotes, ...parameters } = p
  const geometry = JSON.stringify(parameters)
  const result = useMemo(() => {
    try {
      return { scene: assemble(design, book) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'Cannot fit this setting.' }
    }
  }, [
    geometry,
    book.cuts,
    design.tiers,
    design.scale,
    design.material,
    design.rough,
    design.gear,
    design.title,
    design.author,
    design.spectrum,
    design.render,
  ])
  const { scene } = result
  const checking = view.display === 'Metal'
  const { inspection, progress } = useInspection(scene, checking)
  const previousFocus = scene?.stations.some((s) => s.id === view.focus)
  const individual = typeof target === 'number'
  const selected =
    tab === 'Stones' && mark ? (individual ? target : target === 'main' ? 0 : undefined) : undefined
  const full = pieces.length >= capacity.pieces
  const update: Update = (v, tag) => {
    const next = { ...p, ...v }
    ws.editJewelry(
      { ...book, pieces: pieces.map((s, i) => (i === active ? next : s)) },
      tag ? active + '-' + tag : undefined,
    )
  }
  function add(item: Piece) {
    if (full) {
      ws.setMessage('This project has 24 pieces. Delete a variation to make room.')
      return
    }
    ws.editJewelry({ ...book, pieces: [...pieces, uniquePiece(item, book)], active: pieces.length })
  }
  function switchKind(kind: Kind) {
    if (kind === p.kind) {
      show('Design')
      return
    }
    const last = remembered.current.get(kind)
    const i =
      last && pieces.includes(last)
        ? pieces.indexOf(last)
        : pieces.findIndex((it) => it.kind === kind)
    if (i >= 0) ws.editJewelry({ ...book, active: i })
    else add(piece(kind))
    show('Design')
  }
  function remove() {
    if (!window.confirm('Delete “' + (p.name || p.kind) + '” from this project?')) return
    const next = pieces.filter((_, i) => i !== active)
    ws.editJewelry({
      ...book,
      pieces: next.length ? next : [piece('Ring')],
      active: Math.max(0, active - 1),
    })
  }
  function save() {
    if (!design.jewelry && !ws.editJewelry(book)) return
    const file = serialize({ ...design, jewelry: book })
    download(filename(design.title) + '.ogs', file, 'application/json')
    ws.setMessage(
      'Downloaded project with ' + pieces.length + (pieces.length === 1 ? ' piece' : ' pieces'),
    )
  }
  function choose(key: Target) {
    targetSet(key)
    markSet(typeof key === 'number' || key === 'main')
    if (view.focus !== undefined)
      set((v) => ({
        ...v,
        focus: key === 'main' ? 0 : typeof key === 'number' ? key : undefined,
        pan: undefined,
        zoom: 1,
      }))
  }
  function inspect(id: number) {
    markSet(false)
    set((v) => ({ ...v, zoom: 1, pan: undefined, focus: v.focus === id ? undefined : id }))
  }
  function pick(id?: number) {
    if (id === undefined) {
      markSet(false)
      return
    }
    choose(id === 0 ? 'main' : id)
    if (!large) show('Stones')
  }
  useEffect(() => {
    remembered.current.set(p.kind, p)
    if (active !== previous.current.active || p.kind !== previous.current.kind) {
      set((v) => ({
        ...studio(p.kind),
        background: v.background,
        lighting: v.lighting,
        exposure: v.exposure,
      }))
      targetSet('main')
      markSet(false)
      previous.current = { active, kind: p.kind }
    }
  }, [active, p])
  useEffect(() => {
    if (
      (typeof target === 'number' && !scene?.stations.some((s) => s.id === target)) ||
      (target === 'accent' && !hasSides(p)) ||
      (target === 'halo' && p.mount !== 'Halo' && !scene?.stations.some((t) => t.mount === 'Halo'))
    )
      targetSet('main')
    if (view.focus !== undefined && !previousFocus)
      set((v) => ({ ...v, focus: undefined, zoom: 1, pan: undefined }))
  }, [p, target, scene, view.focus, previousFocus])
  useEffect(() => {
    inspector.current?.scrollTo(0, 0)
  }, [tab, active])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]')) return
      const typing =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        save()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        projectFile.current?.click()
      } else if (!typing && e.key === '?') {
        e.preventDefault()
        help(true)
      } else if (!typing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) {
          if (ws.canRedoJewelry) ws.redo()
        } else if (ws.canUndoJewelry) ws.undo()
      } else if (e.key === 'Escape' && !typing) {
        if (large) expand(false)
        else if (view.focus !== undefined) inspect(view.focus)
        else ws.close()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const entry = p.name.trim() || p.kind
  return (
    <main className={'j-studio' + (large ? ' expanded' : '')} aria-label="Jewelry studio">
      <input
        type="file"
        accept=".ogs,.json"
        hidden
        ref={projectFile}
        aria-label="Open jewelry file"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void ws.loadFile(f)
        }}
      />
      <header className="j-header">
        <button
          className="j-back"
          onClick={ws.close}
          aria-label="Back to cut studio"
          title="Back to cut studio"
        >
          <ArrowLeft />
          <img src="./gem.svg" alt="" />
          <span>Cut studio</span>
        </button>
        <span className="j-header-line" />
        <h1>
          Jewelry<span> studio</span>
        </h1>
        <span className="j-project">
          {book.name?.trim() ? book.name + ' · ' : ''}
          {design.title}
        </span>
        <div className="j-header-actions">
          <IconButton title="Undo jewelry edit" disabled={!ws.canUndoJewelry} onClick={ws.undo}>
            <Undo2 />
          </IconButton>
          <IconButton title="Redo jewelry edit" disabled={!ws.canRedoJewelry} onClick={ws.redo}>
            <Redo2 />
          </IconButton>
          <span className="j-header-line" />
          <button
            className="btn j-gallery"
            aria-label="Collection"
            title="View collection, examples and other projects"
            onClick={() => browse('project')}
          >
            <Images />
            <span>Collection</span>
          </button>
          <button
            className="btn j-download"
            aria-label="Save .ogs"
            title="Download the cut and all jewelry as .ogs"
            onClick={save}
          >
            <Download />
            <span>Save .ogs</span>
          </button>
          <button
            className="btn primary"
            aria-label="Export jewelry"
            disabled={!scene}
            onClick={() => openExport(true)}
          >
            <ArrowUpFromLine />
            <span>Export</span>
          </button>
        </div>
      </header>
      <nav aria-label="Jewelry types" className="j-rail">
        {kinds.map((k) => (
          <button key={k} aria-pressed={k === p.kind} onClick={() => switchKind(k)}>
            <PieceIcon kind={k} />
            {k}
          </button>
        ))}
      </nav>
      <div className={'j-center' + (view.background === 'Slate' ? ' dark-stage' : '')}>
        <div className="j-variants">
          <div className="j-glass">
            <label>
              <span>{entry}</span>
              <ChevronDown />
              <select
                aria-label="Saved pieces"
                value={active}
                onChange={(e) => ws.editJewelry({ ...book, active: Number(e.target.value) })}
              >
                {pieces.map((item, i) => (
                  <option key={i} value={i}>
                    {(item.name || item.kind) + ' · ' + item.style}
                  </option>
                ))}
              </select>
            </label>
            <span className="j-divider" />
            <IconButton title="New variation" disabled={full} onClick={() => add(piece(p.kind))}>
              <Plus />
            </IconButton>
          </div>
          <Menu
            label="Piece actions"
            className="j-piece-menu"
            trigger={<MoreHorizontal />}
            items={[
              {
                label: 'Open project…',
                icon: <FolderOpen />,
                action: () => projectFile.current?.click(),
              },
              null,
              { label: 'Try examples…', icon: <Images />, action: () => browse('samples') },
              { label: 'Jewelry guide', icon: <BookOpen />, action: () => help(true) },
              null,
              { label: 'Duplicate piece', icon: <Copy />, action: () => add(p), disabled: full },
              {
                label: 'Rename piece',
                icon: <PenLine />,
                action: () => {
                  show('Details')
                  requestAnimationFrame(() => {
                    const f = inspector.current?.querySelector('input')
                    f?.focus()
                    f?.select()
                  })
                },
              },
              {
                label: 'New ' + p.kind.toLowerCase(),
                icon: <FilePlus2 />,
                action: () => add(piece(p.kind)),
                disabled: full,
              },
              {
                label: 'Reset design',
                icon: <RotateCcw />,
                action: () => {
                  if (window.confirm('Restore the initial ' + p.kind.toLowerCase() + ' design?'))
                    update({ ...piece(p.kind), name: p.name, notes: p.notes })
                },
              },
              null,
              { label: 'Delete piece', danger: true, icon: <Trash2 />, action: remove },
            ]}
          />
        </div>
        {scene ? (
          <Stage
            key={active + '-' + p.kind}
            scene={scene}
            inspection={inspection}
            progress={progress}
            view={view}
            set={set}
            piece={p}
            change={(mode, value) => {
              if (selected !== undefined)
                update(adjust(p, scene, selected, value), 'drag-' + selected + mode)
            }}
            selected={selected}
            choose={pick}
            large={large}
            expand={() => expand(!large)}
          />
        ) : (
          <div className="j-failure">
            <TriangleAlert />
            <strong>Check this setting</strong>
            <p>{result.error}</p>
            {ws.canUndoJewelry && (
              <button className="btn" onClick={ws.undo}>
                Undo edit
              </button>
            )}
          </div>
        )}
      </div>
      <aside className="j-panel" aria-label="Piece editor">
        <nav aria-label="Inspector" className="j-tabs">
          {tabs.map((key) => (
            <button key={key} onClick={() => show(key)} aria-pressed={key === tab}>
              {key}
              {key === 'Details' && !!scene?.checks.length && <i />}
            </button>
          ))}
        </nav>
        <div className="j-body" ref={inspector} key={tab + '-' + active}>
          {tab === 'Design' && <DesignFields p={p} update={update} />}
          {tab === 'Setting' && <SettingFields p={p} update={update} />}
          {tab === 'Stones' && (
            <Stones
              p={p}
              update={update}
              book={book}
              ws={ws}
              target={target}
              choose={choose}
              inspect={inspect}
              scene={scene}
              focused={view.focus}
            />
          )}
          {tab === 'Details' && (
            <Details
              p={p}
              collection={book.name}
              rename={(name) => ws.editJewelry({ ...book, name }, 'collection-name')}
              update={update}
              scene={scene}
              inspection={inspection}
              checking={checking}
              toggleMetal={() => set((v) => ({ ...v, display: checking ? 'Studio' : 'Metal' }))}
            />
          )}
        </div>
        {scene && (
          <button
            className="j-totals"
            onClick={() => show('Details')}
            title="Dimensions and estimates"
          >
            <span>
              <b>{scene.quantity}</b> {scene.quantity === 1 ? 'stone' : 'stones'}
            </span>
            <span>
              <b>{clean(scene.carats, 2)}</b> ct
            </span>
            <span>
              <b>~{clean(inspection?.report?.grams ?? scene.metal, 2)}</b> g{' '}
              {inspection?.report ? 'net' : 'metal'}
            </span>
            {!!scene.checks.length && <TriangleAlert />}
          </button>
        )}
      </aside>
      <footer className="j-status">
        <span>
          {ws.stored ? <Check /> : <CloudOff />}
          {!ws.stored
            ? 'Download to keep changes'
            : design.jewelry
              ? 'Saved in browser'
              : 'Linked to current cut'}
        </span>
        <span>Drag to orbit · Scroll to zoom · Shift-drag to pan · Select a setting to edit</span>
        <span>
          {pieces.length} {pieces.length === 1 ? 'piece' : 'pieces'} · mm
        </span>
      </footer>
      {guide && (
        <Dialog
          title="Jewelry guide"
          icon={<BookOpen />}
          onClose={() => help(false)}
          className="j-guide"
        >
          <div className="stack" tabIndex={0} role="region" aria-label="Jewelry instructions">
            <JewelryGuide />
          </div>
        </Dialog>
      )}
      {gallery && (
        <Collection initial={gallery} book={book} ws={ws} close={() => browse(undefined)} />
      )}
      {exporting && scene && (
        <JewelryExport
          d={design}
          p={p}
          inspection={inspection}
          scene={scene}
          view={view}
          close={() => openExport(false)}
        />
      )}
      {ws.message && (
        <button role="status" className="toast" onClick={() => ws.setMessage('')}>
          {ws.message}
          <X />
        </button>
      )}
    </main>
  )
}
