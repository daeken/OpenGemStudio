import { useState, useRef, lazy, Suspense, type HTMLAttributes } from 'react'
import { droppedCollection } from '../exchange/catalog'
import { X } from 'lucide-react'
import { Header, MobileNav, Status } from './Header'
import { Editor } from './Editor'
import { Sequence } from './Sequence'
import { Viewport } from './Viewport'
import { Tools } from './Tools'
import { useWorkspace } from './workspace'

const Workbench = lazy(() => import('../jewelry/ui/Workbench'))

export function App() {
  const ws = useWorkspace()
  const [drop, setDrop] = useState(false)
  const active = useRef<AbortController | null>(null)
  async function dropped(transfer: DataTransfer) {
    active.current?.abort()
    const controller = new AbortController()
    active.current = controller
    try {
      const { files, folder } = await droppedCollection(transfer, controller.signal)
      if (controller.signal.aborted) return
      if (folder || files.length > 1) ws.browseFiles(files)
      else if (files.length === 1) await ws.loadFile(files[0])
      else ws.setMessage('Select the folder in File → Browse folder.')
    } catch (e) {
      if (!controller.signal.aborted)
        ws.setMessage(
          e instanceof Error ? e.message : 'Could not read this folder. Try File → Browse folder.',
        )
    }
  }
  const drag: HTMLAttributes<HTMLDivElement> = {
    onDragOver: (e) => {
      if (e.dataTransfer.types.includes('Files')) {
        e.preventDefault()
        if (!document.querySelector('dialog[open]')) setDrop(true)
      }
    },
    onDragLeave: (e) => {
      if (e.relatedTarget === null) setDrop(false)
    },
    onDrop: (e) => {
      if (e.dataTransfer.files.length || e.dataTransfer.types.includes('Files')) {
        e.preventDefault()
        setDrop(false)
        if (!document.querySelector('dialog[open]')) void dropped(e.dataTransfer)
      }
    },
  }
  if (ws.tool === 'jewelry')
    return (
      <div className="j-shell" {...drag}>
        <Suspense
          fallback={
            <div className="j-loading" role="status">
              Opening jewelry studio…
            </div>
          }
        >
          <Workbench key={ws.currentId} ws={ws} />
        </Suspense>
        {drop && <div className="drop-file">Drop to open a project</div>}
      </div>
    )
  return (
    <div className={'app ' + (ws.wide ? 'wide' : '')} {...drag}>
      <Header ws={ws} />
      <div className="workspace">
        <Sequence ws={ws} />
        <Viewport ws={ws} />
        <Editor key={ws.cut.id ?? 'new'} ws={ws} />
      </div>
      <Status ws={ws} />
      <MobileNav ws={ws} />
      <Tools ws={ws} />
      {drop && <div className="drop-file">Drop a design, folder or ZIP to open</div>}
      {ws.message && (
        <button role="status" className="toast" onClick={() => ws.setMessage('')}>
          {ws.message}
          <X />
        </button>
      )}
    </div>
  )
}
