import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Grid2X2, RefreshCcw, ScanSearch } from 'lucide-react'
import { crownView } from '../core/camera'
import { availableLights } from '../core/designs'
import { clamp, clean } from '../core/math'
import { tiltView } from '../core/performance'
import { tangentVariant } from '../core/transform'
import OptimizeWorker from '../workers/optimize.worker?worker&inline'
import type { GridJob, Thumb, Trial } from '../workers/optimize.worker'
import type { Lighting } from '../core/types'
import { Actions, Dialog, Field, Numeric, Select } from './controls'
import type { ToolProps } from './Projects'
import { Preview } from './Stone'
import { Plot, useSweep } from './Tilt'

const sequence = (a: number, b: number, n: number) =>
  Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1))
type Interval = [number, number]
function Bounds({
  label,
  range,
  onChange,
}: {
  label: string
  range: Interval
  onChange: (r: Interval) => void
}) {
  return (
    <div className="row opt-bounds">
      <span>{label}</span>
      <Numeric
        label={label + ' minimum'}
        value={range[0]}
        min={20}
        max={range[1] - 0.1}
        step={1}
        digits={1}
        unit="%"
        onChange={(n) => onChange([n, range[1]])}
      />
      <span>–</span>
      <Numeric
        label={label + ' maximum'}
        value={range[1]}
        min={range[0] + 0.1}
        max={250}
        step={1}
        digits={1}
        unit="%"
        onChange={(n) => onChange([range[0], n])}
      />
    </div>
  )
}

function Thumbnail({ image }: { image?: ImageData | null }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    if (image) ref.current?.getContext('2d')?.putImageData(image, 0, 0)
  }, [image])
  if (!image) return <span aria-hidden="true">{image === null ? '—' : '…'}</span>
  return (
    <canvas
      ref={ref}
      width={image.width}
      height={image.height}
      className="ready"
      aria-hidden="true"
    />
  )
}

function useThumbnails(job: GridJob) {
  const [state, setState] = useState<{
    job: GridJob
    images: Record<number, ImageData | null>
    error: string
  }>()
  useEffect(() => {
    const workers: Worker[] = []
    let active = true
    const stop = () => {
      active = false
      workers.forEach((w) => w.terminate())
    }
    const fail = () => {
      if (!active) return
      stop()
      setState({
        job,
        images: {},
        error: 'Could not start the preview grid. The selected ratios can still be inspected.',
      })
    }
    // Slider moves and refinements cancel the old grid before starting another.
    // Render the center first, then expand in rings around it.
    const timer = setTimeout(() => {
      const half = (Math.sqrt(job.trials.length) - 1) / 2
      const distance = (t: Trial) => Math.hypot(t.x - half, t.y - half)
      const cells = [...job.trials].sort((a, b) => distance(a) - distance(b))
      const n = Math.min(2, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))
      try {
        for (let i = 0; i < n; i++) {
          const worker = new OptimizeWorker()
          workers.push(worker)
          worker.onmessage = ({ data }: MessageEvent<Thumb>) => {
            if (!active) return
            setState((old) => ({
              job,
              images: { ...(old?.job === job ? old.images : {}), [data.id]: data.image },
              error: '',
            }))
          }
          worker.onerror = fail
          worker.postMessage({ ...job, trials: cells.filter((_, j) => j % n === i) })
        }
      } catch {
        fail()
      }
    }, 75)
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [job])
  return state?.job === job ? state : { images: {} as Record<number, ImageData | null>, error: '' }
}

export function OptimizerDialog({ ws }: ToolProps) {
  const { design: d, mesh } = ws
  const [pRange, setP] = useState<Interval>([85, 115])
  const [cRange, setC] = useState<Interval>([80, 120])
  const [n, setN] = useState(5)
  const [position, setPos] = useState([2, 2])
  const [ri, setRi] = useState(d.material.ri)
  const [lighting, setLighting] = useState<Lighting>(d.render.lighting)
  const [saveLight, setSave] = useState(false)
  const [drag, setDrag] = useState<{ x: number; y: number; toX: number; toY: number } | null>(null)
  const p = useMemo(() => sequence(pRange[0], pRange[1], n), [pRange, n])
  const c = useMemo(() => sequence(cRange[1], cRange[0], n), [cRange, n])
  const material = useMemo(() => ({ ...d.material, ri }), [d.material, ri])
  const render = useMemo(() => ({ ...d.render, lighting }), [d.render, lighting])
  const cells = useMemo(
    () => c.flatMap((cy, y) => p.map((px, x) => ({ id: y * n + x, x, y, px, cy }))),
    [c, p, n],
  )
  const job = useMemo(
    () => ({ design: { ...d, material, render }, mesh, trials: cells, width: Math.round(520 / n) }),
    [d, material, render, mesh, cells, n],
  )
  const { images, error: gridError } = useThumbnails(job)
  const [x, y] = position
  const current = cells[y * n + x]
  const variant = useMemo(
    () => tangentVariant(d, mesh, current.px / 100, current.cy / 100),
    [current, d, mesh],
  )
  const selected = useMemo(
    () => ({ mesh: variant.mesh ?? mesh, render, material, view: crownView }),
    [variant, mesh, render, material],
  )
  const cell = { ...current, next: variant.design, scene: variant.mesh ? selected : null }
  const { range, axis, keys, table, fine } = ws.tilt
  const { data, error } = useSweep(cell.scene, range, axis, fine ? 128 : 64, 21)
  const [index, setIndex] = useState(10)
  const angle = clean((range * (index - 10)) / 10, 2)
  const stats = data[index]?.all
  const view = useMemo(() => tiltView(angle, axis), [angle, axis])
  const tilted = useMemo(
    () => ({
      ...selected,
      view,
      render: { ...render, resolution: Math.min(render.resolution, 320) },
    }),
    [selected, render, view],
  )
  const center = (k = n) => setPos([Math.floor(k / 2), Math.floor(k / 2)])
  function refine() {
    const w = (pRange[1] - pRange[0]) / 4,
      h = (cRange[1] - cRange[0]) / 4
    setP([Math.max(20, cell.px - w), Math.min(250, cell.px + w)])
    setC([Math.max(20, cell.cy - h), Math.min(250, cell.cy + h)])
    center()
  }
  function pointer(e: PointerEvent) {
    const rect = e.currentTarget.getBoundingClientRect()
    const clampIndex = (v: number) => clamp(Math.floor(n * v), 0, n - 1)
    return [
      clampIndex((e.clientX - rect.left) / rect.width),
      clampIndex((e.clientY - rect.top) / rect.height),
    ]
  }
  function finish() {
    if (!drag) return
    const { x, y, toX, toY } = drag
    if (x === toX && y === toY) setPos([x, y])
    else {
      if (x !== toX) setP([p[Math.min(x, toX)], p[Math.max(x, toX)]])
      if (y !== toY) setC([c[Math.max(y, toY)], c[Math.min(y, toY)]])
      center()
    }
    setDrag(null)
  }
  return (
    <Dialog
      title="Manual optimizer"
      icon={<Grid2X2 />}
      className="optimizer"
      onClose={ws.close}
      footer={
        <>
          <button
            className="btn subtle push"
            onClick={() => {
              setP([85, 115])
              setC([80, 120])
              center()
            }}
          >
            <RefreshCcw />
            Reset ranges
          </button>
          <Actions
            label="Apply ratios"
            cancel={ws.close}
            disabled={!cell.scene}
            apply={() => {
              const next = saveLight ? { ...cell.next, material, render } : cell.next
              if (ws.change(next)) ws.close()
            }}
          />
        </>
      }
    >
      <div className="opt-layout">
        <div className="opt-left">
          <div className="opt-axes">
            <span>Crown ↓</span>
            <span>Pavilion →</span>
            <Select
              label="Grid divisions"
              value={n + ' × ' + n}
              options={['3 × 3', '5 × 5', '7 × 7', '9 × 9']}
              onChange={(v) => {
                const size = parseInt(v)
                setN(size)
                center(size)
              }}
            />
          </div>
          <div className="opt-columns" style={{ gridTemplateColumns: 'repeat(' + n + ',1fr)' }}>
            {p.map((v) => (
              <span key={v}>{clean(v, 1)}</span>
            ))}
          </div>
          <div className="opt-body">
            <div className="opt-rows">
              {c.map((v) => (
                <span key={v}>{clean(v, 1)}</span>
              ))}
            </div>
            <div
              className="opt-cells"
              style={{ gridTemplateColumns: 'repeat(' + n + ',minmax(0,1fr))' }}
              onPointerDown={(e) => {
                if (e.button !== 0) return
                const [x, y] = pointer(e)
                e.currentTarget.setPointerCapture(e.pointerId)
                setDrag({ x, y, toX: x, toY: y })
              }}
              onPointerMove={(e) => {
                if (!drag) return
                const [toX, toY] = pointer(e)
                if (toX !== drag.toX || toY !== drag.toY) setDrag({ ...drag, toX, toY })
              }}
              onPointerUp={finish}
              onPointerCancel={() => setDrag(null)}
            >
              {cells.map((cell, i) => {
                const name =
                  'Pavilion ' + clean(cell.px, 2) + '% · Crown ' + clean(cell.cy, 2) + '%'
                const inRange =
                  !!drag &&
                  (cell.x - drag.x) * (cell.x - drag.toX) <= 0 &&
                  (cell.y - drag.y) * (cell.y - drag.toY) <= 0
                return (
                  <button
                    key={i}
                    disabled={images[i] === null}
                    aria-pressed={x === cell.x && y === cell.y}
                    className={inRange ? 'in-range' : ''}
                    title={name}
                    aria-label={name}
                    onClick={(e) => {
                      if (e.detail === 0) setPos([cell.x, cell.y])
                    }}
                  >
                    <Thumbnail image={images[i]} />
                  </button>
                )
              })}
            </div>
          </div>
          {gridError && (
            <p role="status" className="warning">
              {gridError}
            </p>
          )}
          <p>
            Ratios are percentages of the original slopes. Pick a stone or drag across a region to
            narrow the grid. Drag the graph to tilt the selected cut. Adjust the axis and range in
            Tilt performance.
          </p>
        </div>
        <div className="stack opt-controls">
          <div className="opt-current">
            <div className="preview-stage">
              {cell.scene && <Preview scene={tilted} size={144} />}
            </div>
            <div className="stack">
              <div className="row">
                <span>Pavilion</span>
                <strong>{cell.px.toFixed(2)}%</strong>
              </div>
              <div className="row">
                <span>Crown</span>
                <strong>{cell.cy.toFixed(2)}%</strong>
              </div>
              <button
                className="btn"
                disabled={Math.min(pRange[1] - pRange[0], cRange[1] - cRange[0]) < 1}
                onClick={refine}
              >
                <ScanSearch />
                Refine
              </button>
            </div>
          </div>
          <Plot
            data={data}
            range={range}
            keys={keys}
            table={table && !!selected.mesh.table[0]}
            index={index}
            setIndex={setIndex}
            caption={'Tilt ' + axis + ' · selected ratios'}
            error={!cell.scene ? 'These ratios remove the entire stone.' : error}
          />
          <div className="opt-readout">
            <button type="button" onClick={() => setIndex(10)} title="Reset tilt to zero">
              Tilt {angle}°
            </button>
            <span>
              Return <b>{stats ? stats.iso.toFixed(1) + '%' : '—'}</b>
            </span>
            <span>
              Window <b>{stats ? stats.window.toFixed(1) + '%' : '—'}</b>
            </span>
          </div>
          <Bounds label="Pavilion" range={pRange} onChange={setP} />
          <Bounds label="Crown" range={cRange} onChange={setC} />
          <div className="two-fields">
            <Field label="Refractive index">
              <Numeric
                label="Preview RI"
                value={ri}
                min={1.001}
                max={4}
                step={0.001}
                digits={4}
                onChange={setRi}
              />
            </Field>
            <Field label="Lighting">
              <Select
                label="Preview lighting"
                options={availableLights(d.render)}
                value={lighting}
                onChange={(v) => setLighting(v as Lighting)}
              />
            </Field>
          </div>
          <label>
            <input type="checkbox" checked={saveLight} onChange={() => setSave(!saveLight)} />
            Also apply RI and lighting
          </label>
        </div>
      </div>
    </Dialog>
  )
}
