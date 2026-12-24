import { useId, useMemo, useState } from 'react'
import { Check, Info, LoaderCircle, ScanLine } from 'lucide-react'
import { pathString } from '../card/svg'
import { bounds, signedArea } from '../card/geometry'
import type { Composition, TextField } from '../card/compose'
import { groupLabels } from '../card/templates'
import type { PrintModel } from '../print/model'
import { usePrintAnalysis } from '../editor/usePrintAnalysis'
import { Modal, NumberInput } from './Controls'
import { ZoomablePreview } from './ZoomablePreview'

type CheckProps = { model: PrintModel; lineWidth: number }

/** Inspect just the characters, independently of the logo, QR, icons and
 * pattern. Tiny serif tips still appear in the full visual check. */
export function TextWarning({
  composition,
  lineWidth,
  field: sample,
}: {
  composition: Composition
  lineWidth: number
  field?: TextField
}) {
  const { model, groups } = composition
  const lettering = sample?.art.text ?? composition.lettering
  const letters = useMemo<PrintModel>(
    () => ({
      ...model,
      mode: 'single',
      finish: 'raised',
      art: { text: lettering, accent: [] },
    }),
    [model, lettering],
  )
  const report = usePrintAnalysis(letters, { format: 'detail', width: lineWidth })
  const risk = report?.highlights?.find((s) => {
    const box = bounds([s])
    return (
      Math.max(box.w, box.h) > 1.6 * lineWidth ||
      Math.abs(s.reduce((sum, ring) => sum + signedArea(ring), 0)) > lineWidth ** 2 * 0.5
    )
  })
  if (!risk) return null
  const { x, y, w, h } = bounds([risk])
  const field = groups.find(
    (g) =>
      g.id !== 'qr' &&
      g.id !== 'logo' &&
      x + w / 2 >= g.x &&
      x + w / 2 <= g.x + g.w &&
      y + h / 2 >= g.y &&
      y + h / 2 <= g.y + g.h,
  )
  return (
    <p role="status" className="notice">
      <Info size={15} />
      <span>
        Thin strokes in {field ? 'the ' + groupLabels[field.id].toLowerCase() : 'your text'} may
        break at {lineWidth} mm.{' '}
        {field?.id === 'name'
          ? 'Try a bolder name font or two lines.'
          : 'Enlarge the details or shorten the line.'}{' '}
        Check the sliced letters before printing.
      </span>
    </p>
  )
}

function CheckDialog({ model, lineWidth, onClose }: CheckProps & { onClose: () => void }) {
  const [width, setWidth] = useState(lineWidth)
  const [show, setShow] = useState(true)
  const report = usePrintAnalysis(model, { format: 'detail', width })
  const clip = useId()
  const { width: w, height: h, radius } = model
  const artwork = useMemo(() => [...model.art.accent, ...model.art.text].map(pathString), [model])
  const marks = useMemo(() => report?.highlights?.map(pathString), [report])
  return (
    <Modal title="Fine detail check" className="detail-modal" onClose={onClose}>
      <div className="modal-body">
        <ZoomablePreview
          label="Top layer preview"
          aspect={w / h}
          controls={
            <label>
              Line width
              <NumberInput
                label="Line width"
                value={width}
                min={0.05}
                max={2}
                step={0.01}
                arrowStep={0.05}
                unit="mm"
                onChange={setWidth}
              />
            </label>
          }
        >
          <svg viewBox={[-1, -1, w + 2, h + 2].join(' ')} fillRule="evenodd" aria-hidden>
            <defs>
              <clipPath id={clip}>
                <rect width={w} height={h} rx={radius} />
              </clipPath>
            </defs>
            <rect
              width={w}
              height={h}
              rx={radius}
              fill="white"
              stroke="#d7d9dd"
              strokeWidth=".12"
            />
            <g clipPath={'url(#' + clip + ')'}>
              <g fill="#44474e">
                {artwork.map((d, i) => (
                  <path key={i} d={d} />
                ))}
              </g>
              {show && marks?.length ? (
                <g
                  fill="#f1351b"
                  stroke="#ff3617"
                  strokeLinejoin="round"
                  strokeWidth=".17"
                  className="thin-sections"
                >
                  {marks.map((d, i) => (
                    <path key={i} d={d} />
                  ))}
                </g>
              ) : null}
            </g>
          </svg>
        </ZoomablePreview>
        <div className="row detail-results">
          <p role="status">
            {report?.error ? (
              report.error
            ) : !marks ? (
              <>
                <LoaderCircle className="spinner" size={15} /> Checking top layer…
              </>
            ) : marks.length ? (
              <>
                <i /> Narrow areas at {width} mm
              </>
            ) : (
              <>
                <Check size={16} /> No narrow areas detected at {width} mm
              </>
            )}
          </p>
          {marks?.length ? (
            <button className="link" aria-pressed={show} onClick={() => setShow(!show)}>
              {show ? 'Hide marks' : 'Show marks'}
            </button>
          ) : null}
        </div>
        <p className="hint">
          Match your slicer’s line width.{' '}
          {model.finish === 'engraved'
            ? 'This checks the material left between engraved cuts.'
            : 'This checks each filament on the top layer.'}{' '}
          For broken letters, try the Arachne wall generator and check the sliced layers.
        </p>
      </div>
    </Modal>
  )
}

export function DetailCheck({ model, lineWidth, disabled }: CheckProps & { disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        className="text-button check-details"
        disabled={disabled}
        onClick={(e) => {
          // WebKit leaves a pointer-activated button unfocused. Let the
          // nested dialog return focus to this control when it closes.
          e.currentTarget.focus({ preventScroll: true })
          setOpen(true)
        }}
      >
        <ScanLine size={16} />
        Check fine details
      </button>
      {open && <CheckDialog model={model} lineWidth={lineWidth} onClose={() => setOpen(false)} />}
    </>
  )
}
