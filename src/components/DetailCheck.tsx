import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, LoaderCircle, Minus, Plus, ScanLine } from 'lucide-react'
import { pathString } from '../card/svg'
import { clamp } from '../card/geometry'
import type { PrintModel, Shape } from '../print/model'
import { IconButton, Modal, NumberInput } from './Controls'

type Report = { highlights: Shape[]; error?: never } | { error: string; highlights?: never }

function useReport(model: PrintModel, width: number) {
  const [report, setReport] = useState<Report>()
  useEffect(() => {
    setReport(undefined)
    let job: Worker | undefined
    const fail = () =>
      setReport({ error: 'Could not check the top layer. Try reloading the page.' })
    const timer = window.setTimeout(() => {
      try {
        job = new Worker(new URL('../editor/export.worker.ts', import.meta.url), { type: 'module' })
        job.onmessage = ({ data }: MessageEvent<Report>) => {
          setReport(data)
          job?.terminate()
        }
        job.onerror = fail
        job.postMessage({ model, format: 'detail', width })
      } catch {
        fail()
      }
    }, 80)
    return () => {
      window.clearTimeout(timer)
      job?.terminate()
    }
  }, [model, width])
  return report
}

function CheckDialog({ model, onClose }: { model: PrintModel; onClose: () => void }) {
  const [width, setWidth] = useState(0.3)
  const [zoom, setZoom] = useState(1)
  const [show, setShow] = useState(true)
  const report = useReport(model, width)
  const clip = useId()
  const pane = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const focus = useRef({ x: 0.5, y: 0.5 })
  const { width: w, height: h, radius } = model
  const artwork = useMemo(() => [...model.art.accent, ...model.art.text].map(pathString), [model])
  const marks = useMemo(() => report?.highlights?.map(pathString), [report])
  const changeZoom = (level: number, x?: number, y?: number) => {
    const el = pane.current!
    focus.current = {
      x: (el.scrollLeft + (x ?? el.clientWidth / 2)) / el.scrollWidth,
      y: (el.scrollTop + (y ?? el.clientHeight / 2)) / el.scrollHeight,
    }
    setZoom(clamp(level, 1, 5))
  }
  useLayoutEffect(() => {
    const el = pane.current!
    el.scrollLeft = focus.current.x * el.scrollWidth - el.clientWidth / 2
    el.scrollTop = focus.current.y * el.scrollHeight - el.clientHeight / 2
  }, [zoom])
  return (
    <Modal title="Fine detail check" className="detail-modal" onClose={onClose}>
      <div className="modal-body">
        <div className="row detail-toolbar">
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
          <div className="detail-zoom">
            <IconButton label="Zoom out" disabled={zoom === 1} onClick={() => changeZoom(zoom - 1)}>
              <Minus size={16} />
            </IconButton>
            <button aria-label={zoom * 100 + '%, fit card'} onClick={() => changeZoom(1)}>
              {zoom * 100}%
            </button>
            <IconButton label="Zoom in" disabled={zoom === 5} onClick={() => changeZoom(zoom + 1)}>
              <Plus size={16} />
            </IconButton>
          </div>
        </div>
        <div
          ref={pane}
          className="detail-viewport"
          data-zoomed={zoom > 1}
          style={{ aspectRatio: w / h }}
          role="region"
          aria-label="Top layer preview"
          tabIndex={zoom > 1 ? 0 : -1}
          onDoubleClick={(e) => {
            const bounds = e.currentTarget.getBoundingClientRect()
            changeZoom(zoom === 1 ? 3 : 1, e.clientX - bounds.left, e.clientY - bounds.top)
          }}
          onPointerDown={(e) => {
            if (zoom === 1 || e.pointerType === 'touch' || e.button !== 0) return
            const el = e.currentTarget
            el.setPointerCapture(e.pointerId)
            drag.current = { x: el.scrollLeft + e.clientX, y: el.scrollTop + e.clientY }
          }}
          onPointerMove={(e) => {
            if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
            e.currentTarget.scrollLeft = drag.current.x - e.clientX
            e.currentTarget.scrollTop = drag.current.y - e.clientY
          }}
          onLostPointerCapture={() => {
            drag.current = null
          }}
        >
          <svg
            style={{ width: zoom * 100 + '%', height: zoom * 100 + '%' }}
            viewBox={[-1, -1, w + 2, h + 2].join(' ')}
            fillRule="evenodd"
            aria-hidden
          >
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
        </div>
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
          Set your slicer’s minimum line width.{' '}
          {model.finish === 'engraved'
            ? 'This checks the material left between engraved cuts.'
            : 'This checks each filament on the top layer.'}{' '}
          Highlighted areas may print poorly. Confirm the result in your slicer.
        </p>
      </div>
    </Modal>
  )
}

export function DetailCheck({ model, disabled }: { model: PrintModel; disabled?: boolean }) {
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
      {open && <CheckDialog model={model} onClose={() => setOpen(false)} />}
    </>
  )
}
