import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { ArrowLeft, Box, FileImage, FileQuestion, FolderOpen } from 'lucide-react'
import { crownView, profileView, pavilionView } from '../core/camera'
import type { View } from '../core/types'
import { readArtwork, thumbFaces, type Artwork } from '../exchange/artwork'
import type { FolderEntry } from '../exchange/catalog'
import { useOrbit } from './Stone'
import { Dialog } from './controls'

function usePicture(file: File) {
  const [state, update] = useState<{ picture?: Artwork; error?: string }>({})
  useEffect(() => {
    let active = true
    update({})
    void readArtwork(file)
      .then((picture) => {
        if (active) update({ picture })
      })
      .catch((e) => {
        if (active)
          update({ error: e instanceof Error ? e.message : 'Cannot display this picture.' })
      })
    return () => {
      active = false
    }
  }, [file])
  return state
}
function Shape({
  picture,
  view,
  mini = false,
  outlines = false,
}: {
  picture: Artwork
  view: View
  mini?: boolean
  outlines?: boolean
}) {
  const polygons = useMemo(
    () => (picture.kind === 'thb' ? thumbFaces(picture, view) : []),
    [picture, view],
  )
  if (picture.kind === 'thb')
    return (
      <svg
        className="archive-drawing"
        viewBox="0 0 100 100"
        aria-hidden={mini}
        aria-label={mini ? undefined : 'DataVue 3D thumbnail'}
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth={mini ? 0.68 : 0.27}
      >
        {polygons.map(({ d, light }, i) => (
          <path key={i} d={d} fill={mini ? 'none' : 'hsl(198 34% ' + light + '%)'} />
        ))}
      </svg>
    )
  // The small outline preview uses a single path so a large folder can be
  // browsed without mounting several thousand SVG nodes per card.
  const plain = outlines || mini
  return (
    <svg
      className="archive-drawing"
      viewBox={picture.bounds}
      aria-hidden={mini}
      aria-label={mini ? undefined : 'DataVue line drawing'}
    >
      {plain && (
        <path
          d={picture.marks.map((a) => ('path' in a ? a.path : '')).join('')}
          fill="none"
          stroke="currentColor"
          strokeWidth={mini ? 0.65 : 1.1}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
      {picture.marks.map((a, i) =>
        'path' in a ? (
          plain ? null : (
            <path
              key={i}
              d={a.path}
              fill={a.fill}
              fillRule={a.rule}
              stroke={a.stroke}
              strokeWidth={a.width || 1}
              strokeLinejoin="round"
              vectorEffect={a.width ? undefined : 'non-scaling-stroke'}
            />
          )
        ) : (
          <text
            key={i}
            x={a.x}
            y={a.y}
            fontSize={a.size}
            fontFamily="Arial, sans-serif"
            fontWeight={a.weight}
            fontStyle={a.italic ? 'italic' : 'normal'}
            textAnchor={a.anchor}
            dominantBaseline={a.baseline}
            fill={plain ? 'currentColor' : a.color}
          >
            {a.value}
          </text>
        ),
      )}
    </svg>
  )
}
export function MiniPicture({ file }: { file: File }) {
  const { picture, error } = usePicture(file)
  return picture ? (
    <Shape picture={picture} view={crownView} mini />
  ) : error ? (
    <FileQuestion />
  ) : (
    <FileImage />
  )
}

// A zoomed sheet stays a native scroll region for keyboards and touch.
// Keep its center on the same part of the diagram between magnifications.
function useSheetZoom() {
  const sheet = useRef<HTMLDivElement>(null)
  const center = useRef([0.5, 0.5])
  const origin = useRef([0, 0])
  const [level, setLevel] = useState(1)
  function zoom(next: number) {
    const el = sheet.current
    if (!el || next === level) return
    center.current = [
      (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth,
      (el.scrollTop + el.clientHeight / 2) / el.scrollHeight,
    ]
    setLevel(next)
  }
  useLayoutEffect(() => {
    const el = sheet.current
    if (!el) return
    el.scrollLeft = center.current[0] * el.scrollWidth - el.clientWidth / 2
    el.scrollTop = center.current[1] * el.scrollHeight - el.clientHeight / 2
  }, [level])
  const pan =
    level === 1
      ? {}
      : {
          tabIndex: 0,
          'aria-label': 'Zoomed drawing. Drag or scroll to pan.',
          role: 'region',
          onPointerDown(e: PointerEvent<HTMLDivElement>) {
            if (e.pointerType !== 'mouse' || e.button !== 0) return
            const el = e.currentTarget
            el.setPointerCapture(e.pointerId)
            origin.current = [el.scrollLeft + e.clientX, el.scrollTop + e.clientY]
          },
          onPointerMove(e: PointerEvent<HTMLDivElement>) {
            const el = e.currentTarget
            if (e.pointerType !== 'mouse' || !el.hasPointerCapture(e.pointerId)) return
            el.scrollLeft = origin.current[0] - e.clientX
            el.scrollTop = origin.current[1] - e.clientY
          },
        }
  return { sheet, level, zoom, pan }
}

export function ArchivePicture({
  entry,
  back,
  open,
}: {
  entry: FolderEntry
  back: () => void
  open: () => void
}) {
  const { row, file, artwork } = entry
  const { picture, error } = usePicture(artwork!)
  const [v, pose] = useState(crownView)
  const { events } = useOrbit(v, pose)
  const [outlines, setOutlines] = useState(false)
  const { sheet, level: zoom, zoom: setZoom, pan } = useSheetZoom()
  const drawing = picture?.kind === 'wmf'
  const spatial = picture?.kind === 'thb'
  const orientation = (name: string, target: View) => (
    <button aria-pressed={target === v} onClick={() => pose(target)}>
      {name}
    </button>
  )
  return (
    <Dialog
      title="Reference drawing"
      className="archive-picture"
      icon={spatial ? <Box /> : <FileImage />}
      onClose={back}
      footer={
        <>
          <button className="btn push" onClick={back}>
            <ArrowLeft />
            Back to collection
          </button>
          {file && !entry.issue && (
            <button className="btn primary" onClick={open}>
              <FolderOpen />
              Open cut
            </button>
          )}
        </>
      }
    >
      <div className="archive-grid">
        <div
          className={'archive-canvas' + (spatial ? ' spatial' : drawing ? ' line-art' : '')}
          ref={sheet}
          {...(spatial ? events : pan)}
          onDoubleClick={() => (spatial ? pose(crownView) : setZoom(1))}
        >
          {picture?.kind === 'wmf' ? (
            <div
              className={'archive-sheet' + (outlines ? ' outline' : '')}
              style={{ width: zoom * 100 + '%', height: zoom * 100 + '%' }}
            >
              <Shape picture={picture} view={v} outlines={outlines} />
            </div>
          ) : picture ? (
            <Shape picture={picture} view={v} />
          ) : error ? (
            <p role="alert" className="warning">
              {error}
            </p>
          ) : (
            'Loading drawing…'
          )}
        </div>
        <div className="stack">
          <div>
            <h3>{row?.title || artwork!.name}</h3>
            <p>
              {row?.number && row.number + ' · '}
              {entry.version && entry.version + ' · '}
              {artwork!.name}
            </p>
          </div>
          {drawing && (
            <>
              <div className="segmented">
                <button aria-pressed={!outlines} onClick={() => setOutlines(false)}>
                  Stored colors
                </button>
                <button aria-pressed={outlines} onClick={() => setOutlines(true)}>
                  Outlines
                </button>
              </div>
              <div className="segmented">
                {[1, 2, 4].map((z) => (
                  <button key={z} aria-pressed={zoom === z} onClick={() => setZoom(z)}>
                    {z === 1 ? 'Fit drawing' : z + '×'}
                  </button>
                ))}
              </div>
            </>
          )}
          {spatial && (
            <div className="segmented">
              {orientation('Top', crownView)}
              {orientation('Side', profileView)}
              {orientation('Bottom', pavilionView)}
            </div>
          )}
          {row?.author && (
            <div>
              <h3>Catalog designer</h3>
              <p>{row.author}</p>
            </div>
          )}
          {row?.reference && (
            <div>
              <h3>Source</h3>
              <p>{row.reference}</p>
            </div>
          )}
          {row?.remarks && <p>{row.remarks}</p>}
          {picture && (
            <p>
              {spatial
                ? 'Drag to rotate the stored thumbnail. Its rounded coordinates and orientation can differ from the cutting file.'
                : picture.skipped
                  ? 'Some drawing records are unsupported. Check the original.'
                  : 'The drawing uses substitute fonts. Switch to outlines to inspect the shapes beneath the fills.'}
            </p>
          )}
          {file ? (
            <p>
              {row?.imageMatch || entry.artworkInferred
                ? 'The image name suggests a possible match. Check the attribution. '
                : ''}
              Open cut uses the instructions in <b>{file.name}</b>.
            </p>
          ) : (
            <p className="warning">Drawing only. No matching cutting instructions were found.</p>
          )}
        </div>
      </div>
    </Dialog>
  )
}
