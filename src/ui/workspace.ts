import { useEffect, useMemo, useRef, useState } from 'react'
import type { Book } from '../jewelry/model'
import type { SheetStyle } from '../core/sheet'
import { studioView } from '../core/camera'
import { commitCut, cutSetup, newId, remapDraft, solve, uncut, type Cut } from '../core/cut'
import { examples } from '../core/designs'
import { download, filename } from '../core/export'
import { build } from '../core/mesh'
import { defaultTilt, type TiltSettings } from '../core/performance'
import { parseDesign, serialize } from '../core/project'
import {
  openOne,
  picker,
  projectFilter,
  gcsFilter,
  writeLinked,
  type DocumentLink,
} from '../exchange/files'
import { attachLight, type LightFiles } from '../exchange/lighting'
import { applyCatalog, type CatalogRow } from '../exchange/catalog'
import { fileKind, type Opened, type ExchangeFormat } from '../exchange/read'
import type { Design, Face, Style, Tier, View } from '../core/types'

const key = 'ogs.workspace.v1'
const settingsKey = 'ogs.settings.v1'
export type Tool =
  | 'new'
  | 'library'
  | 'info'
  | 'preferences'
  | 'gear'
  | 'transform'
  | 'material'
  | 'yield'
  | 'assistant'
  | 'tilt'
  | 'optimizer'
  | 'paths'
  | 'instructions'
  | 'export'
  | 'exchange'
  | 'folder'
  | 'spectral'
  | 'help'
  | 'jewelry'
  | 'about'
  | 'tier'
  | 'rough'
  | 'delete'
interface Stored {
  id: string
  design: Design
  time: number
}
interface Settings {
  theme: 'Dark' | 'Light'
  accent: string
  gear: number
  precision: number
  merge: boolean
  gcs: boolean
  print: SheetStyle
  openCollection: boolean
}
export const defaults: Settings = {
  theme: 'Dark',
  accent: '#64e0c2',
  gear: 96,
  precision: 2,
  merge: true,
  gcs: false,
  print: 'Illustrated',
  openCollection: false,
}

function settings(): Settings {
  try {
    const data = JSON.parse(localStorage.getItem(settingsKey) || 'null')
    if (
      data &&
      ['Light', 'Dark'].includes(data.theme) &&
      /^#[\da-f]{6}$/i.test(data.accent) &&
      Number.isInteger(data.gear) &&
      data.gear >= 3 &&
      data.gear <= 512 &&
      [0, 1, 2, 3, 4].includes(data.precision) &&
      ['Illustrated', 'Compact', 'Classic'].includes(data.print)
    )
      return {
        ...data,
        merge: data.merge !== false,
        gcs: data.gcs === true,
        openCollection: data.openCollection === true,
      }
  } catch {
    /* Ephemeral storage is supported. */
  }
  return defaults
}

function storedSnapshot() {
  try {
    return localStorage.getItem(key) ?? '[]'
  } catch {
    return null
  }
}
function readProjects(snapshot: string | null): Stored[] {
  const saved: Stored[] = []
  try {
    const list = JSON.parse(snapshot || '[]')
    if (!Array.isArray(list)) return []
    for (const item of list.slice(0, 16)) {
      if (typeof item?.id !== 'string' || !Number.isFinite(item.time)) continue
      try {
        saved.push({ id: item.id, time: item.time, design: parseDesign(item.design) })
      } catch {
        /* Skip a damaged recovery copy independently. */
      }
    }
  } catch {
    /* Download remains available if storage is disabled. */
  }
  return saved
}
function record(design: Design): Stored {
  return { design, id: newId(), time: Date.now() }
}
function copyDesign(source: Design, projects: Stored[]) {
  const used = new Set(projects.map((p) => p.design.title))
  const name = (source.title.replace(/ \(copy(?: \d+)?\)$/, '') || 'Untitled design')
    .slice(0, 108)
    .trimEnd()
  let title = name + ' (copy)'
  for (let i = 2; used.has(title); i++) title = name + ' (copy ' + i + ')'
  return { ...source, title }
}

function initialSetup(d: Design, gcs: boolean) {
  return cutSetup(
    d,
    d.tiers.find((t) => t.label === 'P2' && !t.hidden) ?? d.tiers.find((t) => !t.hidden),
    undefined,
    gcs,
  )
}
export function useWorkspace() {
  const [initialSnapshot] = useState(storedSnapshot)
  const snapshot = useRef(initialSnapshot)
  const [library, setLibrary] = useState<Stored[]>(() => readProjects(initialSnapshot))
  const [current, setCurrent] = useState<Stored>(() => library[0] || record(examples[0]))
  const design = current.design
  const [past, setPast] = useState<Design[]>([])
  const [future, setFuture] = useState<Design[]>([])
  const [prefs, savePrefs] = useState(settings)
  const [cut, setCut] = useState<Cut>(() => initialSetup(design, prefs.gcs))
  function setPrefs(next: Settings) {
    if (next.gcs !== prefs.gcs) {
      if (cut.dirty) return
      setCut(
        cutSetup(
          design,
          design.tiers.find((t) => t.id === cut.id),
          undefined,
          next.gcs,
        ),
      )
    }
    savePrefs(next)
  }
  const [facet, setFacet] = useState<Face | null>(null)
  const [picking, setPicking] = useState(false)
  const [view, setView] = useState<View>(studioView)
  const [style, setStyle] = useState<Style>(design.tiers.length ? 'Render' : 'Solid')
  const [panel, setPanel] = useState<'sequence' | 'editor' | null>(null)
  const [tool, setTool] = useState<Tool | null>(() =>
    location.hash === '#jewelry' ? 'jewelry' : null,
  )
  const [message, setMessage] = useState('')
  const [stored, setStored] = useState(true)

  const [wide, showWide] = useState(false)
  const [wideTools, setWideTools] = useState(false)
  function setWide(next: boolean) {
    showWide(next)
    setWideTools(false)
    setPanel(null)
  }
  function toggleMeet() {
    setPicking(!picking)
    setPanel(null)
    setSpin(false)
    if (wide) setWideTools(true)
  }
  const [tilt, setTilt] = useState(defaultTilt)
  const adjustTilt = (change: Partial<TiltSettings>) => setTilt((old) => ({ ...old, ...change }))
  const [showGrid, setShowGrid] = useState(true)
  const [showDiagrams, setShowDiagrams] = useState(true)
  const [showEdges, setShowEdges] = useState(true)
  const [showRing, setShowRing] = useState(true)
  const [showInset, showInsetPanel] = useState(false)
  const [split, splitPanel] = useState(false)
  const [liveOptics, enableOptics] = useState(false)
  function setLiveOptics(value: boolean) {
    enableOptics(value)
    if (value) {
      setSpin(false)
      if (!split && !showInset && !picking) setStyle('Render')
    }
  }
  const [linkedViews, setLinkedViews] = useState(false)
  const [renderView, setRenderView] = useState<View>(studioView)
  function setSplit(enabled: boolean) {
    splitPanel(enabled)
    if (enabled) {
      showInsetPanel(false)
      if (style === 'Render') {
        setStyle('Solid')
        setRenderView(view)
      }
    }
  }
  function showRenderOnly() {
    if (!linkedViews) setView(renderView)
    setStyle('Render')
    setPicking(false)
    setSpin(false)
    splitPanel(false)
  }
  function setShowInset(enabled: boolean) {
    showInsetPanel(enabled)
    if (enabled) splitPanel(false)
    if (enabled && style === 'Render') setStyle('Solid')
  }
  const [spin, setSpin] = useState(false)
  const [transformMode, setTransformMode] = useState('Tangent ratio')
  const [exportMode, setExportMode] = useState('Image')
  const [exportOptics, setExportOptics] = useState(false)
  const [exchange, setExchange] = useState<ExchangeFormat>('gcs')
  const [files, setFiles] = useState<File[]>([])
  const [report, setReport] = useState<{
    warnings: string[]
    preform?: Design
    name: string
  } | null>(null)
  const [linked, setLinked] = useState<DocumentLink | null>(null)
  const [reviewSave, review] = useState(false)
  const diskFile = linked?.id === current.id ? linked : null
  const diskDirty =
    !!diskFile &&
    (diskFile.saved !== design || (!!design.jewelry && fileKind(diskFile.handle.name) === 'gcs'))
  const request = useRef(0)
  const latest = useRef({ current, cut })
  latest.current = { current, cut }
  const mesh = useMemo(() => build(design)!, [design.tiers, design.gear, design.rough])
  const base = useMemo(() => uncut(design, cut.id), [design, cut.id])
  const result = useMemo(() => solve(design, cut, base, prefs.gcs), [design, cut, base, prefs.gcs])
  const original = design.tiers.find((t) => t.id === cut.id)
  const live = picking ? base : cut.dirty && result.mesh && !result.error ? result.mesh : mesh
  const visible = cut.dirty && result.mesh && !result.error ? result.candidate : design

  useEffect(() => {
    // Only validate the recent designs again when another tab changed storage.
    // A denied storage write still leaves the in-memory library available.
    const saved = storedSnapshot()
    const changedElsewhere = saved !== null && saved !== snapshot.current
    const others = changedElsewhere ? readProjects(saved) : library
    if (changedElsewhere) {
      const previous = library.find((p) => p.id === current.id)
      const incoming = others.find((p) => p.id === current.id)
      // Do not replace a different edit that arrived while this tab was open.
      // Compare parsed content, not timestamps or property insertion order.
      if (previous && incoming) {
        const latest = serialize(incoming.design)
        if (
          latest !== serialize(parseDesign(previous.design)) &&
          latest !== serialize(parseDesign(design))
        ) {
          const copy = incoming.design.title === design.title ? copyDesign(design, others) : design
          setCurrent(record(copy))
          setMessage('Another tab changed this project. Your edits are in a separate copy.')
          return
        }
      }
    }
    const projects = [current, ...others.filter((item) => item.id !== current.id)].slice(0, 16)
    setLibrary(projects)
    try {
      const text = JSON.stringify(projects)
      localStorage.setItem(key, text)
      snapshot.current = text
      setStored(true)
    } catch {
      setStored(false)
    }
    document.title = (design.title || 'Untitled design') + ' · OpenGemStudio'
  }, [current, design])

  useEffect(() => {
    try {
      localStorage.setItem(settingsKey, JSON.stringify(prefs))
    } catch {
      /* Per-session preferences. */
    }
    document.documentElement.dataset.theme = prefs.theme
    document.documentElement.style.setProperty('--accent', prefs.accent)
  }, [prefs])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 3500)
    return () => clearTimeout(timer)
  }, [message])
  useEffect(() => {
    if (tool || picking || cut.dirty) setSpin(false)
  }, [tool, picking, cut.dirty])
  useEffect(() => {
    if (!cut.dirty && stored && !diskDirty) return
    function beforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [cut.dirty, stored, diskDirty])

  function update(patch: Partial<Cut>) {
    setCut((old) => ({ ...old, ...patch, dirty: true }))
    setFacet(null)
  }
  function close() {
    setTool(null)
  }
  function reset() {
    setCut(cutSetup(design, original, undefined, prefs.gcs))
    setFacet(null)
    setPicking(false)
  }
  function allowDiscard() {
    if (!cut.dirty) return true
    if (!window.confirm('Discard the current cut preview? The last applied design will be kept.'))
      return false
    reset()
    return true
  }
  function open(next: Tool) {
    if (
      !['tier', 'preferences', 'help', 'about', 'gear', 'folder'].includes(next) &&
      !allowDiscard()
    )
      return false
    setPicking(false)
    setTool(next)
    return true
  }
  // A bookmark opens the studio without putting project data into the URL.
  // A history entry made inside the app lets Back return to the cut.
  useEffect(() => {
    if (tool === 'jewelry' && location.hash !== '#jewelry') {
      try {
        history.pushState({ jewelry: true }, '', '#jewelry')
      } catch {
        /* file viewers may disable history */
      }
    }
    if (tool !== 'jewelry' && location.hash === '#jewelry') {
      try {
        history.replaceState(null, '', location.href.split('#')[0])
      } catch {
        /* optional */
      }
    }
  }, [tool])
  useEffect(() => {
    function navigate() {
      if (location.hash === '#jewelry') {
        if (tool !== 'jewelry' && !open('jewelry')) {
          try {
            history.replaceState(null, '', location.href.split('#')[0])
          } catch {
            /* optional */
          }
        }
      } else if (tool === 'jewelry') close()
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  })
  function select(id: string | null, face?: Face, dialog?: 'tier' | 'delete') {
    if ((id !== cut.id || dialog === 'delete') && !allowDiscard()) return
    if (id !== cut.id || !cut.dirty)
      setCut(
        cutSetup(
          design,
          design.tiers.find((t) => t.id === id),
          id ? undefined : cut,
          prefs.gcs,
        ),
      )
    setPicking(false)
    setFacet(face ?? null)
    setPanel('editor')
    if (dialog) setTool(dialog)
  }
  function switchTo(d: Design, selected: string | null = cut.id) {
    const t = d.tiers.find((t) => t.id === selected)
    setCurrent({ ...current, design: d, time: Date.now() })
    setCut(cutSetup(d, t, undefined, prefs.gcs))
    setPicking(false)
    setFacet(null)
  }
  function change(d: Design, selected: string | null = cut.id, notice?: string) {
    try {
      d = parseDesign(d)
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Unable to apply change.')
      return false
    }
    setPast((p) => [...p.slice(-79), design])
    setFuture([])
    switchTo(d, selected)
    if (notice) setMessage(notice)
    return true
  }
  const lastJewelry = useRef<{ tag: string; design: Design; time: number } | null>(null)
  // Jewelry edits never alter the cut. Share its tiers and mesh across the
  // history stack, and coalesce repeated strokes on the same numeric field.
  function editJewelry(jewelry: Book, tag = '') {
    const next = { ...design, jewelry }
    try {
      serialize(next)
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Project too large.')
      return false
    }
    const prior = lastJewelry.current
    const time = Date.now()
    if (!tag || prior?.tag !== tag || prior.design !== design || time - prior.time > 750) {
      setPast((p) => [...p.slice(-79), design])
    }
    lastJewelry.current = { tag, design: next, time }
    setFuture([])
    setCurrent({ ...current, design: next, time })
    return true
  }
  function changeGear(next: Design, round: boolean) {
    if (next.gear === design.gear) return true
    if (!change(next)) return false
    if (cut.dirty) setCut(remapDraft(cut, design.gear, next.gear, round))
    return true
  }
  function replace(d: Design, existing?: string) {
    if (!allowDiscard()) return
    if (
      diskDirty &&
      existing !== current.id &&
      !window.confirm('Leave this file without saving changes to disk?')
    )
      return
    if (!stored && !window.confirm('Browser storage is unavailable. Replace the current design?'))
      return
    if (existing === current.id) {
      close()
      return
    }
    const next = existing ? { design: d, id: existing, time: Date.now() } : record(d)
    setReport(null)
    setLinked(null)
    setCurrent(next)
    setPast([])
    setFuture([])
    setCut(initialSetup(d, prefs.gcs))
    setFacet(null)
    setPicking(false)
    setView(studioView)
    setStyle(!split && d.tiers.length ? 'Render' : 'Solid')
    setRenderView(studioView)
    setPanel(null)
    setWide(false)
    setTool(d.jewelry ? 'jewelry' : null)
    return next.id
  }
  function duplicate(source: Design) {
    replace(copyDesign(source, library))
  }
  function removeRecent(item: Stored) {
    if (item.id === current.id) return
    if (
      !window.confirm(
        'Remove “' +
          item.design.title +
          '” from this browser? This deletes its local recovery copy. Downloaded files will stay on disk.',
      )
    )
      return
    const saved = storedSnapshot()
    const changedElsewhere = saved !== null && saved !== snapshot.current
    const source = changedElsewhere ? readProjects(saved) : library
    const latest = source.find((p) => p.id === item.id)
    if (
      changedElsewhere &&
      latest &&
      serialize(latest.design) !== serialize(parseDesign(item.design))
    ) {
      window.alert('This design changed in another tab. The newer copy has been kept.')
      return
    }
    const keep = (p: Stored) => p.id !== item.id
    if (saved !== null) {
      const text = JSON.stringify(source.filter(keep))
      try {
        localStorage.setItem(key, text)
        // Leave a concurrent change detectable by the next autosave.
        if (!changedElsewhere) {
          snapshot.current = text
          setStored(true)
        }
      } catch {
        window.alert('Browser storage is unavailable. The recovery copy could not be removed.')
        return
      }
    }
    setLibrary((old) => old.filter(keep))
  }
  function patchTier(id: string, patch: Partial<Tier>) {
    if (!allowDiscard()) return
    const tiers = design.tiers.map((t) => {
      if (t.id !== id) return t
      const next = { ...t, ...patch }
      if (next.label !== t.label) delete next.named
      else if (next.named) {
        next.named = next.named.filter(([i]) => next.indices.some((x) => Math.abs(x - i) < 1e-8))
        if (!next.named.length) delete next.named
      }
      return next
    })
    if (
      change({ ...design, tiers }, id) &&
      facet?.tier === id &&
      patch.frosted &&
      !patch.indices &&
      !patch.hidden
    ) {
      setFacet({ ...facet, frosted: patch.frosted.includes(facet.index) })
    }
  }
  function remove(id: string) {
    const tiers = design.tiers.filter((t) => t.id !== id)
    const index = Math.min(
      tiers.length - 1,
      design.tiers.findIndex((t) => t.id === id),
    )
    change({ ...design, tiers }, tiers[index]?.id ?? null, 'Tier removed')
    close()
  }
  function reorder(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || to >= design.tiers.length || !allowDiscard()) return
    const tiers = [...design.tiers]
    const [item] = tiers.splice(from, 1)
    tiers.splice(to, 0, item)
    change({ ...design, tiers }, item.id)
  }
  function apply() {
    if (result.error) {
      setMessage(result.error)
      return
    }
    const { design: next, id, merged } = commitCut(result, prefs.merge)
    if (
      change(next, id, merged ? 'Added to matching tier' : cut.id ? 'Tier updated' : 'Tier added')
    )
      setPanel(null)
  }
  function undo() {
    if (cut.dirty) {
      reset()
      return
    }
    const item = past[past.length - 1]
    if (!item) return
    setPast(past.slice(0, -1))
    setFuture([design, ...future])
    switchTo(item)
  }
  function redo() {
    if (!future.length || !allowDiscard()) return
    setPast([...past, design])
    switchTo(future[0])
    setFuture(future.slice(1))
  }
  function openResult(result: Opened, name: string) {
    serialize(result.design) // Recheck the limit after attaching catalog and lighting data.
    const id = replace(result.design)
    if (id && result.design.exchange && fileKind(name) !== 'ogs') {
      setReport({ warnings: result.warnings, preform: result.preform, name })
      setMessage(
        result.design.exchange.surface
          ? 'Recovered editable facets. Check import assumptions in Design details.'
          : (result.warnings.find((s) => s.includes('Preview RI')) ??
              (result.warnings.length || result.preform
                ? 'Imported with notes. See File → Design details.'
                : result.design.exchange.diameter
                  ? 'Imported with physical size from the PSDD.'
                  : 'Imported at 8 mm width. Check size and specific gravity before cutting.')),
      )
    } else if (id) setMessage('')
    return id
  }
  function browseFiles(list?: File[]) {
    if (list) setFiles(list)
    open('folder')
  }
  async function loadFile(
    file: File,
    handle?: FileSystemFileHandle,
    row?: CatalogRow,
    lights?: LightFiles,
  ) {
    if (
      ['sto', 'dbf', 'zip', 'thb', 'wmf'].includes(file.name.split('.').pop()?.toLowerCase() || '')
    ) {
      browseFiles([file])
      return
    }
    const job = ++request.current
    try {
      if (fileKind(file.name) !== 'ogs') setMessage('Reading ' + file.name + '…')
      const result = await openOne(file)
      if (lights) await attachLight(result, lights)
      const baseline = handle ? new Uint8Array(await file.arrayBuffer()) : undefined
      if (job !== request.current) return
      if (current !== latest.current.current || cut !== latest.current.cut) {
        setMessage('Another edit took place while the file was opening. Open the file again.')
        return
      }
      if (row) applyCatalog(result, file.name, row)
      const id = openResult(result, file.name)
      if (id && handle && baseline !== undefined)
        setLinked({ id, handle, baseline, saved: result.design })
    } catch (e) {
      if (job === request.current)
        setMessage(e instanceof Error ? e.message : 'Unable to open this file.')
    }
  }
  async function linkProject() {
    try {
      const [handle] = await picker.showOpenFilePicker!({ types: [...projectFilter, ...gcsFilter] })
      const file = await handle.getFile()
      if (!['ogs', 'gcs'].includes(fileKind(file.name) || ''))
        return setMessage('Choose an .ogs or .gcs file to link.')
      await loadFile(file, handle)
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        setMessage('Use Open project to import a copy instead.')
    }
  }
  const saving = useRef(false)
  async function saveLocal(asNew = false, gcsData?: Uint8Array) {
    if (cut.dirty) return setMessage('Apply or cancel the preview before saving.')
    if (saving.current) return
    saving.current = true
    try {
      const link = asNew ? null : diskFile
      const ext = gcsData ? 'gcs' : 'ogs'
      const handle =
        link?.handle ??
        (await picker.showSaveFilePicker!({
          types: gcsData ? gcsFilter : projectFilter,
          suggestedName: filename(design.title) + '.' + ext,
        }))
      if (fileKind(handle.name) !== ext) throw new Error('Choose a .' + ext + ' file name.')
      const data = gcsData ? new TextDecoder().decode(gcsData) : serialize(design)
      // Save As may be pointed back at the same linked file.
      const same = link || (diskFile && (await handle.isSameEntry?.(diskFile.handle)) && diskFile)
      await writeLinked(handle, data, same ? same.baseline : undefined)
      if (latest.current.current.id === current.id) {
        setLinked({
          id: current.id,
          handle,
          baseline: new TextEncoder().encode(data),
          saved: design,
        })
        if (gcsData) close()
      }
      setMessage(
        gcsData && design.jewelry
          ? 'Cut saved. Save a separate .ogs to keep your jewelry.'
          : 'Saved ' + handle.name,
      )
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        setMessage(e instanceof Error ? e.message : 'Unable to save changes to disk.')
    } finally {
      saving.current = false
    }
  }
  function downloadProject() {
    if (cut.dirty) return setMessage('Apply or cancel the preview before saving.')
    download(filename(design.title) + '.ogs', serialize(design), 'application/json')
    setMessage('Project downloaded')
  }
  function save() {
    if (cut.dirty) return setMessage('Apply or cancel the preview before saving.')
    if (diskFile && fileKind(diskFile.handle.name) === 'gcs') {
      review(true)
      setExchange('gcs')
      open('exchange')
    } else if (diskFile) void saveLocal()
    else downloadProject()
  }
  function exportDesign(kind: ExchangeFormat) {
    review(false)
    setExchange(kind)
    open('exchange')
  }
  function exportAs(mode: string, spectral = liveOptics) {
    setExportOptics(spectral)
    setExportMode(mode)
    open('export')
  }
  function transform(mode: string) {
    setTransformMode(mode)
    open('transform')
  }

  return {
    design,
    library,
    currentId: current.id,
    duplicate,
    removeRecent,
    mesh,
    live,
    visible,
    base,
    cut,
    original,
    result,
    update,
    reset,
    select,
    apply,
    editJewelry,
    canUndoJewelry: past.at(-1)?.tiers === design.tiers,
    canRedoJewelry: future[0]?.tiers === design.tiers,
    canUndo: cut.dirty || past.length > 0,
    canRedo: future.length > 0,
    undo,
    redo,
    facet,
    setFacet,
    picking,
    setPicking,
    view,
    setView,
    style,
    setStyle,
    panel,
    setPanel,
    tool,
    open,
    close,
    message,
    setMessage,
    stored,
    prefs,
    setPrefs,
    wide,
    setWide,
    wideTools,
    setWideTools,
    toggleMeet,
    tilt,
    adjustTilt,
    spin,
    setSpin,
    showGrid,
    setShowGrid,
    showDiagrams,
    setShowDiagrams,
    showEdges,
    setShowEdges,
    showRing,
    setShowRing,
    cameraView: split && !linkedViews ? renderView : view,
    liveOptics,
    setLiveOptics,
    split,
    setSplit,
    renderView,
    setRenderView,
    linkedViews,
    setLinkedViews,
    showRenderOnly,
    showInset,
    setShowInset,
    change,
    changeGear,
    replace,
    patchTier,
    remove,
    reorder,
    loadFile,
    browseFiles,
    files,
    setFiles,
    openResult,
    report,
    linkProject,
    diskFile,
    diskDirty,
    saveLocal,
    reviewSave,
    downloadProject,
    exchange,
    setExchange,
    exportDesign,
    save,
    exportMode,
    exportOptics,
    exportAs,
    transformMode,
    transform,
    allowDiscard,
  }
}
export type Workspace = ReturnType<typeof useWorkspace>
