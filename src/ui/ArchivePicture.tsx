import { useEffect, useMemo, useState } from 'react'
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
function Shape({ picture, view, mini = false }: { picture: Artwork; view: View; mini?: boolean }) {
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
  return (
    <svg
      className="archive-drawing"
      viewBox={picture.bounds}
      aria-hidden={mini}
      aria-label={mini ? undefined : 'DataVue line drawing'}
    >
      <path
        d={picture.paths}
        fill="none"
        stroke="currentColor"
        strokeWidth={mini ? 0.65 : 1.35}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {picture.labels.map((a, i) => (
        <text key={i} x={a.x} y={a.y} fontSize={a.size} fill="currentColor">
          {a.value}
        </text>
      ))}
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
          className={'archive-canvas' + (spatial ? ' spatial' : '')}
          {...(spatial ? events : {})}
          onDoubleClick={() => pose(crownView)}
        >
          {picture ? (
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
                : 'This preview shows polygon outlines, lines and simple labels. Fonts, fills and colors may differ from the original.'}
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
