import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Crosshair, Lightbulb, RotateCcw, Trash2 } from 'lucide-react'
import { camera, crownView, profileView, world } from '../core/camera'
import { indexLabel, indexSign } from '../core/gear'
import { add, basis, clamp, lerp, mul, RAD, sub, TAU, type Vec } from '../core/math'
import { criticalAngle, Tracer, type Interaction } from '../core/optics'
import type { Mesh, View } from '../core/types'
import { Dialog, IconButton, Toggle } from './controls'
import type { ToolProps } from './Projects'
import { polygon, Stone, useOrbit, xy } from './Stone'

interface Ray {
  steps: Interaction[]
  start: Vec
  end: Vec
}

const colors = ['#fabe59', '#5ce3c5', '#ac9bff', '#ff9fac', '#7acaff']
const oblique = { yaw: -27, tilt: 66, zoom: 1 }

function shoot(
  mesh: Mesh,
  view: View,
  x: number,
  y: number,
  ri: number,
  bounces: number,
): Ray | null {
  const t = new Tracer(mesh, view)
  const steps = t.path(x, y, ri, bounces)
  if (!steps.length) return null
  const h = t.hit
  const start = world([h.x - 0.18 * h.dx, h.y - 0.18 * h.dy, h.z - 0.18 * h.dz], t.frame)
  const last = steps.at(-1)!
  const end =
    last.event === 'Exit'
      ? add(last.point, sub(world(mul(last.direction, 0.18), t.frame), t.frame.center))
      : last.point
  return { steps, start, end }
}

function PathOverlay({
  mesh,
  view,
  rays,
  selected,
  step,
  halfAngle,
  cone,
}: {
  mesh: Mesh
  view: View
  rays: Ray[]
  selected: number
  step: number
  halfAngle: number
  cone: boolean
}) {
  const frame = camera(mesh, view)
  const current = rays[selected]?.steps[step]
  const length = frame.span * 0.19
  let ring: Vec[] = []
  if (cone && current) {
    const { normal } = mesh.faces[current.face]
    const [u, v] = basis(normal)
    const center = add(current.point, mul(normal, -length))
    const radius = length * Math.tan(halfAngle * RAD)
    ring = Array.from({ length: 40 }, (_, i) =>
      add(
        center,
        add(mul(u, radius * Math.cos((i / 40) * TAU)), mul(v, radius * Math.sin((i / 40) * TAU))),
      ),
    )
  }
  return (
    <g pointerEvents="none">
      {current && ring.length > 0 && (
        <g fill="#60dfbd25" stroke="#86f4cf" strokeWidth="1.6">
          <polygon points={polygon(ring, frame)} />
          {ring
            .filter((_, i) => i % 5 === 0)
            .map((p, i) => (
              <polyline key={i} points={polygon([current.point, p], frame)} />
            ))}
        </g>
      )}
      {rays.map(({ steps, start, end }, i) => {
        const points = [start, ...steps.map((s) => s.point), end]
        const color = colors[i % colors.length]
        return (
          <g opacity={i === selected ? 1 : 0.5} key={i}>
            <polyline
              points={polygon(points, frame)}
              stroke="#151a26"
              fill="none"
              strokeWidth="9"
              opacity=".55"
            />
            <polyline
              points={polygon(points, frame)}
              stroke={color}
              fill="none"
              strokeWidth="4.8"
              strokeLinecap="round"
            />
            {points.slice(1).map((p, j) => {
              const [ax, ay] = xy(points[j], frame),
                [bx, by] = xy(p, frame)
              if (Math.hypot(ax - bx, ay - by) < 36) return null
              const angle = Math.atan2(by - ay, bx - ax) / RAD
              const [x, y] = xy(lerp(points[j], p, 0.58), frame)
              return (
                <path
                  key={j}
                  d="M-11 -9 12 0 -11 9Z"
                  transform={'translate(' + x + ' ' + y + ')rotate(' + angle + ')'}
                  fill={color}
                />
              )
            })}
            {steps.map((s, j) => {
              const [x, y] = xy(s.point, frame)
              return (
                <circle
                  key={j}
                  cx={x}
                  cy={y}
                  r={s === current ? 13 : 7}
                  fill={s === current ? 'white' : color}
                  stroke="#283346"
                  strokeWidth="3"
                />
              )
            })}
          </g>
        )
      })}
    </g>
  )
}

export function PathsDialog({ ws }: ToolProps) {
  const { design: d, mesh } = ws
  const ri = d.material.ri
  const limit = d.render.bounces
  const [rays, setRays] = useState<Ray[]>(() => {
    const first = shoot(mesh, crownView, 0.09, -0.05, ri, limit)
    return first ? [first] : []
  })
  const [selected, setSelected] = useState(0)
  const [step, setStep] = useState(1)
  const [view, setView] = useState<View>(oblique)
  const [firing, setFiring] = useState(false)
  const [cone, setCone] = useState(false)
  const [hint, setHint] = useState('')
  const target = useRef<HTMLDivElement>(null)
  const { events } = useOrbit(view, setView)
  const scene = useMemo(
    () => ({ mesh, view, material: d.material, render: d.render }),
    [d, mesh, view],
  )
  const half = criticalAngle(ri)
  const steps = rays[selected]?.steps ?? []
  const clear = () => {
    setRays([])
    setSelected(0)
    setStep(0)
    setHint('')
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        clear()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <Dialog
      title="Light paths"
      icon={<Lightbulb />}
      onClose={ws.close}
      className="path-dialog"
      footer={
        <>
          <span className="push hint">
            Rays run from the viewer into the stone. Select a bounce to inspect it.
          </span>
          <button className="btn" onClick={ws.close}>
            Done
          </button>
        </>
      }
    >
      <div className="path-grid">
        <div className="stack">
          <div className="row">
            <button className="btn" aria-pressed={firing} onClick={() => setFiring(!firing)}>
              <Crosshair />
              {firing ? 'Pick a point' : 'Fire ray'}
            </button>
            <div className="segmented">
              <button onClick={() => setView(crownView)}>Top</button>
              <button onClick={() => setView(profileView)}>Front</button>
              <button onClick={() => setView({ ...profileView, yaw: -90 })}>Side</button>
            </div>
            <IconButton title="Reset ray view" onClick={() => setView(oblique)}>
              <RotateCcw />
            </IconButton>
          </div>
          <div
            className={'ray-stage ' + (firing ? 'fire' : '')}
            {...events}
            onDoubleClick={() => setView(crownView)}
            onWheel={(e) =>
              setView({ ...view, zoom: clamp(view.zoom * Math.exp(-e.deltaY * 0.0015), 0.5, 2.5) })
            }
            onClick={(e) => {
              if (!firing && !e.ctrlKey && !e.metaKey) return
              const box = target.current!.getBoundingClientRect()
              const ray = shoot(
                mesh,
                view,
                (e.clientX - box.x) / box.width - 0.5,
                0.5 - (e.clientY - box.y) / box.height,
                ri,
                limit,
              )
              if (!ray) {
                setHint('The ray missed. Pick a point inside the outline.')
                return
              }
              const next = [...rays, ray].slice(-12)
              setRays(next)
              setSelected(next.length - 1)
              setStep(Math.min(1, ray.steps.length - 1))
              setFiring(false)
              setHint('')
            }}
          >
            <div ref={target} className="ray-target" style={{ width: 74 * view.zoom + '%' }}>
              <Stone scene={scene} mode="Wireframe">
                <PathOverlay
                  mesh={mesh}
                  view={view}
                  rays={rays}
                  selected={selected}
                  step={step}
                  halfAngle={half}
                  cone={cone}
                />
              </Stone>
            </div>
          </div>
          <p>
            {hint ||
              (firing
                ? 'Click the stone to trace a ray from this angle.'
                : 'Drag to orbit. Ctrl or ⌘ + click to trace another ray. The first example enters from the crown.')}
          </p>
        </div>
        <div className="stack">
          <div className="stats-grid">
            <div>
              <span>Refractive index</span>
              <strong>{ri.toFixed(3)}</strong>
            </div>
            <div>
              <span>Critical angle</span>
              <strong>{half.toFixed(2)}°</strong>
            </div>
          </div>
          <div className="row">
            <h3>Traced rays</h3>
            <button className="btn subtle" onClick={clear} disabled={!rays.length}>
              <Trash2 />
              Clear rays
            </button>
          </div>
          <div className="ray-tags">
            {rays.map((_, i) => (
              <button
                key={i}
                aria-pressed={selected === i}
                className="btn"
                onClick={() => {
                  setSelected(i)
                  setStep(0)
                }}
              >
                <i style={{ background: colors[i % 5] }} />
                {i + 1}
              </button>
            ))}
            {!rays.length && <p>Use Fire ray to add a light path.</p>}
          </div>
          {steps.length > 0 && (
            <div className="interactions">
              {steps.map((s, i) => {
                const f = mesh.faces[s.face]
                const t = d.tiers.find((t) => t.id === f.tier)
                return (
                  <button key={i} aria-pressed={i === step} onClick={() => setStep(i)}>
                    <span>{i + 1}</span>
                    <strong>{s.event}</strong>
                    <ArrowRight />
                    <span>
                      {t
                        ? t.label +
                          (t.angle
                            ? ' · ' + indexLabel(indexSign(t, ws.prefs.gcs) * f.index, d.gear)
                            : '')
                        : 'Rough'}
                    </span>
                    <b>{s.incidence.toFixed(2)}°</b>
                  </button>
                )
              })}
            </div>
          )}
          <div className="row">
            Critical angle cone
            <Toggle label="Critical angle cone" checked={cone} onChange={setCone} />
          </div>
          <p>
            Internal angles are measured from the normal. Above the critical angle the ray reflects
            inside the stone.
          </p>
        </div>
      </div>
    </Dialog>
  )
}
