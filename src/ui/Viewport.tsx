import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  Axis3D,
  Box,
  Camera,
  Check,
  ChevronDown,
  Crosshair,
  SlidersHorizontal,
  Unlink,
  Diamond,
  Expand,
  Grid2X2,
  Hand,
  Maximize,
  Minimize,
  Minus,
  Plus,
  Rotate3D,
  Rainbow,
  Scan,
  Settings2,
  Shrink,
  X,
} from 'lucide-react'
import {
  axes,
  camera,
  navigate,
  type ScreenPoint,
  crownView,
  orientations,
  pavilionView,
  profileView,
  screenSize,
  studioView,
} from '../core/camera'
import { clamp, dist, dot, lerp, hexToRgb, type Vec } from '../core/math'
import { defaultRender } from '../core/designs'
import { ROUGH } from '../core/mesh'
import { direction } from '../core/gear'
import { meetAngle } from '../core/meet'
import type { Style, View } from '../core/types'
import { Actions, Dialog, Field, IconButton, Menu, Numeric, Slider } from './controls'
import {
  Drawing,
  pointerPosition,
  IndexRing,
  outlineRadius,
  Preview,
  Stone,
  useBounds,
  useOrbit,
  xy,
} from './Stone'
import type { Workspace } from './workspace'
import { Divider, SideRender, useStageOptics } from './SideRender'
import { FacetTools } from './Editor'

function EdgeMark({ a, b, point }: { a: number[]; b: number[]; point: number[] }) {
  const theta = Math.atan2(b[1] - a[1], b[0] - a[0])
  return (
    <g className="edge-mark" pointerEvents="none">
      <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
      <circle cx={point[0]} cy={point[1]} r={17} />
      {[a, b].map(([x, y], i) => {
        const sign = i === 0 ? -1 : 1
        return (
          <text key={i} x={x + sign * 35 * Math.cos(theta)} y={y + sign * 35 * Math.sin(theta)}>
            {i === 0 ? 'A' : 'B'}
          </text>
        )
      })}
    </g>
  )
}

function Triad({ view, reset }: { view: View; reset: () => void }) {
  const { right, up, eye } = axes(view)
  return (
    <button
      title="Reset orientation"
      aria-label="Reset orientation"
      className="triad"
      onClick={reset}
    >
      <svg viewBox="0 0 86 86">
        {['X', 'Y', 'Z']
          .map((label, i) => ({
            label,
            d: eye[i],
            x: 43 + 29 * right[i],
            y: 43 - 29 * up[i],
            color: ['#f5818c', '#79daa4', '#75adff'][i],
          }))
          .sort((a, b) => a.d - b.d)
          .map(({ label, x, y, color }) => (
            <g key={label} opacity={Math.hypot(x - 43, y - 43) < 1 ? 0.55 : 1}>
              <line x1={43} y1={43} x2={x} y2={y} stroke={color} strokeWidth="1.4" />
              <circle cx={x} cy={y} r="8" fill={color} />
              <text
                x={x}
                y={y + 3.5}
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                fill="#18222e"
              >
                {label}
              </text>
            </g>
          ))}
        <circle cx={43} cy={43} r="3.5" fill="#adb8c7" />
      </svg>
    </button>
  )
}

function ViewControls({ ws, close }: { ws: Workspace; close: () => void }) {
  const { view, setView } = ws
  const normalized = (v: number) => (((v % 360) + 540) % 360) - 180
  return (
    <Dialog
      title="View settings"
      icon={<Axis3D />}
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={() => setView(studioView)}>
            Reset view
          </button>
          <button className="btn primary" onClick={close}>
            Done
          </button>
        </>
      }
    >
      <div className="stack">
        {(['yaw', 'tilt', 'roll'] as const).map((key) => (
          <Slider
            key={key}
            label={key[0].toUpperCase() + key.slice(1)}
            value={normalized(view[key] ?? 0)}
            min={-180}
            max={180}
            step={0.1}
            digits={1}
            unit="°"
            onChange={(n) => setView({ ...view, [key]: n })}
          />
        ))}
        <label>
          <input
            type="checkbox"
            checked={!!view.perspective}
            onChange={(e) => setView({ ...view, perspective: e.target.checked })}
          />{' '}
          Perspective projection
        </label>
        <label>
          <input
            type="checkbox"
            checked={ws.showGrid}
            onChange={() => ws.setShowGrid(!ws.showGrid)}
          />{' '}
          Dot grid
        </label>
        <label>
          <input
            type="checkbox"
            checked={ws.showEdges}
            onChange={() => ws.setShowEdges(!ws.showEdges)}
          />{' '}
          Facet outlines
        </label>
        <label>
          <input
            type="checkbox"
            checked={ws.showRing}
            onChange={() => ws.setShowRing(!ws.showRing)}
          />{' '}
          Face-on index ring in solid and wireframe views
        </label>
        <label>
          <input
            type="checkbox"
            checked={ws.showInset}
            onChange={() => ws.setShowInset(!ws.showInset)}
          />{' '}
          Render inset in solid and wireframe views
        </label>
        <label>
          <input
            type="checkbox"
            checked={ws.liveOptics}
            onChange={() => ws.setLiveOptics(!ws.liveOptics)}
          />{' '}
          Pleochroma preview after movement stops
        </label>
        <label>
          <input
            type="checkbox"
            checked={ws.showDiagrams}
            onChange={() => ws.setShowDiagrams(!ws.showDiagrams)}
          />{' '}
          Cutting diagrams
        </label>
      </div>
    </Dialog>
  )
}

export function Viewport({ ws }: { ws: Workspace }) {
  const {
    view,
    setView,
    style,
    setStyle,
    live,
    visible,
    cut,
    result,
    picking,
    setPicking,
    spin,
    setSpin,
    wide,
    setWide,
  } = ws
  const optics = useStageOptics(ws)
  const [area, space] = useBounds<HTMLDivElement>()
  const [splitRatio, divide] = useState(50)
  const sideBySide = space.width >= 637 && space.width >= space.height * 0.85
  const low = sideBySide
    ? Math.max(35, Math.ceil(29400 / space.width))
    : Math.max(35, Math.min(60, Math.ceil(22500 / Math.max(1, space.height))))
  const high = sideBySide
    ? 70
    : Math.max(60, Math.min(70, Math.floor(100 - 16600 / Math.max(1, space.height))))
  const share = clamp(splitRatio, low, high)
  const [edge, setEdge] = useState<[Vec, Vec] | null>(null)
  const [fraction, setFraction] = useState(50)
  const [frontOnly, setFrontOnly] = useState(true)
  const [viewSettings, toggleViewSettings] = useState(false)
  const [ref, { width, height }] = useBounds<HTMLDivElement>()
  const [panMode, setPanMode] = useState(false)
  useEffect(() => {
    if (view.zoom <= 1) setPanMode(false)
  }, [view.zoom])
  // Panning and zooming move the composed stone. They do not change ray directions.
  const lens = useMemo(
    () => ({
      yaw: view.yaw,
      tilt: view.tilt,
      roll: view.roll,
      perspective: view.perspective,
      zoom: 1,
    }),
    [view.yaw, view.tilt, view.roll, view.perspective],
  )
  const scene = useMemo(
    () => ({ view: lens, mesh: live, render: visible.render, material: visible.material }),
    [lens, live, visible.render, visible.material],
  )
  const frame = useMemo(() => camera(live, lens), [live, lens])
  const [dx, dy] = screenSize(live, frame)
  const mode = picking ? 'Wireframe' : style
  const faceOn = Math.abs(frame.eye[2]) > 1 - 1e-7
  const ring = faceOn && ws.showRing && mode !== 'Render' && !picking
  const radius = ring ? outlineRadius(live, frame) : 0
  const extent = (radius + 150) / 500
  const size = ring
    ? Math.max(
        10,
        Math.min(width * 0.95, height - (ws.split ? 113 : Math.min(height * 0.32, 135))) / extent,
      ) * view.zoom
    : Math.max(
        10,
        Math.min(
          (width * (width > 550 ? 0.73 : 0.85)) / dx,
          (height - (ws.split ? 118 : height > 450 ? 156 : Math.min(height * 0.31, 130))) / dy,
        ),
      ) * view.zoom
  const halfWidth = (size * dx) / (2 * view.zoom),
    halfHeight = (size * dy) / (2 * view.zoom)
  const extentPx: ScreenPoint = [halfWidth, halfHeight]
  const pan = navigate(view, extentPx, view.zoom).pan
  const { moving, events } = useOrbit(
    view,
    (v) => {
      setView(v)
      setSpin(false)
    },
    { pan: panMode, extent: extentPx },
  )
  const edgePoint = edge ? lerp(...edge, fraction / 100) : null
  const edgeLength = edge ? dist(...edge) * visible.scale : 0
  const edgeAngle =
    edgePoint && cut.locks.length === 1
      ? meetAngle(cut.locks[0], edgePoint, result.primary, visible.gear, cut.side, cut.angle)
      : result.angle
  const normal = direction(result.primary, visible.gear, edgeAngle ?? result.angle, cut.side)
  const alreadyLocked = !!edgePoint && cut.locks.some((p) => dist(p, edgePoint) < 1e-8)
  const selected = cut.dirty && !result.error ? result.tier.id : cut.id
  const isLight = ws.prefs.theme === 'Light'
  const background =
    visible.render.background === defaultRender.background && isLight
      ? '#e7edf2'
      : visible.render.background
  const lightBackdrop = dot(hexToRgb(background), [0.213, 0.715, 0.072]) > 0.54
  const name =
    Object.keys(orientations).find((k) => {
      const o = orientations[k]
      return o.tilt === view.tilt && o.yaw === view.yaw && (o.roll ?? 0) === (view.roll ?? 0)
    }) || '3D view'
  const zoom = (by: number, origin?: ScreenPoint) =>
    setView((old) => navigate(old, extentPx, old.zoom * by, origin))
  const reset = () => {
    setSpin(false)
    setView(mode === 'Render' ? studioView : cut.side === 'Crown' ? crownView : pavilionView)
  }
  const pickMeet = (point: Vec) => {
    if (cut.locks.some((p) => dist(p, point) < 1e-8)) {
      ws.setMessage('Choose a different meetpoint.')
      return
    }
    ws.update({ locks: [...cut.locks, point].slice(-2) })
    setPicking(false)
    setEdge(null)
    ws.setPanel('editor')
  }
  useEffect(() => {
    const el = ref.current
    function wheel(e: WheelEvent) {
      e.preventDefault()
      if (el)
        zoom(
          Math.exp(-clamp(e.deltaY, -200, 200) * 0.0016),
          pointerPosition(el, e.clientX, e.clientY),
        )
    }
    el?.addEventListener('wheel', wheel, { passive: false })
    return () => el?.removeEventListener('wheel', wheel)
  }, [halfWidth, halfHeight])
  useEffect(() => {
    if (!spin) return
    let frame = 0,
      last = performance.now()
    function animate(now: number) {
      const dt = Math.min(now - last, 100)
      if (dt >= 32) {
        setView((v) => ({ ...v, yaw: (v.yaw + dt * 0.02) % 360 }))
        last = now
      }
      frame = requestAnimationFrame(animate)
    }
    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [spin, setView])
  const modes = [
    ['Render', Diamond],
    ['Solid', Box],
    ['Wireframe', Grid2X2],
  ] as const
  const views = [
    ['Crown', crownView],
    ['Profile', profileView],
    ['Pavilion', pavilionView],
  ] as const
  return (
    <main className={'center-pane' + (ws.split ? ' is-split' : '')}>
      <div
        ref={area}
        className={'stage-group ' + (ws.split ? (sideBySide ? 'split-columns' : 'split-rows') : '')}
        style={{ '--share': share + '%' } as React.CSSProperties}
      >
        <div
          className={
            'stage ' +
            (ws.showGrid ? 'gridded ' : '') +
            (lightBackdrop ? 'light-backdrop ' : 'dark-backdrop ') +
            (lightBackdrop !== isLight ? 'contrast-tools' : '')
          }
          style={{ '--view-bg': background } as React.CSSProperties}
        >
          <div
            className={
              'orbit ' +
              (moving ? 'moving ' : '') +
              (picking ? 'picking ' : '') +
              (panMode ? 'panning' : '')
            }
            style={
              pan
                ? ({ '--pan-x': pan[0] + 'px', '--pan-y': pan[1] + 'px' } as React.CSSProperties)
                : undefined
            }
            ref={ref}
            {...events}
            onDoubleClick={reset}
            role="region"
            aria-label="Interactive gemstone"
          >
            {width > 0 && (
              <Stone
                scene={scene}
                {...optics.props}
                size={size}
                mode={mode}
                lines={ws.showEdges}
                selected={selected}
                facet={ws.facet}
                moving={moving || spin}
                interactive={!picking && !cut.dirty}
                onPick={(f) => {
                  if (f.tier !== ROUGH) ws.select(f.tier, f)
                }}
                picking={picking}
                frontOnly={frontOnly}
                onMeet={pickMeet}
                onEdge={(a, b) => {
                  setEdge([a, b])
                  setFraction(50)
                }}
                meets={cut.locks}
                plane={
                  picking || (cut.dirty && mode !== 'Render')
                    ? { normal, offset: edgePoint ? dot(edgePoint, normal) : result.offset }
                    : undefined
                }
                marker={
                  edgePoint ??
                  (!cut.locks.length && (picking || cut.dirty) ? result.at?.point : undefined)
                }
              >
                {edge && edgePoint && (
                  <EdgeMark
                    a={xy(edge[0], frame)}
                    b={xy(edge[1], frame)}
                    point={xy(edgePoint, frame)}
                  />
                )}
                {ring && (
                  <IndexRing
                    gear={visible.gear}
                    reversed={ws.prefs.gcs && view.tilt > 90}
                    frame={frame}
                    radius={radius}
                    indices={result.angle > 0 ? result.indices : []}
                  />
                )}
              </Stone>
            )}
          </div>
          {mode === 'Render' && optics.marker}
          <div className="view-top">
            <Menu
              label="Orientation"
              className="orient"
              trigger={
                <>
                  <Box />
                  <span>{name}</span>
                  <ChevronDown />
                </>
              }
              items={Object.entries(orientations).map(([label, v]) => ({
                label,
                action: () => {
                  setSpin(false)
                  setView(v)
                },
                icon: name === label ? <Check /> : <Box />,
              }))}
            />
            <div className="mode-switch segmented">
              {modes.map(([label, Icon]) => (
                <button
                  key={label}
                  aria-label={label}
                  title={label}
                  aria-pressed={style === label}
                  onClick={() => {
                    setPicking(false)
                    if (ws.split && label === 'Render') ws.showRenderOnly()
                    else setStyle(label as Style)
                  }}
                >
                  <Icon />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <div className="view-actions">
              <IconButton
                title="View settings"
                onClick={() => {
                  setSpin(false)
                  toggleViewSettings(true)
                }}
              >
                <Settings2 />
              </IconButton>
              <IconButton
                title={wide ? 'Restore workspace' : 'Expand viewport'}
                onClick={() => setWide(!wide)}
              >
                {wide ? <Minimize /> : <Maximize />}
              </IconButton>
            </div>
          </div>
          {wide && !picking && !ws.wideTools && mode !== 'Render' && (
            <div className="expanded-actions floating">
              <button className="btn subtle" onClick={() => ws.setWideTools(true)}>
                <SlidersHorizontal />
                Cut controls
              </button>
              <i />
              {cut.locks.length < 2 && (
                <button className="btn subtle" onClick={ws.toggleMeet}>
                  <Crosshair />
                  Add meet
                </button>
              )}
              {cut.locks.length > 0 && (
                <IconButton
                  title="Clear meets"
                  onClick={() => ws.update({ locks: [], angle: result.angle, depth: result.depth })}
                >
                  <Unlink />
                </IconButton>
              )}
            </div>
          )}
          {wide && ws.facet && !picking && (
            <div className="floating-facet">
              <FacetTools ws={ws} />
            </div>
          )}
          {picking && !edge && (
            <div className="pick-tip">
              Pick a vertex or an edge
              <button
                className="btn pick-depth"
                aria-pressed={frontOnly}
                onClick={() => setFrontOnly(!frontOnly)}
                title="Toggle back-face targets"
              >
                {frontOnly ? 'Front only' : 'All sides'}
              </button>
              <IconButton title="Cancel picking" onClick={() => setPicking(false)}>
                <X />
              </IconButton>
            </div>
          )}
          {ws.showInset && mode !== 'Render' && !picking ? (
            <div className="render-inset" role="region" aria-label="Render inset">
              <Preview scene={{ ...scene, view: studioView }} small={260} {...optics.props} />
              {optics.marker}
              <IconButton title="Hide render inset" onClick={() => ws.setShowInset(false)}>
                <X />
              </IconButton>
            </div>
          ) : (
            <Triad view={view} reset={reset} />
          )}
          <div className="view-bottom floating">
            <IconButton title="Zoom out" onClick={() => zoom(1 / 1.15)}>
              <Minus />
            </IconButton>
            <button
              className="zoom-level"
              title="Reset zoom"
              onClick={() => setView(navigate(view, extentPx, 1))}
            >
              {Math.round(view.zoom * 100)}%
            </button>
            <IconButton title="Zoom in" onClick={() => zoom(1.15)}>
              <Plus />
            </IconButton>
            <i />
            <IconButton
              title="Pan view"
              disabled={view.zoom <= 1}
              aria-pressed={panMode}
              onClick={() => setPanMode(!panMode)}
            >
              <Hand />
            </IconButton>
            <IconButton title="Fit to view" onClick={() => setView(navigate(view, extentPx, 1))}>
              <Scan />
            </IconButton>
            <IconButton
              title={spin ? 'Stop rotation' : 'Auto rotate'}
              aria-pressed={spin}
              onClick={() => setSpin(!spin)}
            >
              <Rotate3D />
            </IconButton>
            <IconButton
              className="spec-shortcut"
              title="Open Pleochroma optics"
              onClick={() => ws.open('spectral')}
            >
              <Rainbow />
            </IconButton>
            <IconButton title="Save render" onClick={() => ws.exportAs('Image')}>
              <Camera />
            </IconButton>
          </div>
          <div className="diagrams-toggle">
            <IconButton
              title={ws.showDiagrams ? 'Hide diagrams' : 'Show diagrams'}
              onClick={() => ws.setShowDiagrams(!ws.showDiagrams)}
            >
              {ws.showDiagrams ? <Expand /> : <Shrink />}
            </IconButton>
          </div>
          {viewSettings && <ViewControls ws={ws} close={() => toggleViewSettings(false)} />}
          {edge && (
            <Dialog
              title="Meet on edge"
              onClose={() => setEdge(null)}
              movable
              className={
                'edge-dialog ' + (xy(lerp(...edge, 0.5), frame)[1] > 500 ? 'edge-top' : '')
              }
              footer={
                <Actions
                  label="Lock meet"
                  cancel={() => setEdge(null)}
                  disabled={alreadyLocked}
                  apply={() => pickMeet(lerp(...edge, fraction / 100))}
                />
              }
            >
              <Slider
                label="Distance along edge"
                min={0}
                max={100}
                step={0.01}
                value={fraction}
                unit="%"
                onChange={setFraction}
              />
              <div className="row fractions">
                {[0, 25, 100 / 3, 50, 200 / 3, 75, 100].map((n, i) => (
                  <button className="btn" key={n} onClick={() => setFraction(n)}>
                    {['0', '¼', '⅓', '½', '⅔', '¾', '1'][i]}
                  </button>
                ))}
              </div>
              <div className="two-fields edge-distances">
                <Field label="From A">
                  <Numeric
                    label="From A"
                    unit="mm"
                    value={(edgeLength * fraction) / 100}
                    min={0}
                    max={edgeLength}
                    step={0.001}
                    digits={4}
                    onChange={(d) => setFraction((100 * d) / edgeLength)}
                  />
                </Field>
                <Field label="From B">
                  <Numeric
                    label="From B"
                    unit="mm"
                    value={edgeLength * (1 - fraction / 100)}
                    min={0}
                    max={edgeLength}
                    step={0.001}
                    digits={4}
                    onChange={(d) => setFraction(100 * (1 - d / edgeLength))}
                  />
                </Field>
              </div>
              {alreadyLocked && <p className="warning">This point is already locked.</p>}
              {edgeAngle === null && (
                <p className="warning">This pair requires a different side or index.</p>
              )}
            </Dialog>
          )}
        </div>
        {ws.split && (
          <>
            <Divider
              vertical={sideBySide}
              value={share}
              low={low}
              high={high}
              onChange={(n) => divide(clamp(n, low, high))}
            />
            <SideRender ws={ws} background={background} />
          </>
        )}
      </div>
      {ws.showDiagrams && (
        <div className="drawings">
          {views.map(([label, v]) => (
            <button
              className="diagram-view"
              key={label}
              title={'View ' + label.toLowerCase()}
              onClick={() => {
                setView(v)
                setStyle('Solid')
                setSpin(false)
              }}
            >
              <span>{label}</span>
              <ArrowUpRight />
              <Drawing mesh={live} view={v} selected={selected} />
            </button>
          ))}
        </div>
      )}
    </main>
  )
}
