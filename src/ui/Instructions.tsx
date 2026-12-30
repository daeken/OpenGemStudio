import { useState } from 'react'
import { ClipboardList, Download, Printer } from 'lucide-react'
import { diagramCodes, sheetProfile } from '../core/annotations'
import { crownView, pavilionView } from '../core/camera'
import { download, filename } from '../core/export'
import { indexLabel } from '../core/gear'
import { carats, ROUGH, widthRatios } from '../core/mesh'
import { criticalAngle } from '../core/optics'
import type { Tier } from '../core/types'
import { Dialog } from './controls'
import type { ToolProps } from './Projects'
import { indexList } from './Sequence'
import { Drawing } from './Stone'

function additional(t: Tier, gear: number) {
  const options = []
  if (t.preform) options.push('Preform')
  if (t.frosted.length === t.indices.length) options.push('Frost all')
  else if (t.frosted.length)
    options.push('Frost ' + t.frosted.map((i) => indexLabel(i, gear)).join(', '))
  return options.join(' · ')
}

function Sheet({ ws, compact }: ToolProps & { compact: boolean }) {
  const { design: d, mesh } = ws
  const [diagram, setDiagram] = useState('Crown')
  const visible = new Set(mesh.faces.map((f) => f.tier))
  const tiers = d.tiers.filter((t) => !t.hidden && (t.preform || visible.has(t.id)))
  const hidden = d.tiers.filter((t) => t.hidden)
  const removed = d.tiers.filter((t) => !t.hidden && !t.preform && !visible.has(t.id))
  const labels = diagramCodes(tiers)
  const girdles = new Map(tiers.filter((t) => t.angle === 90).map((t) => [t.id, labels.get(t.id)!]))
  const [w, l, h] = mesh.size.map((n) => (n * d.scale).toFixed(2))
  const directions = [
    ['Crown', crownView],
    ['Profile', sheetProfile(mesh.faces)],
    ['Pavilion', pavilionView],
  ] as const
  const ratios = widthRatios(mesh)
  return (
    <article
      className={
        'sheet ' +
        (compact ? 'compact' : '') +
        (tiers.length > 9 && tiers.length <= 13 ? ' medium' : '')
      }
    >
      <header className="sheet-title">
        <div>
          <h1>{d.title}</h1>
          {d.author && <p>{d.author}</p>}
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
          <strong>{d.gear} index</strong> · {mesh.faces.length} faces · {tiers.length} tiers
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
              <td className="sheet-indices">{indexList(t, d.gear)}</td>
              <td>{(t.offset * d.scale).toFixed(4)}</td>
              <td>
                {t.note}
                {additional(t, d.gear) && (
                  <strong>
                    {t.note ? ' · ' : ''}
                    {additional(t, d.gear)}
                  </strong>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {d.notes && (
        <div className="sheet-notes">
          <h3>Design notes</h3>
          <p>{d.notes}</p>
        </div>
      )}
      <footer>
        <p>
          Viewed from the pavilion, {d.gear} is at the top and indices increase clockwise. Verify
          the winding on your machine.
        </p>
        <p>
          Plane mm is the signed perpendicular offset from the block center. Use the meetpoints to
          set cutting depth.
        </p>
      </footer>
    </article>
  )
}

export function InstructionsDialog({ ws }: ToolProps) {
  const [compact, setCompact] = useState(ws.prefs.print === 'Compact')
  function csv() {
    const { design: d } = ws
    const rows = [
      [
        'Tier',
        'Side',
        'Angle (deg)',
        'Indices (' + d.gear + ')',
        'Offset (mm)',
        'Instruction',
        'Finish',
        'Status',
      ],
      ...d.tiers.map((t) => [
        t.label,
        t.side,
        t.angle.toFixed(6),
        indexList(t, d.gear),
        (t.offset * d.scale).toFixed(6),
        t.note,
        additional(t, d.gear),
        t.hidden ? 'Hidden' : ws.mesh.faces.some((f) => f.tier === t.id) ? 'Visible' : 'Cut away',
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
            <label className="push">
              <input type="checkbox" checked={compact} onChange={() => setCompact(!compact)} />
              Compact
            </label>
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
        <Sheet ws={ws} compact={compact} />
      </Dialog>
      <div className="print-only">
        <Sheet ws={ws} compact={compact} />
      </div>
    </>
  )
}
