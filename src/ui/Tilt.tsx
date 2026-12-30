import TiltWorker from '../workers/tilt.worker?worker&inline'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChartNoAxesCombined, Download, Image, Pause, Play, Video } from 'lucide-react'
import { crownView } from '../core/camera'
import { canvasToBlob, download, filename } from '../core/export'
import { Graph } from './TiltGraph'
import { tiltView, type TiltAxis, type TiltSample } from '../core/performance'
import type { Scene } from '../core/render'
import { Dialog, IconButton, Range, Slider } from './controls'
import type { ToolProps } from './Projects'
import { Stone, type SpectralState } from './Stone'
import { Rainbow } from 'lucide-react'
import { useOpticalSweep, SpectralTilt, downloadSweep, type Group } from './SpectralTilt'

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

const compactLabels: Record<Metric, string> = {
  iso: 'Return',
  cos: 'Cosine',
  window: 'Window',
  head: 'Head',
  other: 'Other',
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

export function Plot({ data, keys = allKeys, tableKeys = noKeys, ...rest }: PlotProps) {
  const curves = useMemo(
    () =>
      metrics
        .filter(({ key }) => keys.includes(key) || tableKeys.includes(key))
        .map(({ key, color, label }) => ({
          color,
          label,
          compact: compactLabels[key],
          solid: keys.includes(key)
            ? data.map((r) => (r.all.samples ? r.all[key] : undefined))
            : undefined,
          dashed: tableKeys.includes(key)
            ? data.map((r) => (r.table.samples ? r.table[key] : undefined))
            : undefined,
        })),
    [keys, tableKeys, data],
  )
  return <Graph {...rest} data={data} curves={curves} />
}

export function TiltDialog({ ws }: ToolProps) {
  const { design: d, mesh } = ws
  const { range, axis, table, tableKeys, keys, fine } = ws.tilt
  const [index, setIndex] = useState(20)
  const [playing, setPlaying] = useState(false)
  const [spectral, select] = useState(ws.liveOptics)
  const [group, choose] = useState<Group>('Optics')
  const [status, update] = useState<SpectralState>({ stage: 'Rendering' })
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useMemo(
    () => ({ mesh, view: crownView, material: d.material, render: d.render }),
    [mesh, d],
  )
  const { data, error } = useSweep(spectral ? null : scene, range, axis, fine ? 128 : 64)
  const optical = useOpticalSweep(spectral ? d : null, mesh, axis, range)
  const ready = spectral ? optical.completed === optical.job.points.length : !!data.length
  const angle = (range * (index - 20)) / 20
  const current = useMemo(() => ({ ...scene, view: tiltView(angle, axis) }), [scene, angle, axis])
  const direction = useRef(1)
  const label = filename(d.title) + ' - Tilt ' + axis + (spectral ? ' - Pleochroma' : '')
  const set = (i: number) => {
    setPlaying(false)
    setIndex(i)
  }
  useEffect(() => {
    if (!playing || !ready) return
    const timer = setInterval(
      () =>
        setIndex((i) => {
          if (i === 0) direction.current = 1
          if (i >= 40) direction.current = -1
          return i + direction.current
        }),
      95,
    )
    return () => clearInterval(timer)
  }, [playing, ready])
  const exportCSV = () => {
    if (spectral) return downloadSweep(label, optical)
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
              ws.exportAs('Tilt ' + axis + ' ' + range, spectral)
            }}
          >
            <Video />
            Tilt GIF
          </button>
          <button className="btn" disabled={!ready} onClick={exportCSV}>
            <Download />
            CSV
          </button>
          <button
            className="btn"
            disabled={!ready}
            onClick={async () =>
              download(
                label + (spectral ? ' - ' + group : '') + '.png',
                await canvasToBlob(canvas.current!),
              )
            }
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
            <Stone
              scene={current}
              lines={false}
              moving={playing}
              spectral={spectral ? d : undefined}
              onSpectral={update}
            />
            {spectral && (
              <span className="tilt-badge" title={status.name}>
                {status.stage === 'Ready'
                  ? status.name
                  : status.stage === 'Moving'
                    ? 'Fast playback'
                    : status.stage === 'Fallback'
                      ? 'Fast preview'
                      : 'Tracing…'}
              </span>
            )}
          </div>
          <div className="tilt-playback">
            <IconButton
              title={playing ? 'Pause tilt' : 'Play tilt'}
              onClick={() => setPlaying(!playing)}
              disabled={!ready}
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
          <div className="tilt-source">
            <button
              className="btn opt-optics"
              aria-label="Pleochroma tilt"
              aria-pressed={spectral}
              onClick={() => {
                setPlaying(false)
                select(!spectral)
              }}
            >
              <Rainbow />
              Pleochroma
            </button>
            {spectral ? (
              <span>Whole stone</span>
            ) : (
              <label>
                <input
                  type="checkbox"
                  checked={fine}
                  onChange={() => ws.adjustTilt({ fine: !fine })}
                />
                Higher sample density
              </label>
            )}
          </div>
        </div>
        <div className="stack">
          {spectral ? (
            <SpectralTilt
              sweep={optical}
              group={group}
              choose={choose}
              index={index}
              range={range}
              setIndex={set}
              canvasRef={canvas}
            />
          ) : (
            <>
              <Plot
                data={data}
                index={index}
                keys={keys}
                tableKeys={table && mesh.table[0] ? tableKeys : noKeys}
                range={range}
                setIndex={set}
                canvasRef={canvas}
                error={error}
                caption={
                  'Tilt ' + axis + ' · ' + d.material.name + ' · RI ' + d.material.ri.toFixed(3)
                }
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
                    ws.adjustTilt({
                      table: !table,
                      tableKeys: tableKeys.length ? tableKeys : allKeys,
                    })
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
            </>
          )}
        </div>
      </div>
    </Dialog>
  )
}
