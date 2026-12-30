import { useEffect, useMemo, useState } from 'react'
import { Download, FileOutput, FileArchive, Info, Save } from 'lucide-react'
import { download, filename } from '../core/export'
import { exchangeFile } from '../exchange/write'
import { opticsModule } from '../optics/module'
import { initSync } from '../optics/bindings/psdd.js'
import { lightPng, lightName } from '../exchange/lighting'
import { storedZip } from '../exchange/zip'
import { picker } from '../exchange/files'
import { allFormats } from '../exchange/read'
import type { ToolProps } from './Projects'
import { Dialog } from './controls'
import './exchange.css'

const options = {
  psdd: [
    'Pleochroma',
    'A Pleochroma Suite Design Document with the starting block, physical size, specific gravity, frosting, notes and a fixed distance for each cut.',
  ],
  gcs: [
    'Gem Cut Studio',
    'Editable XML with facet polygons, cut instructions, guide and hidden tiers, per-facet frosting and basic render settings.',
  ],
  asc: [
    'GemCad text',
    'Human-readable angles, mast distances, indices, names, notes and refractive index.',
  ],
  gem: [
    'GemCad binary',
    'Editable facet planes, polygons, cutting sequence, refractive index and an optional preform.',
  ],
}

export function ExchangeDialog({ ws }: ToolProps) {
  const { design, exchange: kind } = ws
  const [editor, state] = useState('')
  useEffect(() => {
    if (kind !== 'psdd' || editor) return
    let active = true
    opticsModule('psdd')
      .then((module) => {
        if (active) {
          initSync({ module })
          state('ready')
        }
      })
      .catch((error) => {
        if (active) state(String(error))
      })
    return () => {
      active = false
    }
  }, [kind, editor])
  const result = useMemo(() => {
    if (kind === 'psdd' && editor !== 'ready') return { error: editor }
    try {
      return { file: exchangeFile(design, kind) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }, [design, kind, editor])
  const target = ws.reviewSave && kind === 'gcs' && ws.diskFile?.handle.name
  const name = target || filename(design.title) + '.' + kind
  const [working, busy] = useState(false)
  async function save(asNew: boolean) {
    if (working || !result.file) return
    busy(true)
    try {
      await ws.saveLocal(asNew, result.file.bytes)
    } finally {
      busy(false)
    }
  }
  const file = result.file
  const map =
    kind === 'gcs' && design.render.lighting === 'Panorama' ? design.render.panorama : undefined
  const [problem, setProblem] = useState('')
  async function bundle() {
    if (!map || !file || working) return
    busy(true)
    setProblem('')
    try {
      const bytes = new Uint8Array(await (await lightPng(map)).arrayBuffer())
      const payload = storedZip([
        { path: filename(design.title) + '.gcs', bytes: file.bytes },
        { path: 'LightingModels/' + lightName(map) + '.png', bytes },
      ])
      download(filename(design.title) + '.zip', payload)
      ws.close()
      ws.setMessage('Downloaded the design and lighting model')
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Cannot package the lighting model.')
    } finally {
      busy(false)
    }
  }
  return (
    <Dialog
      title={target ? 'Save Gem Cut Studio design' : 'Export design'}
      icon={<FileOutput />}
      onClose={ws.close}
      className="exchange-dialog"
      footer={
        <>
          <button className="btn" onClick={ws.close}>
            Cancel
          </button>
          {target ? (
            <>
              <button className="btn" onClick={ws.downloadProject}>
                <Download />
                Keep .ogs copy
              </button>
              <button
                className="btn primary"
                disabled={working || !file}
                onClick={() => void save(false)}
              >
                <Save />
                Replace file
              </button>
            </>
          ) : (
            <>
              {kind === 'gcs' && picker.showSaveFilePicker && (
                <button className="btn" disabled={!file || working} onClick={() => void save(true)}>
                  <Save />
                  Save GCS as…
                </button>
              )}
              <button
                className="btn primary"
                disabled={!file || working}
                onClick={() => {
                  if (file) {
                    download(name, new Blob([file.bytes], { type: file.mime }))
                    ws.close()
                    ws.setMessage('Downloaded ' + name)
                  }
                }}
              >
                <Download />
                Download {kind.toUpperCase()}
              </button>
            </>
          )}
        </>
      }
    >
      <div className="stack">
        {target ? (
          <>
            <p>
              This will replace the linked file on disk. Extra fields from the original XML can be
              lost. Save an .ogs copy first if you want to keep all studio settings.
            </p>
            {design.exchange?.warnings?.map((w, i) => (
              <p className="warning" key={i}>
                {w}
              </p>
            ))}
          </>
        ) : (
          <div className="exchange-options">
            {allFormats.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={f === kind}
                onClick={() => ws.setExchange(f)}
              >
                <b>.{f}</b>
                <span>{options[f][0]}</span>
              </button>
            ))}
          </div>
        )}
        <div>
          <h3>{options[kind][0]}</h3>
          <p>{options[kind][1]}</p>
        </div>
        <div className="exchange-summary">
          <strong>{name}</strong>
          <span>{file ? (file.bytes.length / 1024).toFixed(1) + ' KB' : ''}</span>
        </div>
        {kind === 'psdd' && !editor && <p role="status">Preparing Pleochroma…</p>}
        {result.error && (
          <p role="alert" className="warning">
            {result.error}
          </p>
        )}
        {file?.warnings.map((s) => (
          <p key={s} className="warning">
            {s}
          </p>
        ))}
        {map && file && (
          <button className="btn" disabled={working} onClick={() => void bundle()}>
            <FileArchive />
            Download design and light ZIP
          </button>
        )}
        {problem && (
          <p className="warning" role="alert">
            {problem}
          </p>
        )}
        {ws.message &&
          kind === 'gcs' &&
          /disk file changed|file name|save changes|permission|Project downloaded|file system/i.test(
            ws.message,
          ) && <p role="status">{ws.message}</p>}
        <p className="file-note">
          <Info />
          Keep an .ogs copy for physical scale, starting stock, lighting and Pleochroma settings.
          Check imported angles and meets before cutting.
        </p>
      </div>
    </Dialog>
  )
}
