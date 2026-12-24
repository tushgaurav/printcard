import { useState, type ReactNode } from 'react'
import { Info } from 'lucide-react'
import { layerChange, type LayerChange } from '../print/layers'
import type { PrintModel } from '../print/model'
import type { PanelProps } from './ContentPanel'
import { NumberInput } from './Controls'

export function Stack({ plan }: { plan: Pick<LayerChange, 'total' | 'after'> }) {
  // Keep the layer boundary readable even with unusually thin layers.
  const h = 32 / plan.total
  const y = 36 - plan.after * h
  return (
    <svg className="layer-stack" aria-hidden viewBox="0 0 56 40">
      <rect x="3" y={y} width="43" height={36 - y} fill="#343538" rx="1.4" />
      <g fill="#f45b24">
        <rect x="8" y="4" width="10" height={y - 4} rx="1.1" />
        <rect x="27" y="4" width="15" height={y - 4} rx="1.1" />
        <path d={`M47 ${y}l7 -4v8z`} />
      </g>
      {h >= 2 &&
        Array.from({ length: plan.total - 1 }, (_, i) => (
          <path
            key={i}
            d={`M3 ${36 - (i + 1) * h}h43`}
            stroke="white"
            strokeWidth={i + 1 === plan.after ? 1.5 : 0.85}
          />
        ))}
    </svg>
  )
}

export function PauseInstructions({ plan }: { plan: LayerChange }) {
  if (!plan.artwork)
    return (
      <p className="notice" role="status">
        <Info size={15} /> The raised details may disappear at this layer height. Increase the
        artwork height before adding a pause.
      </p>
    )
  return (
    <div className="pause-instructions" role="status" aria-live="polite">
      <Stack plan={plan} />
      <div>
        <strong>
          {plan.exact ? 'Pause' : 'Estimated pause'} before layer {plan.before}
        </strong>
        <span>
          After layer {plan.after} at {plan.baseZ} mm
        </span>
      </div>
    </div>
  )
}

type Props = PanelProps & { model: PrintModel; compact?: boolean; children?: ReactNode }

export function ManualChange({ model, card, edit, compact, children }: Props) {
  const [open, setOpen] = useState(false)
  const plan = layerChange(model, card)
  if (!plan) return null
  const { fit } = plan
  return (
    <section className={compact ? 'manual-change compact' : 'section manual-change'}>
      <div className="row">
        {compact ? <h3>Manual filament change</h3> : <h2>Single-nozzle print</h2>}
        {compact && (
          <button className="link small" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Done' : 'Edit layers'}
          </button>
        )}
      </div>
      {(!compact || open) && (
        <div className="custom-size layer-inputs">
          <label>
            Layer height
            <NumberInput
              label="Layer height"
              unit="mm"
              value={card.layerHeight}
              min={0.04}
              max={0.6}
              step={0.01}
              onChange={(layerHeight) => edit({ layerHeight }, 'layerHeight')}
            />
          </label>
          <label>
            First layer
            <NumberInput
              label="First layer height"
              unit="mm"
              value={card.firstLayerHeight}
              min={0.04}
              max={0.6}
              step={0.01}
              onChange={(firstLayerHeight) => edit({ firstLayerHeight }, 'firstLayerHeight')}
            />
          </label>
        </div>
      )}
      <PauseInstructions plan={plan} />
      {!!plan.artwork && (
        <p className="hint">
          {compact && !open
            ? `${card.layerHeight} mm layers, ${card.firstLayerHeight} mm first layer. `
            : 'For two colors, use the STL. All raised details use the second filament. '}
          Add a pause in your slicer at the first artwork layer (Z {plan.artworkZ} mm). Use fixed
          layers and no raft.
        </p>
      )}
      {(!plan.exact || plan.artwork === 1) && plan.artwork > 0 && (
        <p className="notice">
          <Info size={15} />
          {!plan.exact
            ? 'The base ends between layers. Check where the lettering starts in the sliced preview.'
            : 'Only one layer of artwork. Increase the height for a stronger second color.'}
        </p>
      )}
      {fit && (!compact || open) && (
        <button className="link fit-layers" onClick={() => edit(fit)}>
          Fit to layers · {fit.thickness} mm base + {fit.relief} mm artwork
        </button>
      )}
      {children}
    </section>
  )
}
