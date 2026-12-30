import { useLayoutEffect, useRef, useState } from 'react'
import { clamp } from '../core/math'

export interface Curve {
  label: string
  compact?: string
  color: string
  solid?: (number | undefined)[]
  dashed?: (number | undefined)[]
}

const plotSize = (small: boolean) =>
  small ? { l: 68, t: 47, r: 28, b: 70 } : { l: 47, t: 37, r: 20, b: 53 }
function paint(
  canvas: HTMLCanvasElement,
  rows: { angle: number }[],
  range: number,
  curves: Curve[],
  limit: number,
  unit: string,
  index: number,
  caption: string,
  small: boolean,
) {
  const c = canvas.getContext('2d')!
  const w = 580,
    h = 320
  const { l, t, r, b } = plotSize(small)
  canvas.width = w * 2
  canvas.height = h * 2
  c.scale(2, 2)
  c.fillStyle = '#11161e'
  c.fillRect(0, 0, w, h)
  c.fillStyle = '#d4dbe5'
  c.font = small ? '500 19px Inter,sans-serif' : '500 13px Inter,sans-serif'
  c.fillText(caption, l, small ? 27 : 21, w - l - r)
  c.font = small ? '18px Inter,sans-serif' : '12px Inter,sans-serif'
  const x = (fraction: number) => l + (w - l - r) * fraction
  const y = (value: number) => t + (h - t - b) * (1 - clamp(value / limit, 0, 1))
  const line = (ax: number, ay: number, bx: number, by: number) => {
    c.beginPath()
    c.moveTo(ax, ay)
    c.lineTo(bx, by)
    c.stroke()
  }
  c.textAlign = 'right'
  c.lineWidth = 1
  c.strokeStyle = '#2c3441'
  c.fillStyle = '#92a0b1'
  for (let i = 0; i <= 100; i += small ? 25 : 20) {
    const value = (limit * i) / 100
    c.fillText(Number(value.toPrecision(3)) + unit, l - 9, y(value) + 4)
    line(l, y(value), w - r, y(value))
  }
  c.textAlign = 'center'
  const ticks = small ? 4 : 6
  for (let j = 0; j <= ticks; j++) {
    const px = x(j / ticks)
    c.fillText(+(range * ((2 * j) / ticks - 1)).toFixed(1) + '°', px, h - b + (small ? 24 : 17))
    line(px, t, px, h - b)
  }
  const pos = (i: number) => x(i / (rows.length - 1))
  const px = pos(index)
  if (index >= 0 && index < rows.length) {
    c.strokeStyle = '#9099a8'
    c.setLineDash([2, 4])
    line(px, t, px, h - b)
    c.setLineDash([])
  }
  curves.forEach(({ solid, dashed, color, label, compact }, k) => {
    c.strokeStyle = c.fillStyle = color
    for (const mode of ['all', 'table'] as const) {
      const values = mode === 'all' ? solid : dashed
      if (!values) continue
      c.setLineDash(mode === 'table' ? [4, 4] : [])
      c.lineWidth = (mode === 'table' ? 1.3 : 2.1) * (small ? 1.4 : 1)
      c.lineJoin = 'round'
      c.beginPath()
      let started = false
      values.forEach((value, i) => {
        if (value === undefined) {
          started = false
          return
        }
        const height = y(value)
        if (started) c.lineTo(pos(i), height)
        else {
          c.moveTo(pos(i), height)
          started = true
        }
      })
      c.stroke()
      c.setLineDash([])
      const v = values[index]
      if (v !== undefined) {
        c.beginPath()
        c.arc(px, y(v), 3.1, 0, 2 * Math.PI)
        if (mode === 'all') c.fill()
        else c.stroke()
      }
    }
    const base = small ? 16 + (k * (w - 18)) / curves.length : x(k / curves.length)
    c.beginPath()
    if (solid) {
      c.arc(base + 3, h - (small ? 19 : 13), small ? 5 : 3, 0, Math.PI * 2)
      c.fill()
    }
    if (dashed) {
      c.setLineDash([3, 2])
      c.lineWidth = 2
      line(base - 2, h - (small ? 9 : 6), base + 9, h - (small ? 9 : 6))
      c.setLineDash([])
    }
    c.textAlign = 'left'
    c.fillText(small && compact ? compact : label, base + (small ? 16 : 11), h - (small ? 13 : 9))
  })
}

export interface GraphProps {
  data: { angle: number }[]
  range: number
  index?: number
  setIndex?: (n: number) => void
  curves: Curve[]
  limit?: number
  unit?: string
  caption?: string
  canvasRef?: React.RefObject<HTMLCanvasElement | null>
  error?: string
}
export function Graph({
  data,
  range,
  index = -1,
  setIndex,
  curves,
  limit = 100,
  unit = '%',
  caption = 'Projected light return',
  canvasRef,
  error,
}: GraphProps) {
  const ownRef = useRef<HTMLCanvasElement>(null)
  const ref = canvasRef ?? ownRef
  const [small, setSmall] = useState(false)
  useLayoutEffect(() => {
    const target = ref.current
    if (!target) return
    const resize = () => setSmall(target.clientWidth < 480)
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(target)
    return () => observer.disconnect()
  }, [ref])
  useLayoutEffect(() => {
    if (ref.current) paint(ref.current, data, range, curves, limit, unit, index, caption, small)
  }, [data, range, curves, index, caption, ref, small, limit, unit])
  function scrub(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    const { l, r } = plotSize(small)
    const x = clamp((((e.clientX - rect.x) / rect.width) * 580 - l) / (580 - l - r), 0, 1)
    if (data.length) setIndex?.(Math.round(x * (data.length - 1)))
  }
  return (
    <div className="tilt-plot">
      <canvas
        ref={ref}
        role={setIndex ? 'slider' : 'img'}
        aria-label={caption + ' for ' + range + ' degrees in each direction'}
        tabIndex={setIndex ? 0 : undefined}
        aria-valuemin={setIndex ? -range : undefined}
        aria-valuemax={setIndex ? range : undefined}
        aria-valuenow={setIndex ? Number((data[index]?.angle ?? 0).toFixed(3)) : undefined}
        onKeyDown={(e) => {
          if (!setIndex || !data.length) return
          let next = index
          if (e.key === 'Home') next = 0
          else if (e.key === 'End') next = data.length - 1
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next--
          else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next++
          else return
          e.preventDefault()
          setIndex(clamp(next, 0, data.length - 1))
        }}
        style={{ cursor: setIndex ? 'crosshair' : 'default' }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          scrub(e)
        }}
        onPointerMove={(e) => {
          if (e.buttons) scrub(e)
        }}
      />
      {!data.length && <div className="computing">{error || 'Tracing rays…'}</div>}
    </div>
  )
}
