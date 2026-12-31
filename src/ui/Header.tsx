import { PieceIcon } from '../jewelry/ui/PieceIcon'
import { useEffect, useRef, useState } from 'react'
import {
  TriangleAlert,
  ArrowDownUp,
  ArrowUpFromLine,
  BookOpen,
  Box,
  Calculator,
  ChartNoAxesCombined,
  Check,
  CheckCheck,
  Columns2,
  ChevronDown,
  CircleHelp,
  CirclePlay,
  ClipboardList,
  CloudOff,
  Cog,
  Copy,
  Download,
  FileJson,
  FilePlus2,
  FlipHorizontal,
  FolderOpen,
  Gem,
  Grid2X2,
  History,
  Image,
  Info,
  Layers3,
  Library,
  FolderSearch,
  FolderSync,
  FileOutput,
  FilePenLine,
  Rainbow,
  Lightbulb,
  Menu as Bars,
  Move3D,
  Maximize,
  Minimize,
  Orbit,
  Pencil,
  Printer,
  Redo2,
  RotateCcw,
  Ruler,
  Save,
  Scale3d,
  Settings,
  Shapes,
  SlidersHorizontal,
  StretchHorizontal,
  Sun,
  Undo2,
  Video,
} from 'lucide-react'
import { picker } from '../exchange/files'
import { projectTypes } from '../exchange/read'
import { carats } from '../core/mesh'
import { IconButton, Menu, type MenuItems } from './controls'
import type { Workspace } from './workspace'

export const transforms = [
  'Tangent ratio',
  'Resize girdle',
  'Scale outline',
  'Rotate by index',
  'Reverse indices',
  'Flip crown and pavilion',
]
const transformIcons = [Scale3d, StretchHorizontal, Move3D, RotateCcw, FlipHorizontal, ArrowDownUp]

export function Header({ ws }: { ws: Workspace }) {
  const { open, undo, redo, save, design, loadFile, tool } = ws
  const importNotes = (ws.report?.warnings ?? design.exchange?.warnings)?.length ?? 0
  const titleHint = importNotes
    ? 'Review ' +
      importNotes +
      (importNotes === 1 ? ' import note' : ' import notes') +
      ' and edit design details'
    : 'Edit design details'
  const file = useRef<HTMLInputElement>(null)
  const browse = () => file.current?.click()
  const [full, fullscreen] = useState(!!document.fullscreenElement)
  useEffect(() => {
    const sync = () => fullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  async function toggleScreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      ws.setMessage('This browser could not switch to full screen. Try its View menu.')
    }
  }
  const command =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'
  const fileItems: MenuItems = [
    {
      label: 'New design',
      shortcut: command + 'N',
      icon: <FilePlus2 />,
      action: () => open('new'),
    },
    {
      label: 'Open project…',
      shortcut: ws.prefs.openCollection ? undefined : command + 'O',
      icon: <FolderOpen />,
      action: browse,
    },
    {
      label: 'Browse folder…',
      shortcut: ws.prefs.openCollection ? command + 'O' : undefined,
      icon: <FolderSearch />,
      action: () => ws.browseFiles(),
    },
    { label: 'Design library', icon: <Library />, action: () => open('library') },
    ...(picker.showOpenFilePicker && picker.showSaveFilePicker
      ? [{ label: 'Link local file…', icon: <FolderSync />, action: ws.linkProject }]
      : []),
    null,
    { label: 'Save project…', shortcut: command + 'S', icon: <Save />, action: save },
    ...(picker.showSaveFilePicker
      ? [{ label: 'Save as…', icon: <FilePenLine />, action: () => ws.saveLocal(true) }]
      : []),
    { label: 'Export design…', icon: <FileOutput />, action: () => ws.exportDesign(ws.exchange) },
    { label: 'Make a copy', icon: <Copy />, action: () => ws.duplicate(design) },
    { label: 'Design details', icon: <Pencil />, action: () => open('info') },
    { label: 'Cutting instructions', icon: <ClipboardList />, action: () => open('instructions') },
    {
      label: 'Print / PDF',
      shortcut: command + 'P',
      icon: <Printer />,
      action: () => open('instructions'),
    },
  ]
  const editItems: MenuItems = [
    {
      label: 'Undo',
      icon: <Undo2 />,
      shortcut: command + 'Z',
      action: undo,
      disabled: !ws.canUndo,
    },
    {
      label: 'Redo',
      icon: <Redo2 />,
      shortcut: command + '⇧Z',
      action: redo,
      disabled: !ws.canRedo,
    },
    null,
    { label: 'Starting rough', icon: <Box />, action: () => open('rough') },
    { label: 'Change index gear', icon: <Cog />, action: () => open('gear') },
    ...transforms.map((label, i) => {
      const Icon = transformIcons[i]
      return {
        label,
        icon: <Icon />,
        action: () => ws.transform(label),
        disabled: !design.tiers.length,
      }
    }),
    null,
    { label: 'Preferences', icon: <Settings />, action: () => open('preferences') },
  ]
  const viewItems: MenuItems = [
    {
      label: ws.wide ? 'Restore workspace' : 'Expand viewport',
      icon: <Move3D />,
      action: () => ws.setWide(!ws.wide),
      shortcut: 'F',
    },
    ...(document.fullscreenEnabled
      ? [
          {
            label: full ? 'Exit full screen' : 'Enter full screen',
            icon: full ? <Minimize /> : <Maximize />,
            action: () => void toggleScreen(),
          },
        ]
      : []),
    { label: 'Cutting instructions', icon: <ClipboardList />, action: () => open('instructions') },
    { label: 'Material and lighting', icon: <Sun />, action: () => open('material') },
    null,
    {
      label: 'Dot grid',
      icon: ws.showGrid ? <Check /> : <Grid2X2 />,
      action: () => ws.setShowGrid(!ws.showGrid),
    },
    {
      label: 'Facet outlines',
      icon: ws.showEdges ? <Check /> : <Shapes />,
      action: () => ws.setShowEdges(!ws.showEdges),
    },
    {
      label: 'Face-on index ring',
      icon: ws.showRing ? <Check /> : <Cog />,
      action: () => ws.setShowRing(!ws.showRing),
    },
    {
      label: 'Split design and render',
      icon: ws.split ? <Check /> : <Columns2 />,
      action: () => ws.setSplit(!ws.split),
    },
    {
      label: 'Pleochroma preview',
      icon: ws.liveOptics ? <Check /> : <Rainbow />,
      action: () => ws.setLiveOptics(!ws.liveOptics),
    },
    {
      label: 'Render inset',
      icon: ws.showInset ? <Check /> : <Gem />,
      action: () => ws.setShowInset(!ws.showInset),
    },
    {
      label: 'Cutting diagrams',
      icon: ws.showDiagrams ? <Check /> : <Layers3 />,
      action: () => ws.setShowDiagrams(!ws.showDiagrams),
    },
    {
      label: 'Auto rotate',
      icon: ws.spin ? <Check /> : <Orbit />,
      action: () => ws.setSpin(!ws.spin),
    },
  ]
  const toolItems: MenuItems = [
    { label: 'Jewelry studio', icon: <PieceIcon kind="Ring" />, action: () => open('jewelry') },
    {
      label: 'Cutting assistant',
      icon: <CirclePlay />,
      action: () => open('assistant'),
      disabled: !design.tiers.length,
    },
    { label: 'Size and yield', icon: <Calculator />, action: () => open('yield') },
    { label: 'Tilt performance', icon: <ChartNoAxesCombined />, action: () => open('tilt') },
    { label: 'Pleochroma optics', icon: <Rainbow />, action: () => open('spectral') },
    {
      label: 'Manual optimizer',
      icon: <Grid2X2 />,
      action: () => open('optimizer'),
      disabled: !design.tiers.length,
    },
    { label: 'Light paths', icon: <Lightbulb />, action: () => open('paths') },
    null,
    { label: 'Material and lighting', icon: <Gem />, action: () => open('material') },
  ]
  const helpItems: MenuItems = [
    { label: 'Studio guide', icon: <BookOpen />, action: () => open('help'), shortcut: '?' },
    { label: 'About OpenGemStudio', icon: <Info />, action: () => open('about') },
  ]
  if (import.meta.env.PROD && !document.querySelector('meta[name="ogs-portable"]')) {
    helpItems.splice(1, 0, {
      label: 'Download offline app',
      icon: <Download />,
      action: () => {
        const link = document.createElement('a')
        link.href = './OpenGemStudio.html'
        link.download = 'OpenGemStudio.html'
        document.body.appendChild(link)
        link.click()
        link.remove()
      },
    })
  }
  const exportItems: MenuItems = [
    { label: 'Project · OGS', icon: <FileJson />, action: ws.downloadProject },
    { label: 'Gem Cut Studio · GCS', icon: <Gem />, action: () => ws.exportDesign('gcs') },
    { label: 'GemCad · ASC / GEM', icon: <FileOutput />, action: () => ws.exportDesign('asc') },
    { label: 'Pleochroma · PSDD', icon: <Rainbow />, action: () => ws.exportDesign('psdd') },
    { label: 'Cutting sheet · PDF', icon: <Printer />, action: () => open('instructions') },
    null,
    { label: 'Rendered image · PNG', icon: <Image />, action: () => ws.exportAs('Image') },
    { label: 'Animation · GIF', icon: <Video />, action: () => ws.exportAs('Animation') },
    { label: '3D model', icon: <Box />, action: () => ws.exportAs('3D model') },
  ]

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || tool || document.querySelector('dialog[open]')) return
      const editing = (e.target as HTMLElement)?.matches(
        'input,textarea,select,[contenteditable=true]',
      )
      const command = e.metaKey || e.ctrlKey
      const key = e.key.toLowerCase()
      if (key === 'escape') {
        if (ws.picking) ws.setPicking(false)
        else if (ws.facet) ws.setFacet(null)
        else if (ws.wide) ws.setWide(false)
        else if (ws.cut.dirty) ws.reset()
        else ws.setPanel(null)
        return
      }
      if (command) {
        if (key === 's') {
          e.preventDefault()
          save()
        }
        if (key === 'o') {
          e.preventDefault()
          if (ws.prefs.openCollection) ws.browseFiles()
          else browse()
        }
        if (key === 'p') {
          e.preventDefault()
          open('instructions')
        }
        if (key === 'n') {
          e.preventDefault()
          open('new')
        }
        if (editing) return
        if (key === 'z') {
          e.preventDefault()
          if (e.shiftKey) redo()
          else undo()
        }
        if (key === 'y') {
          e.preventDefault()
          redo()
        }
      } else if (!editing) {
        if (key === '?') open('help')
        if (key === 'f') ws.setWide(!ws.wide)
        if (
          key === 'enter' &&
          ws.cut.dirty &&
          !ws.result.error &&
          !(e.target as HTMLElement)?.closest('button')
        )
          ws.apply()
        if (key === 'delete' && ws.cut.id) open('delete')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const menus = [
    ['File', fileItems],
    ['Edit', editItems],
    ['View', viewItems],
    ['Tools', toolItems],
    ['Help', helpItems],
  ] as const
  return (
    <header className="app-header">
      <div className="brand">
        <img src="./gem.svg" alt="" width="32" height="32" />
        <span>OpenGemStudio</span>
      </div>
      <nav className="desktop-menu">
        {menus.map(([label, items]) => (
          <Menu key={label} label={label} items={items} />
        ))}
      </nav>
      <div className="compact-menu">
        <Menu
          label="Main menu"
          trigger={<Bars />}
          className="icon-button"
          items={[
            ...fileItems,
            null,
            ...toolItems,
            null,
            ...editItems,
            null,
            ...viewItems.filter(
              (i) =>
                i &&
                !fileItems.some((f) => f?.label === i.label) &&
                !toolItems.some((t) => t?.label === i.label),
            ),
            null,
            ...helpItems,
          ]}
        />
      </div>
      <div className="title-wrap">
        <button
          className="project-title"
          title={titleHint}
          aria-description={titleHint}
          onClick={() => open('info')}
        >
          <span>{design.title}</span>
          {importNotes ? <TriangleAlert className="import-mark" aria-hidden="true" /> : <Pencil />}
        </button>
      </div>
      <div className="header-right">
        <button
          className="to-jewelry"
          aria-label="Jewelry"
          title="Open jewelry studio"
          onClick={() => open('jewelry')}
        >
          <PieceIcon kind="Ring" />
          <span>Jewelry</span>
        </button>
        <div className="history-actions">
          <IconButton title="Undo" onClick={undo} disabled={!ws.canUndo}>
            <Undo2 />
          </IconButton>
          <IconButton title="Redo" onClick={redo} disabled={!ws.canRedo}>
            <Redo2 />
          </IconButton>
        </div>
        <IconButton title="Preferences" className="preferences" onClick={() => open('preferences')}>
          <Settings />
        </IconButton>
        <IconButton title="Save project" className="save-btn" onClick={save}>
          <Save />
        </IconButton>
        <Menu
          label="Export"
          className="btn primary export-button"
          align="right"
          trigger={
            <>
              <ArrowUpFromLine />
              <span>Export</span>
              <ChevronDown />
            </>
          }
          items={exportItems}
        />
      </div>
      <input
        ref={file}
        type="file"
        hidden
        accept={projectTypes + ',.json,application/json,.dbf,.sto,.zip,.png,.thb,.wmf'}
        multiple
        aria-label="Open project file"
        onChange={(e) => {
          const chosen = Array.from(e.currentTarget.files || [])
          if (chosen.length > 1) ws.browseFiles(chosen)
          else if (chosen[0]) void loadFile(chosen[0])
          e.currentTarget.value = ''
        }}
      />
    </header>
  )
}

export function Status({ ws }: { ws: Workspace }) {
  const { live, design, cut } = ws
  const [w, l, h] = live.size.map((v) => (v * design.scale).toFixed(2))
  return (
    <footer className="status">
      <div
        title={ws.diskFile?.handle.name}
        className={
          'save-state ' +
          (cut.dirty || ws.diskDirty || (!ws.stored && !ws.diskFile) ? 'unsaved' : '')
        }
      >
        {cut.dirty || ws.diskDirty ? (
          <History />
        ) : ws.diskFile ? (
          <FolderSync />
        ) : ws.stored ? (
          <CheckCheck />
        ) : (
          <CloudOff />
        )}
        {cut.dirty
          ? 'Cut preview'
          : ws.diskDirty
            ? 'Save to file'
            : ws.diskFile
              ? 'Saved to file'
              : ws.stored
                ? 'Saved locally'
                : 'Download to save'}
      </div>
      <button title="View instructions" onClick={() => ws.open('instructions')}>
        <Shapes />
        {live.faces.length} facets
      </button>
      <button title="Size and yield" onClick={() => ws.open('yield')}>
        <Ruler />
        {l} × {w} × {h} mm
      </button>
      <button title="Estimated weight" onClick={() => ws.open('yield')}>
        <Gem />
        {carats(live, design).toFixed(2)} ct
      </button>
      <div className="mouse-hint">
        <Orbit />
        Drag to rotate <span>·</span> Scroll to zoom
      </div>
      <IconButton title="Studio guide" onClick={() => ws.open('help')}>
        <CircleHelp />
      </IconButton>
    </footer>
  )
}

export function MobileNav({ ws }: { ws: Workspace }) {
  return (
    <div className="mobile-nav">
      <button aria-pressed={ws.panel === 'sequence'} onClick={() => ws.setPanel('sequence')}>
        <Layers3 />
        Sequence
      </button>
      <button aria-pressed={!ws.panel} onClick={() => ws.setPanel(null)}>
        <Gem />
        View
      </button>
      <button aria-pressed={ws.panel === 'editor'} onClick={() => ws.setPanel('editor')}>
        <SlidersHorizontal />
        Cut
      </button>
    </div>
  )
}
