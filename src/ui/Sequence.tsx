import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  CirclePlay,
  Ellipsis,
  Eye,
  EyeOff,
  GripVertical,
  Layers3,
  Maximize2,
  Pencil,
  Plus,
  Snowflake,
  Trash2,
  X,
} from 'lucide-react'
import { indexLabel } from '../core/gear'
import { criticalAngle } from '../core/optics'
import type { Side, Tier } from '../core/types'
import { IconButton, Menu, type MenuItems } from './controls'
import type { Workspace } from './workspace'

export function SideIcon({ side }: { side: Side }) {
  return (
    <svg
      className="side-icon"
      viewBox="0 0 22 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {side === 'Pavilion' ? (
        <>
          <path d="M1 3h20L11 14z" fill="currentColor" fillOpacity=".12" />
          <path d="m7 3 4 11 4-11" />
        </>
      ) : (
        <>
          <path d="M1 12h20L15 3H7z" fill="currentColor" fillOpacity=".12" />
          <path d="m7 3 1.5 9L11 3l2.5 9L15 3" />
        </>
      )}
    </svg>
  )
}

export function indexList(tier: Tier, gear: number) {
  return tier.angle === 0
    ? tier.side === 'Crown'
      ? 'Table'
      : 'Culet'
    : tier.indices.map((n) => indexLabel(n, gear)).join(' ')
}

export function tierItems(ws: Workspace, t: Tier): MenuItems {
  const index = ws.design.tiers.indexOf(t)
  const patch = (v: Partial<Tier>) => ws.patchTier(t.id, v)
  const frosted = t.frosted.length === t.indices.length
  return [
    {
      label: 'Tier details',
      icon: <Pencil />,
      action: () => ws.select(t.id, undefined, 'tier'),
    },
    {
      label: 'Move up',
      icon: <ArrowUp />,
      disabled: index === 0,
      action: () => ws.reorder(index, index - 1),
    },
    {
      label: 'Move down',
      icon: <ArrowDown />,
      disabled: index === ws.design.tiers.length - 1,
      action: () => ws.reorder(index, index + 1),
    },
    null,
    {
      label: t.hidden ? 'Show tier' : 'Hide tier',
      icon: t.hidden ? <Eye /> : <EyeOff />,
      action: () => patch({ hidden: !t.hidden }),
    },
    {
      label: frosted ? 'Polish tier' : 'Frost tier',
      icon: <Snowflake />,
      action: () => patch({ frosted: frosted ? [] : t.indices }),
    },
    {
      label: t.preform ? 'Unmark preform' : 'Mark as preform',
      icon: <Layers3 />,
      action: () => patch({ preform: !t.preform }),
    },
    null,
    {
      label: 'Delete tier',
      icon: <Trash2 />,
      danger: true,
      action: () => ws.select(t.id, undefined, 'delete'),
    },
  ]
}

export function MaterialCard({ ws }: { ws: Workspace }) {
  const m = ws.design.material
  return (
    <section className="material-block">
      <h3>Material</h3>
      <button
        className="material-select"
        title="Material and lighting"
        onClick={() => ws.open('material')}
      >
        <span className="crystal-swatch" style={{ '--tint': m.color } as React.CSSProperties} />
        <strong>{m.name}</strong>
        <ChevronDown />
      </button>
      <div className="props-row">
        <span>
          Refractive index <b>{m.ri.toFixed(3)}</b>
        </span>
        <span>
          Critical angle <b>{criticalAngle(m.ri).toFixed(2)}°</b>
        </span>
      </div>
    </section>
  )
}

export function Sequence({ ws }: { ws: Workspace }) {
  const { design, cut, live } = ws
  const [hidden, setHidden] = useState<Side[]>([])
  const selectedRow = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (cut.id && ws.panel === 'editor') selectedRow.current?.scrollIntoView({ block: 'nearest' })
  }, [cut.id, ws.panel])
  const dragging = useRef(-1)
  const [over, setOver] = useState(-1)
  const tiers = design.tiers
  const groups: { side: Side; tiers: Tier[] }[] = []
  for (const t of tiers) {
    if (groups[groups.length - 1]?.side !== t.side) groups.push({ side: t.side, tiers: [] })
    groups[groups.length - 1].tiers.push(t)
  }
  return (
    <aside className={'sequence side-pane ' + (ws.panel === 'sequence' ? 'mobile-open' : '')}>
      <div className="pane-header">
        <h2>
          <Layers3 />
          Cutting sequence
        </h2>
        <IconButton title="Cutting instructions" onClick={() => ws.open('instructions')}>
          <Maximize2 />
        </IconButton>
        <IconButton
          title="Close sequence"
          className="mobile-only"
          onClick={() => ws.setPanel(null)}
        >
          <X />
        </IconButton>
      </div>
      <div className="sequence-list">
        {tiers.length > 0 && (
          <div className="tier-grid headings">
            <span>Tier</span>
            <span>Angle</span>
            <span>Indices</span>
          </div>
        )}
        {groups.map((group, i) => {
          const { side } = group
          const closed = hidden.includes(side)
          return (
            <section className="tier-group" key={i}>
              <button
                className={'group-row ' + side}
                aria-expanded={!closed}
                onClick={() =>
                  setHidden(closed ? hidden.filter((x) => x !== side) : [...hidden, side])
                }
              >
                <SideIcon side={side} />
                {side}
                <span>{group.tiers.length}</span>
                {closed ? <ChevronRight /> : <ChevronDown />}
              </button>
              {!closed &&
                group.tiers.map((t) => {
                  const index = tiers.indexOf(t)
                  const active = t.id === cut.id
                  const row = active && cut.dirty && !ws.result.error ? ws.result.tier : t
                  const cutAway = !live.faces.some((f) => f.tier === t.id)
                  return (
                    <div
                      key={t.id}
                      ref={active ? selectedRow : null}
                      className={
                        'tier-row ' +
                        (active ? 'chosen ' : '') +
                        (t.hidden || cutAway ? 'hidden-tier ' : '') +
                        (index === over ? 'drop-zone' : '')
                      }
                      draggable
                      onDragStart={(e) => {
                        dragging.current = index
                        e.dataTransfer.effectAllowed = 'move'
                        e.dataTransfer.setData('text/plain', String(index))
                      }}
                      onDragOver={(e) => {
                        if (dragging.current >= 0) {
                          e.preventDefault()
                          setOver(index)
                        }
                      }}
                      onDragEnd={() => {
                        setOver(-1)
                        dragging.current = -1
                      }}
                      onDrop={(e) => {
                        e.preventDefault()
                        ws.reorder(dragging.current, index)
                        setOver(-1)
                        dragging.current = -1
                      }}
                    >
                      <button
                        className="tier-grid"
                        aria-pressed={active}
                        onClick={() => ws.select(t.id)}
                        onDoubleClick={() => active && ws.open('tier')}
                        aria-label={'Edit ' + t.label}
                        title={
                          t.hidden
                            ? 'Hidden'
                            : cutAway
                              ? 'Cut away by other tiers'
                              : t.note || 'Edit tier'
                        }
                      >
                        <GripVertical className="grip" />
                        <strong>
                          <span title={row.label}>{row.label}</span>
                          {t.hidden ? (
                            <EyeOff />
                          ) : t.frosted.length ? (
                            <Snowflake />
                          ) : t.preform ? (
                            <sup>P</sup>
                          ) : null}
                        </strong>
                        <span>{row.angle.toFixed(ws.prefs.precision)}°</span>
                        <span className="index-values">{indexList(row, design.gear)}</span>
                      </button>
                      <Menu
                        label={t.label + ' actions'}
                        className="row-menu icon-button"
                        align="right"
                        trigger={<Ellipsis />}
                        items={tierItems(ws, t)}
                      />
                    </div>
                  )
                })}
            </section>
          )
        })}
        {!tiers.length && (
          <div className="empty-sequence">
            <Layers3 size={27} />
            <h3>Uncut rough</h3>
            <p>
              Set the index, angle and depth for your first tier. Watch the stone change as you cut.
            </p>
            <button className="btn" onClick={() => ws.open('rough')}>
              Set rough dimensions
            </button>
          </div>
        )}
        <div className="sequence-actions">
          <button className="btn add-row" onClick={() => ws.select(null)}>
            <Plus />
            Add tier
          </button>
          <button
            className="btn assistant-btn"
            onClick={() => ws.open('assistant')}
            disabled={!tiers.length}
          >
            <CirclePlay />
            Cutting assistant
            <ChevronRight />
          </button>
        </div>
      </div>
      <MaterialCard ws={ws} />
    </aside>
  )
}
