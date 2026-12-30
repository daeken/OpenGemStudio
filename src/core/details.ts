import { creditLabels, type Design, type DesignDetails } from './types'

export type Credit = keyof typeof creditLabels
export const creditKeys = Object.keys(creditLabels) as Credit[]
type Info = DesignDetails['info']

export function rangeIssue(info: Info, original: Info = {}) {
  const ranges = [
    ['ri_min', 'ri_max', 'RI'],
    ['size_min', 'size_max', 'size'],
  ] as const
  for (const [min, max, label] of ranges) {
    if (info[min] === original[min] && info[max] === original[max]) continue
    const a = info[min]?.trim(),
      b = info[max]?.trim()
    if (
      [a, b].some((s) => s && (!/^(?:\d+\.?\d*|\.\d+)$/.test(s) || !Number.isFinite(+s) || +s <= 0))
    )
      return 'Use positive decimal values for the ' + label + ' range.'
    if (a && b && +a > +b) return 'Minimum ' + label + ' exceeds maximum ' + label + '.'
  }
  return ''
}

function range(label: string, low?: string, high?: string, unit = '') {
  if (!low && !high) return ''
  const values =
    low && high ? (low === high ? low : low + '–' + high) : low ? 'from ' + low : 'up to ' + high
  return 'Suggested ' + label + ' ' + values + unit
}

export function headings(d: Design) {
  if (!d.details) return []
  const { headers, info: i } = d.details
  const recommendation = [
    range('RI', i.ri_min, i.ri_max),
    range('size', i.size_min, i.size_max, ' mm'),
  ]
    .filter(Boolean)
    .join(' · ')
  return [
    i.header1,
    ...headers,
    [i.date, i.shape].filter(Boolean).join(' · '),
    recommendation,
  ].filter((s): s is string => !!s)
}

export function creditLines(d: Design) {
  return creditKeys.map((k) => d.details?.credits?.[k]).filter((s): s is string => !!s)
}

export function sheetNotes(d: Design) {
  const lines = d.notes ? d.notes.split(/\r?\n/) : []
  for (const credit of creditLines(d)) if (!lines.includes(credit)) lines.push(credit)
  return lines.join('\n')
}
