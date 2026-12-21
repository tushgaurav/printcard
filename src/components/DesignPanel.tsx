import { useState } from 'react'
import { Check, ChevronDown, Pipette, RotateCcw } from 'lucide-react'
import {
  detailFonts,
  fontNames,
  getTemplate,
  paletteFor,
  swapLayout,
  templates,
  type FontId,
  type Palette,
} from '../card/templates'
import type { Filament } from '../print/materials'
import { fontFiles } from '../card/type'
import { cardAsset } from '../card/assets'
import { luminance } from '../card/geometry'
import { ClosePanel, Panel, Segmented, Select, Slider, Toggle } from './Controls'
import type { PanelProps } from './ContentPanel'

const swatches = [
  '#faf9f4',
  '#dadcdd',
  '#97999e',
  '#555861',
  '#242527',
  '#101010',
  '#ffa5be',
  '#f64368',
  '#df2935',
  '#a0112d',
  '#76234a',
  '#582615',
  '#f4ce9a',
  '#ffd52a',
  '#ffa12c',
  '#ff6024',
  '#c14b29',
  '#884a23',
  '#d3f492',
  '#a0e645',
  '#12b373',
  '#2f7041',
  '#153d31',
  '#144142',
  '#ace1fa',
  '#45cdc3',
  '#15a2f0',
  '#204be8',
  '#193369',
  '#0a2434',
  '#f8c7db',
  '#c5b2ff',
  '#af77f1',
  '#7640dc',
  '#41239c',
  '#36174d',
]

export function SlotNumber({ slot }: { slot: Filament }) {
  return (
    <span
      className="slot-number"
      style={{
        backgroundColor: slot.color,
        color: luminance(slot.color) > 0.18 ? 'black' : 'white',
      }}
    >
      {slot.index}
    </span>
  )
}

export function ColorDots({
  colors,
  mono = false,
}: {
  colors: Palette | string[]
  mono?: boolean
}) {
  return (
    <span className="filaments" aria-hidden>
      {[
        ...new Set(
          Array.isArray(colors)
            ? colors
            : mono
              ? [colors.base]
              : [colors.base, colors.text, colors.accent],
        ),
      ].map((hex) => (
        <i key={hex} style={{ backgroundColor: hex }} />
      ))}
    </span>
  )
}

export function PrintMode({ card, edit }: PanelProps) {
  return (
    <Segmented
      label="Print mode"
      value={card.mode}
      onChange={(mode) => {
        if (card.mode !== mode) edit({ mode, finish: 'raised' })
      }}
      items={[
        {
          id: 'multi',
          label: (
            <>
              <ColorDots colors={paletteFor(card)} />
              Multicolor
            </>
          ),
        },
        {
          id: 'single',
          label: (
            <>
              <ColorDots colors={card.colors} mono />
              Single color
            </>
          ),
        },
      ]}
    />
  )
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (color: string) => void
}) {
  const [draft, setDraft] = useState<string>()
  const selected = value.toLowerCase()
  const commit = (raw: string) => {
    const hex = raw.trim().replace(/^#/, '')
    if (/^[0-9a-f]{6}$/i.test(hex)) onChange('#' + hex.toLowerCase())
    else if (/^[0-9a-f]{3}$/i.test(hex))
      onChange('#' + hex.replace(/./g, (c) => c + c).toLowerCase())
    setDraft(undefined)
  }
  return (
    <div className="row color-field">
      <span>{label}</span>
      <Panel
        label={label + ' color'}
        align="end"
        className="color-popover"
        trigger={
          <button
            className="field-box color-trigger"
            aria-label={'Set ' + label.toLowerCase() + ' color, ' + value}
          >
            <i style={{ backgroundColor: value }} />
            {value.toUpperCase()}
            <ChevronDown size={14} />
          </button>
        }
      >
        <h3>{label} color</h3>
        <div className="swatches">
          {swatches.map((hex) => (
            <button
              key={hex}
              aria-label={hex}
              type="button"
              style={{ backgroundColor: hex, color: luminance(hex) > 0.38 ? 'black' : 'white' }}
              aria-pressed={selected === hex}
              onClick={() => {
                setDraft(undefined)
                onChange(hex)
              }}
            >
              {selected === hex && <Check size={15} strokeWidth={2.5} />}
            </button>
          ))}
        </div>
        <div className="row color-value">
          <label>
            <span>Hex</span>
            <input
              aria-label={label + ' hex'}
              value={draft ?? value.toUpperCase()}
              maxLength={7}
              spellCheck={false}
              onChange={(e) => {
                setDraft(e.target.value)
                if (/^#?[0-9a-f]{6}$/i.test(e.target.value)) commit(e.target.value)
              }}
              onBlur={(e) => commit(e.target.value)}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
            />
          </label>
          <label className="button secondary custom-color">
            <Pipette size={15} />
            Pick
            <input
              type="color"
              aria-label={label + ' color picker'}
              value={value}
              onChange={(e) => onChange(e.target.value)}
            />
          </label>
        </div>
      </Panel>
    </div>
  )
}

export function DesignPanel({
  card,
  edit,
  usesSystemType,
}: PanelProps & { usesSystemType: boolean }) {
  const template = getTemplate(card.template)
  const multi = card.mode === 'multi'
  return (
    <>
      <section className="section">
        <div className="row">
          <h2>Filament colors</h2>
          <button className="link" onClick={() => edit({ colors: template.colors })}>
            <RotateCcw size={13} />
            Reset
          </button>
        </div>
        <PrintMode card={card} edit={edit} />
        <div className="color-fields">
          {(['base', 'text', 'accent'] as const)
            .filter((id) => id === 'base' || (multi && (id !== 'accent' || !card.linkColors)))
            .map((id) => (
              <ColorField
                key={id}
                label={
                  {
                    base: 'Card base',
                    text: card.linkColors ? 'Text & accent' : 'Text',
                    accent: 'Accent',
                  }[id]
                }
                value={card.colors[id]}
                onChange={(color) =>
                  edit({ colors: { ...card.colors, [id]: color } }, 'color-' + id)
                }
              />
            ))}
        </div>
        {multi && (
          <div className="row control-row">
            <span>Link text and accent colors</span>
            <Toggle
              label="Link text and accent colors"
              checked={card.linkColors}
              onChange={(linkColors) => edit({ linkColors })}
            />
          </div>
        )}
        {multi && (
          <div className="palette-options">
            {templates.slice(0, 10).map((t) => (
              <button
                key={t.id}
                aria-label={t.name + ' palette'}
                onClick={() => edit({ colors: t.colors })}
                aria-pressed={
                  t.colors.base === card.colors.base &&
                  t.colors.text === card.colors.text &&
                  t.colors.accent === card.colors.accent
                }
                style={{
                  background:
                    'linear-gradient(115deg,' +
                    t.colors.base +
                    ' 51%,' +
                    t.colors.text +
                    ' 51% 72%,' +
                    (card.linkColors ? t.colors.text : t.colors.accent) +
                    ' 72%)',
                }}
              />
            ))}
          </div>
        )}
      </section>
      <section className="section">
        <h2>Typography</h2>
        {usesSystemType && (
          <p className="hint">
            Lines with characters outside these fonts use this device’s fonts. You can still change
            their size and layout.
          </p>
        )}
        <div className="field">
          <span>Name font</span>
          <Panel
            label="Name font"
            className="font-menu"
            trigger={
              <button
                className="field-box font-trigger"
                aria-label={'Name font, ' + fontNames[card.font]}
              >
                <span style={{ fontFamily: 'cf-' + card.font }}>{fontNames[card.font]}</span>
                <ChevronDown size={15} />
              </button>
            }
          >
            {(Object.keys(fontNames) as FontId[]).map((id) => (
              <ClosePanel key={id} asChild>
                <button
                  aria-pressed={card.font === id}
                  style={{ fontFamily: 'cf-' + id }}
                  onClick={() => edit({ font: id })}
                >
                  {fontNames[id]}
                  {id === card.font && <Check size={16} />}
                </button>
              </ClosePanel>
            ))}
          </Panel>
        </div>
        <Slider
          label="Name size"
          value={card.nameSize}
          min={50}
          max={160}
          step={5}
          unit="%"
          onChange={(nameSize) => edit({ nameSize }, 'nameSize')}
        />
        <div className="field">
          <span>Name layout</span>
          <Segmented
            label="Name layout"
            value={card.nameLines}
            onChange={(nameLines) => edit({ nameLines })}
            items={[
              { id: 'auto', label: 'Auto' },
              { id: 'one', label: 'One line' },
              { id: 'two', label: 'Two lines' },
            ]}
          />
        </div>
        <label className="field">
          <span>Details font</span>
          <Select
            label="Details font"
            value={card.bodyFont}
            options={detailFonts}
            onChange={(bodyFont) => edit({ bodyFont })}
          />
        </label>
        <Slider
          label="Details size"
          value={card.bodySize}
          min={60}
          max={135}
          step={5}
          unit="%"
          onChange={(bodySize) => edit({ bodySize }, 'bodySize')}
        />
        <p className="hint">
          Auto wraps long names at a space. Text scales down to fit the available room.
        </p>
      </section>
      <section className="section">
        <h2>Artwork</h2>
        {(template.layout !== 'center' || card.qr) && (
          <div className="row control-row">
            <span>Swap sides</span>
            <Toggle
              label="Swap sides"
              checked={card.swapSides}
              onChange={() => edit(swapLayout(card))}
            />
          </div>
        )}
        {template.id !== 'plain' && (
          <div className="row control-row">
            <span>Template pattern</span>
            <Toggle
              label="Template pattern"
              checked={card.pattern && !card.qr}
              disabled={card.qr}
              onChange={(pattern) => edit({ pattern })}
            />
          </div>
        )}
        {card.qr && <p className="hint">Turn off the QR code to show the pattern.</p>}
        <div className="row control-row">
          <span>Contact icons</span>
          <Toggle
            label="Contact icons"
            checked={card.contactIcons}
            onChange={(contactIcons) => edit({ contactIcons })}
          />
        </div>
        {card.logoEnabled && (
          <>
            {multi && !card.linkColors && (
              <label className="field">
                <span>Logo color</span>
                <Select
                  label="Logo color"
                  value={card.logoInk}
                  options={[
                    { id: 'accent', label: 'Accent' },
                    { id: 'text', label: 'Text' },
                  ]}
                  onChange={(logoInk) => edit({ logoInk })}
                />
              </label>
            )}
            <Slider
              label="Logo size"
              value={card.logoSize}
              min={40}
              max={200}
              unit="%"
              step={5}
              onChange={(logoSize) => edit({ logoSize }, 'logoSize')}
            />
          </>
        )}
      </section>
    </>
  )
}
export const fontStyles = (Object.keys(fontNames) as FontId[])
  .map(
    (id) =>
      '@font-face{font-family:cf-' +
      id +
      ';font-display:swap;src:url("' +
      cardAsset('/type/' + fontFiles[id] + '.woff') +
      '") format("woff");}',
  )
  .join('')
