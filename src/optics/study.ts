import { download } from '../core/export'
import type { Design, Spectrum } from '../core/types'
import { opticalCatalog } from './render'
import { opticsModule } from './module'
import { defaultSpectrum, type Metrics } from './scene'

// Preserve a preset's original basis during tracing. Its angular description
// is needed for the CSV and interface, never for an extra round of rotation.
export async function prepareStudy(design: Design) {
  const catalog = await opticalCatalog()
  const module = await opticsModule()
  const settings = design.spectrum ?? defaultSpectrum(design, catalog)
  const preset = catalog.materials.find((m) => m.name === settings.preset)
  if (settings.preset && !preset)
    throw Error('Unknown Pleochroma material. Choose a new preset in Pleochroma optics.')
  if (!catalog.lights.includes(settings.lighting))
    throw Error('Unknown Pleochroma light. Choose a new light in Pleochroma optics.')
  const description = {
    ...settings,
    orientation:
      preset && preset.kind !== 'Isotropic' ? (settings.orientation ?? preset.orientation) : null,
  }
  return { settings, description, module }
}

interface StudyRow {
  coordinates: (number | string)[]
  widthMm?: number
  metrics?: Metrics
  missing?: string
}

export function downloadStudy(name: string, headers: string[], s: Spectrum, samples: StudyRow[]) {
  const rows: (string | number)[][] = [
    [
      ...headers,
      'material',
      'light',
      'width_mm',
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
      'status',
    ],
  ]
  for (const { coordinates, widthMm, metrics: m, missing } of samples) {
    rows.push([
      ...coordinates,
      s.preset || 'Project',
      s.lighting,
      widthMm ?? '',
      ...(s.orientation ?? ['', '', '']),
      s.strength,
      s.exposure,
      s.lightYaw,
      s.lightPitch,
      m?.brilliance ?? '',
      m?.window ?? '',
      m?.extinction ?? '',
      m?.fire ?? '',
      m?.scintillation ?? '',
      m?.doubling ?? '',
      ...(m?.aset ?? Array(6).fill('')),
      m ? 'Measured' : (missing ?? 'No reading'),
    ])
  }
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
