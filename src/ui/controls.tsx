import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react'
import { ChevronDown, Minus, Plus, X } from 'lucide-react'
import { clamp, clean } from '../core/math'

interface NumericProps {
  label: string
  value: number
  min?: number
  max?: number
  step?: number
  digits?: number
  unit?: string
  onChange: (n: number) => void
  disabled?: boolean
  className?: string
  integer?: boolean
  wheel?: boolean
  fine?: boolean
}

/** Hold transient text ("", "-", "4.") locally instead of corrupting
 * geometry or moving the caret while editing a numeric value. */
export function Numeric({
  label,
  value,
  min = -1e5,
  max = 1e5,
  step = 0.01,
  digits = 2,
  unit,
  onChange,
  disabled,
  className = '',
  integer = false,
}: NumericProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const text = (n: number) => (integer ? String(Math.round(n)) : n.toFixed(digits))
  const display = draft ?? text(value)
  const parse = (raw: string) => Number(raw.trim().replace(',', '.'))
  const valid = (x: string) => x.trim() !== '' && Number.isFinite(parse(x))
  const reset = useRef<number>(value)
  const send = (n: number) => {
    const x = clamp(integer ? Math.round(n) : n, min, max)
    if (Math.abs(x - value) > 1e-10) onChange(x)
  }
  return (
    <div className={'numeric ' + className + (disabled ? ' disabled' : '')}>
      <input
        aria-label={label}
        type="text"
        role="spinbutton"
        inputMode={integer ? 'numeric' : 'decimal'}
        autoComplete="off"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        value={display}
        disabled={disabled}
        onFocus={(e) => {
          reset.current = value
          e.currentTarget.select()
        }}
        onChange={(e) => {
          const s = e.target.value
          setDraft(s)
          if (valid(s) && parse(s) >= min && parse(s) <= max) send(parse(s))
        }}
        onBlur={(e) => {
          const s = e.currentTarget.value
          if (draft !== null && valid(s)) send(parse(s))
          setDraft(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            e.currentTarget.blur()
          }
          if (e.key === 'Escape') {
            e.stopPropagation()
            setDraft(null)
            e.currentTarget.blur()
            send(reset.current)
          }
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const delta = (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1)
            send(clean(value + delta, 9))
            setDraft(null)
          }
        }}
      />
      {unit && <span>{unit}</span>}
    </div>
  )
}

export function Stepper(props: NumericProps) {
  const { label, min = -1e5, max = 1e5, value, step = 1, onChange } = props
  const move = (n: number) => onChange(clamp(clean(value + n, 9), min, max))
  return (
    <div className="stepper">
      <button
        title={'Decrease ' + label}
        aria-label={'Decrease ' + label}
        disabled={props.disabled || value <= min}
        onClick={() => move(-step)}
      >
        <Minus />
      </button>
      <Numeric {...props} step={step} />
      <button
        title={'Increase ' + label}
        aria-label={'Increase ' + label}
        disabled={props.disabled || value >= max}
        onClick={() => move(step)}
      >
        <Plus />
      </button>
    </div>
  )
}
export function Range({
  label,
  value,
  min: lower = 0,
  max: upper = 100,
  step = 0.01,
  onChange,
  disabled,
  className,
  wheel = false,
  fine = false,
}: NumericProps) {
  // Keep the adjustment interval fixed during a drag. On release the current
  // position becomes the center for the next fine movement.
  const [held, setHeld] = useState<number | null>(null)
  const center = clamp(held ?? value, lower, upper)
  const min = fine ? Math.max(lower, clean(center - 0.5, 9)) : lower
  const max = fine ? Math.min(upper, clean(center + 0.5, 9)) : upper
  useEffect(() => {
    if (held === null) return
    // Firefox computes its final input on mouseup, after pointerup. Keep
    // the old bounds for that event too, or the last delta is applied twice.
    let timer: number | undefined
    const release = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setHeld(null), 0)
    }
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    window.addEventListener('blur', release)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      window.removeEventListener('blur', release)
    }
  }, [held])
  const track = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const el = track.current
    if (!wheel || !el || disabled) return
    const adjust = (event: WheelEvent) => {
      if (!event.deltaY || event.ctrlKey || event.metaKey) return
      event.preventDefault()
      const amount = Math.sign(event.deltaY) * step * (event.shiftKey ? 10 : 1)
      const target = clamp(clean(value - amount, 9), min, max)
      if (target !== value) onChange(target)
    }
    el.addEventListener('wheel', adjust, { passive: false })
    return () => el.removeEventListener('wheel', adjust)
  }, [wheel, disabled, value, step, min, max, onChange])
  return (
    <input
      ref={track}
      onPointerDown={(e) => {
        if (fine && e.isPrimary) setHeld(value)
      }}
      title={wheel ? 'Scroll to adjust. Hold Shift for larger steps.' : undefined}
      className={'range ' + (className || '')}
      type="range"
      min={min}
      max={max}
      step={step}
      value={clamp(value, min, max)}
      aria-label={label + ' slider'}
      disabled={disabled}
      style={{ backgroundSize: clamp(((value - min) / (max - min || 1)) * 100, 0, 100) + '% 100%' }}
      onChange={(e) => onChange(e.target.valueAsNumber)}
    />
  )
}

export function Slider({
  icon,
  extra,
  ...props
}: NumericProps & { icon?: ReactNode; extra?: ReactNode }) {
  return (
    <div className="slider-field">
      <div className="row">
        <div className="field-name">
          {icon}
          {props.label}
        </div>
        {extra}
        <Numeric {...props} />
      </div>
      <Range {...props} />
    </div>
  )
}

export function Field({
  label,
  children,
  className = '',
}: {
  label: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div className={'field ' + className}>
      <span>{label}</span>
      {children}
    </div>
  )
}
export function Select({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: readonly string[]
  disabled?: boolean
}) {
  return (
    <div className="select">
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option value={o} key={o}>
            {o}
          </option>
        ))}
      </select>
      <ChevronDown />
    </div>
  )
}
export function Toggle({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <button
      className="toggle"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  )
}
export function IconButton({
  title,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { title: string }) {
  return (
    <button
      type="button"
      aria-label={title}
      title={title}
      {...props}
      className={'icon-button ' + className}
    >
      {children}
    </button>
  )
}

export interface MenuItem {
  label: string
  icon?: ReactNode
  action: () => void
  shortcut?: string
  disabled?: boolean
  danger?: boolean
}
export type MenuItems = (MenuItem | null)[]
export function Menu({
  label,
  trigger,
  items,
  align = 'left',
  className = '',
  disabled = false,
}: {
  label: string
  trigger?: ReactNode
  items: MenuItems
  align?: 'right' | 'left'
  className?: string
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!open) return
    // Keep menus reachable even when their trigger is inside a scrolling sequence.
    const place = () => {
      const trigger = root.current
      const popup = menu.current
      if (!trigger || !popup) return
      const box = trigger.getBoundingClientRect()
      const { offsetWidth: width, offsetHeight: height } = popup
      const x = align === 'right' ? box.right - width : box.left
      const below = box.bottom + 6
      const top =
        below + height > innerHeight - 6 && box.top > innerHeight - box.bottom
          ? box.top - height - 6
          : below
      popup.style.left = clamp(x, 6, innerWidth - width - 6) + 'px'
      popup.style.top = clamp(top, 6, innerHeight - height - 6) + 'px'
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, align])
  useEffect(() => {
    if (!open) return
    function close(e: Event) {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        root.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', close, true)
    document.addEventListener('focusin', close, true)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', close, true)
      document.removeEventListener('focusin', close, true)
      document.removeEventListener('keydown', escape, true)
    }
  }, [open])
  return (
    <div ref={root} className={'menu-root ' + (open ? 'open' : '')}>
      <button
        className={className}
        title={label}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="menu"
        disabled={disabled}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            setOpen(true)
            requestAnimationFrame(() => {
              const available =
                menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
              if (available?.length)
                available[e.key === 'ArrowDown' ? 0 : available.length - 1].focus()
            })
          }
        }}
      >
        {trigger ?? label}
      </button>
      {open && (
        <div
          ref={menu}
          className="popup"
          role="menu"
          aria-label={label}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
            e.preventDefault()
            const nodes = Array.from(
              e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
            )
            nodes[
              (nodes.indexOf(document.activeElement as HTMLButtonElement) +
                (e.key === 'ArrowDown' ? 1 : -1) +
                nodes.length) %
                nodes.length
            ]?.focus()
          }}
        >
          {items.map((item, i) =>
            item ? (
              <button
                role="menuitem"
                key={item.label + i}
                aria-label={item.label}
                disabled={item.disabled}
                className={item.danger ? 'danger-text' : ''}
                onClick={() => {
                  setOpen(false)
                  item.action()
                }}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.shortcut && <kbd>{item.shortcut}</kbd>}
              </button>
            ) : (
              <hr key={i} />
            ),
          )}
        </div>
      )}
    </div>
  )
}

export function Dialog({
  title,
  icon,
  children,
  onClose,
  footer,
  className = '',
  movable = false,
}: {
  title: string
  icon?: ReactNode
  children: ReactNode
  onClose: () => void
  footer?: ReactNode
  className?: string
  movable?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const drag = useRef<{ x: number; y: number; id: number } | null>(null)
  const reposition = (x: number, y: number) => {
    const element = ref.current
    if (!element) return
    element.style.margin = '0'
    element.style.inset =
      clamp(y, 6, innerHeight - element.offsetHeight - 6) +
      'px auto auto ' +
      clamp(x, 6, innerWidth - element.offsetWidth - 6) +
      'px'
  }
  useEffect(() => {
    if (!movable) return
    const constrain = () => {
      const box = ref.current?.getBoundingClientRect()
      if (box && ref.current?.style.inset) reposition(box.left, box.top)
    }
    window.addEventListener('resize', constrain)
    return () => window.removeEventListener('resize', constrain)
  }, [movable])
  const id = useId()
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={'dialog ' + className}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect()
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            onClose()
        }
      }}
    >
      <div
        className={'dialog-header' + (movable ? ' draggable' : '')}
        onPointerDown={(e) => {
          if (
            !movable ||
            !e.isPrimary ||
            e.button !== 0 ||
            (e.target as HTMLElement).closest('button')
          )
            return
          const box = ref.current!.getBoundingClientRect()
          drag.current = { x: e.clientX - box.left, y: e.clientY - box.top, id: e.pointerId }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const start = drag.current
          if (start?.id === e.pointerId) reposition(e.clientX - start.x, e.clientY - start.y)
        }}
        onLostPointerCapture={() => {
          drag.current = null
        }}
      >
        <h2 id={id}>
          {icon}
          {title}
        </h2>
        <IconButton title={'Close ' + title} onClick={onClose}>
          <X />
        </IconButton>
      </div>
      <div className="dialog-content">{children}</div>
      {footer && <div className="dialog-footer">{footer}</div>}
    </dialog>
  )
}

export function Actions({
  cancel,
  apply,
  label = 'Apply',
  disabled = false,
}: {
  cancel: () => void
  apply: () => void
  label?: string
  disabled?: boolean
}) {
  return (
    <>
      <button className="btn" onClick={cancel}>
        Cancel
      </button>
      <button className="btn primary" disabled={disabled} onClick={apply}>
        {label}
      </button>
    </>
  )
}
