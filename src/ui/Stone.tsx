import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import {
  camera,
  frontFace,
  localVector,
  project,
  screenSize,
  navigate,
  type ScreenPoint,
  type Frame,
} from '../core/camera'
import { add, approx, basis, clamp, dot, mul, type Vec } from '../core/math'
import { direction } from '../core/gear'
import { diagramLabels } from '../core/annotations'
import { edges, ROUGH } from '../core/mesh'
import type { Scene } from '../core/render'
import type { Design, Face, Mesh, Style, View } from '../core/types'
import { spectralFrame } from '../optics/render'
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
  spectral,
  onSpectral,
}: Pick<StoneProps, 'scene' | 'small' | 'moving' | 'spectral' | 'onSpectral'>) {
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
    if (spectral) onSpectral?.({ stage: moving ? 'Moving' : 'Rendering' })
    if (!small || spectral) {
      queue.current = { scene, version }
      void drain()
    }
    const timer = setTimeout(
      () => {
        if (moving && (!small || spectral)) return
        if (spectral) {
          const side = small
            ? Math.min(small, 128)
            : Math.max(160, Math.min(scene.render.resolution, 240))
          const { signal } = controller
          void spectralFrame(spectral, scene, side, small ? 6 : 10, signal)
            .then(({ canvas: target, name }) => {
              const el = canvas.current
              if (!el || signal.aborted || version !== serial.current) return
              el.width = el.height = side
              el.getContext('2d')!.drawImage(target, 0, 0)
              finished.current = version
              setReady(true)
              onSpectral?.({ stage: 'Ready', name })
            })
            .catch((error) => {
              if (!signal.aborted) onSpectral?.({ stage: 'Fallback', name: String(error) })
            })
          return
        }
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
      spectral ? 280 : small ? 0 : 150,
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [scene, small, moving, spectral, onSpectral])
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

/** A rectangle's corners can extend past the diameter of a round cut.
 * Circumscribe the actual outline before placing the gear ticks. */
export function outlineRadius(mesh: Mesh, frame: Frame) {
  return Math.max(
    ...mesh.vertices.map((v) => {
      const [x, y] = project(v, frame)
      return Math.hypot(x, y) * 1000
    }),
  )
}
export function IndexRing({
  gear,
  frame,
  radius,
  indices = [],
  reversed = false,
}: {
  gear: number
  frame: Frame
  radius: number
  indices?: number[]
  reversed?: boolean
}) {
  const interval =
    [16, 12, 10, 8, 6, 5, 4].find((n) => gear % n === 0 && n >= Math.min(8, gear)) ?? 0
  const step = interval ? gear / interval : Math.ceil(gear / 12)
  const at = (index: number, r: number) => {
    const [u, v] = localVector(direction(index, gear, 90, 'Pavilion'), frame)
    return [500 + r * u, 500 - r * v]
  }
  const tick = (i: number, major: boolean, active: boolean) => {
    const a = at(i, radius + 19),
      b = at(i, radius + (major || active ? 57 : 36))
    const label = at(i, radius + 102)
    return (
      <g key={i} className={active ? 'marked' : major ? 'major' : ''}>
        <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
        {active && <circle cx={a[0]} cy={a[1]} r="6.8" />}
        {major && (
          <text x={label[0]} y={label[1]}>
            {i && reversed ? gear - i : i || gear}
          </text>
        )}
      </g>
    )
  }
  return (
    <g className="graduations">
      {Array.from({ length: gear }, (_, i) =>
        tick(
          i,
          i % step === 0 && gear - i >= step * 0.6,
          indices.some((v) => approx(i, v)),
        ),
      )}
      {indices.filter((i) => !approx(i, Math.round(i))).map((i) => tick(i, false, true))}
    </g>
  )
}

export function Drawing({
  mesh,
  view,
  selected,
  ring = 0,
  reversed = false,
  labels,
  mark,
  print = false,
}: {
  mesh: Mesh
  view: View
  selected?: string | null
  ring?: number
  reversed?: boolean
  labels?: Map<string, string>
  mark?: number
  print?: boolean
}) {
  const frame = useMemo(() => camera(mesh, view), [mesh, view])
  const radius = ring ? outlineRadius(mesh, frame) : 0
  const border = ring ? Math.max(128, radius + 154 - 500) : 16
  const visible = mesh.faces.filter((f) => frontFace(f, frame))
  return (
    <svg
      className={'drawing' + (print ? ' for-print' : '')}
      viewBox={[-border, -border, 1000 + 2 * border, 1000 + 2 * border].join(' ')}
      fill="none"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ring > 0 && <IndexRing gear={ring} frame={frame} radius={radius} reversed={reversed} />}
      {visible.map((face, i) => (
        <polygon
          key={i}
          className={selected === face.tier ? 'selected' : ''}
          points={polygon(face.points, frame)}
        />
      ))}
      {labels &&
        diagramLabels(mesh.faces, frame, labels, radius).map(({ x, y, tier, text, leader }) => (
          <g key={tier} className="tier-reference">
            {leader && (
              <>
                <line
                  x1={x}
                  y1={y + 33}
                  x2={leader[0]}
                  y2={leader[1]}
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <circle cx={leader[0]} cy={leader[1]} r="8" fill="currentColor" />
              </>
            )}
            <text x={x} y={y}>
              {text}
            </text>
          </g>
        ))}
      {mark !== undefined && <circle cx="500" cy="500" r={mark} />}
    </svg>
  )
}

export type SpectralState = { stage: 'Moving' | 'Rendering' | 'Ready' | 'Fallback'; name?: string }
export interface StoneProps {
  scene: Scene
  spectral?: Design
  onSpectral?: (state: SpectralState) => void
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
  frontOnly?: boolean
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
  spectral,
  onSpectral,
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
  frontOnly = false,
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
  const targets = useMemo(() => {
    if (!picking) return null
    const faces = frontOnly ? data.filter((f) => f.visible).map((f) => f.face) : mesh.faces
    const vertices = Array.from(new Set(faces.flatMap((f) => f.points)))
    // Paint nearer vertices last so coincident targets favor the visible side.
    vertices.sort((a, b) => dot(a, frame.eye) - dot(b, frame.eye))
    const lines = edges(mesh, faces)
    const depth = ([a, b]: [Vec, Vec]) => dot(a, frame.eye) + dot(b, frame.eye)
    lines.sort((a, b) => depth(a) - depth(b))
    return { vertices, lines }
  }, [picking, data, mesh, frame, frontOnly])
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
    <div
      className={'stone ' + (facet ? 'inspecting ' : '') + className}
      style={style}
      data-style={mode}
    >
      {render && (
        <RayCanvas
          scene={scene}
          small={small}
          moving={moving}
          spectral={spectral}
          onSpectral={onSpectral}
        />
      )}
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
        {targets && (
          <g className="targets">
            {targets.lines.map(([a, b], i) => {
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
            {targets.vertices.map((v, i) => {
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

export function pointerPosition(element: HTMLElement, x: number, y: number): ScreenPoint {
  const rect = element.getBoundingClientRect()
  return [x - rect.left - rect.width / 2, y - rect.top - rect.height * 0.49]
}
export function useOrbit(
  view: View,
  onChange: (v: View) => void,
  navigation?: { pan: boolean; extent: ScreenPoint },
) {
  const start = useRef<{
    x: number
    y: number
    view: View
    drag: boolean
    id: number
    pan: boolean
  } | null>(null)
  const dragged = useRef(false)
  const touches = useRef(new Map<number, [number, number]>())
  const pinch = useRef<{ distance: number; view: View; center: ScreenPoint } | null>(null)
  function midpoint(element: HTMLElement) {
    const [a, b] = Array.from(touches.current.values())
    return pointerPosition(element, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
  }
  function separation() {
    const [a, b] = Array.from(touches.current.values())
    return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]))
  }
  const [moving, setMoving] = useState(false)
  function down(e: ReactPointerEvent<HTMLElement>) {
    if (navigation && e.pointerType === 'touch') {
      touches.current.set(e.pointerId, [e.clientX, e.clientY])
      if (touches.current.size === 2) {
        pinch.current = { distance: separation(), view, center: midpoint(e.currentTarget) }
        start.current = null
        dragged.current = true
        setMoving(true)
        for (const id of touches.current.keys()) e.currentTarget.setPointerCapture(id)
      }
      if (touches.current.size > 1) return
    }
    const pan = !!navigation && view.zoom > 1 && (navigation.pan || e.altKey || e.button === 1)
    if ((e.button !== 0 && !(e.button === 1 && pan)) || !e.isPrimary) return
    if (e.button === 1) e.preventDefault()
    dragged.current = false
    start.current = { x: e.clientX, y: e.clientY, view, drag: false, id: e.pointerId, pan }
  }
  function move(e: ReactPointerEvent<HTMLElement>) {
    if (touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, [e.clientX, e.clientY])
      if (navigation && pinch.current && touches.current.size >= 2) {
        const { view: original, distance, center } = pinch.current
        const now = midpoint(e.currentTarget)
        onChange(
          navigate(original, navigation.extent, (original.zoom * separation()) / distance, center, [
            now[0] - center[0],
            now[1] - center[1],
          ]),
        )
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
    if (origin.pan && navigation) {
      onChange(navigate(v, navigation.extent, v.zoom, [0, 0], [dx, dy]))
      return
    }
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
  spectral,
  onSpectral,
  size = 300,
  small,
  mode = 'Render',
}: Pick<StoneProps, 'scene' | 'size' | 'small' | 'mode' | 'spectral' | 'onSpectral'>) {
  const [view, setView] = useState(scene.view)
  useLayoutEffect(() => setView(scene.view), [scene.view])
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
      <Stone
        scene={current}
        small={small}
        mode={mode}
        moving={moving}
        spectral={spectral}
        onSpectral={onSpectral}
      />
    </div>
  )
}
