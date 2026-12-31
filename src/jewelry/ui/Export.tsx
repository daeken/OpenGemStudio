import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpFromLine,
  Box,
  Boxes,
  Check,
  Download,
  FileText,
  Image,
  Layers,
  Table2,
} from 'lucide-react'
import { canvasToBlob, filename, download } from '../../core/export'
import { clean } from '../../core/math'
import type { Design } from '../../core/types'
import { opticsModule } from '../../optics/module'
import { Dialog, Numeric, Select } from '../../ui/controls'
import type { Piece } from '../model'
import type { Assembly } from '../scene'
import type { Studio } from '../camera'
import { glb } from '../glb'
import { stoneList, inventoryCsv } from '../package'
import { assemble } from '../build'
import type { Inspection } from './useInspection'
import { PreviewPool } from '../pool'
import { composite } from '../backdrop'
import { buildMetal } from '../metal'
import { Field, Toggle } from './Fields'

const choices = {
  PNG: [Image, 'Studio image', 'image/png'],
  PDF: [FileText, 'Design sheet', 'application/pdf'],
  GLB: [Box, '3D scene', 'model/gltf-binary'],
  CSV: [Table2, 'Stone list', 'text/csv;charset=utf-8'],
  STL: [Layers, 'Metal mesh', 'model/stl'],
  '3MF': [Boxes, 'Metal parts', 'model/3mf'],
} as const
type Format = keyof typeof choices
interface Props {
  p: Piece
  inspection?: Inspection
  d: Design
  scene: Assembly
  view: Studio
  close: () => void
}

export function JewelryExport({ p, d, scene, view, close, inspection }: Props) {
  const metalModel = inspection?.metal
  const book = d.jewelry
  const multiple = !!book && book.pieces.length > 1
  const [all, include] = useState(false)
  const [format, choose] = useState<Format>('PNG')
  const [long, size] = useState('1600')
  const [shape, aspect] = useState('Square')
  const [transparent, alpha] = useState(false)
  const [fit, auto] = useState(true)
  const [paper, stock] = useState<'Letter' | 'A4'>('A4')
  const [cutSeats, seat] = useState(true)
  const [allowance, clearance] = useState(0)
  const [done, tell] = useState('')
  const [message, warn] = useState('')
  const [busy, working] = useState(false)
  const [percent, progress] = useState(0)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const collection = multiple && all && (format === 'CSV' || format === 'PDF')
  const metal = format === 'STL' || format === '3MF'
  const useFitting =
    view.display === 'Metal' && (format === 'PNG' || (format === 'PDF' && !collection))
  const fitting = useFitting && !inspection
  function exit() {
    controller.current?.abort()
    close()
  }
  const start = async () => {
    if (busy || fitting) return
    const job = new AbortController()
    controller.current = job
    const { signal } = job
    const path =
      (collection
        ? filename(book.name?.trim() || d.title) + '-collection'
        : filename(d.title + ' - ' + (p.name || p.kind)) + '-' + p.style.replaceAll(' ', '-')) +
      '.' +
      format.toLowerCase()
    const advance = (n: number) => {
      if (!signal.aborted) progress(Math.round(n * 100))
    }
    tell('')
    warn('')
    working(true)
    progress(0)
    try {
      let data: Blob | string | ArrayBuffer
      let summary = ''
      if (format === 'GLB') data = glb(scene, p.name || p.kind, d.author)
      else if (format === 'CSV') {
        if (collection) {
          const entries = []
          for (const [active, item] of book.pieces.entries()) {
            signal.throwIfAborted()
            try {
              entries.push({ p: item, gems: assemble(d, { ...book, active }).gems })
            } catch {
              throw Error('Check ' + (item.name || item.kind) + ' in Details before exporting.')
            }
            advance((active + 1) / book.pieces.length)
            await new Promise((resolve) => setTimeout(resolve, 0))
          }
          data = inventoryCsv(entries)
        } else data = stoneList(scene, p)
      } else if (format === 'PNG') {
        const pool = new PreviewPool()
        try {
          const width = shape === 'Portrait' ? Math.round(Number(long) * 0.8) : Number(long)
          const height = shape === 'Landscape' ? Math.round(Number(long) * 0.75) : Number(long)
          const v = fit
            ? { ...view, focus: undefined, joint: undefined, pan: undefined, zoom: 1 }
            : view
          const source = v.display === 'Metal' && metalModel ? metalModel : scene
          const image = await pool.render(source, v, width, height, signal, {
            aa: 2,
            quality: 2,
            samples: 20,
            fill: 0.84,
            progress: advance,
          })
          data = await canvasToBlob(composite(source, v, image.image, transparent, 0.84))
        } finally {
          pool.close()
        }
      } else if (format === 'PDF') {
        const { designSheet, collectionSheet } = await import('../sheet')
        const opts = { paper, progress: advance, signal, report: inspection?.report }
        data = collection
          ? await collectionSheet(d, view, opts)
          : await designSheet(d, p, scene, view, opts)
      } else {
        const module = await opticsModule('manifold')
        const result = await buildMetal(
          { title: p.name || p.kind, scene, module, cutSeats, allowance, format },
          signal,
          advance,
        )
        if (!result.bytes || !result.volume) throw Error('No metal parts were generated.')
        data = result.bytes
        const mass = result.grams ? ' · ~' + clean(result.grams, 2) + ' g' : ''
        summary =
          result.bodies +
          (result.bodies === 1 ? ' body' : ' bodies') +
          ' · ' +
          result.shells +
          (result.shells === 1 ? ' shell' : ' shells') +
          ' · ' +
          clean(result.volume, 2) +
          ' mm³' +
          mass
        warn(result.messages?.join(' ') ?? '')
      }
      signal.throwIfAborted()
      const type = choices[format][2]
      download(path, data instanceof Blob ? data : new Blob([data], { type }))
      tell(summary || path)
    } catch (e) {
      if (!signal.aborted) warn(e instanceof Error ? e.message : 'Export failed.')
    } finally {
      working(false)
    }
  }
  return (
    <Dialog
      title="Export jewelry"
      icon={<ArrowUpFromLine />}
      className="j-export"
      onClose={exit}
      footer={
        <>
          <button className="btn" onClick={exit}>
            {busy ? 'Cancel' : 'Close'}
          </button>
          <button className="btn primary" onClick={start} disabled={busy || fitting}>
            <Download />
            {busy ? 'Preparing…' : 'Download ' + format}
          </button>
        </>
      }
    >
      <fieldset
        disabled={busy}
        onChange={() => {
          tell('')
          warn('')
        }}
      >
        <div className="j-formats">
          {(Object.keys(choices) as Format[]).map((key) => {
            const [Icon, name] = choices[key]
            return (
              <button
                key={key}
                aria-pressed={key === format}
                onClick={() => {
                  choose(key)
                  tell('')
                  warn('')
                }}
              >
                <Icon />
                <strong>{key}</strong>
                <span>{name}</span>
              </button>
            )
          })}
        </div>
        {format === 'PNG' && (
          <>
            <Field label="Long edge (px)">
              <Select
                label="Long edge"
                options={['800', '1200', '1600', '2400', '3200']}
                value={long}
                onChange={size}
              />
            </Field>
            <Field label="Image shape">
              <Select
                label="Image shape"
                options={['Square', 'Portrait', 'Landscape']}
                value={shape}
                onChange={aspect}
              />
            </Field>
            <Toggle label="Fit the whole piece" value={fit} onChange={auto} />
            <Toggle label="Transparent background" value={transparent} onChange={alpha} />
            <p>
              Uses the current angle, lighting and display mode. Turn off fit to keep a close-up.
            </p>
          </>
        )}
        {multiple && (format === 'CSV' || format === 'PDF') && (
          <Toggle label="Include every piece" value={all} onChange={include} />
        )}
        {format === 'PDF' && (
          <>
            <Field label="Paper size">
              <Select
                label="Paper size"
                options={['A4', 'Letter']}
                value={paper}
                onChange={(v) => stock(v as 'A4' | 'Letter')}
              />
            </Field>
            {collection ? (
              <p>
                A presentation of all {book.pieces.length} pieces with studio images, materials,
                dimensions and carats. Uses Studio shading.
              </p>
            ) : (
              <p>
                Studio image, three measured views, scale reference, weights, stone list and notes.{' '}
                {fitting
                  ? ''
                  : inspection?.report
                    ? 'Includes the fitted metal report.'
                    : 'Inspect fitted metal in Details first to include net weight.'}
              </p>
            )}
          </>
        )}
        {format === 'CSV' && (
          <p>
            {collection ? 'All ' + book.pieces.length + ' pieces. ' : ''}One row for each cut, size,
            material and setting, including quantities and estimated carat weights.
          </p>
        )}
        {format === 'GLB' && (
          <p>
            The complete assembled piece as a glTF 2.0 scene in meters, with named parts, polished
            metals and transmissive stones. Appearance depends on the viewer.
          </p>
        )}
        {metal && (
          <>
            <p>
              {format === 'STL'
                ? 'Binary triangle mesh in millimeters.'
                : 'Named objects with millimeter units in a 3MF package.'}{' '}
              Rigid metal parts are joined. Links and findings stay separate in their displayed
              positions.
            </p>
            <Toggle label="Subtract faceted stone seats" value={cutSeats} onChange={seat} />
            {cutSeats && (
              <Field label="Extra seat radius">
                <Numeric
                  label="Extra seat radius"
                  min={0}
                  max={0.5}
                  unit="mm"
                  value={allowance}
                  onChange={clearance}
                />
              </Field>
            )}
            {cutSeats && (
              <p>
                The seat cutter scales uniformly from the girdle center. This adds twice the radius
                to its width.
              </p>
            )}
            <p className="j-caution">
              Concept model. Check every seat, joint and moving part before fabrication.
            </p>
          </>
        )}
        {fitting && <p role="status">Finishing the fitted metal before export…</p>}
        {useFitting && inspection?.error && (
          <p className="j-caution" role="alert">
            Could not fit the metal. This export will use untrimmed parts.
          </p>
        )}
        {!collection &&
          scene.checks.map((v) => (
            <p key={v} className="j-caution">
              {v}
            </p>
          ))}
      </fieldset>
      {busy && (
        <div className="j-progress" role="status">
          <progress max="100" value={percent || undefined} />
          <span>{percent}%</span>
        </div>
      )}
      {done && (
        <p role="status" className="j-result">
          <Check />
          {done}
        </p>
      )}
      {message && (
        <p role="alert" className="j-caution">
          {message}
        </p>
      )}
    </Dialog>
  )
}
