import { useMemo, useState } from 'react'
import { Move3D, RefreshCcw, Rainbow } from 'lucide-react'
import { crownView } from '../core/camera'
import { fractionalCount } from '../core/gear'
import { approx, mod, RAD } from '../core/math'
import { build } from '../core/mesh'
import { limits } from '../core/project'
import { flip, reverse, rotate, scaleOutline, tangentRatio } from '../core/transform'
import type { Design, Side } from '../core/types'
import { Actions, Dialog, Field, Numeric, Select, Slider, Toggle } from './controls'
import { transforms } from './Header'
import type { ToolProps } from './Projects'
import { Drawing, Preview, type SpectralState } from './Stone'

function outlinePeriod(d: Design) {
  const girdle = d.tiers.filter((t) => t.angle === 90 && !t.hidden)
  if (!girdle.length) return 1
  const gear = d.gear
  for (let k = 1; k <= gear; k++) {
    if (
      girdle.every((t) =>
        t.indices.every((x) => t.indices.some((i) => approx(mod(x + k, gear), i))),
      )
    )
      return k
  }
  return gear
}

export function ratioAngle(angle: number, ratio: number) {
  return Math.atan(Math.tan(angle * RAD) * ratio) / RAD
}

function RatioRow({
  design,
  side,
  value,
  onChange,
}: {
  design: Design
  side: Side
  value: number
  onChange: (n: number) => void
}) {
  const angles = design.tiers.filter(
    (t) => !t.hidden && t.side === side && t.angle > 0 && t.angle < 90,
  )
  const [id, setId] = useState(angles[0]?.id)
  const [fine, setFine] = useState(false)
  const tier = angles.find((t) => t.id === id)
  return (
    <div className="ratio-controls">
      <Slider
        label={side + ' ratio'}
        min={25}
        max={250}
        fine={fine}
        wheel
        extra={
          <button
            className="fine"
            aria-label={'Fine ' + side.toLowerCase() + ' ratio'}
            aria-pressed={fine}
            onClick={() => setFine(!fine)}
          >
            Fine
          </button>
        }
        step={fine ? 0.001 : 0.01}
        digits={fine ? 3 : 2}
        value={value}
        onChange={onChange}
        unit="%"
      />
      {tier && (
        <div className="row">
          <div className="select">
            <select
              aria-label={side + ' reference tier'}
              value={id}
              onChange={(e) => setId(e.target.value)}
            >
              {angles.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} · {t.angle.toFixed(2)}°
                </option>
              ))}
            </select>
          </div>
          <span>→</span>
          <Numeric
            label={side + ' target angle'}
            min={ratioAngle(tier.angle, 0.25)}
            max={ratioAngle(tier.angle, 2.5)}
            step={fine ? 0.001 : 0.01}
            digits={fine ? 3 : 2}
            value={ratioAngle(tier.angle, value / 100)}
            unit="°"
            onChange={(v) => onChange((Math.tan(v * RAD) * 100) / Math.tan(tier.angle * RAD))}
          />
        </div>
      )}
    </div>
  )
}

export function TransformDialog({ ws }: ToolProps) {
  const { design: d, mesh } = ws
  const [mode, setMode] = useState(ws.transformMode)
  const [p, setP] = useState(100)
  const [c, setC] = useState(100)
  const [girdle, setG] = useState((mesh.sections[1] / mesh.size[0]) * 100)
  const [ratio, setRatio] = useState(mesh.size[1] / mesh.size[0])
  const [round, setRound] = useState(false)
  const [split, setSplit] = useState(false)
  const [lock, setLock] = useState(true)
  const [rp, setRp] = useState(0)
  const [rc, setRc] = useState(0)
  const [solid, setSolid] = useState(false)
  const [spectral, setSpectral] = useState(ws.liveOptics)
  const [status, report] = useState<SpectralState>({ stage: 'Rendering' })
  const step = useMemo(() => outlinePeriod(d), [d])
  const roundRotation = (value: number) => (split && lock ? Math.round(value / step) * step : value)
  const next = useMemo(() => {
    switch (mode) {
      case 'Tangent ratio':
        return tangentRatio(d, mesh, p / 100, c / 100)
      case 'Resize girdle':
        return tangentRatio(d, mesh, 1, 1, (mesh.size[0] * girdle) / 100 - mesh.sections[1])
      case 'Scale outline':
        return scaleOutline(d, 1, (ratio * mesh.size[0]) / mesh.size[1], round)
      case 'Rotate by index':
        return rotate(d, roundRotation(rp), split ? roundRotation(rc) : rp)
      case 'Reverse indices':
        return reverse(d)
      default:
        return flip(d)
    }
  }, [d, mesh, mode, p, c, girdle, ratio, round, rp, split, rc, lock, step])
  const out = useMemo(() => (next.tiers.length > limits.tiers ? null : build(next)), [next])
  const valid = out && next.rough.every((x) => x >= 0.001 && x <= 1000)
  const scene = useMemo(
    () =>
      out ? { mesh: out, view: crownView, material: next.material, render: next.render } : null,
    [out, next],
  )
  const fractional = fractionalCount(next, d.gear)
  const reset = () => {
    setP(100)
    setC(100)
    setG((mesh.sections[1] / mesh.size[0]) * 100)
    setRatio(mesh.size[1] / mesh.size[0])
    setRound(false)
    setRp(0)
    setRc(0)
  }
  return (
    <Dialog
      title="Transform design"
      icon={<Move3D />}
      className="lab-dialog"
      onClose={ws.close}
      footer={
        <>
          <button className="btn subtle push" onClick={reset}>
            <RefreshCcw />
            Reset
          </button>
          <Actions
            cancel={ws.close}
            disabled={!valid}
            apply={() => {
              if (ws.change(next)) ws.close()
            }}
          />
        </>
      }
    >
      <div className="lab-grid">
        <div className="stack">
          <div className="preview-stage transform-preview">
            {scene ? (
              <Preview
                scene={scene}
                size={270}
                mode={solid ? 'Solid' : 'Render'}
                spectral={spectral && !solid ? next : undefined}
                onSpectral={report}
              />
            ) : (
              <p>Preview unavailable.</p>
            )}
            {!solid && (
              <button
                className="overlay-control transform-spectrum"
                aria-label="Pleochroma transform preview"
                aria-pressed={spectral}
                onClick={() => setSpectral(!spectral)}
                title={
                  spectral && (status.stage === 'Fallback' || status.stage === 'Ready')
                    ? status.name
                    : 'Use Pleochroma for this preview'
                }
              >
                <Rainbow />
                <span>
                  {!spectral
                    ? 'Pleochroma'
                    : status.stage === 'Ready'
                      ? status.name
                      : status.stage === 'Rendering'
                        ? 'Tracing…'
                        : status.stage === 'Moving'
                          ? 'Moving · fast view'
                          : 'Fast preview only'}
                </span>
              </button>
            )}
            <button className="overlay-control" onClick={() => setSolid(!solid)}>
              {solid ? 'Render' : 'Solid'}
            </button>
          </div>
          {out && (
            <div className="transform-out">
              <Drawing mesh={out} view={{ yaw: 0, tilt: 90, zoom: 1 }} />
              <div className="stack">
                <span>
                  {out.faces.length} facets · {next.tiers.length} tiers
                </span>
                <span>L/W {(out.size[1] / out.size[0]).toFixed(3)}</span>
                <span>Height {(out.size[2] * d.scale).toFixed(3)} mm</span>
              </div>
            </div>
          )}
        </div>
        <div className="stack">
          <Field label="Transformation">
            <Select label="Transformation" value={mode} options={transforms} onChange={setMode} />
          </Field>
          {mode === 'Tangent ratio' && (
            <>
              <RatioRow design={d} side="Pavilion" value={p} onChange={setP} />
              <RatioRow design={d} side="Crown" value={c} onChange={setC} />
              <p>
                Choose a reference tier or change its target angle. Each side scales about its own
                girdle junction.
              </p>
            </>
          )}
          {mode === 'Resize girdle' && (
            <>
              <Slider
                label="Girdle / width"
                min={0}
                max={Math.max(25, (100 * mesh.sections[1]) / mesh.size[0])}
                step={0.01}
                value={girdle}
                onChange={setG}
                unit="%"
              />
              <p>
                This moves the crown and pavilion equally apart. Angles are unchanged. Check for
                gaps in very thin or uneven girdles.
              </p>
              {!d.tiers.some((t) => t.angle === 90 && !t.hidden) && (
                <p className="warning">
                  There is no active vertical girdle. The original block may appear at the seam.
                </p>
              )}
            </>
          )}
          {mode === 'Scale outline' && (
            <>
              <Slider
                label="Length / width"
                min={0.1}
                max={5}
                step={0.001}
                digits={3}
                value={ratio}
                onChange={setRatio}
              />
              <div className="row">
                Nearest whole indices
                <Toggle label="Nearest whole indices" checked={round} onChange={setRound} />
              </div>
              <p>
                Length changes along the Y axis. Each facet is transformed individually, splitting
                tiers wherever its offset or angle changes.
              </p>
              {round ? (
                <p className="warning">
                  Rounding can move the meets. Review the outline before cutting.
                </p>
              ) : (
                <p>{fractional} fractional indices in the result.</p>
              )}
            </>
          )}
          {mode === 'Rotate by index' && (
            <>
              <div className="row">
                Separate crown and pavilion
                <Toggle label="Separate crown and pavilion" checked={split} onChange={setSplit} />
              </div>
              {split && (
                <div className="row">
                  Lock outline symmetry
                  <Toggle label="Lock outline symmetry" checked={lock} onChange={setLock} />
                </div>
              )}
              <Slider
                label={split ? 'Pavilion' : 'Rotation'}
                value={roundRotation(rp)}
                min={-d.gear}
                max={d.gear}
                step={lock && split ? step : 1}
                digits={2}
                onChange={setRp}
              />
              {split && (
                <Slider
                  label="Crown"
                  value={roundRotation(rc)}
                  min={-d.gear}
                  max={d.gear}
                  step={lock ? step : 1}
                  digits={2}
                  onChange={setRc}
                />
              )}
              <p>
                {split && lock
                  ? 'Rotation steps follow the girdle pattern every ' + step + ' teeth.'
                  : 'Each tooth rotates the selected cuts by ' +
                    (360 / d.gear).toFixed(3) +
                    '°. Check exposed girdle corners after rotating.'}
              </p>
            </>
          )}
          {mode === 'Reverse indices' && (
            <p>
              Reflect every index about the zero tooth. Use this for machines with the opposite
              winding direction. Asymmetric stones will appear mirrored.
            </p>
          )}
          {mode === 'Flip crown and pavilion' && (
            <p>
              Reflect the stone across its horizontal plane. Crown and pavilion swap sides. Tier
              names and notes stay with their facets.
            </p>
          )}
          {!valid && (
            <p className="warning">
              This transformation is outside the supported size or geometry limits.
            </p>
          )}
        </div>
      </div>
    </Dialog>
  )
}
