import { useState } from 'react'
import { ClipboardList, Download, Printer } from 'lucide-react'
import { headings, sheetNotes } from '../core/details'
import { sheetProfile } from '../core/annotations'
import { crownView, pavilionView } from '../core/camera'
import { download, filename } from '../core/export'
import {
  windingNote,
  additional,
  cuttingList,
  indexList,
  stockTiers,
  type SheetStyle,
  type PaperSize,
} from '../core/sheet'
import { carats, ROUGH, widthRatios } from '../core/mesh'
import { criticalAngle } from '../core/optics'
import { Dialog, Select } from './controls'
import type { ToolProps } from './Projects'
import { TierNote } from './TierNote'
import { Drawing } from './Stone'

function Sheet({
  ws,
  style,
  block,
  editable = false,
}: ToolProps & { style: SheetStyle; block: boolean; editable?: boolean }) {
  const { design: d, mesh } = ws
  const [diagram, setDiagram] = useState('Crown')
  const { visible, tiers, labels, hidden, removed } = cuttingList(d, mesh, block)
  const compact = style === 'Compact',
    classic = style === 'Classic'
  const girdles = new Map(tiers.filter((t) => t.angle === 90).map((t) => [t.id, labels.get(t.id)!]))
  const [w, l, h] = mesh.size.map((n) => (n * d.scale).toFixed(2))
  const directions = [
    ['Crown', crownView],
    ['Profile', sheetProfile(mesh.faces)],
    ['Pavilion', pavilionView],
  ] as const
  const ratios = widthRatios(mesh)
  const notes = sheetNotes(d)
  return (
    <article
      className={
        'sheet ' +
        (classic ? 'classic' : compact ? 'compact' : '') +
        (tiers.length > 9 && tiers.length <= 13 ? ' medium' : '')
      }
    >
      <header className="sheet-title">
        <div>
          <h1>{d.title}</h1>
          {d.author && <p>{d.author}</p>}
          {headings(d).map((s, i) => (
            <p key={i}>{s}</p>
          ))}
        </div>
        <div className="sheet-logo">
          <img src="./gem.svg" width="23" height="23" alt="" />
          OpenGemStudio
        </div>
      </header>
      <div className="sheet-data">
        <p>
          <strong>{d.material.name}</strong> · RI {d.material.ri.toFixed(4)} · SG{' '}
          {d.material.sg.toFixed(3)} · Critical angle {criticalAngle(d.material.ri).toFixed(2)}°
        </p>
        <p>
          <strong>
            {d.gear} index{ws.prefs.gcs ? ' · GCS' : ''}
          </strong>{' '}
          · {mesh.faces.length} faces · {tiers.length} tiers
        </p>
        <p>
          {l} × {w} × {h} mm · Est. {carats(mesh, d).toFixed(3)} ct
        </p>
        <p>Block {d.rough.map((n) => (n * d.scale).toFixed(2)).join(' × ')} mm (W × L × H)</p>
      </div>
      <div className="sheet-views" role="group" aria-label="Cutting diagram">
        {directions.map(([title]) => (
          <button key={title} aria-pressed={diagram === title} onClick={() => setDiagram(title)}>
            {title}
          </button>
        ))}
      </div>
      <section className="sheet-diagrams">
        {directions.map(([title, view]) => (
          <figure key={title} className={diagram === title ? 'current' : ''}>
            <Drawing
              mesh={mesh}
              view={view}
              labels={title === 'Profile' ? girdles : labels}
              ring={title === 'Profile' ? 0 : d.gear}
              reversed={ws.prefs.gcs && title === 'Pavilion'}
              print
            />
            <figcaption>
              {title}
              {title === 'Profile' && view.yaw === 180 ? ' · rear' : ''}
            </figcaption>
          </figure>
        ))}
      </section>
      <div className="sheet-ratios">
        {Object.entries(ratios).map(([name, x]) => (
          <div key={name}>
            <span>{name}</span>
            {x.toFixed(3)}
          </div>
        ))}
      </div>
      {(visible.has(ROUGH) || hidden.length > 0 || removed.length > 0) && (
        <div className="sheet-alert">
          {visible.has(ROUGH) && (
            <p>Original block faces remain. Reproduce the block dimensions before starting.</p>
          )}
          {hidden.length > 0 && (
            <p>Hidden tiers omitted · {hidden.map((t) => t.label).join(', ')}</p>
          )}
          {removed.length > 0 && (
            <p>Fully removed tiers omitted · {removed.map((t) => t.label).join(', ')}</p>
          )}
        </div>
      )}
      <table>
        <colgroup>
          <col style={{ width: '9%' }} />
          <col style={{ width: '12%' }} />
          <col style={{ width: '11%' }} />
          <col style={{ width: '30%' }} />
          <col style={{ width: '12%' }} />
          <col />
        </colgroup>
        <thead>
          {tiers.length > 12 && (
            <tr className="sheet-key">
              <th colSpan={6}>
                {d.title} · {d.gear} index · {d.material.name}
              </th>
            </tr>
          )}
          <tr>
            <th scope="col">Tier</th>
            <th scope="col">Side</th>
            <th scope="col">Angle</th>
            <th scope="col">Indices</th>
            <th scope="col">Plane mm</th>
            <th scope="col">Instruction</th>
          </tr>
        </thead>
        <tbody>
          {tiers.map((t) => (
            <tr key={t.id}>
              <td>
                <strong>{labels.get(t.id)}</strong>
                {labels.get(t.id) !== t.label && <div>{t.label}</div>}
              </td>
              <td>{t.side}</td>
              <td>{t.angle.toFixed(ws.prefs.precision)}°</td>
              <td className="sheet-indices">{indexList(t, d.gear, ws.prefs.gcs)}</td>
              <td>{(t.offset * d.scale).toFixed(4)}</td>
              <td>
                {editable && !t.id.startsWith('$block-') ? (
                  <TierNote ws={ws} tier={t} sheet />
                ) : (
                  t.note
                )}
                {additional(t, d.gear, ws.prefs.gcs) && (
                  <strong>
                    {t.note ? ' · ' : ''}
                    {additional(t, d.gear, ws.prefs.gcs)}
                  </strong>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {notes && (
        <div className="sheet-notes">
          <h3>Design notes</h3>
          <p>{notes}</p>
        </div>
      )}
      <footer>
        <p>{windingNote(d.gear, ws.prefs.gcs)}</p>
        <p>
          Plane mm is the signed perpendicular offset from the block center. Use the meetpoints to
          set cutting depth.
        </p>
      </footer>
    </article>
  )
}

export function InstructionsDialog({ ws }: ToolProps) {
  const [style, choose] = useState<SheetStyle>(ws.prefs.print)
  const [paper, size] = useState<PaperSize>('A4')
  const [block, include] = useState(ws.mesh.faces.some((f) => f.tier === ROUGH))
  const [busy, working] = useState(false)
  const [error, fail] = useState('')
  async function pdf() {
    working(true)
    fail('')
    try {
      const { cuttingPDF } = await import('../core/pdf')
      const bytes = await cuttingPDF(ws.design, ws.mesh, {
        precision: ws.prefs.precision,
        style,
        paper,
        block,
        gcs: ws.prefs.gcs,
      })
      download(filename(ws.design.title) + '.pdf', new Blob([bytes], { type: 'application/pdf' }))
    } catch (e) {
      fail(e instanceof Error ? e.message : 'The PDF could not be generated.')
    } finally {
      working(false)
    }
  }
  function csv() {
    const { design: d } = ws
    const rows = [
      [
        'Tier',
        'Side',
        'Angle (deg)',
        (ws.prefs.gcs ? 'GCS indices (' : 'Indices (') + d.gear + ')',
        'Offset (mm)',
        'Instruction',
        'Finish',
        'Status',
      ],
      ...[...(block ? stockTiers(d, ws.mesh, true) : []), ...d.tiers].map((t) => [
        t.label,
        t.side,
        t.angle.toFixed(6),
        indexList(t, d.gear, ws.prefs.gcs),
        (t.offset * d.scale).toFixed(6),
        t.note,
        additional(t, d.gear, ws.prefs.gcs),
        t.id.startsWith('$block-')
          ? 'Starting block'
          : t.hidden
            ? 'Hidden'
            : ws.mesh.faces.some((f) => f.tier === t.id)
              ? 'Visible'
              : 'Cut away',
      ]),
    ]
    const quote = (s: string) =>
      '"' +
      (/^[\s]*[=+@-]/.test(s) && !/^-[\d.]+$/.test(s) ? "'" : '') +
      s.replaceAll('"', '""') +
      '"'
    download(
      filename(d.title) + '.csv',
      rows.map((row) => row.map(quote).join(',')).join('\r\n') + '\r\n',
      'text/csv;charset=utf-8',
    )
  }
  return (
    <>
      <Dialog
        title="Cutting instructions"
        icon={<ClipboardList />}
        onClose={ws.close}
        className="sheet-dialog"
        footer={
          <>
            <button className="btn" disabled={busy} onClick={() => void pdf()}>
              <Download />
              {busy ? 'Creating…' : 'Download PDF'}
            </button>
            <button className="btn" onClick={csv}>
              <Download />
              CSV
            </button>
            <button className="btn primary" onClick={() => window.print()}>
              <Printer />
              Print / PDF
            </button>
          </>
        }
      >
        <div className="sheet-options">
          <Select
            label="Sheet layout"
            value={style}
            options={['Illustrated', 'Compact', 'Classic']}
            onChange={(v) => choose(v as SheetStyle)}
          />
          <Select
            label="PDF page size"
            value={paper}
            options={['A4', 'Letter']}
            onChange={(v) => size(v as PaperSize)}
          />
          <label>
            <input type="checkbox" checked={block} onChange={() => include(!block)} />
            Starting block cuts
          </label>
        </div>
        {error && (
          <p role="alert" className="warning">
            {error}
          </p>
        )}
        <Sheet ws={ws} style={style} block={block} editable />
      </Dialog>
      <div className="print-only">
        <Sheet ws={ws} style={style} block={block} />
      </div>
    </>
  )
}
