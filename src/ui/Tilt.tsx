import { useEffect, useMemo, useRef, useState } from 'react'
import { ChartNoAxesCombined, Download, Image, Pause, Play, Video } from 'lucide-react'
import { crownView } from '../core/camera'
import { canvasToBlob, download, filename } from '../core/export'
import { clamp } from '../core/math'
import { tiltView, type TiltAxis, type TiltSample } from '../core/performance'
import type { Scene } from '../core/render'
import { Dialog, IconButton, Range, Slider } from './controls'
import type { ToolProps } from './Projects'
import { Stone } from './Stone'

export function useSweep(scene: Scene, range: number, axis: TiltAxis, n = 64, steps = 41) {
  const [data, set] = useState<TiltSample[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    set([])
    setError('')
    const worker = new Worker(new URL('../workers/tilt.worker.ts', import.meta.url), {
      type: 'module',
    })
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

function paint(
  canvas: HTMLCanvasElement,
  rows: TiltSample[],
  range: number,
  keys: Metric[],
  table: boolean,
  index: number,
  caption: string,
) {
  const c = canvas.getContext('2d')!
  const w = 580,
    h = 320,
    l = 47,
    t = 37,
    r = 20,
    b = 53
  canvas.width = w * 2
  canvas.height = h * 2
  c.scale(2, 2)
  c.fillStyle = '#11161e'
  c.fillRect(0, 0, w, h)
  c.fillStyle = '#d4dbe5'
  c.font = '500 12px Inter,sans-serif'
  c.fillText(caption, l, 21)
  c.font = '11px Inter,sans-serif'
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
  for (let i = 0; i <= 100; i += 20) {
    c.fillText(i + '%', l - 9, y(i) + 4)
    line(l, y(i), w - r, y(i))
  }
  c.textAlign = 'center'
  for (let j = 0; j <= 6; j++) {
    const px = x(j / 6)
    c.fillText(+(range * (j / 3 - 1)).toFixed(1) + '°', px, h - b + 17)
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
  const filtered = metrics.filter((m) => keys.includes(m.key))
  filtered.forEach(({ key, color, label }, k) => {
    c.strokeStyle = c.fillStyle = color
    for (const mode of table ? (['all', 'table'] as const) : (['all'] as const)) {
      c.setLineDash(mode === 'table' ? [4, 4] : [])
      c.lineWidth = mode === 'table' ? 1.3 : 2.1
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
    }
    if (rows[index]) {
      c.beginPath()
      c.arc(px, y(rows[index].all[key]), 3.1, 0, 2 * Math.PI)
      c.fill()
    }
    const base = x(k / filtered.length)
    c.beginPath()
    c.arc(base + 3, h - 13, 3, 0, Math.PI * 2)
    c.fill()
    c.textAlign = 'left'
    c.fillText(label, base + 11, h - 9)
  })
}

interface PlotProps {
  data: TiltSample[]
  range: number
  index?: number
  setIndex?: (n: number) => void
  keys?: Metric[]
  table?: boolean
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
  table = false,
  caption = 'Projected light return',
  canvasRef,
  error,
}: PlotProps) {
  const ownRef = useRef<HTMLCanvasElement>(null)
  const ref = canvasRef ?? ownRef
  useEffect(() => {
    if (ref.current) paint(ref.current, data, range, keys, table, index, caption)
  }, [data, range, keys, index, caption, table, ref])
  function scrub(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = clamp((((e.clientX - rect.x) / rect.width) * 580 - 47) / 513, 0, 1)
    if (data.length) setIndex?.(Math.round(x * (data.length - 1)))
  }
  return (
    <div className="tilt-plot">
      <canvas
        ref={ref}
        role="img"
        aria-label={caption + ' for ' + range + ' degrees in each direction'}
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
  const [range, setRange] = useState(30)
  const [axis, setAxis] = useState<TiltAxis>('X')
  const [table, setTable] = useState(false)
  const [keys, setKeys] = useState<Metric[]>(allKeys)
  const [index, setIndex] = useState(20)
  const [playing, setPlaying] = useState(false)
  const [fine, setFine] = useState(false)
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
              <button key={a} aria-pressed={a === axis} onClick={() => setAxis(a)}>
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
            onChange={setRange}
          />
          <label>
            <input type="checkbox" checked={fine} onChange={() => setFine(!fine)} />
            Higher sample density
          </label>
        </div>
        <div className="stack">
          <Plot
            data={data}
            index={index}
            keys={keys}
            table={table}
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
                onClick={() =>
                  setKeys(keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key])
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
              checked={table}
              disabled={!mesh.table[0]}
              onChange={() => setTable(!table)}
            />
            Overlay table-only results with dashed lines
          </label>
          <p>
            Click or drag the graph to inspect an angle. Return counts unobstructed rays exiting
            above the horizon. Cosine weights those rays by exit angle. Window counts leakage.
            Values are sampled estimates before color absorption.
          </p>
        </div>
      </div>
    </Dialog>
  )
}
