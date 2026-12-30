import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  CirclePlay,
  GripVertical,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react'
import { crownView, pavilionView, studioView } from '../core/camera'
import { indexLabel, indexSign } from '../core/gear'
import { build } from '../core/mesh'
import { IconButton, Range } from './controls'
import { Dialog } from './controls'
import type { ToolProps } from './Projects'
import { indexList } from './Sequence'
import { Stone, useOrbit } from './Stone'

export function AssistantDialog({ ws }: ToolProps) {
  const { design: d } = ws
  const [tiers, setTiers] = useState(d.tiers)
  const [step, setStep] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [view, setView] = useState(studioView)
  const [angleLock, setAngleLock] = useState(false)
  const [speed, setSpeed] = useState(750)
  const source = useRef(-1)
  const activeRow = useRef<HTMLDivElement>(null)
  const { events } = useOrbit(view, (v) => {
    setView(v)
    setAngleLock(false)
  })
  const rows = useMemo(() => {
    let next = 0
    return tiers.map((t, i) => {
      const first = next + 1
      if (!t.hidden) next += t.indices.length
      return { tier: t, first, end: next, i }
    })
  }, [tiers])
  const count = rows.at(-1)?.end ?? 0
  const current = rows.find((r) => r.first <= step && step <= r.end)
  const active = current?.tier
  const facet = current ? current.tier.indices[step - current.first] : undefined
  const mesh = useMemo(() => {
    const partial = rows
      .filter((r) => r.first <= step && !r.tier.hidden)
      .map((r) => ({ ...r.tier, indices: r.tier.indices.slice(0, step - r.first + 1) }))
    return build({ ...d, tiers: partial })!
  }, [d, rows, step])
  const latest = mesh.faces.find((f) => f.tier === active?.id && f.index === facet)
  const edited = tiers.some((t, i) => t.id !== d.tiers[i].id)
  useEffect(() => {
    if (playing && step >= count) {
      setPlaying(false)
      return
    }
    if (!playing) return
    const timer = setTimeout(() => setStep((s) => Math.min(s + 1, count)), speed)
    return () => clearTimeout(timer)
  }, [playing, speed, step, count])
  useEffect(() => {
    if (angleLock && active) setView(active.side === 'Pavilion' ? pavilionView : crownView)
    activeRow.current?.scrollIntoView({ block: 'nearest' })
  }, [active, angleLock])
  const go = (n: number) => {
    setPlaying(false)
    setStep(Math.max(0, Math.min(count, n)))
  }
  function reorder(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || to >= tiers.length) return
    const next = [...tiers]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    setTiers(next)
    go(next.slice(0, to + 1).reduce((n, t) => n + (t.hidden ? 0 : t.indices.length), 0))
  }
  const back = rows.filter((r) => !r.tier.hidden && r.end < step).at(-1)?.end ?? 0
  const next = rows.find((r) => !r.tier.hidden && r.end > step)?.end ?? count
  const progress = step + '/' + count
  return (
    <Dialog
      title="Cutting assistant"
      icon={<CirclePlay />}
      className="assistant-dialog"
      onClose={ws.close}
      footer={
        <>
          <span className="push hint">
            {edited ? 'Cutting order changed' : 'Drag tiers to try a different cutting order.'}
          </span>
          <button className="btn" onClick={ws.close}>
            {edited ? 'Cancel' : 'Close'}
          </button>
          {edited && (
            <button
              className="btn primary"
              onClick={() => {
                ws.change({ ...d, tiers })
                ws.close()
              }}
            >
              Save order
            </button>
          )}
        </>
      }
    >
      <div className="assistant-grid">
        <div className="stack">
          <div className="proof-scene">
            <div className="row">
              <span>{active?.side ?? 'Starting rough'}</span>
              <label>
                <input
                  type="checkbox"
                  checked={angleLock}
                  onChange={() => setAngleLock(!angleLock)}
                />
                Follow side
              </label>
            </div>
            <div className="proof-orbit" {...events} onDoubleClick={() => setView(studioView)}>
              <Stone
                scene={{ mesh, view, material: d.material, render: d.render }}
                mode="Solid"
                facet={latest}
                selected={active?.id}
              />
            </div>
            <div className="proof-stats">
              <span>
                Tier<strong>{active?.label ?? '—'}</strong>
              </span>
              <span>
                Angle
                <strong>{active ? active.angle.toFixed(ws.prefs.precision) + '°' : '—'}</strong>
              </span>
              <span>
                Index
                <strong>
                  {facet === undefined || !active?.angle
                    ? '—'
                    : indexLabel(indexSign(active, ws.prefs.gcs) * facet, d.gear)}
                </strong>
              </span>
              <span>
                Cut<strong>{progress}</strong>
              </span>
            </div>
          </div>
          <div className="playback">
            <Range
              label="Cut number"
              min={0}
              max={count || 1}
              value={step}
              step={1}
              onChange={go}
              disabled={!count}
            />
            <div className="row">
              <IconButton title="First cut" onClick={() => go(0)} disabled={!step}>
                <ChevronFirst />
              </IconButton>
              <IconButton title="Previous tier" onClick={() => go(back)} disabled={!step}>
                <SkipBack />
              </IconButton>
              <IconButton title="Previous facet" onClick={() => go(step - 1)} disabled={!step}>
                <ChevronLeft />
              </IconButton>
              <IconButton
                title={playing ? 'Pause replay' : 'Play cuts'}
                className="btn primary"
                disabled={!count}
                onClick={() => {
                  if (step === count) setStep(0)
                  setPlaying(!playing)
                }}
              >
                {playing ? <Pause /> : <Play />}
              </IconButton>
              <IconButton title="Next facet" onClick={() => go(step + 1)} disabled={step >= count}>
                <ChevronRight />
              </IconButton>
              <IconButton title="Next tier" onClick={() => go(next)} disabled={step >= count}>
                <SkipForward />
              </IconButton>
              <IconButton title="Last cut" onClick={() => go(count)} disabled={step >= count}>
                <ChevronLast />
              </IconButton>
            </div>
          </div>
          <div className="row">
            <p>
              {active && !latest
                ? 'No new face at this step. Review the earlier cuts.'
                : active?.note || 'Advance one facet at a time or play the sequence.'}
            </p>
            <select
              aria-label="Playback speed"
              className="speed"
              value={speed}
              onChange={(e) => setSpeed(+e.target.value)}
            >
              <option value={1500}>0.5×</option>
              <option value={750}>1×</option>
              <option value={375}>2×</option>
              <option value={150}>5×</option>
            </select>
          </div>
        </div>
        <div className="proof-steps">
          {rows.map(({ tier: t, i, end }) => (
            <div
              key={t.id}
              className={
                'proof-row ' + (t === active ? 'current' : !t.hidden && step >= end ? 'done' : '')
              }
              ref={t === active ? activeRow : null}
              draggable
              onDragStart={(e) => {
                source.current = i
                e.dataTransfer.setData('text/plain', String(i))
              }}
              onDragOver={(e) => e.preventDefault()}
              onDragEnd={() => (source.current = -1)}
              onDrop={(e) => {
                e.preventDefault()
                reorder(source.current, i)
                source.current = -1
              }}
            >
              <GripVertical />
              <button className="proof-step" onClick={() => go(end)} disabled={t.hidden}>
                <div>
                  <strong>{t.label}</strong>
                  <span>{t.angle.toFixed(ws.prefs.precision)}°</span>
                  <span>{t.hidden ? 'Hidden' : t.side}</span>
                </div>
                <span>{indexList(t, d.gear, ws.prefs.gcs)}</span>
              </button>
              <div className="arrows">
                <IconButton
                  title={'Move ' + t.label + ' up'}
                  disabled={i === 0}
                  onClick={() => reorder(i, i - 1)}
                >
                  <ArrowUp />
                </IconButton>
                <IconButton
                  title={'Move ' + t.label + ' down'}
                  disabled={i === tiers.length - 1}
                  onClick={() => reorder(i, i + 1)}
                >
                  <ArrowDown />
                </IconButton>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  )
}
