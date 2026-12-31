import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { Numeric, Select } from '../../ui/controls'
import { ranges, type Dimension, type Piece } from '../model'
import { clean } from '../../core/math'

export type Update = (change: Partial<Piece>, group?: string) => void
export interface Fields {
  p: Piece
  update: Update
}
export function Section({
  title,
  aside,
  children,
}: {
  title: string
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="j-section">
      <h2>
        {title}
        {aside && <span>{aside}</span>}
      </h2>
      {children}
    </section>
  )
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="j-field">
      <span>{label}</span>
      {children}
    </div>
  )
}
export function Choice<T extends string>({
  label,
  value,
  onChange,
  options,
  small = false,
  icon,
}: {
  label: string
  value: T
  options: readonly T[]
  onChange: (v: T) => void
  small?: boolean
  icon?: (a: T) => ReactNode
}) {
  return (
    <div className={'j-choice' + (small ? ' short' : '')} role="group" aria-label={label}>
      {options.map((a) => (
        <button key={a} aria-pressed={a === value} onClick={() => onChange(a)}>
          {icon?.(a)}
          {a}
        </button>
      ))}
    </div>
  )
}
export function Toggle({
  label,
  value,
  onChange,
}: {
  label: string
  value: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="j-toggle">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <Check />
      </span>
      {label}
    </label>
  )
}
interface Num {
  label: string
  value: number
  onChange: (n: number) => void
  dimension: Dimension
  min?: number
  max?: number
  step?: number
  digits?: number
  unit?: string
  sliding?: boolean
}
export function Amount({
  label,
  value,
  onChange,
  dimension,
  min,
  max,
  step,
  unit = 'mm',
  sliding = false,
  digits,
}: Num) {
  const [a, b, d] = ranges[dimension]
  const increment = step ?? d
  const low = min ?? a,
    high = max ?? b
  const precision =
    digits ?? (increment === 1 ? 0 : increment === 0.05 || increment === 0.01 ? 2 : 1)
  return (
    <div className={'j-number' + (sliding ? ' with-slider' : '')}>
      <span>{label}</span>
      {sliding && (
        <input
          aria-label={label + ' slider'}
          type="range"
          min={low}
          max={high}
          step={increment}
          value={value}
          style={{ backgroundSize: (100 * (value - low)) / (high - low) + '% 100%' }}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      )}
      <Numeric
        label={label}
        min={low}
        max={high}
        value={value}
        step={increment}
        unit={unit}
        digits={precision}
        integer={precision === 0}
        onChange={(n) => onChange(clean(n, 6))}
      />
    </div>
  )
}
type Bound = Extract<keyof Piece, Dimension>
type List = Exclude<
  keyof Piece,
  | Bound
  | 'name'
  | 'kind'
  | 'style'
  | 'main'
  | 'halo'
  | 'accent'
  | 'edits'
  | 'notes'
  | 'chain'
  | 'mirror'
  | 'backs'
>
export function fields({ p, update }: Fields) {
  const number = (
    k: Bound,
    label: string,
    props: Partial<Omit<Num, 'dimension' | 'label' | 'onChange' | 'value'>> = {},
  ) => (
    <Amount
      dimension={k}
      value={p[k]}
      label={label}
      sliding
      onChange={(n) => update({ [k]: n }, k)}
      {...props}
    />
  )
  const choice = <T extends List>(
    k: T,
    label: string,
    opts: readonly Piece[T][],
    short = false,
  ) => (
    <Choice
      label={label}
      value={p[k]}
      options={opts}
      small={short}
      onChange={(v) => update({ [k]: v })}
    />
  )
  const select = <T extends List>(k: T, label: string, opts: readonly Piece[T][]) => (
    <Field label={label}>
      <Select value={p[k]} label={label} options={opts} onChange={(v) => update({ [k]: v })} />
    </Field>
  )
  const toggle = (k: 'chain' | 'backs' | 'mirror', label: string) => (
    <Toggle label={label} value={p[k]} onChange={(value) => update({ [k]: value })} />
  )
  return { number, choice, select, toggle }
}
