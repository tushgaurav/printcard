import * as Dialog from '@radix-ui/react-dialog'
import * as Tooltip from '@radix-ui/react-tooltip'
import * as Popover from '@radix-ui/react-popover'
import { ChevronDown, X } from 'lucide-react'
import {
  useId,
  useState,
  type ButtonHTMLAttributes,
  type RefObject,
  type ReactElement,
  type ReactNode,
} from 'react'
import { clamp } from '../card/geometry'

export function Tip({
  label,
  children,
  side = 'top',
}: {
  label: string
  children: ReactElement
  side?: 'top' | 'bottom' | 'right' | 'left'
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tooltip" side={side} sideOffset={6} collisionPadding={10}>
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

export function IconButton({
  label,
  children,
  className = '',
  side,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string
  side?: 'top' | 'bottom' | 'right' | 'left'
}) {
  const button = (
    <button type="button" className={'icon-button ' + className} aria-label={label} {...props}>
      {children}
    </button>
  )
  return props.disabled ? (
    button
  ) : (
    <Tip label={label} side={side}>
      {button}
    </Tip>
  )
}

export function Modal({
  title,
  description,
  headerAction,
  initialFocus,
  onClose,
  children,
  className = '',
}: {
  title: string
  description?: string
  headerAction?: ReactNode
  initialFocus?: RefObject<HTMLInputElement | null>
  onClose: () => void
  children: ReactNode
  className?: string
}) {
  // Dialogs opened by a menu item outlive that item. Restore the menu
  // trigger instead, so the next Tab continues from the same place.
  const [trigger] = useState(() => {
    const active = document.activeElement
    return active?.closest('[role="menu"]')
      ? document.querySelector<HTMLElement>('.project-trigger')
      : active instanceof HTMLElement
        ? active
        : null
  })
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          className={'modal ' + className}
          onOpenAutoFocus={(e) => {
            const input = initialFocus?.current
            if (!input) return
            e.preventDefault()
            input.focus()
            input.select()
          }}
          onCloseAutoFocus={(e) => {
            if (!trigger?.isConnected) return
            e.preventDefault()
            trigger.focus({ preventScroll: true })
          }}
          {...(description ? {} : { 'aria-describedby': undefined })}
        >
          <div className="modal-header">
            <div>
              <Dialog.Title>{title}</Dialog.Title>
              {description && <Dialog.Description>{description}</Dialog.Description>}
            </div>
            {headerAction}
            <Dialog.Close className="icon-button close" aria-label="Close dialog">
              <X size={19} />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function Panel({
  trigger,
  children,
  align = 'start',
  className = '',
  label,
}: {
  trigger: ReactElement
  children: ReactNode
  align?: 'start' | 'center' | 'end'
  className?: string
  label: string
}) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={label}
          className={'popover ' + className}
          sideOffset={7}
          align={align}
          collisionPadding={12}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
export const ClosePanel = Popover.Close

export function Toggle({
  label,
  onChange,
  checked,
  disabled,
}: {
  label: string
  onChange: (checked: boolean) => void
  checked: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={label}
      role="switch"
      aria-checked={checked}
      className="switch"
      onClick={() => onChange(!checked)}
      disabled={disabled}
    >
      <span />
    </button>
  )
}

export function Segmented<T extends string>({
  items,
  value,
  label,
  onChange,
  className = '',
}: {
  items: readonly { id: T; label: ReactNode; disabled?: boolean }[]
  value: T
  label: string
  onChange: (id: T) => void
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={'segmented ' + className}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          disabled={item.disabled}
          onClick={() => onChange(item.id)}
          aria-pressed={value === item.id}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

export function Select<T extends string>({
  value,
  options,
  label,
  onChange,
  disabled = false,
}: {
  value: T
  options: readonly { id: T; label: string }[]
  label: string
  onChange: (id: T) => void
  disabled?: boolean
}) {
  return (
    <div className="select-wrap">
      <select
        aria-label={label}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {options.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </div>
  )
}

type NumericProps = {
  value: number
  min: number
  max: number
  step: number
  arrowStep?: number
  unit: string
  label: string
  onChange: (value: number) => void
}

export function NumberInput({
  value,
  min,
  max,
  step,
  arrowStep = step,
  unit,
  label,
  onChange,
}: NumericProps) {
  const [draft, setDraft] = useState<string>()
  const normalize = (n: number) => {
    const v = clamp(n, min, max)
    return +clamp(min + Math.round((v - min) / step) * step, min, max).toFixed(3)
  }
  function finish() {
    if (draft !== undefined && draft.trim() !== '' && Number.isFinite(Number(draft))) {
      onChange(normalize(Number(draft)))
    }
    setDraft(undefined)
  }
  return (
    <span className="number-input">
      <input
        type="number"
        inputMode="decimal"
        aria-label={label}
        step={step}
        min={min}
        max={max}
        value={draft ?? value}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.currentTarget.value)}
        onBlur={finish}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') setDraft(undefined)
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const start = draft && Number.isFinite(+draft) ? +draft : value
            const delta = arrowStep * (e.shiftKey ? 10 : 1)
            setDraft(undefined)
            onChange(normalize(start + delta * (e.key === 'ArrowUp' ? 1 : -1)))
          }
        }}
      />
      <span>{unit}</span>
    </span>
  )
}

export function Slider(props: NumericProps) {
  const id = useId()
  const { label, min, max, step, value, onChange } = props
  return (
    <div className="slider-control">
      <div className="row">
        <label htmlFor={id}>{label}</label>
        <NumberInput {...props} label={label + ' value'} />
      </div>
      <input
        id={id}
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(+e.currentTarget.value)}
        style={{ backgroundSize: (100 * (value - min)) / (max - min) + '% 4px' }}
      />
    </div>
  )
}
