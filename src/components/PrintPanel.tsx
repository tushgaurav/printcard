import { useState } from 'react'
import { BookOpen, ChevronRight, Info, RectangleHorizontal } from 'lucide-react'
import { cardSizes, totalThickness, maxRelief } from '../card/templates'
import type { Composition } from '../card/compose'
import { NumberInput, Segmented, Select, Slider, Toggle } from './Controls'
import { PrintMode } from './DesignPanel'
import { DetailCheck, TextWarning } from './DetailCheck'
import { FilamentEstimate } from './FilamentEstimate'
import type { PanelProps } from './ContentPanel'
import type { Finish } from '../print/model'
import { ManualChange } from './LayerChange'
import { SlicedCheck } from './SlicedCheck'

const finishDetails: Record<Finish, string> = {
  raised:
    'Artwork stands above the base. Link the text and accent in Design to preview two colors.',
  inlay:
    'A flush inlay needs multiple filaments in the same layer. Choose Raised for a single-nozzle color change.',
  engraved: 'Artwork is cut into the base. Choose Raised to change filament above the base.',
}

export function PrintPanel({
  card,
  edit,
  composition,
  onGuide,
  onTest,
}: PanelProps & { composition: Composition; onGuide: () => void; onTest: () => void }) {
  const [custom, setCustom] = useState(false)
  const preset = cardSizes.findIndex((s) => s.width === card.width && s.height === card.height)
  const single = card.mode === 'single'
  const reliefMax = maxRelief(card.thickness)
  const heightLabel =
    card.finish === 'raised'
      ? 'Artwork height'
      : card.finish === 'inlay'
        ? 'Inlay depth'
        : 'Engraving depth'
  return (
    <>
      <section className="section">
        <h2>Print mode</h2>
        <PrintMode card={card} edit={edit} />
        <div className="field">
          <span>Finish</span>
          <Segmented
            label="Finish"
            value={card.finish}
            onChange={(finish) => edit({ finish })}
            items={[
              { id: 'raised', label: 'Raised' },
              single
                ? { id: 'engraved', label: 'Engraved' }
                : { id: 'inlay', label: 'Flush inlay' },
            ]}
          />
        </div>
        <p className="hint">
          {single && card.finish === 'raised'
            ? 'Artwork stands above the card. The raised edges catch light and cast shadows.'
            : finishDetails[card.finish]}
        </p>
      </section>
      <ManualChange card={card} edit={edit} model={composition.model}>
        <SlicedCheck card={card} composition={composition} />
      </ManualChange>
      <section className="section">
        <div className="row">
          <h2>Strengthen text</h2>
          <Toggle
            label="Strengthen text"
            checked={card.strengthenText}
            onChange={(strengthenText) => edit({ strengthenText })}
          />
        </div>
        <label className="row control-row">
          Outer wall width
          <NumberInput
            label="Outer wall width"
            value={card.lineWidth}
            min={0.1}
            max={1}
            unit="mm"
            step={0.01}
            onChange={(lineWidth) => edit({ lineWidth }, 'lineWidth')}
          />
        </label>
        <p className="hint">
          {card.strengthenText
            ? 'Thickens fine strokes and wraps long contact lines when space allows.'
            : 'Turn on to thicken fine strokes and give small letters more room.'}{' '}
          Match the outer wall width in your slicer. Try Arachne for small letters.
        </p>
        {composition.lettering.length > 0 && (
          <TextWarning composition={composition} lineWidth={card.lineWidth} />
        )}
        <DetailCheck model={composition.model} lineWidth={card.lineWidth} />
        {composition.fields.length > 0 && (
          <button className="text-button" onClick={onTest}>
            <RectangleHorizontal size={16} /> Export test strip
            <ChevronRight size={15} />
          </button>
        )}
      </section>
      <section className="section">
        <h2>Dimensions</h2>
        <label className="field">
          <span>Card size</span>
          <Select
            label="Card size"
            value={custom || preset === -1 ? 'custom' : String(preset)}
            onChange={(value) => {
              setCustom(value === 'custom')
              if (value !== 'custom') {
                const { width, height } = cardSizes[+value]
                edit({ width, height, offsets: {} })
              }
            }}
            options={[
              ...cardSizes.map((s, i) => ({
                id: String(i),
                label: s.name + '  (' + s.width + ' × ' + s.height + ' mm)',
              })),
              { id: 'custom', label: 'Custom size' },
            ]}
          />
        </label>
        {(custom || preset === -1) && (
          <div className="custom-size">
            <label>
              Width
              <NumberInput
                label="Width"
                min={55}
                max={110}
                value={card.width}
                unit="mm"
                step={0.01}
                arrowStep={0.5}
                onChange={(width) => edit({ width }, 'width')}
              />
            </label>
            <label>
              Height
              <NumberInput
                label="Height"
                min={40}
                max={75}
                value={card.height}
                unit="mm"
                step={0.01}
                arrowStep={0.5}
                onChange={(height) => edit({ height }, 'height')}
              />
            </label>
          </div>
        )}
        <Slider
          label="Corner radius"
          unit="mm"
          min={0}
          max={12}
          step={0.5}
          value={card.radius}
          onChange={(radius) => edit({ radius }, 'radius')}
        />
        <Slider
          label="Base thickness"
          unit="mm"
          min={0.6}
          max={4}
          step={0.01}
          arrowStep={0.1}
          value={card.thickness}
          onChange={(thickness) => edit({ thickness }, 'thickness')}
        />
        <Slider
          label={heightLabel}
          unit="mm"
          min={0.1}
          max={reliefMax}
          step={0.01}
          arrowStep={0.1}
          value={composition.model.relief}
          onChange={(relief) => edit({ relief }, 'relief')}
        />
        {card.relief > reliefMax && (
          <p className="hint">
            {heightLabel} is limited to {reliefMax} mm by the thin base. Increase the base thickness
            to restore {card.relief} mm.
          </p>
        )}
        <div className="row total-height">
          <span>Total thickness</span>
          <strong>{totalThickness(composition.model)} mm</strong>
        </div>
      </section>
      <section className="section">
        <h2>Before printing</h2>
        {composition.issues.map(({ level, message }) => (
          <p className={'hint notice ' + level} key={message}>
            <Info size={15} />
            {message}
          </p>
        ))}
        <p className="hint">
          Print flat with the artwork facing up. Inspect small details in your slicer before
          starting the print.
        </p>
        <FilamentEstimate model={composition.model} />
        <button className="text-button" onClick={onGuide}>
          <BookOpen size={16} />
          Print guide
          <ChevronRight size={15} />
        </button>
      </section>
    </>
  )
}
