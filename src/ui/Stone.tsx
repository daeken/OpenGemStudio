import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { camera, frontFace, localVector, project, screenSize, type Frame } from '../core/camera'
import { add, basis, clamp, dot, mul, type Vec } from '../core/math'
import { direction } from '../core/gear'
import { edges, ROUGH } from '../core/mesh'
import type { Scene } from '../core/render'
import type { Face, Mesh, Style, View } from '../core/types'
import { renderFrame } from '../workers/pool'

type Size = { width: number; height: number }
export function useBounds<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [bounds, setBounds] = useState<Size>({ width: 0, height: 0 })
  useEffect(() => {
    if (!ref.current) return
    const observer = new ResizeObserver(([e]) =>
      setBounds({ width: e.contentRect.width, height: e.contentRect.height }),
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  return [ref, bounds] as const
}

/** Use the latest view as soon as a fast frame completes, rather than
 * queuing the entire history of pointer events ahead of a new image. */
function RayCanvas({
  scene,
  small,
  moving = false,
}: {
  scene: Scene
  small?: number
  moving?: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const queue = useRef<{ scene: Scene; version: number } | null>(null)
  const busy = useRef(false)
  const serial = useRef(0)
  const finished = useRef(0)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const version = ++serial.current
    const controller = new AbortController()
    const draw = (img: ImageData, stamp: number, final: boolean) => {
      const el = canvas.current
      if (!el || stamp < finished.current || (!final && stamp === finished.current)) return
      el.width = el.height = img.width
      el.getContext('2d')?.putImageData(img, 0, 0)
      if (final) finished.current = stamp
      setReady(true)
    }
    async function drain() {
      if (busy.current) return
      busy.current = true
      try {
        while (queue.current && canvas.current) {
          const task = queue.current
          queue.current = null
          const width = task.scene.render.draft
          const image = await renderFrame(task.scene, width, { draft: true })
          draw(image, task.version, false)
        }
      } finally {
        busy.current = false
      }
    }
    if (!small) {
      queue.current = { scene, version }
      void drain()
    }
    const timer = setTimeout(
      () => {
        if (moving && !small) return
        renderFrame(scene, small ?? scene.render.resolution, {
          signal: controller.signal,
          draft: !!small,
          priority: small ? 0 : 2,
        })
          .then((img) => draw(img, version, true))
          .catch((e) => {
            if (e.name !== 'AbortError') console.warn(e)
          })
      },
      small ? 0 : 150,
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [scene, small, moving])
  return (
    <canvas ref={canvas} className={'ray-canvas' + (ready ? ' ready' : '')} aria-hidden="true" />
  )
}

export const xy = (p: Vec, frame: Frame) => {
  const v = project(p, frame)
  return [500 + 1000 * v[0], 500 - 1000 * v[1]]
}
export function polygon(points: Vec[], frame: Frame) {
  return points
    .map((p) =>
      xy(p, frame)
        .map((x) => x.toFixed(3))
        .join(','),
    )
    .join(' ')
}
export function solidShade(f: Face, frame: Frame, selected = false) {
  const [x, y, z] = localVector(f.normal, frame)
  const lighting = clamp(-0.45 * x + 0.62 * y + 0.53 * z, -1, 1)
  const l = 32 + lighting * 24 + z * 14
  return selected ? 'hsl(166 50% ' + l + '%)' : 'hsl(206 19% ' + l + '%)'
}

export function Drawing({
  mesh,
  view,
  selected,
  ring = 0,
  labels,
  mark,
  print = false,
}: {
  mesh: Mesh
  view: View
  selected?: string | null
  ring?: number
  labels?: Map<string, string>
  mark?: number
  print?: boolean
}) {
  const frame = useMemo(() => camera(mesh, view), [mesh, view])
  const border = ring ? 128 : 16
  const visible = mesh.faces.filter((f) => frontFace(f, frame))
  const labelOnce = new Set<string>()
  return (
    <svg
      className={'drawing' + (print ? ' for-print' : '')}
      viewBox={[-border, -border, 1000 + 2 * border, 1000 + 2 * border].join(' ')}
      fill="none"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ring > 0 && (
        <g className="graduations">
          {Array.from({ length: ring }, (_, i) => {
            const [u, v] = localVector(direction(i, ring, 90, 'Pavilion'), frame)
            const n = ring % 16 === 0 ? 16 : ring % 12 === 0 ? 12 : ring % 8 === 0 ? 8 : 4
            const major = (i * n) % ring === 0
            const at = (r: number) => [500 + r * u, 500 - r * v]
            const start = at(497),
              end = at(major ? 539 : 514),
              label = at(584)
            return (
              <g key={i}>
                <line x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]} />
                {major && (
                  <text x={label[0]} y={label[1]}>
                    {i || ring}
                  </text>
                )}
              </g>
            )
          })}
        </g>
      )}
      {visible.map((face, i) => (
        <polygon
          key={i}
          className={selected === face.tier ? 'selected' : ''}
          points={polygon(face.points, frame)}
        />
      ))}
      {labels &&
        visible.map((f) => {
          if (labelOnce.has(f.tier) || !labels.has(f.tier)) return null
          labelOnce.add(f.tier)
          const coords = f.points.map((v) => xy(v, frame))
          const x = coords.reduce((a, p) => a + p[0], 0) / coords.length
          const y = coords.reduce((a, p) => a + p[1], 0) / coords.length
          return (
            <text key={f.tier} x={x} y={y}>
              {labels.get(f.tier)}
            </text>
          )
        })}
      {mark !== undefined && <circle cx="500" cy="500" r={mark} />}
    </svg>
  )
}

export interface StoneProps {
  scene: Scene
  mode?: Style
  className?: string
  size?: number
  small?: number
  selected?: string | null
  facet?: Face | null
  onPick?: (face: Face) => void
  interactive?: boolean
  lines?: boolean
  picking?: boolean
  onMeet?: (v: Vec) => void
  onEdge?: (a: Vec, b: Vec) => void
  meets?: Vec[]
  marker?: Vec
  plane?: { normal: Vec; offset: number }
  moving?: boolean
  children?: ReactNode
}

export function Stone({
  scene,
  mode = 'Render',
  className = '',
  size,
  small,
  selected,
  facet,
  onPick,
  interactive = false,
  lines = true,
  picking,
  onMeet,
  onEdge,
  meets,
  marker,
  plane,
  moving,
  children,
}: StoneProps) {
  const { mesh, view } = scene
  const frame = useMemo(() => camera(mesh, view), [mesh, view])
  const pattern = useId().replace(/[^\w-]/g, '')
  const data = useMemo(
    () =>
      mesh.faces.map((face, i) => ({
        face,
        i,
        points: polygon(face.points, frame),
        visible: frontFace(face, frame),
      })),
    [mesh, frame],
  )
  const [hover, setHover] = useState<number>()
  const [dx, dy] = screenSize(mesh, frame)
  const style = { width: size, height: size, '--gem-w': dx, '--gem-h': dy } as CSSProperties
  const wire = mode === 'Wireframe'
  const render = mode === 'Render'
  const planePoly = useMemo(() => {
    if (!plane) return ''
    const { normal, offset } = plane
    const [u, v] = basis(normal)
    const center = add(mesh.center, mul(normal, offset - dot(mesh.center, normal)))
    const r = frame.span * 0.56
    return polygon(
      [
        [-1, -1],
        [-1, 1],
        [1, 1],
        [1, -1],
      ].map(([i, j]) => add(center, add(mul(u, r * i), mul(v, r * j)))),
      frame,
    )
  }, [plane, mesh, frame])
  return (
    <div className={'stone ' + className} style={style} data-style={mode}>
      {render && <RayCanvas scene={scene} small={small} moving={moving} />}
      <svg viewBox="0 0 1000 1000" className="geometry" strokeLinejoin="round" aria-hidden="true">
        <defs>
          <pattern id={pattern} width="9" height="9" patternUnits="userSpaceOnUse">
            <circle cx="4" cy="4" r="1.5" fill="#dffefa" opacity=".7" />
          </pattern>
        </defs>
        {wire &&
          data
            .filter((f) => !f.visible)
            .map(({ i, points }) => <polygon key={i} points={points} className="backface" />)}
        {data
          .filter((f) => f.visible)
          .map(({ face, i, points }) => {
            const pick = onPick && interactive && face.tier !== ROUGH && !picking
            const active = selected === face.tier
            const highlight = hover === i && pick && !moving
            const focus = facet && face.index === facet.index && face.tier === facet.tier
            return (
              <g key={i}>
                <polygon
                  points={points}
                  data-tier={face.tier}
                  className={
                    'surface ' +
                    (lines || wire ? 'outlined ' : '') +
                    (pick ? 'selectable ' : '') +
                    (active ? 'active ' : '') +
                    (highlight || focus ? 'highlight' : '')
                  }
                  fill={mode === 'Solid' ? solidShade(face, frame, active) : 'transparent'}
                  onPointerEnter={() => {
                    if (pick) setHover(i)
                  }}
                  onPointerLeave={() => setHover(undefined)}
                  onClick={(e) => {
                    if (pick) {
                      e.stopPropagation()
                      onPick(face)
                    }
                  }}
                />
                {!render && face.frosted && (
                  <polygon
                    points={points}
                    fill={'url(#' + pattern + ')'}
                    stroke="none"
                    pointerEvents="none"
                  />
                )}
              </g>
            )
          })}
        {planePoly && <polygon className="cutting-plane" points={planePoly} />}
        {picking && (
          <g className="targets">
            {edges(mesh).map(([a, b], i) => {
              const p = xy(a, frame),
                q = xy(b, frame)
              return (
                <line
                  key={i}
                  x1={p[0]}
                  y1={p[1]}
                  x2={q[0]}
                  y2={q[1]}
                  onClick={() => onEdge?.(a, b)}
                />
              )
            })}
            {mesh.vertices.map((v, i) => {
              const [cx, cy] = xy(v, frame)
              return <circle key={i} cx={cx} cy={cy} r="8" onClick={() => onMeet?.(v)} />
            })}
          </g>
        )}
        {meets?.map((p, i) => {
          const [x, y] = xy(p, frame)
          return <circle className="locked-point" key={i} cx={x} cy={y} r="11" />
        })}
        {marker && (
          <g transform={'translate(' + xy(marker, frame).join(' ') + ') rotate(45)'}>
            <rect x="-8" y="-8" width="16" height="16" className="meet-marker" />
          </g>
        )}
        {children}
      </svg>
    </div>
  )
}

export function useOrbit(view: View, onChange: (v: View) => void, pinchZoom = false) {
  const start = useRef<{ x: number; y: number; view: View; drag: boolean; id: number } | null>(null)
  const dragged = useRef(false)
  const touches = useRef(new Map<number, [number, number]>())
  const pinch = useRef<{ distance: number; view: View } | null>(null)
  function separation() {
    const [a, b] = Array.from(touches.current.values())
    return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]))
  }
  const [moving, setMoving] = useState(false)
  function down(e: ReactPointerEvent<HTMLElement>) {
    if (pinchZoom && e.pointerType === 'touch') {
      touches.current.set(e.pointerId, [e.clientX, e.clientY])
      if (touches.current.size === 2) {
        pinch.current = { distance: separation(), view }
        start.current = null
        dragged.current = true
        setMoving(true)
        for (const id of touches.current.keys()) e.currentTarget.setPointerCapture(id)
      }
      if (touches.current.size > 1) return
    }
    if (e.button !== 0 || !e.isPrimary) return
    dragged.current = false
    start.current = { x: e.clientX, y: e.clientY, view, drag: false, id: e.pointerId }
  }
  function move(e: ReactPointerEvent<HTMLElement>) {
    if (touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, [e.clientX, e.clientY])
      if (pinch.current && touches.current.size >= 2) {
        const { view: original, distance } = pinch.current
        onChange({ ...original, zoom: clamp((original.zoom * separation()) / distance, 0.4, 5) })
        return
      }
    }
    const origin = start.current
    if (!origin || e.pointerId !== origin.id) return
    const [dx, dy] = [e.clientX - origin.x, e.clientY - origin.y]
    if (!origin.drag && Math.hypot(dx, dy) < 4) return
    if (!origin.drag) {
      e.currentTarget.setPointerCapture(e.pointerId)
      origin.drag = true
      dragged.current = true
      setMoving(true)
    }
    const v = origin.view
    onChange(
      e.shiftKey
        ? { ...v, roll: (v.roll ?? 0) - dx * 0.36 }
        : { ...v, yaw: v.yaw + dx * 0.35, tilt: v.tilt - dy * 0.35 },
    )
  }
  function end(e: ReactPointerEvent<HTMLElement>) {
    if (touches.current.delete(e.pointerId) && pinch.current) {
      if (touches.current.size < 2) {
        pinch.current = null
        setMoving(false)
      }
      return
    }
    if (e.pointerId !== start.current?.id) return
    start.current = null
    setMoving(false)
  }
  return {
    moving,
    events: {
      onPointerDown: down,
      onPointerMove: move,
      onPointerUp: end,
      onPointerCancel: end,
      onLostPointerCapture: (e: ReactPointerEvent<HTMLElement>) => {
        if (e.currentTarget === e.target) end(e)
      },
      onPointerLeave: (e: ReactPointerEvent<HTMLElement>) => {
        if (e.pointerType === 'mouse' && !e.currentTarget.hasPointerCapture(e.pointerId)) end(e)
      },
      onClickCapture: (e: React.MouseEvent) => {
        if (dragged.current) {
          e.stopPropagation()
          dragged.current = false
        }
      },
    },
  }
}

export function Preview({
  scene,
  size = 300,
  small,
  mode = 'Render',
}: {
  scene: Scene
  size?: number
  small?: number
  mode?: Style
}) {
  const [view, setView] = useState(scene.view)
  const { moving, events } = useOrbit(view, setView)
  const current = useMemo(
    () => ({ ...scene, view }),
    [scene.mesh, scene.render, scene.material, view],
  )
  return (
    <div
      className="preview"
      style={{ width: size }}
      {...events}
      onDoubleClick={() => setView(scene.view)}
    >
      <Stone scene={current} small={small} mode={mode} moving={moving} />
    </div>
  )
}
