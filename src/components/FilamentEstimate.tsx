import { useState } from 'react'
import { Weight } from 'lucide-react'
import { usePrintAnalysis } from '../editor/usePrintAnalysis'
import { filamentLabel, filamentPlan, filamentUsage } from '../print/materials'
import type { PrintModel } from '../print/model'
import { Modal, NumberInput } from './Controls'
import { SlotNumber } from './DesignPanel'

const amount = (value: number) => (value < 0.01 ? '<0.01' : value.toFixed(2))

function EstimateDialog({ model, onClose }: { model: PrintModel; onClose: () => void }) {
  const [cards, setCards] = useState(1)
  const [diameter, setDiameter] = useState(1.75)
  const [density, setDensity] = useState(1.24)
  const report = usePrintAnalysis(model, { format: 'volumes' })
  const usage = (volume: number) => filamentUsage(volume, cards, diameter, density)
  const pending = !report
  const slots = report?.volumes ?? filamentPlan(model).map((f) => ({ ...f, volume: 0 }))
  const total = usage(slots.reduce((sum, slot) => sum + slot.volume, 0))
  const length = (meters: number) => (pending ? '–' : amount(meters) + ' m')
  const mass = (grams: number) =>
    pending ? '–' : grams >= 1000 ? amount(grams / 1000) + ' kg' : amount(grams) + ' g'
  return (
    <Modal title="Filament estimate" className="estimate-modal" onClose={onClose}>
      <div className="modal-body">
        <div className="estimate-inputs">
          <label>
            Cards
            <NumberInput
              label="Cards"
              unit=""
              min={1}
              max={9999}
              step={1}
              value={cards}
              onChange={setCards}
            />
          </label>
          <label>
            Diameter
            <NumberInput
              label="Filament diameter"
              unit="mm"
              min={0.5}
              max={5}
              step={0.01}
              arrowStep={0.05}
              value={diameter}
              onChange={setDiameter}
            />
          </label>
          <label>
            Density
            <NumberInput
              label="Filament density"
              unit="g/cm³"
              min={0.1}
              max={20}
              step={0.01}
              value={density}
              onChange={setDensity}
            />
          </label>
        </div>
        {report?.error ? (
          <p role="alert" className="error-text">
            {report.error}
          </p>
        ) : (
          <table
            className="estimate-table"
            aria-busy={pending}
            aria-label="Estimated filament by slot"
          >
            <thead>
              <tr>
                <th scope="col">Filament</th>
                <th scope="col">Length</th>
                <th scope="col">Weight</th>
              </tr>
            </thead>
            <tbody>
              {slots.map((slot) => {
                const { grams, meters } = usage(slot.volume)
                return (
                  <tr key={slot.index}>
                    <th scope="row">
                      <div>
                        <SlotNumber slot={slot} />
                        {model.mode === 'single' ? 'Whole card' : filamentLabel(slot)}
                      </div>
                    </th>
                    <td>{length(meters)}</td>
                    <td>{mass(grams)}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot aria-live="polite">
              <tr>
                <th scope="row">
                  {cards} {cards === 1 ? 'card' : 'cards'}
                </th>
                <td>{length(total.meters)}</td>
                <td>{mass(total.grams)}</td>
              </tr>
            </tfoot>
          </table>
        )}
        <p className="hint">
          Based on solid models with the same density and diameter for every color. Check your
          slicer for infill, brims and purge waste.
        </p>
      </div>
      <div className="modal-footer">
        <button className="button primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  )
}

export function FilamentEstimate({ model }: { model: PrintModel }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        className="text-button"
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true })
          setOpen(true)
        }}
      >
        <Weight size={16} />
        Estimate filament
      </button>
      {open && <EstimateDialog model={model} onClose={() => setOpen(false)} />}
    </>
  )
}
