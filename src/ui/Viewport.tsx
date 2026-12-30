import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  Axis3D,
  Box,
  Camera,
  Check,
  ChevronDown,
  Diamond,
  Expand,
  Grid2X2,
  Maximize,
  Minimize,
  Minus,
  Plus,
  Rotate3D,
  Scan,
  Settings2,
  Shrink,
  X,
} from 'lucide-react'
import {
  axes,
  camera,
  crownView,
  orientations,
  pavilionView,
  profileView,
  screenSize,
  studioView,
} from '../core/camera'
import { clamp, dist, lerp, type Vec } from '../core/math'
import { ROUGH } from '../core/mesh'
import type { Style, View } from '../core/types'
import { Actions, Dialog, IconButton, Menu, Slider } from './controls'
import { Drawing, Stone, useBounds, useOrbit } from './Stone'
import type { Workspace } from './workspace'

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
  const [edge, setEdge] = useState<[Vec, Vec] | null>(null)
  const [fraction, setFraction] = useState(50)
  const [viewSettings, toggleViewSettings] = useState(false)
  const [ref, { width, height }] = useBounds<HTMLDivElement>()
  const { moving, events } = useOrbit(
    view,
    (v) => {
      setView(v)
      setSpin(false)
    },
    true,
  )
  const scene = useMemo(
    () => ({ view, mesh: live, render: visible.render, material: visible.material }),
    [view, live, visible.render, visible.material],
  )
  const frame = useMemo(() => camera(live, view), [live, view])
  const [dx, dy] = screenSize(live, frame)
  const size =
    Math.max(
      10,
      Math.min(
        (width * (width > 550 ? 0.73 : 0.85)) / dx,
        (height - (height > 450 ? 156 : Math.min(height * 0.31, 130))) / dy,
      ),
    ) * view.zoom
  const mode = picking ? 'Wireframe' : style
  const selected = cut.dirty && !result.error ? result.tier.id : cut.id
  const name =
    Object.keys(orientations).find((k) => {
      const o = orientations[k]
      return o.tilt === view.tilt && o.yaw === view.yaw && (o.roll ?? 0) === (view.roll ?? 0)
    }) || '3D view'
  const zoom = (by: number) => setView((old) => ({ ...old, zoom: clamp(old.zoom * by, 0.4, 5) }))
  const reset = () => {
    setSpin(false)
    setView(studioView)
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
      zoom(Math.exp(-clamp(e.deltaY, -200, 200) * 0.0016))
    }
    el?.addEventListener('wheel', wheel, { passive: false })
    return () => el?.removeEventListener('wheel', wheel)
  }, [])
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
    <main className="center-pane">
      <div
        className={'stage ' + (ws.showGrid ? 'gridded' : '')}
        style={{ '--view-bg': visible.render.background } as React.CSSProperties}
      >
        <div
          className={'orbit ' + (moving ? 'moving ' : '') + (picking ? 'picking' : '')}
          ref={ref}
          {...events}
          onDoubleClick={reset}
          role="region"
          aria-label="Interactive gemstone"
        >
          {width > 0 && (
            <Stone
              scene={scene}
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
              onMeet={pickMeet}
              onEdge={(a, b) => {
                setEdge([a, b])
                setFraction(50)
              }}
              meets={cut.locks}
              plane={
                picking || (cut.dirty && mode !== 'Render')
                  ? { normal: result.normal, offset: result.offset }
                  : undefined
              }
              marker={
                edge
                  ? lerp(...edge, fraction / 100)
                  : !cut.locks.length && cut.dirty
                    ? result.at?.point
                    : undefined
              }
            />
          )}
        </div>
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
                  setStyle(label as Style)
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
        {picking && (
          <div className="pick-tip">
            Pick a vertex or an edge
            <IconButton title="Cancel picking" onClick={() => setPicking(false)}>
              <X />
            </IconButton>
          </div>
        )}
        <Triad view={view} reset={reset} />
        <div className="view-bottom floating">
          <IconButton title="Zoom out" onClick={() => zoom(1 / 1.15)}>
            <Minus />
          </IconButton>
          <button
            className="zoom-level"
            title="Reset zoom"
            onClick={() => setView({ ...view, zoom: 1 })}
          >
            {Math.round(view.zoom * 100)}%
          </button>
          <IconButton title="Zoom in" onClick={() => zoom(1.15)}>
            <Plus />
          </IconButton>
          <i />
          <IconButton title="Fit to view" onClick={() => setView({ ...view, zoom: 1 })}>
            <Scan />
          </IconButton>
          <IconButton
            title={spin ? 'Stop rotation' : 'Auto rotate'}
            aria-pressed={spin}
            onClick={() => setSpin(!spin)}
          >
            <Rotate3D />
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
            className="edge-dialog"
            footer={
              <Actions
                label="Lock meet"
                cancel={() => setEdge(null)}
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
          </Dialog>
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
