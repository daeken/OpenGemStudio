import { contact } from '../caliper'
import type { Inspection } from './useInspection'
import { Handles } from './Handles'
import {
  useEffect,
  useState,
  useRef,
  useMemo,
  useLayoutEffect,
  type PointerEvent,
  type Dispatch,
  type SetStateAction,
} from 'react'
import {
  ChevronDown,
  Focus,
  Fullscreen,
  Maximize2,
  Minus,
  Orbit,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Ruler,
  SunMedium,
  X,
} from 'lucide-react'
import { clamp, clean, RAD, dot, type Vec, dist } from '../../core/math'
import { useBounds } from '../../ui/Stone'
import { IconButton, Numeric } from '../../ui/controls'
import type { Piece, Override } from '../model'
import { millimeters, type Assembly } from '../scene'
import { cameraViews, look, frame, screen, type Studio, type ViewName, type Lens } from '../camera'
import { gradient, floor } from '../backdrop'
import { PreviewPool, type Picture } from '../pool'

interface Props {
  scene: Assembly
  inspection?: Inspection
  progress: number
  view: Studio
  set: Dispatch<SetStateAction<Studio>>
  piece: Piece
  change: (mode: string, value: Override) => void
  selected?: number
  choose: (id?: number) => void
  large: boolean
  expand: () => void
}
type Point = [number, number]
function zoom(v: Studio, mult: number, origin: Point = [0, 0], delta: Point = [0, 0]): Studio {
  const z = clamp(v.zoom * mult, 0.32, 45)
  const next = (i: number) =>
    clamp(origin[i] + (((v.pan?.[i] ?? 0) - origin[i]) * z) / v.zoom + delta[i], -0.7 * z, 0.7 * z)
  return { ...v, zoom: z, pan: [next(0), next(1)] }
}
const size = (w: number, h: number, long: number) => {
  const f = long / Math.max(1, w, h)
  return [Math.max(1, Math.round(w * f)), Math.max(1, Math.round(h * f))] as const
}
function usePreview(
  scene: Assembly,
  view: Studio,
  w: number,
  h: number,
  fill: number,
  moving: boolean,
) {
  const base = useRef<HTMLCanvasElement>(null)
  const shade = useRef<HTMLCanvasElement>(null)
  const [pool] = useState(() => new PreviewPool())
  const [status, statusSet] = useState('Preparing')
  const pick = useRef<{ picture: Picture; scene: Assembly } | null>(null)
  const latest = useRef<{
    scene: Assembly
    view: Studio
    w: number
    h: number
    fill: number
    stamp: number
  } | null>(null)
  const serial = useRef(0),
    painted = useRef(0),
    drawing = useRef(false)
  useEffect(() => () => pool.close(), [pool])
  useLayoutEffect(() => {
    if (!w || !h) return
    const version = ++serial.current
    const local = new AbortController()
    const paint = (img: Picture, s: Assembly, stamp: number) => {
      const el = base.current
      if (!el || stamp < painted.current) return
      painted.current = stamp
      pick.current = { picture: img, scene: s }
      el.width = img.image.width
      el.height = img.image.height
      el.getContext('2d')!.putImageData(img.image, 0, 0)
    }
    const fail = (e: unknown) => {
      if (e instanceof Error && e.name === 'AbortError') return
      statusSet(e instanceof Error ? e.message : 'Could not render the model.')
    }
    async function draft() {
      if (drawing.current) return
      drawing.current = true
      try {
        while (latest.current && base.current) {
          const task = latest.current
          latest.current = null
          const [x, y] = size(task.w, task.h, 380)
          const result = await pool.render(
            task.scene,
            task.view,
            x,
            y,
            new AbortController().signal,
            { quality: 0, fill: task.fill },
          )
          if (task.stamp > painted.current) paint(result, task.scene, task.stamp)
        }
      } catch (e) {
        fail(e)
      } finally {
        drawing.current = false
      }
    }
    statusSet('Preview')
    latest.current = { scene, view, w, h, fill, stamp: version }
    if (shade.current) shade.current.style.opacity = '0'
    void draft()
    const timer = window.setTimeout(async () => {
      if (moving) return
      try {
        const target = Math.min(
          1120,
          Math.ceil(Math.max(w, h) * Math.min(window.devicePixelRatio, 1.5)),
        )
        const { signal } = local
        const [a, b] = size(w, h, Math.min(740, target))
        const img = await pool.render(scene, view, a, b, signal, { quality: 1, fill })
        if (signal.aborted) return
        paint(img, scene, version)
        statusSet(view.display === 'Spectral' ? 'Pleochroma' : 'Refining')
        if (shade.current) {
          const sh = floor(scene, view, w, h, fill)
          const el = shade.current
          el.width = sh.width
          el.height = sh.height
          el.getContext('2d')!.drawImage(sh, 0, 0)
          el.style.opacity = '1'
        }
        const [x, y] = size(w, h, target)
        const result = await pool.render(scene, view, x, y, signal, { quality: 2, aa: 2, fill })
        if (signal.aborted) return
        paint(result, scene, version)
        statusSet('Ready')
      } catch (e) {
        fail(e)
      }
    }, 125)
    return () => {
      clearTimeout(timer)
      local.abort()
    }
  }, [pool, scene, view, w, h, fill, moving])
  return { base, shade, pick, status }
}

function Guides({ scene, f }: { scene: Assembly; f: Lens }) {
  const [x, y, z] = scene.box.size
  const length = (p: [number, number, number]) =>
    dot([Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])], [x, y, z])
  const u = length(f.right),
    v = length(f.up)
  const w = u / f.step,
    h = v / f.step
  const a = f.width / 2 - w / 2,
    c = f.height / 2 - h / 2
  const right = a + w,
    bottom = c + h
  return (
    <svg
      className="j-guides"
      role="img"
      aria-label={'Overall ' + millimeters(u) + ' by ' + millimeters(v)}
    >
      <path
        d={
          `M` +
          a +
          ` ` +
          (bottom + 4) +
          `v18m` +
          w +
          ` -18v18M` +
          a +
          ` ` +
          (bottom + 16) +
          `h` +
          w +
          `M` +
          (right + 4) +
          ` ` +
          c +
          `h18m-18 ` +
          h +
          `h18M` +
          (right + 16) +
          ` ` +
          c +
          `v` +
          h
        }
      />
      <text x={f.width / 2} y={bottom + 16}>
        {millimeters(u)}
      </text>
      <text transform={'translate(' + (right + 16) + ' ' + f.height / 2 + ') rotate(-90)'}>
        {millimeters(v)}
      </text>
    </svg>
  )
}

export function Stage({
  scene,
  inspection,
  progress,
  view,
  set,
  piece,
  selected,
  choose,
  large,
  expand,
  change,
}: Props) {
  const kind = piece.kind
  useEffect(() => {
    if (view.focus !== undefined) measureSet(false)
  }, [view.focus])
  const [box, { width: w, height: h }] = useBounds<HTMLDivElement>()
  const [motion, motionSet] = useState(false)
  const [measure, measureSet] = useState(false)
  const [probe, setProbe] = useState(false)
  const [marks, setMarks] = useState<Vec[]>([])
  const [light, lightSet] = useState(false)
  const pointers = useRef(new Map<number, Point>())
  const down = useRef<Point | null>(null)
  const drag = useRef(false)
  const [held, hold] = useState(false)
  const compact = w < 560 || h < 450
  const fill = measure
    ? Math.min(
        0.72,
        Math.max(0.35, 1 - 155 / Math.max(h, 1)),
        Math.max(0.48, 1 - 92 / Math.max(w, 1)),
      )
    : compact
      ? clamp(1 - 94 / Math.max(h, 1), 0.53, 0.79)
      : 0.79
  const metal = view.display === 'Metal'
  const hits = metal ? inspection?.report?.joints.contacts : undefined
  const hitIndex = hits?.findIndex((o) => o.center === view.joint) ?? -1
  useEffect(() => {
    if (view.joint && hitIndex < 0)
      set((v) => ({ ...v, joint: undefined, pan: undefined, zoom: 1 }))
  }, [view.joint, hitIndex, set])
  const model = metal && inspection?.metal ? inspection.metal : scene
  useEffect(() => {
    setMarks([])
  }, [model, view.display])
  const { base, shade, pick, status } = usePreview(model, view, w, h, fill, motion || held)
  const f = useMemo(() => frame(model, view, w || 1, h || 1, fill), [model, view, w, h, fill])
  const target = scene.stations.find((s) => s.id === selected)
  const [x, y] = target ? screen(target.origin, f) : [0, 0]
  const bar = 10 ** Math.floor(Math.log10(82 * f.step))
  const span = [10, 5, 2, 1].find((n) => bar * n <= 82 * f.step) ?? 1
  const mm = bar * span
  function select(name: ViewName, dim = measure) {
    motionSet(false)
    measureSet(dim && name !== 'Beauty')
    set((v) => ({
      ...v,
      pan: undefined,
      roll: 0,
      joint: undefined,
      perspective: false,
      ...look(kind, name),
      focus: undefined,
      ...(dim ? { display: 'Studio' as const } : {}),
    }))
  }
  function home() {
    measureSet(false)
    motionSet(false)
    set((v) => ({ ...v, pan: undefined, joint: undefined, focus: undefined, zoom: 1 }))
  }
  useEffect(() => {
    if (!motion) return
    let last = performance.now()
    let id = 0
    const tick = (now: number) => {
      const t = now - last
      if (t >= 38) {
        last = now
        set((v) => ({ ...v, yaw: (v.yaw + Math.min(100, t) * 0.022) % 360 }))
      }
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [motion, set])
  useEffect(() => {
    const el = box.current
    if (!el) return
    const scroll = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('button,select,input,.j-light')) return
      e.preventDefault()
      measureSet(false)
      const r = el.getBoundingClientRect()
      set((v) =>
        zoom(
          v,
          Math.exp(clamp(-e.deltaY * (e.deltaMode ? 0.04 : e.ctrlKey ? 0.012 : 0.002), -0.7, 0.7)),
          [(e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5],
        ),
      )
    }
    el.addEventListener('wheel', scroll, { passive: false })
    return () => el.removeEventListener('wheel', scroll)
  }, [box, set])
  const position = (e: PointerEvent): Point => [e.clientX, e.clientY]
  const start = (e: PointerEvent<HTMLDivElement>) => {
    lightSet(false)
    motionSet(false)
    const p = position(e)
    if (!pointers.current.size) {
      down.current = p
      drag.current = false
    } else drag.current = true
    pointers.current.set(e.pointerId, p)
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const pts = pointers.current
    const a = pts.get(e.pointerId)
    if (!a) return
    const p = position(e)
    if (
      !drag.current &&
      down.current &&
      Math.hypot(p[0] - down.current[0], p[1] - down.current[1]) < 3
    )
      return
    const dx = p[0] - a[0],
      dy = p[1] - a[1]
    drag.current = true
    hold(true)
    measureSet(false)
    pts.set(e.pointerId, p)
    const other = Array.from(pts.entries()).find(([k]) => k !== e.pointerId)?.[1]
    if (other) {
      const r = e.currentTarget.getBoundingClientRect()
      const d = (v: Point) => Math.max(1, Math.hypot(v[0] - other[0], v[1] - other[1]))
      const o: Point = [
        ((a[0] + other[0]) / 2 - r.left) / w - 0.5,
        ((a[1] + other[1]) / 2 - r.top) / h - 0.5,
      ]
      set((v) => zoom(v, d(p) / d(a), o, [dx / (2 * w), dy / (2 * h)]))
    } else if (e.shiftKey || e.buttons === 2 || e.buttons === 4) {
      set((v) => zoom(v, 1, [0, 0], [dx / w, dy / h]))
    } else set((v) => ({ ...v, yaw: (v.yaw + dx * 0.48) % 360, tilt: (v.tilt + dy * 0.42) % 360 }))
  }
  const finish = (e: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) return
    if (!pointers.current.size) hold(false)
    if (drag.current || e.type !== 'pointerup' || !pick.current) return
    const r = e.currentTarget.getBoundingClientRect()
    if (probe) {
      const point = contact(model, view, f, e.clientX - r.left, e.clientY - r.top, e.altKey)
      if (point) setMarks((values) => (values.length === 1 ? [values[0], point] : [point]))
      return
    }
    const { picture, scene: built } = pick.current
    if (built !== model || metal) return
    const { width, height } = picture.image
    const px = Math.floor(((e.clientX - r.left) * width) / w)
    const py = Math.floor(((e.clientY - r.top) * height) / h)
    const id = picture.ids[py * width + px] - 1
    const next = built.parts[id]?.station ?? undefined
    if (next !== undefined) measureSet(false)
    choose(next)
  }
  const update = (v: Partial<Studio>) => set((old) => ({ ...old, ...v }))
  const changeZoom = (n: number) => {
    measureSet(false)
    set((v) => zoom(v, n))
  }
  const switchMeasure = () => {
    setProbe(false)
    if (measure) measureSet(false)
    else select(kind === 'Ring' || kind === 'Bangle' ? 'Front' : 'Top', true)
  }
  const active = cameraViews.find((n) => {
    const x = look(kind, n)
    return (
      Math.abs(x.yaw - view.yaw) < 0.01 &&
      Math.abs(x.tilt - view.tilt) < 0.01 &&
      (x.roll ?? 0) === (view.roll ?? 0)
    )
  })
  return (
    <div
      className={'j-stage' + (view.background === 'Slate' ? ' slate' : '')}
      ref={box}
      style={{ background: gradient(view.background) }}
      data-render={status}
      data-metal={
        metal
          ? inspection?.report
            ? 'fitted'
            : inspection?.error
              ? 'unavailable'
              : 'pending'
          : undefined
      }
    >
      <canvas ref={shade} className="j-shade" aria-hidden="true" />
      <div
        className={'j-orbit' + (probe ? ' probing' : '') + (held ? ' held' : '')}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
        onContextMenu={(e) => e.preventDefault()}
        onDoubleClick={() => {
          if (probe) return
          if (target) {
            measureSet(false)
            update({ focus: target.id, zoom: 1, pan: undefined })
          } else home()
        }}
        role="region"
        aria-label="Jewelry preview"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === '+') changeZoom(1.2)
          if (e.key === '-') changeZoom(1 / 1.2)
          if (e.key === 'Home') home()
          if (e.key.startsWith('Arrow')) {
            e.preventDefault()
            measureSet(false)
            const a = e.key.slice(5)
            update({
              yaw: view.yaw + (a === 'Left' ? -5 : a === 'Right' ? 5 : 0),
              tilt: view.tilt + (a === 'Up' ? -5 : a === 'Down' ? 5 : 0),
            })
          }
        }}
      >
        <canvas
          ref={base}
          role="img"
          aria-label={
            metal
              ? kind + ' metal'
              : kind + ' with ' + scene.quantity + (scene.quantity === 1 ? ' stone' : ' stones')
          }
        ></canvas>
      </div>
      {metal && !probe && !hits?.length && (
        <div className="j-metal-notice">
          {inspection?.report
            ? 'Fitted metal · ~' + clean(inspection.report.grams, 2) + ' g'
            : inspection?.error
              ? 'Untrimmed · Check Details'
              : 'Cutting seats' + (progress ? ' · ' + progress + '%' : '…')}
        </div>
      )}
      {hits && hits.length > 0 && !probe && (
        <>
          <svg className="j-joints" aria-hidden="true">
            {hits.map(({ center }, i) => {
              const [cx, cy] = screen(center, f)
              return <circle key={i} cx={cx} cy={cy} r={hitIndex === i ? 14 : 8} />
            })}
          </svg>
          <button
            className="j-collision j-glass"
            onClick={() => {
              const next = hits[hitIndex + 1]
              if (!next) {
                home()
                return
              }
              motionSet(false)
              update({ joint: next.center, focus: undefined, zoom: 1, pan: undefined })
            }}
          >
            {hitIndex < 0
              ? 'Inspect overlaps (' + inspection?.report?.joints.count + ')'
              : hitIndex +
                1 +
                ' / ' +
                hits.length +
                (hitIndex + 1 === hits.length ? ' · Fit piece' : ' · Next overlap')}
          </button>
        </>
      )}
      {measure && <Guides scene={scene} f={f} />}
      {probe && (
        <>
          <svg className="j-measure" aria-hidden="true">
            {marks.length === 2 && (
              <polyline points={marks.map((p) => screen(p, f).join(',')).join(' ')} />
            )}
            {marks.map((p, i) => {
              const [x, y] = screen(p, f)
              return <circle key={i} cx={x} cy={y} r={4} />
            })}
          </svg>
          <div className="j-reading j-glass">
            <output>
              {marks.length === 2
                ? clean(dist(marks[0], marks[1]), 3) + ' mm'
                : marks.length === 1
                  ? 'Pick the second point'
                  : 'Pick a surface point'}
            </output>
            <IconButton title="Clear measurement" onClick={() => setMarks([])}>
              <RotateCcw />
            </IconButton>
            <IconButton title="Stop measuring" onClick={() => setProbe(false)}>
              <X />
            </IconButton>
          </div>
        </>
      )}
      {!!target && !measure && !probe && !metal && x > 0 && x < w && y > 0 && y < h && (
        <Handles
          key={target.id}
          scene={scene}
          target={target}
          lens={f}
          piece={piece}
          change={change}
          holding={(n) => {
            hold(n)
            motionSet(false)
          }}
        />
      )}
      <div className="j-view-controls j-glass">
        <label>
          <span>{view.display}</span>
          <ChevronDown />
          <select
            aria-label="Display mode"
            value={view.display}
            onChange={(e) => {
              measureSet(false)
              update({ display: e.target.value as Studio['display'] })
            }}
          >
            {['Studio', 'Spectral', 'Clay', 'Metal', 'Stones'].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <span className="j-divider" />
        {(['Pearl', 'Slate', 'White'] as const).map((key) => (
          <button
            key={key}
            title={key + ' background'}
            aria-label={key + ' background'}
            className={'j-bg ' + key}
            aria-pressed={view.background === key}
            onClick={() => update({ background: key })}
          >
            <i />
          </button>
        ))}
        <span className="j-divider" />
        <IconButton title="Studio lighting" aria-pressed={light} onClick={() => lightSet(!light)}>
          <SunMedium />
        </IconButton>
        <IconButton title={large ? 'Show controls' : 'Expand preview'} onClick={expand}>
          {large ? <X /> : <Maximize2 />}
        </IconButton>
      </div>
      {light && (
        <section className="j-light j-glass" aria-label="Lighting options">
          <div>
            <strong>Studio lighting</strong>
            <IconButton title="Reset lighting" onClick={() => update({ lighting: 0, exposure: 0 })}>
              <RotateCcw />
            </IconButton>
          </div>
          {(['lighting', 'exposure'] as const).map((key) => {
            const label = key === 'lighting' ? 'Light rotation' : 'Exposure'
            const props =
              key === 'lighting'
                ? { min: -180, max: 180, step: 1, digits: 0, unit: '°' }
                : { min: -2, max: 2, step: 0.1, digits: 1, unit: 'EV' }
            return (
              <div key={key}>
                <label>
                  {label}
                  <input
                    type="range"
                    min={props.min}
                    max={props.max}
                    step={props.step}
                    value={view[key]}
                    onChange={(e) => update({ [key]: Number(e.target.value) })}
                  />
                </label>
                <Numeric
                  label={label}
                  {...props}
                  value={view[key]}
                  onChange={(n) => update({ [key]: n })}
                />
              </div>
            )
          })}
          <div className="j-mobile-bg">
            <label htmlFor="j-backdrop">Background</label>
            <select
              id="j-backdrop"
              aria-label="Background"
              value={view.background}
              onChange={(e) => update({ background: e.target.value as Studio['background'] })}
            >
              {['Pearl', 'Slate', 'White'].map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </div>
          <div>
            <span>Perspective</span>
            <input
              type="checkbox"
              aria-label="Perspective"
              checked={!!view.perspective}
              onChange={(e) => {
                measureSet(false)
                update({ perspective: e.target.checked })
              }}
            />
          </div>
        </section>
      )}
      <div className="j-scale" hidden={!!view.perspective}>
        <span style={{ width: mm / f.step }} />
        {clean(mm, 3)} mm
      </div>
      <div className="j-render-state" hidden={status === 'Ready' || motion}>
        {status}
      </div>
      <div className="j-camera">
        <div className="j-glass">
          <label className="j-look">
            <Orbit />
            <span>{active ?? 'Orbit'}</span>
            <ChevronDown />
            <select
              aria-label="View angle"
              value={active ?? 'Orbit'}
              onChange={(e) => select(e.target.value as ViewName)}
            >
              <option disabled>Orbit</option>
              {cameraViews.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <span className="j-divider" />
          <IconButton
            title={motion ? 'Stop rotation' : 'Rotate piece'}
            onClick={() => {
              if (!motion && Math.abs(Math.sin(view.tilt * RAD)) < 0.1) update({ tilt: 35 })
              measureSet(false)
              motionSet(!motion)
            }}
          >
            {motion ? <Pause /> : <Play />}
          </IconButton>
          <IconButton
            title="Point to point"
            aria-pressed={probe}
            onClick={() => {
              motionSet(false)
              measureSet(false)
              setMarks([])
              setProbe(!probe)
            }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 20 20"
              stroke="currentColor"
              strokeWidth="1.5"
              fill="none"
            >
              <circle cx="4.5" cy="15.5" r="2.5" />
              <path d="M6.5 13.5l7-7M3 3l4.5 4.5m5 5L17 17" />
              <circle cx="15.5" cy="4.5" r="2.5" />
            </svg>
          </IconButton>
          <IconButton title="Overall dimensions" aria-pressed={measure} onClick={switchMeasure}>
            <Ruler />
          </IconButton>
        </div>
        <div className="j-glass">
          <IconButton title="Zoom out" onClick={() => changeZoom(0.8)}>
            <Minus />
          </IconButton>
          <button className="j-mag" title="Fit piece" onClick={home}>
            {view.focus !== undefined || view.joint ? <Focus /> : Math.round(view.zoom * 100) + '%'}
          </button>
          <IconButton title="Zoom in" onClick={() => changeZoom(1.25)}>
            <Plus />
          </IconButton>
          <span className="j-divider" />
          <IconButton title="Reset view" onClick={() => select('Beauty', false)}>
            <Fullscreen />
          </IconButton>
        </div>
      </div>
    </div>
  )
}
