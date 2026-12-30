import TiltWorker from '../workers/tilt.worker?worker&inline'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChartNoAxesCombined, Download, Image, Pause, Play, Video } from 'lucide-react'
import { crownView } from '../core/camera'
import { canvasToBlob, download, filename } from '../core/export'
import { clamp } from '../core/math'
import { tiltView, type TiltAxis, type TiltSample } from '../core/performance'
import type { Scene } from '../core/render'
import { Dialog, IconButton, Range, Slider } from './controls'
import type { ToolProps } from './Projects'
import { Stone } from './Stone'

export function useSweep(scene: Scene | null, range: number, axis: TiltAxis, n = 64, steps = 41) {
  const [data, set] = useState<TiltSample[]>([])
  const [error, setError] = useState('')
  // Do not expose a previous design's numbers, even for a single paint.
  useLayoutEffect(() => {
    set([])
    setError('')
    if (!scene) return
    const worker = new TiltWorker()
    worker.onmessage = ({ data }) => {
      set(data)
      worker.terminate()
    }
    worker.onerror = () => setError('The performance worker could not start. Reload to try again.')
    const timer = setTimeout(() => worker.postMessage({ scene, range, axis, n, steps }), 100)
    return () => {
      clearTimeout(timer)
      worker.terminate()
    }
  }, [scene, range, axis, n, steps])
  return { data, error }
}

export const metrics = [
  { key: 'iso', label: 'Return', color: '#64e0c2' },
  { key: 'cos', label: 'Cosine', color: '#83aaff' },
  { key: 'window', label: 'Window', color: '#ff9885' },
  { key: 'head', label: 'Head shadow', color: '#e1b0ff' },
  { key: 'other', label: 'Diffuse / limit', color: '#f6cd79' },
] as const

type Metric = (typeof metrics)[number]['key']
const allKeys = metrics.map((m) => m.key)
const noKeys: Metric[] = []

const plotSize = (small: boolean) =>
  small ? { l: 68, t: 47, r: 28, b: 70 } : { l: 47, t: 37, r: 20, b: 53 }
const compactLabels: Record<Metric, string> = {
  iso: 'Return',
  cos: 'Cosine',
  window: 'Window',
  head: 'Head',
  other: 'Other',
}
function paint(
  canvas: HTMLCanvasElement,
  rows: TiltSample[],
  range: number,
  keys: Metric[],
  tableKeys: Metric[],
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
  const y = (pct: number) => t + (h - t - b) * (1 - pct / 100)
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
    c.fillText(i + '%', l - 9, y(i) + 4)
    line(l, y(i), w - r, y(i))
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
  const filtered = metrics.filter((m) => keys.includes(m.key) || tableKeys.includes(m.key))
  filtered.forEach(({ key, color, label }, k) => {
    c.strokeStyle = c.fillStyle = color
    for (const mode of ['all', 'table'] as const) {
      if (!(mode === 'all' ? keys : tableKeys).includes(key)) continue
      c.setLineDash(mode === 'table' ? [4, 4] : [])
      c.lineWidth = (mode === 'table' ? 1.3 : 2.1) * (small ? 1.4 : 1)
      c.lineJoin = 'round'
      c.beginPath()
      let started = false
      rows.forEach((row, i) => {
        if (!row[mode].samples) {
          started = false
          return
        }
        const height = y(row[mode][key])
        if (started) c.lineTo(pos(i), height)
        else {
          c.moveTo(pos(i), height)
          started = true
        }
      })
      c.stroke()
      c.setLineDash([])
      if (rows[index]?.[mode].samples) {
        c.beginPath()
        c.arc(px, y(rows[index][mode][key]), 3.1, 0, 2 * Math.PI)
        if (mode === 'all') c.fill()
        else c.stroke()
      }
    }
    const base = small ? 16 + (k * (w - 18)) / filtered.length : x(k / filtered.length)
    c.beginPath()
    if (keys.includes(key)) {
      c.arc(base + 3, h - (small ? 19 : 13), small ? 5 : 3, 0, Math.PI * 2)
      c.fill()
    }
    if (tableKeys.includes(key)) {
      c.setLineDash([3, 2])
      c.lineWidth = 2
      line(base - 2, h - (small ? 9 : 6), base + 9, h - (small ? 9 : 6))
      c.setLineDash([])
    }
    c.textAlign = 'left'
    c.fillText(small ? compactLabels[key] : label, base + (small ? 16 : 11), h - (small ? 13 : 9))
  })
}

interface PlotProps {
  data: TiltSample[]
  range: number
  index?: number
  setIndex?: (n: number) => void
  keys?: Metric[]
  tableKeys?: Metric[]
  caption?: string
  canvasRef?: React.RefObject<HTMLCanvasElement | null>
  error?: string
}
export function Plot({
  data,
  range,
  index = -1,
  setIndex,
  keys = allKeys,
  tableKeys = noKeys,
  caption = 'Projected light return',
  canvasRef,
  error,
}: PlotProps) {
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
    if (ref.current) paint(ref.current, data, range, keys, tableKeys, index, caption, small)
  }, [data, range, keys, index, caption, tableKeys, ref, small])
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

export function TiltDialog({ ws }: ToolProps) {
  const { design: d, mesh } = ws
  const { range, axis, table, tableKeys, keys, fine } = ws.tilt
  const [index, setIndex] = useState(20)
  const [playing, setPlaying] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useMemo(
    () => ({ mesh, view: crownView, material: d.material, render: d.render }),
    [mesh, d],
  )
  const { data, error } = useSweep(scene, range, axis, fine ? 128 : 64)
  const angle = data[index]?.angle ?? 0
  const current = useMemo(() => ({ ...scene, view: tiltView(angle, axis) }), [scene, angle, axis])
  const direction = useRef(1)
  const label = filename(d.title) + ' - Tilt ' + axis
  const set = (i: number) => {
    setPlaying(false)
    setIndex(i)
  }
  useEffect(() => {
    if (!playing || data.length === 0) return
    const timer = setInterval(
      () =>
        setIndex((i) => {
          if (i === 0) direction.current = 1
          if (i >= data.length - 1) direction.current = -1
          return i + direction.current
        }),
      95,
    )
    return () => clearInterval(timer)
  }, [playing, data])
  const exportCSV = () => {
    const headers = [
      'Tilt ' + axis + ' (deg)',
      ...allKeys,
      ...allKeys.map((k) => 'Table ' + k),
      'Samples',
      'Table samples',
    ]
    const rows = data.map((r) => [
      r.angle.toFixed(3),
      ...allKeys.map((k) => r.all[k].toFixed(4)),
      ...allKeys.map((k) => (r.table.samples ? r.table[k].toFixed(4) : '')),
      r.all.samples,
      r.table.samples,
    ])
    download(
      label + '.csv',
      [headers, ...rows].map((r) => r.join(',')).join('\r\n'),
      'text/csv;charset=utf-8',
    )
  }
  return (
    <Dialog
      title="Tilt performance"
      icon={<ChartNoAxesCombined />}
      className="tilt-dialog"
      onClose={ws.close}
      footer={
        <>
          <button
            className="btn subtle push"
            onClick={() => {
              ws.exportAs('Tilt ' + axis + ' ' + range)
            }}
          >
            <Video />
            Tilt GIF
          </button>
          <button className="btn" disabled={!data.length} onClick={exportCSV}>
            <Download />
            CSV
          </button>
          <button
            className="btn"
            disabled={!data.length}
            onClick={async () => download(label + '.png', await canvasToBlob(canvas.current!))}
          >
            <Image />
            Graph PNG
          </button>
          <button className="btn primary" onClick={ws.close}>
            Done
          </button>
        </>
      }
    >
      <div className="tilt-grid">
        <div className="stack">
          <div className="preview-stage" style={{ background: d.render.background }}>
            <Stone scene={current} lines={false} moving={playing} />
          </div>
          <div className="tilt-playback">
            <IconButton
              title={playing ? 'Pause tilt' : 'Play tilt'}
              onClick={() => setPlaying(!playing)}
              disabled={!data.length}
            >
              {playing ? <Pause /> : <Play />}
            </IconButton>
            <Range label="Preview tilt" min={0} max={40} step={1} value={index} onChange={set} />
            <b>{angle.toFixed(1)}°</b>
          </div>
          <div className="segmented">
            {(['X', 'Y'] as const).map((a) => (
              <button key={a} aria-pressed={a === axis} onClick={() => ws.adjustTilt({ axis: a })}>
                Tilt {a}
              </button>
            ))}
          </div>
          <Slider
            label="Range"
            value={range}
            min={1}
            max={75}
            integer
            step={1}
            unit="±°"
            onChange={(range) => ws.adjustTilt({ range })}
          />
          <label>
            <input type="checkbox" checked={fine} onChange={() => ws.adjustTilt({ fine: !fine })} />
            Higher sample density
          </label>
        </div>
        <div className="stack">
          <Plot
            data={data}
            index={index}
            keys={keys}
            tableKeys={table && mesh.table[0] ? tableKeys : noKeys}
            range={range}
            setIndex={set}
            canvasRef={canvas}
            error={error}
            caption={'Tilt ' + axis + ' · ' + d.material.name + ' · RI ' + d.material.ri.toFixed(3)}
          />
          <div className="metrics">
            {metrics.map(({ key, color, label }) => (
              <button
                key={key}
                aria-pressed={keys.includes(key)}
                disabled={keys.length === 1 && keys[0] === key}
                onClick={() =>
                  ws.adjustTilt({
                    keys: keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key],
                  })
                }
              >
                <i style={{ background: color }} />
                <span>{label}</span>
                <strong>{data[index] ? data[index].all[key].toFixed(1) + '%' : '—'}</strong>
              </button>
            ))}
          </div>
          <label>
            <input
              type="checkbox"
              checked={table && !!mesh.table[0]}
              disabled={!mesh.table[0]}
              onChange={() =>
                ws.adjustTilt({ table: !table, tableKeys: tableKeys.length ? tableKeys : allKeys })
              }
            />
            Overlay table-only results with dashed lines
          </label>
          {table && !!mesh.table[0] && (
            <div className="metrics table-metrics" role="group" aria-label="Table curves">
              {metrics.map(({ key, color, label }) => (
                <button
                  key={key}
                  aria-label={'Table ' + label}
                  aria-pressed={tableKeys.includes(key)}
                  disabled={tableKeys.length === 1 && tableKeys[0] === key}
                  onClick={() =>
                    ws.adjustTilt({
                      tableKeys: tableKeys.includes(key)
                        ? tableKeys.filter((k) => k !== key)
                        : [...tableKeys, key],
                    })
                  }
                >
                  <i style={{ borderColor: color }} />
                  <span>{label}</span>
                  <strong>
                    {data[index]?.table.samples ? data[index].table[key].toFixed(1) + '%' : '—'}
                  </strong>
                </button>
              ))}
            </div>
          )}
          <p>
            Click or drag the graph to inspect an angle. Return counts unobstructed rays exiting
            above the horizon. Cosine weights those rays by exit angle. Window counts leakage.
            Values are sampled estimates before color absorption. The optimizer uses these graph
            settings.
          </p>
        </div>
      </div>
    </Dialog>
  )
}
