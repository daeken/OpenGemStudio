import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Axis3D,
  Columns2,
  Download,
  ImageDown,
  Pin,
  PinOff,
  Rainbow,
  RotateCcw,
  Square,
  Sun,
  Waypoints,
} from 'lucide-react'
import { crownView, pavilionView, profileView } from '../core/camera'
import { canvasToBlob, download, filename } from '../core/export'
import { type Vec } from '../core/math'
import type { Spectrum, View } from '../core/types'
import { opticalCatalog, spectralRender } from '../optics/render'
import {
  sceneFor,
  defaultSpectrum,
  type Catalog,
  type Metrics,
  type SpectralMaterial,
} from '../optics/scene'
import { Dialog, Field, IconButton, Numeric, Range, Select, Slider } from './controls'
import type { ToolProps } from './Projects'
import { Drawing, useOrbit } from './Stone'
import { measures, OpticalReadings } from './OpticalReadings'

const preview = { side: 160, samples: 8 }
const defaults = { side: 384, samples: 32 }
type Quality = typeof preview
type Snapshot = { image: string; optics: Spectrum; view: View; metrics: Metrics; quality: Quality }
const coordinates = (m?: SpectralMaterial): Vec => m?.orientation ?? [0, 0, 0]

export function SpectralDialog({ ws }: ToolProps) {
  const { design: d, mesh } = ws
  const [catalog, setCatalog] = useState<Catalog>()
  const [error, fail] = useState('')
  const [metrics, setMetrics] = useState<Metrics>()
  const [s, set] = useState<Spectrum>()
  const [view, orbit] = useState<View>(ws.liveOptics ? ws.cameraView : crownView)
  const [liveMode, liveChange] = useState(ws.liveOptics)
  const [tab, selectTab] = useState('Crystal')
  const [pin, setPin] = useState<Snapshot>()
  const [wipe, setWipe] = useState(50)
  const [quality, configure] = useState<Quality>(defaults)
  const [current, request] = useState<Quality | null>(preview)
  const [progress, update] = useState(0)
  const [status, label] = useState('Loading Pleochroma…')
  const canvas = useRef<HTMLCanvasElement>(null)
  const [ready, done] = useState(false)
  const [busy, working] = useState(true)
  const name = filename(d.title) + '-Pleochroma'
  const studio = 'Project · ' + d.material.name
  const mat = catalog?.materials.find((m) => m.name === s?.preset)
  const axis = s?.orientation || coordinates(mat)
  const sizeMm = (mesh.size[0] * d.scale).toFixed(2)
  function change(p: Partial<Spectrum>) {
    set((old) => old && { ...old, ...p })
    request(preview)
  }
  function pose(v: View) {
    orbit(v)
    request(preview)
  }
  const { moving, events } = useOrbit(view, pose)
  const scene = useMemo(() => (s ? sceneFor(d, mesh, view, s) : null), [d, mesh, view, s])
  useEffect(() => {
    let cancel = false
    opticalCatalog()
      .then((c) => {
        if (cancel) return
        setCatalog(c)
        set(d.spectrum ?? defaultSpectrum(d, c))
      })
      .catch((e) => {
        if (!cancel) {
          working(false)
          label('Unavailable')
          fail(String(e))
        }
      })
    return () => {
      cancel = true
    }
  }, [d])
  useEffect(() => {
    if (!scene || !canvas.current) return
    const target = canvas.current
    if (!current) {
      working(false)
      label('Stopped')
      done(false)
      return
    }
    const { side, samples } = current
    const desc = side + ' px · ' + samples + ' spp'
    const controller = new AbortController()
    const { signal } = controller
    working(true)
    done(false)
    fail('')
    update(0)
    setMetrics(undefined)
    label(moving ? 'Rotating…' : current === preview ? 'Previewing…' : 'Rendering…')
    if (moving) return
    const timer = window.setTimeout(
      () => {
        void spectralRender({
          scene,
          canvas: target,
          side,
          samples,
          signal,
          metrics: setMetrics,
          progress: update,
        })
          .then(() => {
            if (signal.aborted) return
            label((current === preview ? 'Preview · ' : '') + desc)
            done(true)
            working(false)
          })
          .catch((e) => {
            if (signal.aborted) return
            working(false)
            label('Unavailable')
            fail(e instanceof Error ? e.message : String(e))
          })
      },
      current === preview ? 120 : 0,
    )
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [scene, moving, current])
  async function saveComparison() {
    const src = canvas.current
    if (!src || !pin || !ready) return
    // Capture the live frame before waiting for the pin to decode.
    const out = document.createElement('canvas')
    out.width = out.height = Math.max(src.width, pin.quality.side)
    const ctx = out.getContext('2d')!
    const w = out.width,
      x = Math.round((wipe * w) / 100)
    ctx.drawImage(src, 0, 0, w, w)
    const ref = new Image()
    ref.src = pin.image
    await ref.decode()
    ctx.beginPath()
    ctx.rect(0, 0, x, w)
    ctx.clip()
    ctx.clearRect(0, 0, w, w)
    ctx.drawImage(ref, 0, 0, w, w)
    download(name + '-comparison.png', await canvasToBlob(out))
  }
  function saveCSV() {
    if (!metrics || !s || !current) return
    const rows: (string | number)[][] = [
      [
        'view',
        'model',
        'light',
        'width_mm',
        'yaw_deg',
        'tilt_deg',
        'roll_deg',
        'axis_tilt_deg',
        'axis_azimuth_deg',
        'axis_roll_deg',
        'strength',
        'exposure_ev',
        'light_yaw_deg',
        'light_pitch_deg',
        'brilliance_pct',
        'window_pct',
        'extinction_pct',
        'fire_index',
        'scintillation_pct',
        'doubling_arcmin',
        'red_pct',
        'green_pct',
        'blue_pct',
        'leak_pct',
        'lost_pct',
        'contrast',
        'image_px',
        'samples_per_pixel',
        'projection',
      ],
    ]
    function row(which: string, opt: Spectrum, v: View, m: Metrics, q: Quality) {
      const angles =
        opt.orientation || coordinates(catalog?.materials.find((o) => o.name === opt.preset))
      rows.push([
        which,
        opt.preset || 'Project',
        opt.lighting,
        sizeMm,
        v.yaw,
        v.tilt,
        v.roll || 0,
        ...angles,
        opt.strength,
        opt.exposure,
        opt.lightYaw,
        opt.lightPitch,
        ...measures.map(([k]) => m[k]),
        ...(m.aset ?? Array(6).fill('')),
        q.side,
        q.samples,
        v.perspective ? 'Perspective' : 'Orthographic',
      ])
    }
    if (pin) row('Pinned', pin.optics, pin.view, pin.metrics, pin.quality)
    row('Live', s, view, metrics, current)
    download(
      name + '.csv',
      rows
        .map((r) =>
          r.map((v) => (typeof v === 'string' ? '"' + v.replaceAll('"', '""') + '"' : v)).join(','),
        )
        .join('\r\n') + '\r\n',
      'text/csv;charset=utf-8',
    )
  }
  function pinImage() {
    if (pin) {
      setPin(undefined)
      return
    }
    if (!s || !metrics || !canvas.current || !ready || !current) return
    setPin({ metrics, image: canvas.current.toDataURL(), optics: s, view, quality: current })
    setWipe(50)
  }
  function updateAxis(i: number, n: number) {
    const a: Vec = [...axis]
    a[i] = n
    change({ orientation: a })
  }
  function reset() {
    if (!catalog) return
    set(defaultSpectrum(d, catalog))
    pose(crownView)
  }
  const snapshot = pin && (pin.optics.preset || studio) + ' · ' + pin.optics.lighting
  const anisotropic = !!mat && mat.kind !== 'Isotropic'
  const roll = mat?.kind === 'Biaxial'
  const button = (text: string, v: View) => (
    <button aria-pressed={view === v} onClick={() => pose(v)}>
      {text}
    </button>
  )
  return (
    <Dialog
      title="Pleochroma optics"
      className="spectral"
      icon={<Rainbow />}
      onClose={ws.close}
      footer={
        <>
          <button className="btn push" onClick={reset} disabled={!catalog}>
            <RotateCcw />
            Reset
          </button>
          <label
            className="live-option"
            title="Use the saved spectral settings in the studio, split view and render inset"
          >
            <input
              aria-label="Preview in workspace"
              type="checkbox"
              checked={liveMode}
              onChange={() => liveChange(!liveMode)}
            />{' '}
            <span>Preview in workspace</span>
          </label>
          <button className="btn" onClick={ws.close}>
            Close
          </button>
          <button
            className="btn primary"
            disabled={!s || !!error}
            onClick={() => {
              if (
                s &&
                (JSON.stringify(d.spectrum) === JSON.stringify(s) ||
                  ws.change(
                    { ...d, spectrum: s },
                    ws.cut.id,
                    'Spectral settings saved to this design.',
                  ))
              ) {
                if (ws.liveOptics !== liveMode) ws.setLiveOptics(liveMode)
                ws.close()
              }
            }}
          >
            Save settings
          </button>
        </>
      }
    >
      <div className="spec-main">
        <div className="spec-screen">
          <div className="spec-views segmented">
            {button('Crown', crownView)}
            {button('Profile', profileView)}
            {button('Pavilion', pavilionView)}
            {button('Viewport', ws.cameraView)}
          </div>
          <div
            className="spec-stage"
            title="Drag to rotate. Hold Shift to roll. Double-click for the crown."
            {...events}
            onDoubleClick={() => pose(crownView)}
          >
            <div className="spec-surface">
              <canvas
                ref={canvas}
                aria-label="Pleochroma spectral render"
                width="160"
                height="160"
                style={{
                  visibility: moving ? 'hidden' : 'visible',
                  clipPath: pin ? 'inset(0 0 0 ' + wipe + '%)' : undefined,
                }}
              />
              {(moving || (!ready && !progress)) && (
                <div
                  className="spec-geometry"
                  style={{ clipPath: pin ? 'inset(0 0 0 ' + wipe + '%)' : undefined }}
                >
                  <Drawing mesh={mesh} view={view} />
                </div>
              )}
              {pin && (
                <>
                  <img
                    alt={'Reference · ' + snapshot}
                    src={pin.image}
                    draggable={false}
                    style={{ clipPath: 'inset(0 ' + (100 - wipe) + '% 0 0)' }}
                  />
                  <i style={{ left: wipe + '%' }} />
                </>
              )}
            </div>
          </div>
          {pin && (
            <div className="spec-wipe">
              <button
                title={'Restore ' + snapshot}
                onClick={() => {
                  set(pin.optics)
                  pose(pin.view)
                }}
              >
                {pin.optics.preset || 'Project'}
              </button>
              <Range label="Compare reference" step={1} value={wipe} onChange={setWipe} />
              <span>Live</span>
            </div>
          )}
          <div className="spec-status">
            <IconButton
              title={pin ? 'Remove reference' : 'Pin image to compare'}
              aria-pressed={!!pin}
              disabled={!ready && !pin}
              onClick={pinImage}
            >
              {pin ? <PinOff /> : <Pin />}
            </IconButton>
            <span role="status">
              {status}
              {busy && progress > 0 ? ' ' + Math.floor(100 * progress) + '%' : ''}
            </span>
            {pin && (
              <IconButton
                title="Download comparison PNG"
                disabled={!ready}
                onClick={() => void saveComparison().catch((e) => fail(String(e)))}
              >
                <Columns2 />
              </IconButton>
            )}
            <IconButton
              title="Download spectral PNG"
              disabled={!ready}
              onClick={() =>
                void canvasToBlob(canvas.current!)
                  .then((b) => download(name + '.png', b))
                  .catch((e) => fail(String(e)))
              }
            >
              <ImageDown />
            </IconButton>
          </div>
          {busy && (
            <div
              className="spec-progress"
              role="progressbar"
              aria-label="Spectral tracing progress"
              aria-valuenow={Math.floor(100 * progress)}
            >
              <i style={{ width: progress * 100 + '%' }} />
            </div>
          )}
        </div>
        {error && (
          <p className="warning" role="alert">
            {error}
          </p>
        )}
        <OpticalReadings
          metrics={metrics}
          baseline={pin?.metrics}
          save={metrics ? saveCSV : undefined}
        />
      </div>
      {s && catalog && (
        <div className="spec-settings">
          <div className="spec-row row">
            <h3>Material</h3>
            <span>{sizeMm} mm wide</span>
          </div>
          <Select
            label="Spectral material"
            options={[studio, ...catalog.materials.map((m) => m.name).sort()]}
            value={s.preset || studio}
            onChange={(v) =>
              change({ preset: v === studio ? '' : v, orientation: null, strength: 1 })
            }
          />
          <div className="spec-index">
            <span>{mat?.kind || 'Isotropic'}</span> nᴅ {(mat?.ri ?? d.material.ri).toFixed(4)} · Δn{' '}
            {Math.abs(mat?.delta || 0).toFixed(4)}
          </div>
          <div className="segmented spec-tabs">
            <button aria-pressed={tab === 'Crystal'} onClick={() => selectTab('Crystal')}>
              <Axis3D />
              Crystal
            </button>
            <button aria-pressed={tab === 'Lighting'} onClick={() => selectTab('Lighting')}>
              <Sun />
              Lighting
            </button>
          </div>
          <div className="spec-pane">
            {tab === 'Crystal' ? (
              <>
                <Slider
                  label="Absorption"
                  min={0}
                  max={10}
                  step={0.05}
                  value={s.strength}
                  unit="×"
                  onChange={(strength) => change({ strength })}
                />
                {anisotropic ? (
                  <div className="spec-axis">
                    <div className="row">
                      <Waypoints />
                      {roll ? 'Principal axes' : 'Crystal axis'}
                      <button
                        onClick={() => change({ orientation: null })}
                        disabled={!s.orientation}
                      >
                        Preset
                      </button>
                    </div>
                    <div className="segmented">
                      <button
                        aria-pressed={axis[0] === 0}
                        onClick={() => change({ orientation: [0, 0, 0] })}
                      >
                        Normal to table
                      </button>
                      <button
                        aria-pressed={axis[0] === 90}
                        onClick={() => change({ orientation: [90, 90, 0] })}
                      >
                        In table plane
                      </button>
                    </div>
                    {(roll ? ['Axis tilt', 'Azimuth', 'Axis roll'] : ['Axis tilt', 'Azimuth']).map(
                      (key, i) => (
                        <Slider
                          key={key}
                          label={key}
                          value={axis[i]}
                          integer
                          min={0}
                          max={i ? 360 : 180}
                          step={1}
                          unit="°"
                          onChange={(v) => updateAxis(i, v)}
                        />
                      ),
                    )}
                  </div>
                ) : (
                  <p>
                    {mat
                      ? 'Isotropic materials have no preferred axis. Try Tourmaline or Tanzanite to explore orientation.'
                      : 'This approximation uses the current RI, dispersion and RGB tint. It omits clarity scattering. Choose a named preset for spectral data.'}
                  </p>
                )}
              </>
            ) : (
              <>
                <Field label="Environment">
                  <Select
                    label="Spectral lighting"
                    value={s.lighting}
                    options={catalog.lights}
                    onChange={(lighting) => change({ lighting })}
                  />
                </Field>
                <Slider
                  label="Exposure"
                  min={-5}
                  max={5}
                  step={0.1}
                  digits={1}
                  value={s.exposure}
                  unit="EV"
                  onChange={(exposure) => change({ exposure })}
                />
                <Slider
                  label="Light yaw"
                  min={0}
                  max={360}
                  step={1}
                  integer
                  value={s.lightYaw}
                  unit="°"
                  onChange={(lightYaw) => change({ lightYaw })}
                />
                <Slider
                  label="Light pitch"
                  min={-90}
                  max={90}
                  step={1}
                  integer
                  value={s.lightPitch}
                  unit="°"
                  onChange={(lightPitch) => change({ lightPitch })}
                />
              </>
            )}
          </div>
          <div className="spec-render">
            <div className="row">
              <Field label="Output width">
                <Select
                  label="Spectral output size"
                  value={quality.side + ' px'}
                  options={[160, 256, 384, 512, 768, 1024, 1536].map((n) => n + ' px')}
                  onChange={(v) => configure({ ...quality, side: parseInt(v) })}
                />
              </Field>
              <Field label="Samples / pixel">
                <Numeric
                  label="Spectral samples"
                  min={1}
                  max={512}
                  value={quality.samples}
                  integer
                  onChange={(samples) => configure({ ...quality, samples })}
                />
              </Field>
            </div>
            <div className="row">
              <button
                className="btn"
                onClick={() => request({ ...quality })}
                disabled={busy && current !== preview}
              >
                <Rainbow />
                Render
              </button>
              {busy ? (
                <button className="btn" onClick={() => request(null)}>
                  <Square />
                  Stop
                </button>
              ) : (
                <button
                  className="btn"
                  disabled={!ready}
                  onClick={() =>
                    void canvasToBlob(canvas.current!)
                      .then((b) => download(name + '.png', b))
                      .catch((e) => fail(String(e)))
                  }
                >
                  <Download />
                  PNG
                </button>
              )}
            </div>
          </div>
          <p className="spec-hint">
            Pin a result to compare. Saving leaves the cutting RI unchanged.
          </p>
        </div>
      )}
    </Dialog>
  )
}
