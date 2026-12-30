import { useEffect, useMemo, useState } from 'react'
import { Check, Eye, Rainbow, Link2, Maximize, Unlink, X, Box, ChevronDown } from 'lucide-react'
import { camera, navigate, orientations, screenSize, studioView } from '../core/camera'
import { clamp } from '../core/math'
import type { View } from '../core/types'
import { IconButton, Menu } from './controls'
import { pointerPosition, Stone, useBounds, useOrbit, type SpectralState } from './Stone'
import type { Workspace } from './workspace'

export function Divider({
  vertical,
  value,
  low,
  high,
  onChange,
}: {
  vertical: boolean
  value: number
  low: number
  high: number
  onChange: (pct: number) => void
}) {
  function drag(e: React.PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.parentElement!.getBoundingClientRect()
    onChange(
      Math.round(
        100 * (vertical ? (e.clientX - box.left) / box.width : (e.clientY - box.top) / box.height),
      ),
    )
  }
  return (
    <div
      className="split-handle"
      role="separator"
      tabIndex={0}
      aria-label="Resize design and render"
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-valuemin={low}
      aria-valuemax={high}
      aria-valuenow={value}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        drag(e)
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e)
      }}
      onDoubleClick={() => onChange(50)}
      onKeyDown={(e) => {
        const presets: Record<string, number> = {
          ArrowLeft: value - 2,
          ArrowDown: value + 2,
          ArrowRight: value + 2,
          ArrowUp: value - 2,
          Home: 35,
          End: 70,
          Enter: 50,
        }
        if (Object.hasOwn(presets, e.key)) {
          e.preventDefault()
          onChange(presets[e.key])
        }
      }}
    >
      <i />
    </div>
  )
}

export function useStageOptics(ws: Workspace) {
  const [state, report] = useState<SpectralState>({ stage: 'Rendering' })
  const enabled =
    ws.liveOptics && !['spectral', 'transform', 'optimizer', 'export'].includes(ws.tool ?? '')
  const text =
    state.stage === 'Ready'
      ? state.name
      : state.stage === 'Moving'
        ? 'Moving · fast view'
        : state.stage === 'Rendering'
          ? 'Tracing…'
          : 'Fast view · check settings'
  const marker = enabled && (
    <button
      className={'preview-state ' + state.stage.toLowerCase()}
      title={state.stage === 'Fallback' ? state.name : 'Open Pleochroma settings'}
      onClick={() => ws.open('spectral')}
    >
      <Rainbow />
      <span>{text}</span>
    </button>
  )
  return { marker, props: { spectral: enabled ? ws.visible : undefined, onSpectral: report } }
}

export function SideRender({ ws, background }: { ws: Workspace; background: string }) {
  const { live, visible, renderView, linkedViews } = ws
  const optics = useStageOptics(ws)
  const view = linkedViews ? ws.view : renderView
  const change = (v: View) => {
    if (linkedViews) {
      ws.setView(v)
      ws.setSpin(false)
    } else ws.setRenderView(v)
  }
  const [ref, { width, height }] = useBounds<HTMLDivElement>()
  const { yaw, tilt, roll, perspective } = view
  const lens = useMemo(
    () => ({ yaw, tilt, roll, perspective, zoom: 1 }),
    [yaw, tilt, roll, perspective],
  )
  const scene = useMemo(
    () => ({ mesh: live, view: lens, material: visible.material, render: visible.render }),
    [live, lens, visible.render, visible.material],
  )
  const [dx, dy] = useMemo(() => screenSize(live, camera(live, lens)), [live, lens])
  const base = Math.max(2, Math.min((width * 0.85) / dx, ((height - 22) * 0.92) / dy))
  const extent: [number, number] = [(base * dx) / 2, (base * dy) / 2]
  const { moving, events } = useOrbit(view, change, { pan: false, extent })
  const pan = navigate(view, extent, view.zoom).pan
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      change(
        navigate(
          view,
          extent,
          view.zoom * Math.exp(-clamp(e.deltaY, -200, 200) * 0.0016),
          pointerPosition(el, e.clientX, e.clientY),
        ),
      )
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  })
  return (
    <div
      className="stage rendered-stage"
      style={{ '--view-bg': background } as React.CSSProperties}
    >
      <div
        className={'orbit ' + (moving ? 'moving' : '')}
        {...events}
        ref={ref}
        role="region"
        aria-label="Live render"
        style={
          pan
            ? ({ '--pan-x': pan[0] + 'px', '--pan-y': pan[1] + 'px' } as React.CSSProperties)
            : undefined
        }
        onDoubleClick={() => change(studioView)}
      >
        {width > 0 && (
          <Stone
            scene={scene}
            {...optics.props}
            size={base * view.zoom}
            moving={moving || (linkedViews && ws.spin)}
            lines={false}
          />
        )}
      </div>
      {optics.marker}
      <div className="render-bar">
        <Menu
          label="Render orientation"
          className="orient"
          trigger={
            <>
              <Eye />
              <span>Render</span>
              <ChevronDown />
            </>
          }
          items={Object.entries(orientations).map(([label, v]) => ({
            label,
            action: () => change(v),
            icon:
              v.tilt === view.tilt && v.yaw === view.yaw && (v.roll ?? 0) === (view.roll ?? 0) ? (
                <Check />
              ) : (
                <Box />
              ),
          }))}
        />
        <IconButton
          title="Pleochroma preview"
          aria-pressed={ws.liveOptics}
          onClick={() => ws.setLiveOptics(!ws.liveOptics)}
        >
          <Rainbow />
        </IconButton>
        <IconButton
          title={linkedViews ? 'Unlink cameras' : 'Link cameras'}
          aria-pressed={linkedViews}
          onClick={() => {
            if (linkedViews) ws.setRenderView(ws.view)
            ws.setLinkedViews(!linkedViews)
          }}
        >
          {linkedViews ? <Link2 /> : <Unlink />}
        </IconButton>
        <IconButton title="Show render only" onClick={ws.showRenderOnly}>
          <Maximize />
        </IconButton>
        <IconButton title="Close split view" onClick={() => ws.setSplit(false)}>
          <X />
        </IconButton>
      </div>
    </div>
  )
}
