import { useMemo, useState, type PointerEvent } from 'react'
import { Grid2X2, RefreshCcw, ScanSearch } from 'lucide-react'
import { crownView } from '../core/camera'
import { lights } from '../core/designs'
import { clamp, clean } from '../core/math'
import { build } from '../core/mesh'
import { tangentRatio } from '../core/transform'
import type { Lighting } from '../core/types'
import { Actions, Dialog, Field, Numeric, Select } from './controls'
import type { ToolProps } from './Projects'
import { Preview, Stone } from './Stone'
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
  const models = useMemo(
    () =>
      c.map((cy, y) =>
        p.map((px, x) => {
          const next = tangentRatio(d, mesh, px / 100, cy / 100)
          const shape = build(next)
          return { x, y, px, cy, next, shape }
        }),
      ),
    [p, c, mesh, d],
  )
  const cells = useMemo(
    () =>
      models.flatMap((row) =>
        row.map((m) => ({
          ...m,
          scene: m.shape ? { mesh: m.shape, render, material, view: crownView } : null,
        })),
      ),
    [models, render, material],
  )
  const [x, y] = position
  const cell = cells[y * n + x]
  const fallback = useMemo(
    () => ({ mesh, material, render, view: crownView }),
    [mesh, material, render],
  )
  const selected = cell.scene ?? cells.find((cell) => cell.scene)?.scene ?? fallback
  const { data, error } = useSweep(selected, 20, 'X', 42, 21)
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
                    disabled={!cell.scene}
                    aria-pressed={x === cell.x && y === cell.y}
                    className={inRange ? 'in-range' : ''}
                    title={name}
                    aria-label={name}
                    onClick={(e) => {
                      if (e.detail === 0) setPos([cell.x, cell.y])
                    }}
                  >
                    {cell.scene ? (
                      <Stone scene={cell.scene} small={Math.round(520 / n)} lines={false} />
                    ) : (
                      <span>—</span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
          <p>
            Ratios are percentages of the original slopes. Pick a stone or drag across a region to
            narrow the grid.
          </p>
        </div>
        <div className="stack opt-controls">
          <div className="opt-current">
            <div className="preview-stage">
              {cell.scene && <Preview scene={cell.scene} size={144} />}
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
          <Plot data={data} range={20} caption="Tilt X · selected ratios" error={error} />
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
                options={lights}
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
