import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Box,
  Boxes,
  Download,
  FileArchive,
  Image,
  Info,
  LoaderCircle,
  PenTool,
  RectangleHorizontal,
  type LucideIcon,
} from 'lucide-react'
import type { Card } from '../card/templates'
import { groupLabels, totalThickness } from '../card/templates'
import { testStrip } from '../card/testStrip'
import { makeSVG } from '../card/svg'
import type { Composition } from '../card/compose'
import { download, fileBase } from '../editor/projects'
import PrintWorker from '../editor/export.worker.ts?worker'
import type { PrintFormat, PrintModel } from '../print/model'
import type { Edit } from '../editor/history'
import { filamentPlan, filamentLabel } from '../print/materials'
import { layerChange } from '../print/layers'
import { ManualChange, PauseInstructions } from './LayerChange'
import { flatHeight, PNG_WIDTH, previewPNG } from '../viewer/preview'
import { ColorDots, SlotNumber } from './DesignPanel'
import { DetailCheck, TextWarning } from './DetailCheck'
import { Modal, Segmented, Select } from './Controls'
import { Thumbnail } from './Templates'

type Format = PrintFormat | 'png' | 'flat' | 'svg'
const formats: Record<Format, { icon: LucideIcon; title: string; ext: string; mime: string }> = {
  '3mf': { icon: Boxes, title: '3MF', ext: '3mf', mime: 'model/3mf' },
  stl: { icon: Box, title: 'STL', ext: 'stl', mime: 'model/stl' },
  parts: { icon: FileArchive, title: 'Separate STLs', ext: 'zip', mime: 'application/zip' },
  svg: { icon: PenTool, title: 'SVG artwork', ext: 'svg', mime: 'image/svg+xml' },
  png: { icon: Image, title: 'PNG preview', ext: 'png', mime: 'image/png' },
  flat: { icon: RectangleHorizontal, title: 'Flat PNG', ext: 'png', mime: 'image/png' },
}
export function ExportDialog({
  card,
  edit,
  composition,
  onClose,
  notify,
  initialTest = false,
}: {
  card: Card
  edit: Edit
  composition: Composition
  onClose: () => void
  notify: (msg: string) => void
  initialTest?: boolean
}) {
  const { fields, issues } = composition
  const [testing, setTesting] = useState(initialTest)
  const [selected, setSelected] = useState(
    fields.find((f) => f.id === 'contacts')?.id ?? fields[0]?.id,
  )
  const field = testing ? fields.find((f) => f.id === selected) : undefined
  const model = useMemo(
    () => (field ? testStrip(composition.model, field) : composition.model),
    [composition.model, field],
  )
  const multi = card.mode === 'multi'
  const swap = layerChange(model, card)
  const [chosen, setFormat] = useState<Format>(multi ? '3mf' : 'stl')
  const format = field ? (card.finish === 'inlay' ? '3mf' : 'stl') : chosen
  // A manual swap prints all raised artwork in one color, including the
  // contact icons. Keep the original three-color project for 3MF exports.
  const proof = useMemo(() => {
    if (!multi || format !== 'stl') return model
    const { base, text, accent } = model.colors
    const ink = model.art.text.length && base.toLowerCase() !== text.toLowerCase() ? text : accent
    return { ...model, colors: { base, text: ink, accent: ink } }
  }, [multi, model, format])
  const slots = filamentPlan(proof)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const worker = useRef<Worker | null>(null)
  const active = useRef(true)
  const print = format !== 'svg' && format !== 'png' && format !== 'flat'
  const options: Format[] = print
    ? multi
      ? card.finish === 'inlay'
        ? ['3mf', 'parts']
        : ['3mf', 'parts', 'stl']
      : ['stl', '3mf']
    : ['png', 'flat', 'svg']
  const descriptions: Record<Format, string> = {
    '3mf': multi
      ? 'One model with named parts. Confirm the filament slots in your slicer.'
      : 'One solid with dimensions and base color.',
    stl: swap?.artwork
      ? 'One solid. For a second color, ' +
        (swap.exact ? 'pause before layer ' : 'check the change near layer ') +
        swap.before +
        '.'
      : 'One solid for a single filament. Dimensions are in millimeters.',
    parts: 'An aligned part per color. Load the files together as one multipart object.',
    png: `A ${PNG_WIDTH} × 1500 image of your card in the studio view.`,
    flat: `A straight-on ${PNG_WIDTH} × ${flatHeight(model)} image with a transparent background.`,
    svg: 'A flat vector drawing with outlined lettering and the design palette.',
  }
  const { ext, mime } = formats[format]
  const suffix = field
    ? '-' + field.id + '-test'
    : format === 'parts'
      ? '-parts'
      : format === 'flat'
        ? '-flat'
        : ''
  const filename = fileBase(card) + suffix + '.' + ext
  const blocked = print && issues.some((i) => i.level === 'error')
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
      worker.current?.terminate()
    }
  }, [])
  const fail = (message: string) => {
    if (!active.current) return
    worker.current?.terminate()
    worker.current = null
    setBusy(false)
    setError(message)
  }
  const save = (blob: Blob) => {
    // Canvas encoders can finish after Escape closes this particular dialog.
    if (!active.current) return
    download(blob, filename)
    notify('Download started for ' + filename)
    onClose()
  }
  async function submit() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (format === 'png' || format === 'flat')
        return save(await previewPNG(model, format === 'flat'))
      if (format === 'svg')
        return save(new Blob([makeSVG({ ...model, mode: 'multi' })], { type: mime }))
      const job = new PrintWorker()
      worker.current = job
      job.onmessage = ({ data }) => {
        if (data.error) fail(data.error)
        else save(new Blob([data.bytes], { type: mime }))
      }
      job.onerror = () => fail('The print engine could not start. Reload the page and try again.')
      job.postMessage({ model, format })
    } catch (e) {
      fail(e instanceof Error ? e.message : 'The download could not start. Try again.')
    }
  }
  return (
    <Modal title="Export card" className="export-modal" onClose={onClose}>
      <div className="modal-body">
        <div className="export-summary">
          <ColorDots colors={slots.map((f) => f.color)} />
          <span>
            {model.width} × {model.height} × {totalThickness(model)} mm
          </span>
          <span>
            {card.finish === 'inlay'
              ? 'Flush inlay'
              : card.finish === 'raised'
                ? 'Raised'
                : 'Engraved'}
          </span>
        </div>
        <Segmented
          label="Export type"
          value={field ? 'test' : print ? 'print' : 'image'}
          items={[
            { id: 'print', label: '3D print' },
            ...(fields.length ? [{ id: 'test', label: 'Test strip' }] : []),
            { id: 'image', label: 'Image' },
          ]}
          onChange={(id) => {
            if (!busy) {
              setError('')
              setTesting(id === 'test')
              if (id !== 'test') setFormat(id === 'print' ? (multi ? '3mf' : 'stl') : 'png')
            }
          }}
        />
        {field ? (
          <div className="strip-proof">
            <label className="field">
              <span>Text to test</span>
              <Select
                label="Text to test"
                disabled={busy}
                value={field.id}
                options={fields.map(({ id }) => ({ id, label: groupLabels[id] }))}
                onChange={setSelected}
              />
            </label>
            <div className="strip-art">
              <Thumbnail card={proof} width={830} />
            </div>
            <p className="hint">
              The {ext.toUpperCase()} keeps the exact letter size and depth. Use the same slicer
              settings as the full card.
            </p>
          </div>
        ) : (
          <div className="format-list" role="group" aria-label="File format">
            {options.map((id) => {
              const { icon: Icon, title } = formats[id]
              return (
                <button
                  key={id}
                  disabled={busy}
                  className="format"
                  aria-pressed={format === id}
                  onClick={() => {
                    setFormat(id)
                    setError('')
                  }}
                >
                  <Icon size={21} />
                  <span>
                    <strong>{title}</strong>
                    <small>{descriptions[id]}</small>
                  </span>
                  <i />
                </button>
              )
            })}
          </div>
        )}
        {multi && (format === '3mf' || format === 'parts') && (
          <div className="slot-map">
            <h3>Filament slots</h3>
            <ol>
              {slots.map((slot) => (
                <li key={slot.index}>
                  <SlotNumber slot={slot} />
                  <div>
                    {filamentLabel(slot)}
                    <small>{slot.color.toUpperCase()}</small>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}
        {format === 'stl' && !blocked && (
          <ManualChange compact model={model} card={card} edit={edit} />
        )}
        {issues
          .filter((i) => print || i.level === 'error')
          .map((i) => (
            <p key={i.message} className={'notice ' + i.level}>
              <Info size={15} />
              {i.message}
            </p>
          ))}
        {print && !blocked && composition.lettering.length > 0 && (
          <TextWarning composition={composition} lineWidth={card.lineWidth} field={field} />
        )}
        {print && !blocked && (
          <DetailCheck
            model={format === 'stl' && multi ? { ...model, mode: 'single' } : model}
            lineWidth={card.lineWidth}
            disabled={busy}
          />
        )}
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
      </div>
      <div className="modal-footer">
        <span className="filename truncate">{filename}</span>
        <button className="button primary" disabled={busy || blocked} onClick={submit}>
          {busy ? (
            <>
              <LoaderCircle className="spinner" size={17} />
              Preparing file…
            </>
          ) : (
            <>
              <Download size={17} />
              Download {ext.toUpperCase()}
            </>
          )}
        </button>
      </div>
    </Modal>
  )
}

export function PrintGuide({
  card,
  model,
  onClose,
  onSettings,
}: {
  card: Card
  model: PrintModel
  onClose: () => void
  onSettings: () => void
}) {
  const plan = layerChange(model, card)
  return (
    <Modal title="Print guide" className="guide" onClose={onClose}>
      <div className="modal-body">
        <section>
          <h3>Choose a finish</h3>
          <p>
            Raised details work in both color modes. For a smooth front, choose multicolor and flush
            inlay. Engraving cuts details into a single-color card.
          </p>
          <div className="section-diagrams">
            {(['Raised', 'Engraved', 'Flush inlay'] as const).map((name, i) => (
              <figure key={name}>
                <svg viewBox="0 0 118 48" fill="none" aria-hidden>
                  <path
                    fill="#343437"
                    d={i === 0 ? 'M10 20H108V38H10Z' : 'M10 12H29V22H44V12H59V22H87V12H108V38H10Z'}
                  />
                  {i !== 1 && (
                    <g fill="#ff6024">
                      <rect x={29} y={i === 0 ? 10 : 12} width={15} height={10} />
                      <rect x={59} y={i === 0 ? 10 : 12} width={28} height={10} />
                    </g>
                  )}
                </svg>
                <figcaption>{name}</figcaption>
              </figure>
            ))}
          </div>
        </section>
        <section>
          <h3>Load the model</h3>
          <p>
            Use STL for one filament. For multicolor, open the 3MF as a single assembly and assign
            the base, text and accent to the right spools. If your slicer merges the parts, download
            separate STLs and import them together.
          </p>
        </section>
        <section>
          <h3>Change color with one nozzle</h3>
          <p>
            Choose Raised and download the STL. All raised details use the second filament. In
            Print, match the first layer and regular layer heights to your slicer.
          </p>
          {plan && <PauseInstructions plan={plan} />}
          {!!plan?.artwork && (
            <p>
              With {card.layerHeight} mm layers and a {card.firstLayerHeight} mm first layer, look
              for the first raised details at Z {plan.artworkZ} mm. In OrcaSlicer Preview,
              right-click that layer on the slider and add a pause. Re-slice and confirm the change
              before printing. This assumes fixed layers and no raft.
            </p>
          )}
        </section>
        <section>
          <h3>Keep small text legible</h3>
          <p>
            In Print, turn on Strengthen text and match the outer wall width in your slicer. Use
            Export test strip to try the smallest line at its real size. Place the smooth back on
            the bed. If you see gaps in Preview, try Arachne walls or enlarge the text.
          </p>
          {plan && (
            <p>
              For a raised STL, export the sliced G-code from OrcaSlicer. Open Print → Check sliced
              G-code to inspect each raised layer and verify the pause. The file stays on your
              device.
            </p>
          )}
          <p>
            Print one sample first. For a QR code, use high contrast and scan the sample before
            printing a batch.
          </p>
        </section>
      </div>
      <div className="modal-footer">
        <button className="button secondary" onClick={onSettings}>
          Print settings
        </button>
        <button className="button primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  )
}
