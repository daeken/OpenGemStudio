import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpFromLine, Download, Pause, Play, RefreshCcw } from 'lucide-react'
import { frameView, motions, type Motion } from '../core/animation'
import { crownView, pavilionView, profileView } from '../core/camera'
import { canvasToBlob, download, exportMesh, filename } from '../core/export'
import type { Scene } from '../core/render'
import type { View } from '../core/types'
import { renderFrame } from '../workers/pool'
import { Dialog, Field, IconButton, Numeric, Range, Select, Slider } from './controls'
import type { ToolProps } from './Projects'
import { Stone, useOrbit } from './Stone'

const views = ['Current angle', 'Crown', 'Pavilion', 'Profile']
const types = ['Image', 'Animation', '3D model']

async function png(
  scene: Scene,
  size: number,
  aa: boolean,
  transparent: boolean,
  signal: AbortSignal,
) {
  const data = await renderFrame(scene, size, { samples: aa ? 2 : 1, signal })
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')!
  context.putImageData(data, 0, 0)
  if (!transparent) {
    context.globalCompositeOperation = 'destination-over'
    context.fillStyle = scene.render.background
    context.fillRect(0, 0, size, size)
  }
  return canvasToBlob(canvas)
}

async function gif(
  scene: Scene,
  frames: View[],
  size: number,
  fps: number,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const encoder = new Worker(new URL('../workers/gif.worker.ts', import.meta.url), {
    type: 'module',
  })
  let failure = false
  encoder.onerror = () => {
    failure = true
  }
  try {
    for (let i = 0; i < frames.length; i++) {
      const image = await renderFrame({ ...scene, view: frames[i] }, size, { signal })
      signal.throwIfAborted()
      if (failure) throw new Error('Unable to start the animation encoder.')
      const bytes = await new Promise<Uint8Array<ArrayBuffer> | null>((resolve, reject) => {
        const abort = () => reject(new DOMException('Cancelled', 'AbortError'))
        signal.addEventListener('abort', abort, { once: true })
        encoder.onmessage = (e) => {
          signal.removeEventListener('abort', abort)
          resolve(e.data)
        }
        encoder.onerror = () => {
          signal.removeEventListener('abort', abort)
          reject(new Error('Animation encoding failed.'))
        }
        encoder.postMessage(
          {
            pixels: image.data,
            size,
            delay: 1000 / fps,
            background: scene.render.background,
            last: i === frames.length - 1,
          },
          [image.data.buffer],
        )
      })
      progress((i + 1) / frames.length)
      if (bytes) return new Blob([bytes], { type: 'image/gif' })
    }
    throw new Error('No animation frames were encoded.')
  } finally {
    encoder.terminate()
  }
}

export function ExportDialog({ ws }: ToolProps) {
  const { design: d, mesh } = ws
  const fromTilt = ws.exportMode.startsWith('Tilt')
  const [type, setType] = useState(fromTilt ? 'Animation' : ws.exportMode)
  const [format, setFormat] = useState('OBJ')
  const [size, setSize] = useState(d.render.resolution)
  const [gifSize, setGifSize] = useState(360)
  const [mode, setMode] = useState<Motion>(
    fromTilt ? (ws.exportMode.slice(0, 6) as Motion) : 'Turntable',
  )
  const [range, setRange] = useState(fromTilt ? Number(ws.exportMode.slice(7)) : 30)
  const [recording, setRecording] = useState<View[]>([])
  const [raw, setRaw] = useState<View>(ws.view)
  const [play, setPlay] = useState(false)
  const [frame, setFrame] = useState(0)
  const [count, setCount] = useState(48)
  const [fps, setFps] = useState(16)
  const [aa, setAA] = useState(false)
  const [transparent, setTransparent] = useState(false)
  const [angle, setAngle] = useState('Current angle')
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const controller = useRef<AbortController | null>(null)
  const isGif = type === 'Animation'
  const custom = isGif && mode === 'Record drag'
  const frames = useMemo(
    () =>
      Array.from({ length: count }, (_, i) =>
        frameView(ws.view, mode, range, recording, i / (custom ? count - 1 : count)),
      ),
    [count, ws.view, mode, range, recording, custom],
  )
  const { events, moving } = useOrbit(raw, (v) => {
    setRaw(v)
    setRecording((s) => (s.length < 800 ? [...s, v] : s))
  })
  const view = isGif
    ? custom && moving
      ? raw
      : frames[Math.min(frame, count - 1)]
    : [ws.view, crownView, pavilionView, profileView][views.indexOf(angle)]
  const scene = useMemo(
    () => ({ mesh, view, material: d.material, render: d.render }),
    [mesh, view, d],
  )
  const busy = progress !== null
  const close = () => {
    controller.current?.abort()
    ws.close()
  }
  useEffect(() => () => controller.current?.abort(), [])
  useEffect(() => {
    if (!play || !isGif) return
    const clock = setInterval(() => setFrame((i) => (i + 1) % count), 1000 / fps)
    return () => clearInterval(clock)
  }, [play, isGif, count, fps])
  async function save() {
    const name = filename(d.title)
    const task = new AbortController()
    controller.current = task
    setError('')
    setProgress(0)
    setPlay(false)
    try {
      if (type === '3D model') {
        const fmt = format.toLowerCase() as 'obj' | 'stl' | 'dxf'
        download(name + '.' + fmt, exportMesh(mesh, d.scale, fmt))
      } else {
        const blob = isGif
          ? await gif(scene, frames, gifSize, fps, task.signal, setProgress)
          : await png(scene, size, aa, transparent, task.signal)
        if (task.signal.aborted) return
        download(name + (isGif ? '.gif' : '.png'), blob)
      }
      ws.setMessage('Export downloaded')
      ws.close()
    } catch (e) {
      if (!task.signal.aborted)
        setError(e instanceof Error ? e.message : 'Export failed. Try a smaller size.')
      setProgress(null)
    }
  }
  const empty = custom && recording.length < 2
  return (
    <Dialog
      title="Export"
      icon={<ArrowUpFromLine />}
      className="lab-dialog export-dialog"
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            {busy ? 'Stop export' : 'Cancel'}
          </button>
          <button className="btn primary" disabled={busy || empty} onClick={save}>
            <Download />
            Download {isGif ? 'GIF' : type === 'Image' ? 'PNG' : format}
          </button>
        </>
      }
    >
      <div className="lab-grid">
        <div className="stack">
          <div
            className={
              'preview-stage export-stage ' +
              (transparent && type === 'Image' ? 'checkerboard' : '')
            }
            style={{ backgroundColor: d.render.background }}
          >
            <div
              className={'export-frame ' + (custom ? 'recording' : '')}
              {...(custom && !busy ? events : {})}
              onPointerDown={(e) => {
                if (!custom || busy) return
                setPlay(false)
                setFrame(0)
                setRecording([raw])
                events.onPointerDown(e)
              }}
            >
              <Stone
                scene={scene}
                moving={play || moving}
                mode={type === '3D model' ? 'Solid' : 'Render'}
                lines={false}
              />
            </div>
          </div>
          {isGif && (
            <div className="tilt-playback">
              <IconButton
                title={play ? 'Pause animation' : 'Play animation'}
                onClick={() => setPlay(!play)}
                disabled={empty || busy}
              >
                {play ? <Pause /> : <Play />}
              </IconButton>
              <Range
                label="Frame"
                min={0}
                max={count - 1}
                step={1}
                value={frame}
                disabled={busy || empty}
                onChange={(n) => {
                  setPlay(false)
                  setFrame(n)
                }}
              />
              <b>
                {Math.min(count, frame + 1)} / {count}
              </b>
            </div>
          )}
          {custom && (
            <p>
              {moving
                ? 'Recording…'
                : 'Drag the preview to record a new path. Release to finish, then press play to review.'}
            </p>
          )}
          {!isGif && (
            <p>
              {type === 'Image'
                ? 'The full stone is framed at the selected orientation, without viewport overlays.'
                : 'The exported geometry uses the original stone axes and millimeters. Surface color and optical properties are excluded.'}
            </p>
          )}
        </div>
        <fieldset className="stack export-controls" disabled={busy}>
          <div className="segmented">
            {types.map((t) => (
              <button
                key={t}
                aria-pressed={type === t}
                onClick={() => {
                  setPlay(false)
                  setType(t)
                  setError('')
                }}
              >
                {t}
              </button>
            ))}
          </div>
          {type === '3D model' ? (
            <>
              <Field label="Mesh format">
                <Select
                  label="Mesh format"
                  value={format}
                  onChange={setFormat}
                  options={['OBJ', 'STL', 'DXF']}
                />
              </Field>
              <div className="stats-grid">
                <div>
                  <span>Faces</span>
                  <strong>{mesh.faces.length}</strong>
                </div>
                <div>
                  <span>Vertices</span>
                  <strong>{mesh.vertices.length}</strong>
                </div>
              </div>
              <p>
                {format === 'OBJ'
                  ? 'Wavefront OBJ preserves the polygonal facets.'
                  : format === 'STL'
                    ? 'ASCII STL divides each facet into triangles with outward-facing normals.'
                    : 'ASCII DXF stores a set of triangular 3DFACE entities.'}
              </p>
            </>
          ) : isGif ? (
            <>
              <Field label="Motion">
                <Select
                  label="Motion"
                  options={motions}
                  value={mode}
                  onChange={(v) => {
                    setPlay(false)
                    setFrame(0)
                    setMode(v as Motion)
                  }}
                />
              </Field>
              {mode.startsWith('Tilt') && (
                <Slider
                  label="Tilt range"
                  value={range}
                  min={1}
                  max={75}
                  step={1}
                  integer
                  unit="°"
                  onChange={setRange}
                />
              )}
              <div className="two-fields">
                <Field label="Frames">
                  <Numeric
                    label="Frames"
                    value={count}
                    min={4}
                    max={180}
                    integer
                    step={1}
                    onChange={(v) => {
                      setCount(v)
                      setFrame(0)
                    }}
                  />
                </Field>
                <Field label="Frame rate">
                  <Numeric
                    label="Frame rate"
                    value={fps}
                    min={1}
                    max={30}
                    integer
                    unit="fps"
                    step={1}
                    onChange={setFps}
                  />
                </Field>
              </div>
              <Field label="Image width and height">
                <Numeric
                  label="GIF resolution"
                  value={gifSize}
                  min={96}
                  max={1080}
                  integer
                  step={1}
                  unit="px"
                  onChange={setGifSize}
                />
              </Field>
              <p>
                {(count / fps).toFixed(2)} s · {gifSize} × {gifSize} px. All frames are rendered in
                this browser. Larger exports can take several minutes.
              </p>
              {custom && (
                <button
                  className="btn"
                  onClick={() => {
                    setPlay(false)
                    setRecording([])
                    setRaw(ws.view)
                  }}
                >
                  <RefreshCcw />
                  Reset path
                </button>
              )}
            </>
          ) : (
            <>
              <Field label="Orientation">
                <Select
                  label="Image orientation"
                  value={angle}
                  onChange={setAngle}
                  options={views}
                />
              </Field>
              <Field label="Image width and height">
                <Numeric
                  label="PNG resolution"
                  value={size}
                  min={64}
                  max={4096}
                  integer
                  step={1}
                  unit="px"
                  onChange={setSize}
                />
              </Field>
              <div className="quick-gears">
                {[512, 1024, 2048, 4096].map((n) => (
                  <button key={n} className="btn" onClick={() => setSize(n)}>
                    {n}
                  </button>
                ))}
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={transparent}
                  onChange={() => setTransparent(!transparent)}
                />
                Transparent background
              </label>
              <label>
                <input type="checkbox" checked={aa} onChange={() => setAA(!aa)} />
                Antialiasing · 4 samples per pixel
              </label>
            </>
          )}
          {error && <p className="warning">{error}</p>}
          {busy && (
            <div className="stack export-progress" role="status">
              <span>
                {isGif
                  ? 'Rendering frame ' +
                    Math.min(count, 1 + Math.floor(count * progress)) +
                    ' of ' +
                    count
                  : 'Rendering image…'}
              </span>
              {isGif ? <progress value={progress} max={1} /> : <progress />}
            </div>
          )}
        </fieldset>
      </div>
    </Dialog>
  )
}
