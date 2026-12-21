import { useEffect, useRef, useState, type ComponentType } from 'react'
import {
  ArrowDown,
  ArrowUp,
  AtSign,
  Building2,
  ChevronDown,
  Globe,
  ImageUp,
  Mail,
  MapPin,
  MoreHorizontal,
  Phone,
  Plus,
  Text,
  Trash2,
  Upload,
} from 'lucide-react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import {
  paletteFor,
  contactNames,
  markNames,
  type Card,
  type ContactId,
  type MarkId,
} from '../card/templates'
import { mark } from '../card/marks'
import { contrast, luminance } from '../card/geometry'
import { pathString } from '../card/svg'
import { qrDimensions, websiteLink } from '../card/qr'
import { type Edit } from '../editor/history'
import { ClosePanel, Modal, Panel, Select, Slider, Toggle } from './Controls'
import { prepareLogo, LOGO_ACCEPT } from '../card/importLogo'
import type { Shape } from '../print/model'

export type PanelProps = { card: Card; edit: Edit }
const contactIcons: Record<ContactId, ComponentType<{ size: number }>> = {
  email: Mail,
  phone: Phone,
  website: Globe,
  social: AtSign,
  address: MapPin,
  custom: Text,
}
const modes = {
  email: 'email',
  phone: 'tel',
  website: 'url',
  address: 'text',
  custom: 'text',
  social: 'text',
} as const
const placeholders = {
  email: 'name@example.com',
  phone: '+1 415 555 0100',
  website: 'example.com',
  social: '@username',
  address: 'City, country',
  custom: 'Add your text',
}

function MarkIcon({ card, id }: { card: Card; id: Card['logo'] }) {
  const shapes = mark(id, 12, 12, 21, card.name || 'AM', card.font, card.upload?.shape)
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden>
      {shapes.map((shape, i) => (
        <path key={i} d={pathString(shape)} />
      ))}
    </svg>
  )
}

function LogoImport({
  card,
  edit,
  file,
  onClose,
  onSwap,
}: PanelProps & { file: File; onClose: () => void; onSwap: () => void }) {
  const [threshold, setThreshold] = useState<number>()
  const [invert, setInvert] = useState(false)
  const [error, setError] = useState('')
  const [shape, setShape] = useState<Shape>()
  const [pending, setPending] = useState(true)
  const [source, setSource] = useState<Awaited<ReturnType<typeof prepareLogo>>>()
  useEffect(() => {
    let active = true
    setPending(true)
    setSource(undefined)
    setShape(undefined)
    setError('')
    prepareLogo(file)
      .then((result) => {
        if (active) setSource(result)
      })
      .catch((error) => {
        if (active) {
          setError(error.message)
          setPending(false)
        }
      })
    return () => {
      active = false
    }
  }, [file])
  useEffect(() => {
    if (!source) return
    setPending(true)
    setError('')
    const timer = setTimeout(
      () => {
        try {
          setShape(source.trace({ threshold, invert }))
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Could not trace the logo.')
          setShape(undefined)
        } finally {
          setPending(false)
        }
      },
      threshold === undefined ? 0 : 90,
    )
    return () => clearTimeout(timer)
  }, [source, threshold, invert])
  const ink = paletteFor(card)[card.logoInk]
  const proofColor =
    contrast(ink, card.colors.base) >= 2.5
      ? ink
      : luminance(card.colors.base) > 0.18
        ? '#101010'
        : '#ffffff'
  const upload = shape ? { name: file.name.slice(0, 300), shape } : undefined
  return (
    <Modal
      title="Prepare logo"
      description="Your logo prints as a single silhouette. Check that the details you want are visible."
      className="logo-modal"
      onClose={onClose}
    >
      <div className="modal-body">
        <div
          className="logo-proof"
          aria-busy={pending}
          style={{ background: card.colors.base, color: proofColor }}
        >
          {shape ? (
            <MarkIcon card={{ ...card, upload }} id="custom" />
          ) : pending ? (
            <span>Tracing logo…</span>
          ) : (
            <ImageUp size={34} />
          )}
        </div>
        <div className="row logo-file">
          <span className="truncate">{file.name}</span>
          <button className="link" onClick={onSwap}>
            Replace
          </button>
        </div>
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
        {source && (
          <>
            <Slider
              label="Threshold"
              value={threshold ?? source.autoThreshold}
              unit=""
              min={1}
              max={254}
              step={1}
              onChange={setThreshold}
            />
            <div className="row">
              <p className="hint">Lower to include faint areas.</p>
              <button
                className="link"
                disabled={threshold === undefined}
                onClick={() => setThreshold(undefined)}
              >
                {threshold === undefined ? 'Auto' : 'Reset to auto'}
              </button>
            </div>
            <div className="row control-row">
              <span>Invert silhouette</span>
              <Toggle label="Invert silhouette" checked={invert} onChange={setInvert} />
            </div>
          </>
        )}
      </div>
      <div className="modal-footer">
        <button className="button quiet" onClick={onClose}>
          Cancel
        </button>
        <button
          className="button primary"
          disabled={!shape || pending}
          onClick={() => {
            edit({ upload, logo: 'custom', logoEnabled: true })
            onClose()
          }}
        >
          Use logo
        </button>
      </div>
    </Modal>
  )
}

export function LogoEditor({ card, edit }: PanelProps) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File>()
  const [over, setOver] = useState(false)
  const title = card.logo === 'custom' ? card.upload?.name : markNames[card.logo]
  const choices: Card['logo'][] = Object.keys(markNames) as MarkId[]
  if (card.upload) choices.unshift('custom')
  return (
    <section
      className={'section logo-section' + (over ? ' drop-active' : '')}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const f = e.dataTransfer.files[0]
        if (f) setFile(f)
      }}
    >
      <div className="row">
        <h2>Logo</h2>
        <Toggle
          checked={card.logoEnabled}
          label="Show logo"
          onChange={(logoEnabled) => edit({ logoEnabled })}
        />
      </div>
      {card.logoEnabled && (
        <div className="logo-choices">
          <Panel
            label="Choose a logo"
            className="mark-picker"
            align="start"
            trigger={
              <button className="logo-select field-box" aria-label={'Choose logo, ' + title}>
                <span
                  className="mark-chip"
                  style={{
                    color: paletteFor(card)[card.logoInk],
                    backgroundColor: card.colors.base,
                  }}
                >
                  <MarkIcon card={card} id={card.logo} />
                </span>
                <span className="truncate">{title}</span>
                <ChevronDown size={15} />
              </button>
            }
          >
            <h3>Choose a logo</h3>
            <div className="mark-grid">
              {choices.map((id) => (
                <ClosePanel asChild key={id}>
                  <button
                    className="mark-option"
                    aria-label={id === 'custom' ? card.upload?.name : markNames[id]}
                    aria-pressed={id === card.logo}
                    onClick={() => edit({ logo: id })}
                  >
                    <MarkIcon card={card} id={id} />
                  </button>
                </ClosePanel>
              ))}
            </div>
            {card.upload && (
              <ClosePanel asChild>
                <button
                  className="link danger remove-upload"
                  onClick={() =>
                    edit({
                      upload: undefined,
                      ...(card.logo === 'custom' ? { logo: 'asterisk', logoEnabled: false } : {}),
                    })
                  }
                >
                  <Trash2 size={14} /> Remove uploaded logo
                </button>
              </ClosePanel>
            )}
          </Panel>
          <button
            className="button secondary upload-button"
            onClick={() => input.current?.click()}
            aria-label="Upload logo"
          >
            <Upload size={15} />
            Upload
          </button>
        </div>
      )}
      <input
        type="file"
        ref={input}
        hidden
        accept={LOGO_ACCEPT}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) setFile(f)
          e.target.value = ''
        }}
      />
      {file && (
        <LogoImport
          key={file.name + file.lastModified}
          file={file}
          card={card}
          edit={edit}
          onClose={() => setFile(undefined)}
          onSwap={() => input.current?.click()}
        />
      )}
    </section>
  )
}

export function ContentPanel({
  card,
  edit,
  qrModule,
  usesSystemType,
}: PanelProps & { qrModule: number; usesSystemType: boolean }) {
  const qr = qrDimensions(card)
  const { contacts } = card
  const [companyField, setCompanyField] = useState(!!card.company)
  const nextFocus = useRef<string | undefined>(undefined)
  const focusAfterMenu = (event: Event) => {
    const target = nextFocus.current
    if (!target) return
    event.preventDefault()
    nextFocus.current = undefined
    document.getElementById(target)?.focus()
  }
  const remove = (i: number) => {
    const rows = contacts.filter((_, j) => i !== j)
    nextFocus.current = rows.length ? 'contact-' + Math.min(i, rows.length - 1) : 'add-field'
    edit({ contacts: rows })
  }
  const shift = (i: number, by: number) => {
    const rows = contacts.slice()
    const [moved] = rows.splice(i, 1)
    rows.splice(i + by, 0, moved)
    nextFocus.current = 'contact-' + (i + by)
    edit({ contacts: rows })
  }
  const add = (id: ContactId | 'company') => {
    if (id === 'company') {
      nextFocus.current = 'company'
      setCompanyField(true)
    } else {
      nextFocus.current = 'contact-' + contacts.length
      edit({ contacts: [...contacts, { type: id, value: '' }] })
    }
  }
  const showCompany = companyField || !!card.company
  const more = (Object.keys(contactNames) as ContactId[]).filter(
    (id) => id === 'custom' || !contacts.some((c) => c.type === id),
  )
  return (
    <>
      <section className="section personal">
        <h2>Personal info</h2>
        <label className="field">
          <span>Full name</span>
          <input
            dir="auto"
            value={card.name}
            maxLength={72}
            placeholder="Your name"
            autoComplete="off"
            onChange={(e) => edit({ name: e.target.value }, 'name')}
          />
        </label>
        <label className="field">
          <span>Job title</span>
          <input
            dir="auto"
            value={card.role}
            maxLength={80}
            placeholder="Your role"
            autoComplete="off"
            onChange={(e) => edit({ role: e.target.value }, 'role')}
          />
        </label>
        {showCompany && (
          <div className="field">
            <div className="row">
              <label htmlFor="company">Company</label>
              <button
                className="link small"
                onClick={() => {
                  setCompanyField(false)
                  edit({ company: '' })
                }}
              >
                Remove
              </button>
            </div>
            <input
              id="company"
              dir="auto"
              value={card.company}
              maxLength={80}
              placeholder="Company name"
              onChange={(e) => edit({ company: e.target.value }, 'company')}
            />
          </div>
        )}
        {usesSystemType && (
          <p className="hint">
            Some lines use a font from this device. Export a print file to preserve those letter
            shapes on other devices.
          </p>
        )}
      </section>
      <section className="section contact-section">
        <h2>Contact details</h2>
        {!!contacts.length && (
          <div className="contact-list">
            {contacts.map(({ type, value }, i) => {
              const Icon = contactIcons[type]
              const label = contactNames[type]
              return (
                <div
                  key={type + contacts.slice(0, i).filter((c) => c.type === type).length}
                  className="field-box contact-input"
                >
                  <Icon size={16} />
                  <input
                    aria-label={label}
                    dir="auto"
                    id={'contact-' + i}
                    value={value}
                    maxLength={100}
                    placeholder={placeholders[type]}
                    inputMode={modes[type]}
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(e) =>
                      edit(
                        {
                          contacts: contacts.map((c, j) =>
                            j === i ? { type, value: e.target.value } : c,
                          ),
                        },
                        'contact-' + i,
                      )
                    }
                  />
                  <Menu.Root>
                    <Menu.Trigger
                      className="icon-button field-tools"
                      aria-label={label + ' options'}
                    >
                      <MoreHorizontal size={16} />
                    </Menu.Trigger>
                    <Menu.Portal>
                      <Menu.Content
                        align="end"
                        className="menu"
                        sideOffset={4}
                        collisionPadding={10}
                        onCloseAutoFocus={focusAfterMenu}
                      >
                        <Menu.Item disabled={i === 0} onSelect={() => shift(i, -1)}>
                          <ArrowUp size={15} />
                          Move up
                        </Menu.Item>
                        <Menu.Item
                          disabled={i === contacts.length - 1}
                          onSelect={() => shift(i, 1)}
                        >
                          <ArrowDown size={15} />
                          Move down
                        </Menu.Item>
                        <Menu.Separator />
                        <Menu.Item className="danger" onSelect={() => remove(i)}>
                          <Trash2 size={15} />
                          Remove field
                        </Menu.Item>
                      </Menu.Content>
                    </Menu.Portal>
                  </Menu.Root>
                </div>
              )
            })}
          </div>
        )}
        {(!showCompany || contacts.length < 5) && (
          <Menu.Root>
            <Menu.Trigger id="add-field" className="text-button add-field">
              <Plus size={16} />
              Add field
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content
                className="menu"
                sideOffset={5}
                align="start"
                onCloseAutoFocus={focusAfterMenu}
              >
                {!showCompany && (
                  <Menu.Item onSelect={() => add('company')}>
                    <Building2 size={15} />
                    Company
                  </Menu.Item>
                )}
                {contacts.length < 5 &&
                  more.map((id) => {
                    const Icon = contactIcons[id]
                    return (
                      <Menu.Item key={id} onSelect={() => add(id)}>
                        <Icon size={15} />
                        {contactNames[id]}
                      </Menu.Item>
                    )
                  })}
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>
        )}
      </section>
      <LogoEditor card={card} edit={edit} />
      <section className="section qr-section">
        <div className="row">
          <h2>QR code</h2>
          <Toggle checked={card.qr} label="Show QR code" onChange={(qr) => edit({ qr })} />
        </div>
        {card.qr && (
          <div className="qr-fields">
            <label className="field">
              <span>Destination</span>
              <Select
                label="QR code destination"
                value={card.qrMode}
                options={[
                  { id: 'website', label: 'Website' },
                  { id: 'vcard', label: 'Save contact (vCard)' },
                  { id: 'custom', label: 'Custom link or text' },
                ]}
                onChange={(qrMode) => edit({ qrMode })}
              />
            </label>
            {card.qrMode === 'custom' ? (
              <input
                aria-label="QR code link or text"
                value={card.qrValue}
                placeholder="Link or text"
                maxLength={500}
                onChange={(e) => edit({ qrValue: e.target.value }, 'qrValue')}
              />
            ) : card.qrMode === 'website' ? (
              <p className="hint url">
                {(websiteLink(card) ?? 'Check the website address in Contact details.') ||
                  'Add a website in Contact details.'}
              </p>
            ) : null}
            <Slider
              label="Code size"
              value={qr.side}
              unit="mm"
              min={14}
              max={qr.max}
              step={0.5}
              onChange={(qrSize) => edit({ qrSize }, 'qrSize')}
            />
            <div className="row">
              <p className="hint">
                {qrModule ? qrModule.toFixed(2) + ' mm per cell. ' : ''}Includes a clear border.
              </p>
              {card.qrSize !== undefined && (
                <button className="link" onClick={() => edit({ qrSize: undefined })}>
                  Auto size
                </button>
              )}
            </div>
          </div>
        )}
      </section>
    </>
  )
}
