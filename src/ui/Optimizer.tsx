import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Grid2X2, RefreshCcw, ScanSearch, Rainbow } from 'lucide-react'
import { crownView } from '../core/camera'
import { availableLights } from '../core/designs'
import { clamp, clean } from '../core/math'
import { tiltView } from '../core/performance'
import { tangentVariant } from '../core/transform'
import OptimizeWorker from '../workers/optimize.worker?worker&inline'
import type { GridJob, Thumb, Trial } from '../workers/optimize.worker'
import type { Lighting, Spectrum } from '../core/types'
import { download, filename } from '../core/export'
import { opticalCatalog } from '../optics/render'
import { opticsModule } from '../optics/module'
import { defaultSpectrum } from '../optics/scene'
import { measures, OpticalReadings } from './OpticalReadings'
import { Actions, Dialog, Field, Numeric, Select } from './controls'
import type { ToolProps } from './Projects'
import { Preview, type SpectralState } from './Stone'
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

interface GridResult {
  job: GridJob
  frames: Record<number, Thumb>
  spectrum?: Spectrum
  error: string
}

function useThumbnails(job: GridJob) {
  const [state, setState] = useState<GridResult>()
  useEffect(() => {
    const workers: Worker[] = []
    let active = true
    const stop = () => {
      active = false
      for (const worker of workers) worker.terminate()
    }
    const fail = (
      error = 'Could not start the preview grid. The selected ratios can still be inspected.',
    ) => {
      if (!active) return
      stop()
      setState({ job, frames: {}, error })
    }
    // Slider moves and refinements cancel the old grid before starting another.
    // Render the center first, then expand in rings around it.
    async function run() {
      const half = (Math.sqrt(job.trials.length) - 1) / 2
      const distance = (t: Trial) => Math.hypot(t.x - half, t.y - half)
      const cells = [...job.trials].sort((a, b) => distance(a) - distance(b))
      const n = Math.min(job.samples ? 3 : 2, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))
      let module: WebAssembly.Module | undefined, spectrum: Spectrum | undefined
      if (job.samples) {
        const catalog = await opticalCatalog()
        module = await opticsModule()
        if (!active) return
        const saved = job.design.spectrum ?? defaultSpectrum(job.design, catalog)
        const preset = catalog.materials.find((m) => m.name === saved.preset)
        spectrum = {
          ...saved,
          orientation:
            preset && preset.kind !== 'Isotropic'
              ? (saved.orientation ?? preset.orientation)
              : null,
        }
        setState({ job, frames: {}, spectrum, error: '' })
      }
      for (let i = 0; i < n; i++) {
        const worker = new OptimizeWorker()
        workers.push(worker)
        const trials = cells.filter((_, j) => j % n === i)
        let left = trials.length
        worker.onmessage = ({ data }: MessageEvent<Thumb>) => {
          if (!active) return
          if (data.error) {
            fail(data.error)
            return
          }
          setState((old) => ({
            job,
            spectrum,
            frames: { ...(old?.job === job ? old.frames : {}), [data.id]: data },
            error: '',
          }))
          if (!--left) worker.terminate()
        }
        worker.onerror = () => fail()
        worker.onmessageerror = () => fail()
        worker.postMessage({
          ...job,
          trials,
          module,
          spectrum: spectrum
            ? { ...spectrum, orientation: job.design.spectrum?.orientation ?? null }
            : undefined,
        })
      }
    }
    const timer = setTimeout(
      () => void run().catch((e) => fail(e instanceof Error ? e.message : undefined)),
      job.samples ? 220 : 75,
    )
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [job])
  return state?.job === job ? state : ({ job, frames: {}, error: '' } as GridResult)
}

function gridReport({ job, frames, spectrum }: GridResult) {
  if (!spectrum) return
  const rows: (string | number)[][] = [
    [
      'pavilion_pct',
      'crown_pct',
      'material',
      'light',
      'width_mm',
      'axis_tilt_deg',
      'axis_azimuth_deg',
      'axis_roll_deg',
      'strength',
      'exposure_ev',
      'light_yaw_deg',
      'light_pitch_deg',
      'brilliance_pct',
      'window_pct',
      'extinction_pct',
      'fire_index',
      'scintillation_pct',
      'doubling_arcmin',
      'red_pct',
      'green_pct',
      'blue_pct',
      'leak_pct',
      'lost_pct',
      'contrast',
      'status',
    ],
  ]
  for (const { id, px, cy } of job.trials) {
    const { metrics: m, widthMm, image } = frames[id]
    rows.push([
      px,
      cy,
      spectrum.preset || 'Project',
      spectrum.lighting,
      widthMm ?? '',
      ...(spectrum.orientation ?? ['', '', '']),
      spectrum.strength,
      spectrum.exposure,
      spectrum.lightYaw,
      spectrum.lightPitch,
      ...measures.map(([k]) => m?.[k] ?? ''),
      ...(m?.aset ?? Array(6).fill('')),
      m ? 'Measured' : image ? 'No reading' : 'No solid',
    ])
  }
  download(
    filename(job.design.title) + '-optimizer.csv',
    rows
      .map((r) =>
        r.map((v) => (typeof v === 'string' ? '"' + v.replaceAll('"', '""') + '"' : v)).join(','),
      )
      .join('\r\n') + '\r\n',
    'text/csv;charset=utf-8',
  )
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
  const [spectral, setSpectral] = useState(ws.liveOptics)
  const [status, report] = useState<SpectralState>({ stage: 'Rendering' })
  const [overlay, setOverlay] = useState('Image only')
  const measure = spectral ? measures.find(([, label]) => label === overlay) : undefined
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
    () => ({
      design: spectral ? d : { ...d, material, render },
      mesh,
      trials: cells,
      width: spectral ? Math.min(96, Math.round(425 / n)) : Math.round(520 / n),
      samples: spectral ? 6 : undefined,
    }),
    [d, material, render, mesh, cells, n, spectral],
  )
  const result = useThumbnails(job)
  const { frames, error: gridError, spectrum } = result
  const finished = Object.keys(frames).length
  const [x, y] = position
  const current = cells[y * n + x]
  const variant = useMemo(
    () => tangentVariant(d, mesh, current.px / 100, current.cy / 100),
    [current, d, mesh],
  )
  const selected = useMemo(
    () => ({
      mesh: variant.mesh ?? mesh,
      render: spectral ? d.render : render,
      material: spectral ? d.material : material,
      view: crownView,
    }),
    [variant, mesh, render, material, spectral, d],
  )
  const cell = { ...current, next: variant.design, scene: variant.mesh ? selected : null }
  const { range, axis, keys, table, tableKeys, fine } = ws.tilt
  const { data, error } = useSweep(spectral ? null : cell.scene, range, axis, fine ? 128 : 64, 21)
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
              const next = saveLight && !spectral ? { ...cell.next, material, render } : cell.next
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
            <button
              type="button"
              aria-pressed={spectral}
              className="btn opt-optics"
              aria-label="Pleochroma optimizer"
              title="Compare with Pleochroma optics"
              onClick={() => setSpectral(!spectral)}
            >
              <Rainbow />
              <span>Pleochroma</span>
            </button>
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
                const frame = frames[i]
                const reading =
                  measure && frame?.metrics ? frame.metrics[measure[0]].toFixed(1) + measure[2] : ''
                const inRange =
                  !!drag &&
                  (cell.x - drag.x) * (cell.x - drag.toX) <= 0 &&
                  (cell.y - drag.y) * (cell.y - drag.toY) <= 0
                return (
                  <button
                    key={i}
                    disabled={frame?.image === null}
                    aria-pressed={x === cell.x && y === cell.y}
                    className={inRange ? 'in-range' : ''}
                    title={reading && measure ? name + ' · ' + measure[1] + ' ' + reading : name}
                    aria-description={reading && measure ? measure[1] + ' ' + reading : undefined}
                    aria-label={name}
                    onClick={(e) => {
                      if (e.detail === 0) setPos([cell.x, cell.y])
                    }}
                  >
                    <Thumbnail image={frame?.image} />
                    {reading && (
                      <span className="opt-number" aria-hidden="true">
                        {reading}
                      </span>
                    )}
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
            Ratios scale the original slopes. Select a cut or drag to narrow the grid.{' '}
            {spectral
              ? 'Set material and light in Pleochroma optics. Readings stay face-up as you rotate the preview.'
              : 'Drag the graph to tilt the selected cut. Set the axis and range in Tilt performance.'}
          </p>
        </div>
        <div className="stack opt-controls">
          <div className="opt-current">
            <div className="preview-stage">
              {cell.scene && (
                <Preview
                  scene={spectral ? selected : tilted}
                  size={144}
                  spectral={spectral ? variant.design : undefined}
                  onSpectral={report}
                />
              )}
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
          {spectral ? (
            <>
              <OpticalReadings
                metrics={frames[current.id]?.metrics}
                caption="Face-up estimates"
                title="Download grid CSV"
                save={spectrum && finished === cells.length ? () => gridReport(result) : undefined}
              />
              {!cell.scene ? (
                <p className="warning">These ratios remove the entire stone.</p>
              ) : status.stage === 'Fallback' ? (
                <p className="warning" title={status.name}>
                  The larger preview is using the fast renderer.
                </p>
              ) : frames[current.id]?.image && !frames[current.id].metrics ? (
                <p className="warning">No measurable optical result.</p>
              ) : null}
              <div className="row opt-overlay">
                <span>Grid labels</span>
                <Select
                  label="Grid labels"
                  value={overlay}
                  options={['Image only', ...measures.map(([, label]) => label)]}
                  onChange={setOverlay}
                />
                <span role="status">
                  {finished} / {cells.length}
                </span>
              </div>
            </>
          ) : (
            <>
              <Plot
                data={data}
                range={range}
                keys={keys}
                tableKeys={table && selected.mesh.table[0] ? tableKeys : undefined}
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
            </>
          )}
          <Bounds label="Pavilion" range={pRange} onChange={setP} />
          <Bounds label="Crown" range={cRange} onChange={setC} />
          {spectral ? (
            <div className="opt-caption">
              {spectrum && (
                <>
                  <strong>
                    {spectrum.preset || 'Project material'} · {spectrum.lighting}
                  </strong>
                  {spectrum.orientation && (
                    <span>
                      Axis {spectrum.orientation.map((value) => clean(value, 1) + '°').join(' / ')}{' '}
                      · {clean(spectrum.strength, 2)}×
                    </span>
                  )}
                </>
              )}
            </div>
          ) : (
            <>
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
            </>
          )}
        </div>
      </div>
    </Dialog>
  )
}
