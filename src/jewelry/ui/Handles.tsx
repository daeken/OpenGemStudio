import { useRef, useState, type PointerEvent, type KeyboardEvent } from 'react'
import { MoveDiagonal2, MoveHorizontal, RotateCw } from 'lucide-react'
import { clamp, clean, mod, dot, RAD } from '../../core/math'
import { type Lens, screen } from '../camera'
import { type Setting, type Assembly } from '../scene'
import { type Override, type Piece, bounded } from '../model'
import { rotate, at } from '../geometry'
import { canShift } from '../edit'

type Mode = 'size' | 'rotation' | 'offset'
const buttons = {
  size: { label: 'Resize stone', Icon: MoveDiagonal2, angle: 40 },
  rotation: { label: 'Rotate stone', Icon: RotateCw, angle: -40 },
  offset: { label: 'Move along layout', Icon: MoveHorizontal, angle: 140 },
}
type Drag = {
  mode: Mode
  id: number
  value: number
  x: number
  y: number
  cx: number
  cy: number
  tx: number
  ty: number
  orientation: number
}
interface Props {
  scene: Assembly
  piece: Piece
  lens: Lens
  target: Setting
  change: (name: Mode, value: Override) => void
  holding: (n: boolean) => void
}
export function Handles({ scene, piece: p, lens: f, target, change, holding }: Props) {
  const active = useRef<Drag | null>(null)
  const [edit, label] = useState<Mode | null>(null)
  const [cx, cy] = screen(target.origin, f)
  const radius = Math.max(29, (target.radius * 1.085) / f.step)
  const part = scene.parts[target.part],
    size = scene.forms[part.form].box.size[0]
  const value = { size, rotation: target.stone.rotation, offset: p.edits[target.id]?.offset ?? 0 }
  const right = rotate(part.frame, -value.rotation * RAD)
  const [px, py] = screen(at(right, 1), f)
  function begin(mode: Mode, e: PointerEvent<HTMLButtonElement>) {
    if (active.current) return
    e.preventDefault()
    const r = e.currentTarget.closest('.j-stage')!.getBoundingClientRect()
    let tx = px - cx,
      ty = py - cy
    if (tx * tx + ty * ty < 0.2 / f.step ** 2) {
      tx = 1 / f.step
      ty = 0
    }
    active.current = {
      mode,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      cx: cx + r.left,
      cy: cy + r.top,
      value: value[mode],
      tx,
      ty,
      orientation: dot(part.frame.z, f.eye) > 0 ? -1 : 1,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    holding(true)
    label(mode)
  }
  function apply(mode: Mode, n: number, snap: boolean) {
    const step = snap ? (mode === 'rotation' ? 15 : 0.5) : mode === 'rotation' ? 1 : 0.01
    n = clean(Math.round(n / step) * step, 2)
    if (mode === 'rotation') n = mod(n + 180, 360) - 180
    if (mode === 'size') n = clamp(n, 0.1, 60)
    if (n !== value[mode]) change(mode, { [mode]: bounded(mode, n) })
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    const a = active.current
    if (!a || a.id !== e.pointerId) return
    const x = e.clientX - a.cx,
      y = e.clientY - a.cy,
      ox = a.x - a.cx,
      oy = a.y - a.cy
    const n =
      a.mode === 'size'
        ? (a.value * Math.hypot(x, y)) / Math.max(1, Math.hypot(ox, oy))
        : a.mode === 'rotation'
          ? a.value + (a.orientation * (Math.atan2(y, x) - Math.atan2(oy, ox))) / RAD
          : a.value + ((x - ox) * a.tx + (y - oy) * a.ty) / (a.tx * a.tx + a.ty * a.ty)
    apply(a.mode, n, e.shiftKey)
  }
  function key(mode: Mode, e: KeyboardEvent) {
    const plus = e.key === 'ArrowUp' || e.key === 'ArrowRight',
      minus = e.key === 'ArrowDown' || e.key === 'ArrowLeft'
    if (plus || minus) {
      e.preventDefault()
      apply(
        mode,
        value[mode] + (plus ? 1 : -1) * (mode === 'rotation' ? 1 : 0.1) * (e.shiftKey ? 10 : 1),
        false,
      )
    }
  }
  function release() {
    if (!active.current) return
    active.current = null
    holding(false)
    label(null)
  }
  const modes: Mode[] = canShift(p, target.id)
    ? ['size', 'rotation', 'offset']
    : ['size', 'rotation']
  return (
    <div className="j-handles">
      <div className="j-selection" style={{ left: cx, top: cy, width: radius * 2 }} />
      {modes.map((mode) => {
        const { Icon, label, angle } = buttons[mode]
        const a = angle * RAD
        const valueText = clean(value[mode], 2) + (mode === 'rotation' ? '°' : ' mm')
        return (
          <button
            key={mode}
            title={label + ' · ' + valueText}
            aria-label={label}
            role="slider"
            aria-valuemin={mode === 'size' ? 0.1 : mode === 'rotation' ? -180 : -50}
            aria-valuemax={mode === 'size' ? 60 : mode === 'rotation' ? 180 : 50}
            aria-valuenow={clean(value[mode], 2)}
            aria-valuetext={valueText}
            className={'j-handle ' + mode}
            style={{
              left: clamp(cx + Math.cos(a) * radius, 18, f.width - 18),
              top: clamp(cy + Math.sin(a) * radius, 48, f.height - 47),
            }}
            onPointerDown={(e) => begin(mode, e)}
            onPointerMove={move}
            onPointerUp={release}
            onLostPointerCapture={release}
            onKeyDown={(e) => key(mode, e)}
            onPointerCancel={release}
          >
            <Icon />
          </button>
        )
      })}
      {edit && (
        <span
          className="j-value"
          style={{
            left: clamp(cx, 50, f.width - 50),
            top: clamp(cy - radius - 34, 46, f.height - 60),
          }}
        >
          {clean(value[edit], 2)}
          {edit === 'rotation' ? '°' : ' mm'}
        </span>
      )}
    </div>
  )
}
