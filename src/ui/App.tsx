import { useState } from 'react'
import { X } from 'lucide-react'
import { Header, MobileNav, Status } from './Header'
import { Editor } from './Editor'
import { Sequence } from './Sequence'
import { Viewport } from './Viewport'
import { Tools } from './Tools'
import { useWorkspace } from './workspace'

export function App() {
  const ws = useWorkspace()
  const [drop, setDrop] = useState(false)
  return (
    <div
      className={'app ' + (ws.wide ? 'wide' : '')}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDrop(true)
        }
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget === null) setDrop(false)
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files.length) {
          e.preventDefault()
          setDrop(false)
          void ws.loadFile(e.dataTransfer.files[0])
        }
      }}
    >
      <Header ws={ws} />
      <div className="workspace">
        <Sequence ws={ws} />
        <Viewport ws={ws} />
        <Editor key={ws.cut.id ?? 'new'} ws={ws} />
      </div>
      <Status ws={ws} />
      <MobileNav ws={ws} />
      <Tools ws={ws} />
      {drop && <div className="drop-file">Drop an .ogs project to open</div>}
      {ws.message && (
        <button role="status" className="toast" onClick={() => ws.setMessage('')}>
          {ws.message}
          <X />
        </button>
      )}
    </div>
  )
}
