import { useState, type PointerEvent } from 'react'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Ellipsis,
  Keyboard,
  Layers,
  LockKeyhole,
  MousePointer2,
  Plus,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Snowflake,
  TriangleRight,
  Trash2,
  Unlink,
  X,
} from 'lucide-react'
import { indexInput, indexLabel, indexSign, normalize } from '../core/gear'
import { faceArea } from '../core/mesh'
import { approx, clean, mod, TAU } from '../core/math'
import { Field, IconButton, Slider, Stepper } from './controls'
import { SideIcon } from './Sequence'
import { Stone, useOrbit } from './Stone'
import type { Workspace } from './workspace'

function GearDial({ ws }: { ws: Workspace }) {
  const { gear } = ws.design
  const { cut, result, update } = ws
  const [editing, setEditing] = useState(false)
  const [dragging, setDragging] = useState(false)
  const base = normalize(cut.base, gear)
  const position = (i: number, r: number) => [
    110 + result.sign * r * Math.sin((TAU * i) / gear),
    110 + (cut.side === 'Crown' ? 1 : -1) * r * Math.cos((TAU * i) / gear),
  ]
  const setBase = (v: number) => update({ base: normalize(v, gear) })
  function point(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    const a = Math.atan2(
      result.sign * (e.clientX - rect.x - rect.width / 2),
      (cut.side === 'Crown' ? -1 : 1) * (rect.y + rect.height / 2 - e.clientY),
    )
    setBase(Math.round(mod((a * gear) / TAU, gear)))
  }
  const n = gear % 8 === 0 ? 8 : gear % 6 === 0 ? 6 : gear % 4 === 0 ? 4 : 1
  const needle = position(base, 78)
  const start = position(base, 45)
  const disabled = result.angle === 0
  return (
    <div className={'dial-wrap ' + (disabled ? 'disabled' : '')}>
      <div className="gear-dial">
        <svg
          viewBox="0 0 220 220"
          className="gear-svg"
          role="slider"
          aria-label="Index gear dial"
          aria-valuemin={1}
          aria-valuemax={gear}
          aria-valuenow={base || gear}
          tabIndex={disabled ? -1 : 0}
          onKeyDown={(e) => {
            if (e.key.startsWith('Arrow')) {
              e.preventDefault()
              setBase(base + (['ArrowRight', 'ArrowUp'].includes(e.key) ? 1 : -1))
            }
          }}
          onPointerDown={(e) => {
            if (disabled) return
            e.currentTarget.setPointerCapture(e.pointerId)
            setDragging(true)
            point(e)
          }}
          onPointerMove={(e) => {
            if (dragging) point(e)
          }}
          onLostPointerCapture={() => setDragging(false)}
        >
          <circle cx="110" cy="110" r="75" className="dial-inside" />
          <circle cx="110" cy="110" r="65.5" className="dial-ring" />
          {Array.from({ length: gear }, (_, i) => {
            const label = (i * n) % gear === 0
            const major = i % (gear % 24 === 0 ? gear / 24 : 4) === 0
            const active = result.displayIndices.some((x) => approx(x, i))
            const from = position(i, label ? 66 : major ? 69 : 74),
              to = position(i, 81),
              text = position(i, 98)
            return (
              <g
                key={i}
                className={
                  (label ? 'large-tick ' : major ? 'major-tick ' : '') +
                  (active ? 'active-tick ' : '') +
                  (approx(base, i) ? 'base-tick' : '')
                }
              >
                <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />
                {label && (
                  <text x={text[0]} y={text[1]}>
                    {i || gear}
                  </text>
                )}
              </g>
            )
          })}
          {result.displayIndices.map((i) => {
            const p = position(i, 78)
            return (
              <circle
                key={i}
                cx={p[0]}
                cy={p[1]}
                r={gear > 160 ? 2 : 3}
                className="selected-tooth"
              />
            )
          })}
          <line x1={start[0]} y1={start[1]} x2={needle[0]} y2={needle[1]} className="needle" />
          <circle cx={needle[0]} cy={needle[1]} r="5" className="base-tooth" />
        </svg>
        <div className="dial-readout">
          {editing ? (
            <input
              aria-label="Base index"
              defaultValue={clean(base || gear)}
              type="number"
              min={0}
              max={gear}
              step="any"
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
                if (e.key === 'Escape') {
                  e.stopPropagation()
                  setEditing(false)
                }
              }}
              onBlur={(e) => {
                if (Number.isFinite(e.currentTarget.valueAsNumber))
                  setBase(e.currentTarget.valueAsNumber)
                setEditing(false)
              }}
            />
          ) : (
            <button
              title="Set base index"
              aria-label="Set base index"
              disabled={disabled}
              onClick={() => setEditing(true)}
            >
              <span>Index</span>
              <strong className={String(clean(base, 3)).length > 3 ? 'fractional' : ''}>
                {clean(base || gear, 3)}
              </strong>
            </button>
          )}
        </div>
      </div>
      <IconButton title="Previous index" disabled={disabled} onClick={() => setBase(base - 1)}>
        <ChevronLeft />
      </IconButton>
      <IconButton title="Next index" disabled={disabled} onClick={() => setBase(base + 1)}>
        <ChevronRight />
      </IconButton>
    </div>
  )
}

function MobilePreview({ ws }: { ws: Workspace }) {
  const initial = { yaw: 0, tilt: ws.cut.side === 'Pavilion' ? 156 : 24, zoom: 1 }
  const [view, setView] = useState(initial)
  const { events } = useOrbit(view, setView)
  const { material, render } = ws.visible
  return (
    <div
      className="mobile-cut-preview"
      role="region"
      aria-label="Live cut preview"
      {...events}
      onDoubleClick={() => setView(initial)}
    >
      <Stone
        scene={{ mesh: ws.live, view, material, render }}
        mode="Solid"
        selected={ws.cut.dirty && !ws.result.error ? ws.result.tier.id : ws.cut.id}
      />
    </div>
  )
}

function ManualIndices({ ws }: { ws: Workspace }) {
  return (
    <div className="manual-indices stack">
      <div className="cut-split">
        <Field label="Custom indices">
          <textarea
            aria-label="Custom indices"
            value={ws.cut.input}
            placeholder="96 12 24 36 48 60 72 84"
            onChange={(e) => ws.update({ input: e.target.value })}
            rows={4}
          />
        </Field>
        {ws.panel === 'editor' && <MobilePreview key={ws.cut.side} ws={ws} />}
      </div>
      <p>Separate positions with spaces, commas or hyphens. Fractional indices are allowed.</p>
      <button className="btn" onClick={() => ws.update({ manual: false })}>
        Use symmetry
      </button>
    </div>
  )
}

export function FacetTools({ ws }: { ws: Workspace }) {
  const { original, facet, design } = ws
  if (!original || !facet) return null
  const { gear, scale } = design
  function removeFacet() {
    if (!original || !facet) return
    if (original.indices.length === 1) {
      ws.open('delete')
      return
    }
    ws.patchTier(original.id, {
      indices: original.indices.filter((i) => i !== facet.index),
      frosted: original.frosted.filter((i) => i !== facet.index),
    })
  }

  const label =
    original.angle === 0
      ? original.side === 'Crown'
        ? 'Table'
        : 'Culet'
      : 'Index ' + indexLabel(indexSign(original, ws.prefs.gcs) * facet.index, gear)
  return (
    <div className="facet-tools">
      <div className="facet-details" title={original.label + ' · ' + label}>
        <b>
          <MousePointer2 /> {original.label} · {label}
        </b>
        <span>{(faceArea(facet) * scale * scale).toFixed(3)} mm²</span>
      </div>
      <IconButton
        title={facet.frosted ? 'Polish facet' : 'Frost facet'}
        aria-pressed={facet.frosted}
        onClick={() =>
          ws.patchTier(original.id, {
            frosted: facet.frosted
              ? original.frosted.filter((i) => i !== facet.index)
              : [...original.frosted, facet.index],
          })
        }
      >
        <Snowflake />
      </IconButton>
      <IconButton title="Delete facet" onClick={removeFacet}>
        <Trash2 />
      </IconButton>
      <IconButton title="Deselect facet" onClick={() => ws.setFacet(null)}>
        <X />
      </IconButton>
    </div>
  )
}

export function Editor({ ws }: { ws: Workspace }) {
  const { design, cut, result, update, picking, facet } = ws
  const [fine, setFine] = useState<'angle' | 'depth' | null>(null)
  const lockCount = cut.locks.length
  const { gear } = design
  const jump = result.next
  const fractional = gear % cut.symmetry !== 0
  const setFineFor = (key: 'angle' | 'depth') => {
    setFine(fine === key ? null : key)
  }
  return (
    <aside
      className={
        'editor side-pane ' +
        (ws.panel === 'editor' ? 'mobile-open' : '') +
        (ws.wideTools && !picking ? ' floating-editor' : '')
      }
    >
      <div className="pane-header">
        <h2>
          <SlidersHorizontal />
          Cut controls
        </h2>
        <div className="row header-tools">
          <button className="tier-details" title="Tier details" onClick={() => ws.open('tier')}>
            <span title={result.tier.label}>{result.tier.label}</span>
            <Ellipsis />
          </button>
          <IconButton
            title="Close controls"
            className="mobile-only close-controls"
            onClick={() => {
              ws.setPanel(null)
              ws.setWideTools(false)
            }}
          >
            <X />
          </IconButton>
        </div>
      </div>
      <div className="editor-scroll">
        <div className="segmented sides">
          {(['Pavilion', 'Crown'] as const).map((side) => (
            <button
              key={side}
              aria-pressed={cut.side === side}
              onClick={() => {
                if (cut.side !== side) update({ side })
              }}
            >
              <SideIcon side={side} />
              {side}
            </button>
          ))}
        </div>
        <div className="gear-section">
          <div className="row gear-title">
            <div className="field-name">{ws.prefs.gcs ? 'GCS index' : 'Index gear'}</div>
            <button className="gear-choice" onClick={() => ws.open('gear')}>
              {gear} teeth
              <ChevronDown />
            </button>
            <IconButton
              title={cut.manual ? 'Use symmetry' : 'Enter custom indices'}
              aria-pressed={cut.manual}
              onClick={() =>
                update({
                  manual: !cut.manual,
                  input: indexInput(result.displayIndices, gear, result.displayPrimary),
                })
              }
            >
              <Keyboard />
            </IconButton>
          </div>
          {cut.manual ? (
            <ManualIndices ws={ws} />
          ) : (
            <>
              <div className="cut-split">
                <GearDial ws={ws} />
                {ws.panel === 'editor' && <MobilePreview key={cut.side} ws={ws} />}
              </div>
              <div className="two-fields">
                <Field label="Symmetry">
                  <Stepper
                    label="Symmetry"
                    value={cut.symmetry}
                    min={1}
                    max={gear}
                    integer
                    disabled={result.angle === 0}
                    onChange={(symmetry) => update({ symmetry })}
                  />
                </Field>
                <Field label="Mirror">
                  <Stepper
                    label="Mirror"
                    value={cut.mirror}
                    min={0}
                    max={gear / 2}
                    digits={Number.isInteger(cut.mirror) ? 0 : 3}
                    disabled={result.angle === 0}
                    onChange={(mirror) => update({ mirror })}
                  />
                </Field>
              </div>
              {fractional && result.angle > 0 && (
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={cut.round}
                    onChange={() => update({ round: !cut.round })}
                  />
                  Round to whole indices
                </label>
              )}
            </>
          )}
        </div>
        <div className="mast">
          {(['angle', 'depth'] as const).map((key) => {
            const isAngle = key === 'angle'
            const label = isAngle ? 'Angle' : 'Depth'
            const max = isAngle ? 90 : 100
            const locked = lockCount >= (isAngle ? 2 : 1)
            const value = result[key]
            const f = fine === key
            const onChange = (v: number) => update({ [key]: v })
            return (
              <div className="mast-field" key={key}>
                <Slider
                  wheel
                  label={label}
                  icon={isAngle ? <TriangleRight /> : <Layers />}
                  unit={isAngle ? '°' : '%'}
                  value={value}
                  min={0}
                  max={max}
                  fine={f && !locked}
                  step={f ? 0.001 : 0.01}
                  digits={f ? 3 : 2}
                  onChange={onChange}
                  disabled={locked}
                  extra={
                    locked ? (
                      <LockKeyhole className="locked-icon" />
                    ) : (
                      <button
                        className="fine"
                        aria-pressed={f}
                        title={'Fine ' + key + ' adjustment'}
                        onClick={() => setFineFor(key)}
                      >
                        Fine
                      </button>
                    )
                  }
                />
              </div>
            )
          })}
          <div className="two-fields meets">
            <button
              className="btn"
              disabled={!jump || !!lockCount}
              title="Advance depth to the next meetpoint"
              onClick={() => {
                if (jump) {
                  setFine(null)
                  update({ depth: result.path.depth(jump.offset) })
                }
              }}
            >
              <SkipForward />
              Jump
            </button>
            <button
              className="btn"
              disabled={lockCount >= 2}
              aria-pressed={picking}
              onClick={ws.toggleMeet}
            >
              <Crosshair />
              {picking ? 'Cancel' : 'Add meet'}
            </button>
            {result.at && cut.dirty && !lockCount && result.depth > 1e-7 && (
              <IconButton
                title="Lock meet"
                className="btn lock-meet"
                onClick={() => update({ locks: [result.at!.point] })}
              >
                <LockKeyhole />
              </IconButton>
            )}
          </div>
          {lockCount > 0 && (
            <button
              className="btn subtle"
              onClick={() => update({ locks: [], angle: result.angle, depth: result.depth })}
            >
              <Unlink />
              Clear {lockCount} {lockCount > 1 ? 'meets' : 'meet'}
            </button>
          )}
        </div>
      </div>
      <div className="commit-area">
        {facet && !picking && <FacetTools ws={ws} />}
        {cut.dirty && result.error && (
          <p className="warning" role="status">
            {result.error}
          </p>
        )}
        {cut.dirty && !result.error && result.mergeInto && ws.prefs.merge && (
          <p className="merge-info" role="status">
            Same angle and depth. Adds to {result.mergeInto.label}.
          </p>
        )}
        {cut.dirty && !result.error && result.count < result.indices.length && (
          <p className="warning" role="status">
            {result.count} of {result.indices.length} facets remain after all cuts.
          </p>
        )}
        <div className="row">
          <IconButton
            title={cut.dirty ? 'Cancel changes' : 'Reset controls'}
            className="btn reset"
            onClick={() => {
              setFine(null)
              if (cut.dirty) ws.reset()
              else ws.select(null)
            }}
          >
            <RotateCcw />
          </IconButton>
          {!cut.dirty && cut.id ? (
            <button
              className="btn primary"
              onClick={() => {
                setFine(null)
                ws.select(null)
              }}
            >
              <Plus />
              New cut
            </button>
          ) : (
            <button
              className="btn primary"
              onClick={() => {
                ws.apply()
                setFine(null)
              }}
              disabled={!!result.error}
            >
              <Check />
              {cut.id ? 'Apply changes' : 'Cut tier'}
            </button>
          )}
        </div>
      </div>
    </aside>
  )
}
