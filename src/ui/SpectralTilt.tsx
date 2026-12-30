import { useEffect, useMemo, useState } from 'react'
import { crownView } from '../core/camera'
import { tiltView, type TiltAxis } from '../core/performance'
import type { Design, Mesh, Spectrum } from '../core/types'
import { observer, sceneFor, type Metrics } from '../optics/scene'
import { prepareStudy, downloadStudy } from '../optics/study'
import MeasureWorker from '../workers/optimize.worker?worker&inline'
import type { AngleJob, Reading } from '../workers/optimize.worker'
import { Graph, type Curve, type GraphProps } from './TiltGraph'
import { zoneColors, zoneNames } from './OpticalReadings'

interface Point {
  angle: number
  // Missing means pending. Null denotes a completed observation without a reading.
  metrics?: Metrics | null
}
interface Sweep {
  setup?: Spectrum
  job: { design: Design | null; mesh: Mesh; points: Point[]; axis: TiltAxis }
  data: Point[]
  completed: number
  error: string
}

export function useOpticalSweep(design: Design | null, mesh: Mesh, axis: TiltAxis, range: number) {
  const job = useMemo(
    () => ({
      design,
      mesh,
      axis,
      points: Array.from({ length: 41 }, (_, i) => ({ angle: (range * (i - 20)) / 20 })),
    }),
    [design, mesh, axis, range],
  )
  const [state, set] = useState<Sweep>()
  useEffect(() => {
    const { design, mesh, axis, points } = job
    if (!design) return
    let active = true
    const workers: Worker[] = []
    const stop = () => {
      active = false
      for (const w of workers) w.terminate()
    }
    function fail(error: string) {
      if (!active) return
      stop()
      set({ job, data: [], completed: 0, error })
    }
    async function start(design: Design) {
      const { module, settings, description } = await prepareStudy(design)
      if (!active) return
      const scene = sceneFor(design, mesh, crownView, settings)
      const order = points
        .map(({ angle }, id) => ({ id, ...observer(tiltView(angle, axis)) }))
        .sort((a, b) => Math.abs(a.id - 20) - Math.abs(b.id - 20))
      const n = Math.min(2, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))
      const data: Point[] = points.slice()
      let completed = 0
      for (let i = 0; i < n; i++) {
        const worker = new MeasureWorker()
        workers.push(worker)
        const poses = order.filter((_, j) => j % n === i)
        let pending = poses.length
        worker.onmessage = ({ data: reading }: MessageEvent<Reading>) => {
          if (!active) return
          if ('error' in reading) {
            fail(reading.error)
            return
          }
          const { id, metrics } = reading
          data[id] = { ...points[id], metrics }
          completed++
          set({ job, setup: description, data: data.slice(), completed, error: '' })
          if (!--pending) worker.terminate()
        }
        worker.onerror = worker.onmessageerror = () =>
          fail('Could not start the optical sweep. Close and reopen this tool to try again.')
        worker.postMessage({ module, scene, poses } satisfies AngleJob)
      }
    }
    const timer = setTimeout(
      () => void start(design).catch((e) => fail(e instanceof Error ? e.message : String(e))),
      185,
    )
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [job])
  return state?.job === job ? state : ({ job, data: [], completed: 0, error: '' } as Sweep)
}

export function downloadSweep(name: string, { job, data, setup }: Sweep) {
  if (!setup || !job.design) return
  const widthMm = job.design.scale * job.mesh.size[0]
  downloadStudy(
    name,
    ['tilt_axis', 'tilt_deg'],
    setup,
    data.map(({ angle, metrics }) => ({
      coordinates: [job.axis, angle],
      metrics: metrics ?? undefined,
      widthMm,
    })),
  )
}

export const groups = ['Optics', 'Angular zones', 'Fire', 'Doubling'] as const
export type Group = (typeof groups)[number]
type OpticalCurve = Curve & { solid: (number | undefined)[] }
function curvesFor(data: Point[], mode: Group): OpticalCurve[] {
  const line = (
    label: string,
    color: string,
    key: keyof Omit<Metrics, 'aset'>,
    compact?: string,
  ) => ({
    label,
    color,
    compact,
    solid: data.map((p) => p.metrics?.[key]),
  })
  switch (mode) {
    case 'Optics':
      return [
        line('Brilliance', '#64e0c2', 'brilliance'),
        line('Window', '#ff9885', 'window'),
        line('Extinction', '#83aaff', 'extinction'),
        line('Scintillation', '#f6cd79', 'scintillation', 'Scint.'),
      ]
    case 'Angular zones':
      return zoneNames.map((label, i) => ({
        color: zoneColors[i],
        label,
        solid: data.map((p) => p.metrics?.aset?.[i]),
      }))
    case 'Fire':
      return [line('Fire index', '#f6cd79', 'fire')]
    case 'Doubling':
      return [line('Doubling', '#e1b0ff', 'doubling')]
  }
}

// Keep percentage charts at 0–100. Fire is an index and doubling uses
// arcminutes, so each has its own linear axis starting at zero.
function scaleFor(series: OpticalCurve[]) {
  const max = Math.max(0, ...series.flatMap((c) => c.solid.map((v) => v ?? 0)))
  if (!max) return 1
  const step = 10 ** Math.floor(Math.log10(max))
  return Math.ceil(max / step) * step
}

interface Props extends Pick<GraphProps, 'canvasRef' | 'range' | 'setIndex'> {
  sweep: Sweep
  index: number
  group: Group
  choose: (g: Group) => void
}
export function SpectralTilt({ sweep, index, group, choose, ...rest }: Props) {
  const { data, setup, completed, job, error } = sweep
  const [off, hide] = useState<string[]>([])
  const lines = useMemo(() => curvesFor(data, group), [data, group])
  const active = useMemo(() => lines.filter((c) => !off.includes(c.label)), [lines, off])
  const unit = group === 'Fire' ? '' : group === 'Doubling' ? '′' : '%'
  const caption = ['Tilt ' + job.axis, setup?.preset || 'Project', group, setup?.lighting]
    .filter(Boolean)
    .join(' · ')
  const selected = data[index]
  const total = job.points.length
  return (
    <>
      <Graph
        {...rest}
        data={data}
        index={index}
        curves={active}
        unit={unit}
        limit={unit === '%' ? 100 : scaleFor(lines)}
        caption={caption}
        error={error}
      />
      <div className="row optical-curves">
        <div className="segmented">
          {groups.map((g) => (
            <button key={g} aria-pressed={g === group} onClick={() => choose(g)}>
              {g}
            </button>
          ))}
        </div>
        <span role="status">{error ? 'Unavailable' : completed + ' / ' + total}</span>
      </div>
      <div
        className="metrics optical-values"
        style={{ gridTemplateColumns: 'repeat(' + lines.length + ',minmax(0,1fr))' }}
      >
        {lines.map(({ label, color, solid }) => (
          <button
            key={label}
            aria-pressed={!off.includes(label)}
            disabled={!off.includes(label) && active.length === 1}
            onClick={() =>
              hide(off.includes(label) ? off.filter((k) => k !== label) : [...off, label])
            }
          >
            <i style={{ background: color }} />
            <span>{label}</span>
            <strong>{solid[index] === undefined ? '—' : solid[index].toFixed(1) + unit}</strong>
          </button>
        ))}
      </div>
      {selected?.metrics === null ||
      (selected?.metrics && group === 'Angular zones' && !selected.metrics.aset) ? (
        <p className="warning">No reading for this angle. The graph leaves a gap.</p>
      ) : (
        <p>
          {group === 'Angular zones'
            ? 'ASET-style zones separate high, low and overhead return, leakage and loss.'
            : group === 'Fire'
              ? 'Fire is an energy-weighted dispersion index.'
              : group === 'Doubling'
                ? 'Doubling measures the mean separation of returned ray pairs in arcminutes.'
                : 'Compare the whole stone under the crystal and light saved in Pleochroma optics.'}{' '}
          Drag the graph to inspect a tilt. The CSV includes all measurements.
        </p>
      )}
    </>
  )
}
