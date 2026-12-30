import { ChartNoAxesColumn } from 'lucide-react'
import { IconButton } from './controls'
import type { Metrics } from '../optics/scene'
import './spectral.css'

export const measures = [
  ['brilliance', 'Brilliance', '%', 'Visible return'],
  ['window', 'Window', '%', 'Light leaking through the pavilion'],
  ['extinction', 'Extinction', '%', 'Trapped, absorbed or otherwise dark'],
  ['fire', 'Fire', '', 'Energy-weighted dispersion index'],
  ['scintillation', 'Scintillation', '%', 'Spatial and temporal contrast'],
  ['doubling', 'Doubling', '′', 'Average separation of returned ray pairs in arcminutes'],
] as const
export const zoneNames = ['High', 'Low', 'Overhead', 'Leak', 'Lost']
export const zoneColors = ['#ea7063', '#67c895', '#759fff', '#d1d8e5', '#677487']

export function OpticalReadings({
  metrics,
  baseline,
  save,
  caption = 'Optical estimates',
  title = 'Download optical metrics CSV',
}: {
  metrics?: Metrics
  baseline?: Metrics
  save?: () => void
  caption?: string
  title?: string
}) {
  return (
    <div className="spec-figures">
      <div className="row">
        <h3>{caption}</h3>
        <IconButton title={title} disabled={!save} onClick={save}>
          <ChartNoAxesColumn />
        </IconButton>
      </div>
      <div className="spec-metrics">
        {measures.map(([key, label, unit, desc]) => (
          <div key={key} title={desc}>
            <small>{label}</small>
            <span>{metrics ? metrics[key].toFixed(1) + unit : '—'}</span>
            {baseline && metrics && (
              <i title="Change from pinned view">
                {metrics[key] >= baseline[key] ? '+' : ''}
                {(metrics[key] - baseline[key]).toFixed(1)}
              </i>
            )}
          </div>
        ))}
      </div>
      {metrics?.aset && (
        <div className="spec-zones" title="ASET-style angular zones">
          <div>
            {zoneNames.map((name, i) => (
              <span
                key={name}
                style={{ background: zoneColors[i], width: metrics.aset![i] + '%' }}
              />
            ))}
          </div>
          <div>
            {zoneNames.map((name, i) => (
              <span key={name}>
                <i style={{ background: zoneColors[i] }} />
                {name} {Math.round(metrics.aset![i])}%
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
