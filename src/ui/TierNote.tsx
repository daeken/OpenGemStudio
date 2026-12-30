import { useRef, useState } from 'react'
import { Pencil } from 'lucide-react'
import type { Tier } from '../core/types'
import type { Workspace } from './workspace'

export function TierNote({
  ws,
  tier: t,
  sheet = false,
}: {
  ws: Workspace
  tier: Tier
  sheet?: boolean
}) {
  const [draft, set] = useState<string | null>(null)
  const canceled = useRef(false)
  const dirty = ws.cut.dirty && ws.cut.id === t.id
  const note = dirty ? ws.cut.note : t.note
  const edit = () => {
    canceled.current = false
    set(note)
  }
  const commit = () => {
    if (draft !== null && !canceled.current && draft !== note) {
      if (dirty) ws.update({ note: draft })
      else ws.patchTier(t.id, { note: draft })
    }
    set(null)
  }
  return draft === null ? (
    <button
      type="button"
      className={'tier-annotation' + (sheet ? ' on-sheet' : '')}
      aria-label={'Edit instruction for ' + t.label}
      title={note || 'Add a cutting note'}
      onClick={edit}
    >
      {!sheet && <Pencil />}
      <span>{note || 'Add instruction'}</span>
    </button>
  ) : (
    <textarea
      aria-label={'Instruction for ' + t.label}
      className="annotation-input"
      autoFocus
      rows={2}
      maxLength={2000}
      value={draft}
      onChange={(e) => set(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
          e.preventDefault()
          e.stopPropagation()
          canceled.current = e.key === 'Escape'
          e.currentTarget.blur()
        }
      }}
      onDragStart={(e) => e.stopPropagation()}
    />
  )
}
