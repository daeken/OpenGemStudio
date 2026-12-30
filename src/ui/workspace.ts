import { useEffect, useMemo, useRef, useState } from 'react'
import { studioView } from '../core/camera'
import { commitCut, cutSetup, newId, remapDraft, solve, uncut, type Cut } from '../core/cut'
import { examples } from '../core/designs'
import { download, filename } from '../core/export'
import { build } from '../core/mesh'
import { defaultTilt, type TiltSettings } from '../core/performance'
import { deserialize, limits, parseDesign, serialize } from '../core/project'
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
  | 'help'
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
  print: 'Illustrated' | 'Compact'
}
export const defaults: Settings = {
  theme: 'Dark',
  accent: '#64e0c2',
  gear: 96,
  precision: 2,
  print: 'Illustrated',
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
      ['Illustrated', 'Compact'].includes(data.print)
    )
      return data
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
function initialSetup(d: Design) {
  return cutSetup(
    d,
    d.tiers.find((t) => t.label === 'P2' && !t.hidden) ?? d.tiers.find((t) => !t.hidden),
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
  const [cut, setCut] = useState<Cut>(() => initialSetup(design))
  const [facet, setFacet] = useState<Face | null>(null)
  const [picking, setPicking] = useState(false)
  const [view, setView] = useState<View>(studioView)
  const [style, setStyle] = useState<Style>(design.tiers.length ? 'Render' : 'Solid')
  const [panel, setPanel] = useState<'sequence' | 'editor' | null>(null)
  const [tool, setTool] = useState<Tool | null>(null)
  const [message, setMessage] = useState('')
  const [stored, setStored] = useState(true)
  const [prefs, setPrefs] = useState(settings)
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
  function setShowInset(enabled: boolean) {
    showInsetPanel(enabled)
    if (enabled && style === 'Render') setStyle('Solid')
  }
  const [spin, setSpin] = useState(false)
  const [transformMode, setTransformMode] = useState('Tangent ratio')
  const [exportMode, setExportMode] = useState('Image')
  const mesh = useMemo(() => build(design)!, [design])
  const base = useMemo(() => uncut(design, cut.id), [design, cut.id])
  const result = useMemo(() => solve(design, cut, base), [design, cut, base])
  const original = design.tiers.find((t) => t.id === cut.id)
  const live = picking ? base : cut.dirty && result.mesh && !result.error ? result.mesh : mesh
  const visible = cut.dirty && result.mesh && !result.error ? result.candidate : design

  useEffect(() => {
    // Only validate the recent designs again when another tab changed storage.
    // A denied storage write still leaves the in-memory library available.
    const saved = storedSnapshot()
    const others = saved !== null && saved !== snapshot.current ? readProjects(saved) : library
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
    if (!cut.dirty && stored) return
    function beforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [cut.dirty, stored])

  function update(patch: Partial<Cut>) {
    setCut((old) => ({ ...old, ...patch, dirty: true }))
    setFacet(null)
  }
  function close() {
    setTool(null)
  }
  function reset() {
    setCut(cutSetup(design, original))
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
    if (!['tier', 'preferences', 'help', 'about', 'gear'].includes(next) && !allowDiscard()) return
    setPicking(false)
    setTool(next)
  }
  function select(id: string | null, face?: Face, dialog?: 'tier' | 'delete') {
    if ((id !== cut.id || dialog === 'delete') && !allowDiscard()) return
    if (id !== cut.id || !cut.dirty)
      setCut(
        cutSetup(
          design,
          design.tiers.find((t) => t.id === id),
          id ? undefined : cut,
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
    setCut(cutSetup(d, t))
    setPicking(false)
    setFacet(null)
  }
  function change(d: Design, selected: string | null = cut.id, notice?: string) {
    try {
      parseDesign(d)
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
  function changeGear(next: Design, round: boolean) {
    if (next.gear === design.gear) return true
    if (!change(next)) return false
    if (cut.dirty) setCut(remapDraft(cut, design.gear, next.gear, round))
    return true
  }
  function replace(d: Design, existing?: string) {
    if (!allowDiscard()) return
    if (!stored && !window.confirm('Browser storage is unavailable. Replace the current design?'))
      return
    setCurrent({ ...record(d), id: existing ?? newId() })
    setPast([])
    setFuture([])
    setCut(initialSetup(d))
    setFacet(null)
    setPicking(false)
    setView(studioView)
    setStyle(d.tiers.length ? 'Render' : 'Solid')
    setPanel(null)
    setWide(false)
    close()
  }
  function patchTier(id: string, patch: Partial<Tier>) {
    if (!allowDiscard()) return
    const tiers = design.tiers.map((t) => (t.id === id ? { ...t, ...patch } : t))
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
    const { design: next, id } = commitCut(result)
    if (change(next, id, cut.id ? 'Tier updated' : 'Tier added')) setPanel(null)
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
  async function loadFile(file: File) {
    try {
      if (file.size > limits.bytes) throw new Error('This file exceeds the 8 MB project limit.')
      const next = deserialize(await file.text())
      replace(next)
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Unable to open this file.')
    }
  }
  function save() {
    if (cut.dirty) {
      setMessage('Apply or cancel the preview before saving.')
      return
    }
    download(filename(design.title) + '.ogs', serialize(design), 'application/json')
    setMessage('Project downloaded')
  }
  function exportAs(mode: string) {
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
    showInset,
    setShowInset,
    change,
    changeGear,
    replace,
    patchTier,
    remove,
    reorder,
    loadFile,
    save,
    exportMode,
    exportAs,
    transformMode,
    transform,
    allowDiscard,
  }
}
export type Workspace = ReturnType<typeof useWorkspace>
