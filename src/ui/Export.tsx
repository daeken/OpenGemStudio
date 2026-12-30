import GifWorker from '../workers/gif.worker?worker&inline'
import type { EncodedFrame, IndexedFrame } from '../workers/gif.worker'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpFromLine, Download, Pause, Play, RefreshCcw } from 'lucide-react'
import {
  frameView,
  degreeFrames,
  loopFrames,
  sweepLimit,
  motions,
  type Motion,
} from '../core/animation'
import { crownView, pavilionView, profileView } from '../core/camera'
import { canvasToBlob, download, exportMesh, filename } from '../core/export'
import type { Scene } from '../core/render'
import type { Design, View } from '../core/types'
import { spectralFrame } from '../optics/render'
import { renderFrame } from '../workers/pool'
import { Dialog, Field, IconButton, Numeric, Range, Select, Slider } from './controls'
import type { ToolProps } from './Projects'
import { Stone, useOrbit, type SpectralState } from './Stone'

const views = ['Current angle', 'Crown', 'Pavilion', 'Profile']
const types = ['Image', 'Animation', '3D model']

interface SpectralOutput {
  design: Design
  samples: number
}

async function framePixels(
  scene: Scene,
  size: number,
  signal: AbortSignal,
  progress: (n: number) => void,
  spectral?: SpectralOutput,
) {
  if (!spectral) return (await renderFrame(scene, size, { signal })).data
  const { canvas } = await spectralFrame(
    spectral.design,
    scene,
    size,
    spectral.samples,
    signal,
    progress,
  )
  return canvas.getContext('2d')!.getImageData(0, 0, size, size).data
}

async function png(
  scene: Scene,
  size: number,
  aa: boolean,
  transparent: boolean,
  signal: AbortSignal,
  progress: (n: number) => void,
  spectral?: SpectralOutput,
) {
  let canvas: HTMLCanvasElement
  if (spectral) {
    canvas = (await spectralFrame(spectral.design, scene, size, spectral.samples, signal, progress))
      .canvas
  } else {
    const data = await renderFrame(scene, size, { samples: aa ? 2 : 1, signal })
    canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    canvas.getContext('2d')!.putImageData(data, 0, 0)
  }
  const context = canvas.getContext('2d')!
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
  review: boolean,
  spectral?: SpectralOutput,
) {
  const encoder = new GifWorker()
  let failure = false
  encoder.onerror = () => {
    failure = true
  }
  const saved: IndexedFrame[] = []
  const sequence = review ? loopFrames(frames.length) : frames.map((_, i) => i)
  try {
    for (const [i, j] of sequence.entries()) {
      signal.throwIfAborted()
      const cached = saved[j]
      const pixels = cached
        ? undefined
        : await framePixels(
            { ...scene, view: frames[j] },
            size,
            signal,
            (n) => progress(i + n),
            spectral,
          )
      signal.throwIfAborted()
      if (failure) throw new Error('Unable to start the animation encoder.')
      const { frame, bytes } = await new Promise<EncodedFrame>((resolve, reject) => {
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
            pixels,
            cached,
            size,
            delay: 1000 / fps,
            background: scene.render.background,
            last: i === sequence.length - 1,
            review,
          },
          pixels ? [pixels.buffer] : [],
        )
      })
      if (frame) saved[j] = frame
      progress(i + 1)
      if (bytes) return { blob: new Blob([bytes], { type: 'image/gif' }), frames: saved }
    }
    throw new Error('No animation frames were encoded.')
  } finally {
    encoder.terminate()
  }
}

function FinishedFrame({ frame, size }: { frame: IndexedFrame; size: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const c = ref.current!.getContext('2d')!
    const pixels = c.createImageData(size, size)
    const { palette, indices } = frame
    for (let j = 0; j < indices.length; j++) {
      const rgb = palette[indices[j]]
      const i = j * 4
      pixels.data[i] = rgb[0]
      pixels.data[i + 1] = rgb[1]
      pixels.data[i + 2] = rgb[2]
      pixels.data[i + 3] = 255
    }
    c.putImageData(pixels, 0, 0)
  }, [frame, size])
  return (
    <canvas
      ref={ref}
      width={size}
      height={size}
      className="finished-frame"
      aria-label="Encoded GIF frame"
    />
  )
}

export function ExportDialog({ ws }: ToolProps) {
  const { design: d, mesh } = ws
  const fromTilt = ws.exportMode.startsWith('Tilt')
  const [type, setType] = useState(fromTilt ? 'Animation' : ws.exportMode)
  const [format, setFormat] = useState('OBJ')
  const [spectral, setSpectral] = useState(ws.liveOptics && !fromTilt)
  const [preview, report] = useState<SpectralState>({ stage: 'Rendering' })
  const [studioSize, setStudioSize] = useState(d.render.resolution)
  const [opticalSize, setOpticalSize] = useState(384)
  const [opticalGif, setOpticalGif] = useState(192)
  const [stillSamples, setStillSamples] = useState(16)
  const [animationSamples, setAnimationSamples] = useState(6)
  const [size, setSize] = spectral
    ? ([opticalSize, setOpticalSize] as const)
    : ([studioSize, setStudioSize] as const)
  const [stepTilt, setStepTilt] = useState(fromTilt)
  const [result, setResult] = useState<Awaited<ReturnType<typeof gif>> | null>(null)
  const [fastGif, setFastGif] = useState(fromTilt ? d.render.resolution : 360)
  const [gifSize, setGifSize] = spectral
    ? ([opticalGif, setOpticalGif] as const)
    : ([fastGif, setFastGif] as const)
  const [mode, setMode] = useState<Motion>(
    fromTilt ? (ws.exportMode.slice(0, 6) as Motion) : 'Turntable',
  )
  const [range, setRange] = useState(fromTilt ? Number(ws.exportMode.slice(7)) : 30)
  const [recording, setRecording] = useState<View[]>([])
  const [raw, setRaw] = useState<View>(ws.cameraView)
  const [play, setPlay] = useState(false)
  const [frame, setFrame] = useState(0)
  const [frameCount, setCount] = useState(48)
  const [fps, setFps] = useState(16)
  const [aa, setAA] = useState(false)
  const [transparent, setTransparent] = useState(false)
  const [angle, setAngle] = useState('Current angle')
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const controller = useRef<AbortController | null>(null)
  const isGif = type === 'Animation'
  const samples = isGif ? animationSamples : stillSamples
  const optics = spectral && type !== '3D model' ? { design: d, samples } : undefined
  const custom = isGif && mode === 'Record drag'
  const stepped = isGif && stepTilt && mode.startsWith('Tilt')
  const count = stepped ? range * 2 + 1 : frameCount
  const total = stepped ? 2 * (count - 1) : count
  const limit = stepped ? sweepLimit(range) : 1080
  const resolution = Math.min(gifSize, limit)
  const direction = useRef(1)
  const frames = useMemo(
    () =>
      stepped
        ? degreeFrames(range, mode === 'Tilt X' ? 'X' : 'Y')
        : Array.from({ length: count }, (_, i) =>
            frameView(ws.cameraView, mode, range, recording, i / (custom ? count - 1 : count)),
          ),
    [count, ws.cameraView, mode, range, recording, custom, stepped],
  )
  const { events, moving } = useOrbit(raw, (v) => {
    setRaw(v)
    setRecording((s) => (s.length < 800 ? [...s, v] : s))
  })
  const view = isGif
    ? custom && moving
      ? raw
      : frames[Math.min(frame, count - 1)]
    : [ws.cameraView, crownView, pavilionView, profileView][views.indexOf(angle)]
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
    const clock = setInterval(
      () =>
        setFrame((i) => {
          if (!stepped) return (i + 1) % count
          if (i <= 0) direction.current = 1
          if (i >= count - 1) direction.current = -1
          return i + direction.current
        }),
      1000 / fps,
    )
    return () => clearInterval(clock)
  }, [play, isGif, count, fps, stepped])
  async function save() {
    const name = filename(d.title)
    if (result) {
      download(name + '.gif', result.blob)
      ws.setMessage('Animation downloaded')
      return
    }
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
        if (isGif) {
          const output = await gif(
            scene,
            frames,
            resolution,
            fps,
            task.signal,
            setProgress,
            stepped,
            optics,
          )
          if (task.signal.aborted) return
          if (stepped) {
            setProgress(null)
            setFrame(0)
            setResult(output)
            setPlay(true)
            return
          }
          download(name + '.gif', output.blob)
        } else {
          const blob = await png(scene, size, aa, transparent, task.signal, setProgress, optics)
          if (task.signal.aborted) return
          download(name + '.png', blob)
        }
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
            {busy ? 'Stop export' : result ? 'Done' : 'Cancel'}
          </button>
          {result && (
            <button
              className="btn"
              onClick={() => {
                setPlay(false)
                setResult(null)
              }}
            >
              Edit settings
            </button>
          )}
          <button className="btn primary" disabled={busy || empty} onClick={save}>
            <Download />
            {stepped && !result
              ? 'Render sweep'
              : 'Download ' + (isGif ? 'GIF' : type === 'Image' ? 'PNG' : format)}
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
              {result ? (
                <FinishedFrame frame={result.frames[frame]} size={resolution} />
              ) : (
                <Stone
                  scene={scene}
                  spectral={busy ? undefined : optics?.design}
                  onSpectral={report}
                  moving={play || moving}
                  mode={type === '3D model' ? 'Solid' : 'Render'}
                  lines={false}
                />
              )}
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
                {stepped
                  ? Math.min(frame, count - 1) - range + '°'
                  : Math.min(count, frame + 1) + ' / ' + count}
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
          {optics && !result && !busy && (
            <p className="optics-message">
              {play || moving
                ? 'Playback uses the fast preview. Pause to see a spectral frame.'
                : preview.stage === 'Ready'
                  ? 'Pleochroma · ' + preview.name
                  : preview.stage === 'Fallback'
                    ? preview.name
                    : 'Fast preview while Pleochroma renders…'}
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
        {result ? (
          <div className="stack export-controls">
            <h3>Finished tilt sweep</h3>
            <div className="stats-grid">
              <div>
                <span>View</span>
                <strong>{mode}</strong>
              </div>
              <div>
                <span>Size</span>
                <strong>{resolution} px</strong>
              </div>
              <div>
                <span>Loop</span>
                <strong>{(total / fps).toFixed(2)} s</strong>
              </div>
              <div>
                <span>File</span>
                <strong>{(result.blob.size / 1e6).toFixed(2)} MB</strong>
              </div>
            </div>
            <Field label="Frame">
              <Numeric
                label="Jump to frame"
                min={1}
                max={count}
                value={frame + 1}
                integer
                step={1}
                onChange={(n) => {
                  setPlay(false)
                  setFrame(n - 1)
                }}
                unit={'/ ' + count}
              />
            </Field>
            <p>
              Drag the slider or enter a frame number to inspect the exact GIF colors. Playback
              covers −{range}° to +{range}° and returns along the same path.
            </p>
            <button
              className="btn"
              onClick={async () => {
                const el = document.querySelector<HTMLCanvasElement>('.finished-frame')
                if (el) {
                  setPlay(false)
                  download(
                    filename(d.title) + ' ' + mode + ' ' + (frame - range) + 'deg.png',
                    await canvasToBlob(el),
                  )
                }
              }}
            >
              <Download />
              Save frame PNG
            </button>
          </div>
        ) : (
          <fieldset className="stack export-controls" disabled={busy}>
            <div className="segmented">
              {types.map((t) => (
                <button
                  key={t}
                  aria-pressed={type === t}
                  onClick={() => {
                    setPlay(false)
                    setFrame(0)
                    setType(t)
                    setError('')
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
            {type !== '3D model' && (
              <div className="row export-engine">
                <Field label="Renderer">
                  <Select
                    label="Renderer"
                    options={['Studio', 'Pleochroma']}
                    value={spectral ? 'Pleochroma' : 'Studio'}
                    onChange={(v) => {
                      setSpectral(v === 'Pleochroma')
                      setError('')
                    }}
                  />
                </Field>
                {optics && (
                  <Field label="Samples / pixel">
                    <Numeric
                      label="Samples per pixel"
                      value={samples}
                      min={1}
                      max={512}
                      integer
                      step={1}
                      onChange={isGif ? setAnimationSamples : setStillSamples}
                    />
                  </Field>
                )}
              </div>
            )}
            {optics && (
              <p>
                Uses this design’s Pleochroma settings. More samples reduce noise. Large renders can
                take minutes per frame.
              </p>
            )}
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
                    onChange={(n) => {
                      setRange(n)
                      setFrame(0)
                      setPlay(false)
                    }}
                  />
                )}
                {mode.startsWith('Tilt') && (
                  <label>
                    <input
                      type="checkbox"
                      checked={stepTilt}
                      onChange={(e) => {
                        setStepTilt(e.target.checked)
                        setPlay(false)
                        setFrame(0)
                      }}
                    />
                    One frame per degree · review before saving
                  </label>
                )}
                <div className="two-fields">
                  {stepped ? (
                    <Field label="Angles">
                      <span className="sweep-total">{count} views</span>
                    </Field>
                  ) : (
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
                  )}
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
                    value={resolution}
                    min={96}
                    max={limit}
                    integer
                    step={1}
                    unit="px"
                    onChange={setGifSize}
                  />
                </Field>
                <p>
                  {(total / fps).toFixed(2)} s · {resolution} × {resolution} px.{' '}
                  {stepped &&
                    'A ' +
                      total +
                      '-frame loop. Preview caching allows up to ' +
                      limit +
                      ' px at this range. '}
                  All frames are rendered in this browser. Larger exports can take several minutes.
                </p>
                {custom && (
                  <button
                    className="btn"
                    onClick={() => {
                      setPlay(false)
                      setRecording([])
                      setRaw(ws.cameraView)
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
                    max={spectral ? 1536 : 4096}
                    integer
                    step={1}
                    unit="px"
                    onChange={setSize}
                  />
                </Field>
                <div className="quick-gears">
                  {(spectral ? [256, 512, 1024, 1536] : [512, 1024, 2048, 4096]).map((n) => (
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
                {!spectral && (
                  <label>
                    <input type="checkbox" checked={aa} onChange={() => setAA(!aa)} />
                    Antialiasing · 4 samples per pixel
                  </label>
                )}
              </>
            )}
            {error && <p className="warning">{error}</p>}
            {busy && (
              <div className="stack export-progress" role="status">
                <span>
                  {isGif
                    ? progress >= count
                      ? 'Encoding return path…'
                      : 'Rendering frame ' +
                        Math.min(count, 1 + Math.floor(progress)) +
                        ' of ' +
                        count
                    : optics
                      ? 'Rendering image · ' + Math.floor(progress * 100) + '%'
                      : 'Rendering image…'}
                </span>
                {isGif || optics ? (
                  <progress value={progress} max={isGif ? total : 1} />
                ) : (
                  <progress />
                )}
              </div>
            )}
          </fieldset>
        )}
      </div>
    </Dialog>
  )
}
