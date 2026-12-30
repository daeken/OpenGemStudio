import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  FileImage,
  FileQuestion,
  FolderOpen,
  FolderSearch,
  FolderHeart,
  RefreshCw,
  Search,
  Upload,
  X,
} from 'lucide-react'
import { ArchivePicture, MiniPicture } from './ArchivePicture'
import type { Summary } from '../exchange/thumbnail'
import { projectTypes } from '../exchange/read'
import { ProjectReader } from '../exchange/files'
import { shortcutsAvailable, shortcut, pickDirectory, reopenDirectory } from '../exchange/shortcut'
import {
  directoryFiles,
  type DesignFolder,
  folderEntries,
  type FolderEntry,
  isCandidate,
} from '../exchange/catalog'
import { Dialog, IconButton, Select } from './controls'
import type { ToolProps } from './Projects'

interface Entry extends FolderEntry {
  summary?: Summary
}
const cache = new WeakMap<File[], { entries: Entry[]; pictures: Entry[] }>()
const lastView = new WeakMap<
  File[],
  { input: string; group: string; page: number; shape: string; art: boolean }
>()
const remembered = new WeakSet<File[]>()
const pageSize = 18
const selectAll = 'All folders',
  shapeAll = 'All outlines'
export function FolderDialog({ ws }: ToolProps) {
  const [input, setInput] = useState('')
  const [group, setGroup] = useState(selectAll)
  const [shape, setShape] = useState(shapeAll)
  const [page, jump] = useState(0)
  const [error, fail] = useState('')
  const [rows, setRows] = useState<Entry[]>([])
  const [pictures, setPictures] = useState<Entry[]>([])
  const [reference, inspect] = useState<Entry>()
  const [art, chooseArt] = useState(false)
  const [count, setCount] = useState(0)
  const [scanning, setScanning] = useState(false)
  const folder = useRef<HTMLInputElement>(null)
  const browse = useRef<HTMLInputElement>(null)
  const { files } = ws
  const [saved, setSaved] = useState<DesignFolder>()
  const [shortcuts, setShortcuts] = useState(false)
  const [operation, working] = useState<'read' | 'save' | 'forget' | ''>('')
  const opening = !!operation
  const [shortcutError, explain] = useState('')
  const lookup = useRef<AbortController | undefined>(undefined)
  useEffect(() => {
    let live = true
    if (shortcutsAvailable)
      void shortcut('read')
        .then((dir) => {
          if (live) {
            setSaved(dir)
            setShortcuts(true)
          }
        })
        .catch(() => {
          if (live) setShortcuts(false)
        })
    return () => {
      live = false
      lookup.current?.abort()
    }
  }, [])
  useEffect(() => () => lookup.current?.abort(), [files])
  async function changeShortcut(forget = false) {
    if (opening) return
    const controller = new AbortController()
    lookup.current = controller
    const { signal } = controller
    working(forget ? 'forget' : 'read')
    explain('')
    try {
      if (forget) {
        await shortcut('forget')
        if (!signal.aborted) setSaved(undefined)
        return
      }
      const dir = await (saved ? reopenDirectory(saved) : pickDirectory())
      const selected = await directoryFiles(dir, signal)
      if (!saved) {
        try {
          working('save')
          await shortcut('remember', dir)
          if (signal.aborted) return
          setSaved(dir)
        } catch {
          explain('This browser can open the folder but could not save its shortcut.')
        }
      }
      if (signal.aborted) return
      remembered.add(selected)
      const view = lastView.get(files)
      if (view && remembered.has(files)) lastView.set(selected, view)
      ws.setFiles(selected)
    } catch (error) {
      if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) return
      explain(
        error instanceof DOMException
          ? 'Could not read this folder. Check access or choose the folder again.'
          : error instanceof Error
            ? error.message
            : 'Folder access is unavailable.',
      )
    } finally {
      if (controller === lookup.current) {
        lookup.current = undefined
        working('')
      }
    }
  }
  const priority = useRef<File[]>([])
  const grid = useRef<HTMLDivElement>(null)
  function select(list: FileList | null) {
    if (!list?.length) return
    const entries = Array.from(list).filter(isCandidate)
    if (!entries.length) {
      fail('No supported design files were found in this selection.')
      return
    }
    ws.setFiles(entries)
  }
  useEffect(() => {
    const reader = new ProjectReader(),
      controller = new AbortController()
    const { signal } = controller
    const last = lastView.get(files)
    fail('')
    setRows([])
    jump(last?.page || 0)
    setInput(last?.input || '')
    setGroup(last?.group || selectAll)
    setShape(last?.shape || shapeAll)
    setCount(0)
    inspect(undefined)
    setPictures([])
    chooseArt(last?.art || false)
    setScanning(files.length > 0)
    async function scan() {
      const prior = cache.get(files)
      const pictures: Entry[] = prior?.pictures ?? []
      const entries: Entry[] = prior?.entries ?? (await folderEntries(files, signal, pictures))
      if (signal.aborted) return
      if (!entries.length && files.length)
        fail('This folder contains no readable design files or DataVue entries.')
      cache.set(files, { entries, pictures })
      if (entries !== pictures) setPictures(pictures)
      setRows(entries.slice())
      const pending = new Map<File, number[]>()
      let finished = 0
      let last = performance.now()
      for (const [i, entry] of entries.entries()) {
        if (!entry.file || entry.summary || entry.issue) {
          finished++
          continue
        }
        const indices = pending.get(entry.file) ?? []
        indices.push(i)
        pending.set(entry.file, indices)
      }
      setCount(finished)
      const order = pending.keys()
      while (pending.size && !signal.aborted) {
        const file = priority.current.find((f) => pending.has(f)) ?? order.next().value
        if (!file) break
        const indices = pending.get(file)!
        pending.delete(file)
        try {
          const summary = await reader.read(file, true)
          if (signal.aborted) return
          for (const i of indices) entries[i] = { ...entries[i], summary }
        } catch (e) {
          if (signal.aborted) return
          for (const i of indices)
            entries[i] = {
              ...entries[i],
              issue: e instanceof Error ? e.message : 'Unreadable file.',
            }
        }
        finished += indices.length
        if (finished === 1 || performance.now() - last > 125) {
          setRows(entries.slice())
          setCount(finished)
          last = performance.now()
          await new Promise((resolve) => setTimeout(resolve, 0))
        }
      }
      if (!signal.aborted) {
        setRows(entries.slice())
        setCount(entries.length)
      }
    }
    void scan()
      .catch((e) => {
        if (!signal.aborted) fail(String(e))
      })
      .finally(() => {
        reader.close()
        if (!signal.aborted) setScanning(false)
      })
    return () => {
      controller.abort()
      reader.close()
    }
  }, [files])
  const showing = art && pictures.length > 0
  const source = showing ? pictures : rows
  const { filtered, folders, shapes } = useMemo(() => {
    const folders = new Set<string>(),
      shapes = new Set<string>()
    const query = input.toLowerCase().trim().split(/\s+/)
    const filtered = source.filter(({ folder, path, row, summary, artwork }) => {
      const key = row?.shape || summary?.shape
      if (folder) folders.add(folder)
      if (key) shapes.add(key)
      if ((group !== selectAll && folder !== group) || (shape !== shapeAll && key !== shape))
        return false
      const text = [
        path,
        artwork?.name,
        row?.number,
        row?.description,
        row?.author,
        row?.reference,
        row?.remarks,
        summary?.title,
        summary?.author,
        summary?.keywords,
        summary?.gear,
        summary?.ri,
        key,
      ]
        .join(' ')
        .toLowerCase()
      return query.every((w) => text.includes(w))
    })
    return {
      filtered,
      folders: [selectAll, ...Array.from(folders).sort()],
      shapes: [shapeAll, ...Array.from(shapes).sort()],
    }
  }, [input, group, source, shape])
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = Math.min(pages - 1, page)
  const hasFile = files.length > 0
  const visible = filtered.slice(current * pageSize, (current + 1) * pageSize)
  useEffect(() => {
    priority.current = visible.flatMap((e) => (e.file ? [e.file] : []))
    if (rows.length) lastView.set(files, { input, group, shape, page: current, art: showing })
  }, [visible, rows.length, input, group, shape, files, current, showing])
  useEffect(() => {
    if (grid.current?.parentElement) grid.current.parentElement.scrollTop = 0
  }, [current, input, shape, group])
  const open = (e: Entry) => {
    if (e.file) void ws.loadFile(e.file, undefined, e.row, e.lights)
  }
  if (reference)
    return (
      <ArchivePicture
        entry={reference}
        back={() => inspect(undefined)}
        open={() => open(reference)}
      />
    )
  return (
    <Dialog
      title="Browse designs"
      icon={<FolderSearch />}
      onClose={ws.close}
      className="folder-dialog"
      footer={
        <>
          {scanning && !showing ? (
            <span className="folder-scanning">
              {filtered.length || '…'} matches · {count}/{rows.length || '…'} read
            </span>
          ) : (
            <span>
              {filtered.length} {filtered.length === 1 ? 'entry' : 'entries'}
            </span>
          )}
          {pages > 1 && (
            <div className="row">
              <IconButton
                title="Previous page"
                disabled={current === 0}
                onClick={() => jump(current - 1)}
              >
                <ChevronLeft />
              </IconButton>
              <span>
                {current + 1} / {pages}
              </span>
              <IconButton
                title="Next page"
                disabled={current >= pages - 1}
                onClick={() => jump(current + 1)}
              >
                <ChevronRight />
              </IconButton>
            </div>
          )}
          <button className="btn" onClick={ws.close}>
            Close
          </button>
        </>
      }
    >
      <input
        aria-label="Choose local folder"
        type="file"
        multiple
        hidden
        ref={(el) => {
          folder.current = el
          el?.setAttribute('webkitdirectory', '')
        }}
        onChange={(e) => {
          select(e.target.files)
          e.target.value = ''
        }}
      />
      <input
        aria-label="Choose design files"
        type="file"
        multiple
        hidden
        ref={browse}
        accept={projectTypes + ',.dbf,.sto,.zip,.png,.thb,.wmf'}
        onChange={(e) => {
          select(e.target.files)
          e.target.value = ''
        }}
      />
      <div className={'folder-start' + (hasFile ? ' filled' : '')}>
        {!hasFile && (
          <>
            <FolderOpen />
            <h3>Explore a collection on this device</h3>
            <p>
              Choose or drop a folder or select several design files. Search by name, author,
              outline, gear or refractive index. The files stay in your browser.
            </p>
          </>
        )}
        <div className="row">
          <button
            className="btn primary"
            disabled={opening}
            onClick={() => folder.current?.click()}
          >
            <FolderOpen />
            Choose folder
          </button>
          <button className="btn" disabled={opening} onClick={() => browse.current?.click()}>
            <Upload />
            Select files
          </button>
          {hasFile && (
            <IconButton
              title="Clear collection"
              disabled={opening}
              onClick={() => {
                explain('')
                ws.setFiles([])
              }}
            >
              <X />
            </IconButton>
          )}
        </div>
        {!hasFile ? (
          <p>
            Open .ogs, .gcs, .asc, .gem and .psdd designs, .obj, .stl or .dxf models, or a ZIP
            collection. For DataVue II, select the ZIP or the folder containing DLIST.DBF and the
            design stores.
          </p>
        ) : (
          <label className="folder-query">
            <Search />
            <input
              aria-label="Search designs"
              type="search"
              placeholder="Search collection"
              value={input}
              onChange={(e) => {
                setInput(e.target.value)
                jump(0)
              }}
            />
          </label>
        )}
      </div>
      {shortcuts && (!hasFile || (saved && remembered.has(files))) && (
        <div className={'shortcut' + (hasFile ? ' loaded' : '')}>
          {opening ? (
            <>
              <span role="status">
                {operation === 'read'
                  ? 'Reading folder…'
                  : operation === 'save'
                    ? 'Saving shortcut…'
                    : 'Removing shortcut…'}
              </span>
              {operation === 'read' && (
                <button
                  className="btn subtle"
                  onClick={() => {
                    lookup.current?.abort()
                    lookup.current = undefined
                    working('')
                  }}
                >
                  Cancel
                </button>
              )}
            </>
          ) : saved ? (
            <>
              <button className="btn subtle" onClick={() => void changeShortcut()}>
                {hasFile ? <RefreshCw /> : <FolderHeart />}
                <span>
                  {hasFile ? 'Refresh ' : 'Reopen '}
                  {saved.name}
                </span>
              </button>
              <button
                className="btn subtle"
                aria-label="Forget folder shortcut"
                title="Remove the saved shortcut from this browser"
                onClick={() => void changeShortcut(true)}
              >
                Forget
              </button>
            </>
          ) : (
            <>
              <button className="btn subtle" onClick={() => void changeShortcut()}>
                <FolderHeart />
                Remember a folder…
              </button>
              <span>Save a read-only shortcut here. Reopen it to read the files.</span>
            </>
          )}
        </div>
      )}
      {shortcutError && (
        <p role="alert" className="warning">
          {shortcutError}
        </p>
      )}
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      {(pictures.length > 0 || folders.length > 1 || shapes.length > 1) && (
        <div className="folder-filters">
          {pictures.length > 0 && (
            <div className="segmented">
              <button
                aria-pressed={!showing}
                onClick={() => {
                  chooseArt(false)
                  setGroup(selectAll)
                  setShape(shapeAll)
                  jump(0)
                }}
              >
                Designs
              </button>
              <button
                aria-pressed={showing}
                onClick={() => {
                  chooseArt(true)
                  setGroup(selectAll)
                  setShape(shapeAll)
                  jump(0)
                }}
              >
                Drawings
              </button>
            </div>
          )}
          {folders.length > 1 && (
            <Select
              label="Filter by folder"
              value={group}
              options={folders}
              onChange={(v) => {
                setGroup(v)
                jump(0)
              }}
            />
          )}
          {shapes.length > 1 && (
            <Select
              label="Filter by outline"
              value={shape}
              options={shapes}
              onChange={(v) => {
                setShape(v)
                jump(0)
              }}
            />
          )}
        </div>
      )}
      {rows.length > 0 && !filtered.length && <p>No matches in this collection.</p>}
      <div ref={grid} className="folder-grid">
        {visible.map((entry, i) => {
          const { row, file, path, summary: s, issue, version, artwork } = entry
          const picture = artwork && (showing || !file)
          return (
            <div className="folder-card" key={path + i}>
              <button
                className="folder-stone"
                title={issue || row?.description || path}
                disabled={!picture && (!file || !!issue)}
                onClick={() => (picture ? inspect(entry) : open(entry))}
              >
                {picture ? (
                  <MiniPicture file={artwork!} />
                ) : s ? (
                  <svg viewBox="0 0 100 100" aria-hidden="true">
                    <path
                      d={s.drawing}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={0.85}
                      strokeLinejoin="round"
                    />
                  </svg>
                ) : (
                  <FileQuestion />
                )}
                <div>
                  <strong>
                    {(row?.description && row.title) ||
                      s?.title ||
                      row?.title ||
                      file?.name ||
                      artwork?.name ||
                      path}
                  </strong>
                  <span>
                    {row?.number ? row.number + ' · ' : ''}
                    {version ? version + ' · ' : ''}
                    {picture ? artwork?.name : file?.name || row?.shape || path}
                  </span>
                  {(row?.imageMatch || entry.artworkInferred) && (
                    <small className="inferred">Matched by image name</small>
                  )}
                  {picture ? (
                    <small>{file ? 'View source drawing' : 'Drawing only'}</small>
                  ) : s ? (
                    <>
                      <small>
                        {s.gear} index · {s.faces} facets
                      </small>
                      <small title="Longest horizontal span divided by the shorter one">
                        L/W {s.ratio} · RI {s.ri}
                      </small>
                    </>
                  ) : (
                    <small>{issue || (!file ? 'Catalog only' : row?.author || 'Reading…')}</small>
                  )}
                </div>
              </button>
              {artwork && !picture && (
                <IconButton title={'View drawing ' + artwork.name} onClick={() => inspect(entry)}>
                  <FileImage />
                </IconButton>
              )}
            </div>
          )
        })}
      </div>
    </Dialog>
  )
}
