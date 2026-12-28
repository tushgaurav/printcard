import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FileSearch,
  Info,
  LoaderCircle,
  Upload,
} from 'lucide-react'
import { compose, type Composition } from '../card/compose'
import type { Card } from '../card/templates'
import type { Bounds } from '../card/geometry'
import { testStrip } from '../card/testStrip'
import { layerChange, type LayerChange } from '../print/layers'
import type { LetterCheck } from '../print/letterCoverage'
import { MAX_SLICE_BYTES, type SliceReport, type ToolLayer } from '../print/sliced'
import type { SliceTask } from '../editor/slice.worker'
import SliceWorker from '../editor/slice.worker.ts?worker&inline'
import { IconButton, Modal } from './Controls'
import { Stack } from './LayerChange'
import { ZoomablePreview } from './ZoomablePreview'

type Props = { card: Card; composition: Composition }
type Result = { report: SliceReport; letters?: LetterCheck; original: boolean }
type Reply = Result | { error: string }
const failed = 'Could not read this file. Choose a plain .gcode file from OrcaSlicer.'

function Toolpaths({
  report,
  layer,
  marks,
}: {
  report: SliceReport
  layer: ToolLayer
  marks?: Bounds[]
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const el = canvas.current!
    const scale = Math.min(40, 3200 / Math.max(report.width, report.height))
    el.width = Math.round(report.width * scale)
    el.height = Math.round(report.height * scale)
    const ctx = el.getContext('2d')!
    ctx.scale(scale, scale)
    ctx.strokeStyle = '#fcf9ee'
    ctx.lineCap = 'round'
    const p = layer.paths
    for (let i = 0; i < p.length; i += 5) {
      ctx.lineWidth = p[i + 4]
      ctx.beginPath()
      ctx.moveTo(p[i], p[i + 1])
      ctx.lineTo(p[i + 2], p[i + 3])
      ctx.stroke()
    }
    ctx.strokeStyle = '#ff6434'
    ctx.lineWidth = 0.16
    for (const { x, y, w, h } of marks ?? []) {
      ctx.strokeRect(x - 0.18, y - 0.18, w + 0.36, h + 0.36)
    }
  }, [layer, marks, report])
  return <canvas ref={canvas} aria-hidden />
}

function SlicePreview({
  report,
  letters,
  original,
  estimate,
}: Result & { estimate: LayerChange | null }) {
  const [index, setIndex] = useState(0)
  const [show, setShow] = useState(true)
  const { layers, pauses, baseZ, generator } = report
  const before = layers[0].number
  const differs =
    estimate &&
    (!estimate.artwork ||
      estimate.before !== before ||
      Math.abs(estimate.artworkZ - layers[0].z) > 0.0005)
  const found = pauses.includes(before)
  const others = pauses.filter((n) => n !== before)
  const layer = layers[index]
  const total = layers.at(-1)!.number
  const marks = letters?.gaps[index]
  return (
    <>
      <div className="pause-instructions" role="status">
        <Stack plan={{ total, after: before - 1 }} />
        <div>
          <strong>
            {found ? 'Pause detected' : 'Pause'} before layer {before}
          </strong>
          <span>
            After layer {before - 1} at {baseZ} mm · Artwork starts at Z {layers[0].z} mm
          </span>
          {differs && <span>The editor estimate differs. Use layer {before} for this file.</span>}
        </div>
      </div>
      {others.length > 0 ? (
        <p className="notice" role="alert">
          <Info size={15} />
          {found ? 'Also found' : 'Found'} a pause before {others.length === 1 ? 'layer' : 'layers'}{' '}
          {others.join(', ')}.{' '}
          {found
            ? `For one color change, keep only the pause at layer ${before}.`
            : others.length === 1
              ? `For the color change, move it to layer ${before} (Z ${layers[0].z} mm) in your slicer.`
              : `For one color change, set a single pause at layer ${before} in your slicer.`}
        </p>
      ) : !found ? (
        <p className="hint slice-advice">
          No pause detected. To change color, add a pause at layer {before} in your slicer and
          export again.
        </p>
      ) : null}
      <ZoomablePreview
        label="Sliced layer preview"
        aspect={report.width / report.height}
        controls={
          <div className="slice-layers">
            <IconButton
              label="Previous artwork layer"
              disabled={index === 0}
              onClick={() => setIndex(index - 1)}
            >
              <ChevronLeft size={16} />
            </IconButton>
            <span aria-live="polite">
              Layer {layer.number} of {total}
              <span>Z {layer.z} mm</span>
            </span>
            <IconButton
              label="Next artwork layer"
              disabled={index === layers.length - 1}
              onClick={() => setIndex(index + 1)}
            >
              <ChevronRight size={16} />
            </IconButton>
          </div>
        }
      >
        <Toolpaths report={report} layer={layer} marks={show ? marks : undefined} />
      </ZoomablePreview>
      <div className="row detail-results">
        <p role="status">
          {!marks ? (
            <>Paths only · No matching lettering in the open card</>
          ) : marks.length ? (
            <>
              <i />
              Possible gaps in {marks.length} {marks.length === 1 ? 'character' : 'characters'}
            </>
          ) : (
            <>
              <Check size={16} />
              No large gaps detected in the lettering
            </>
          )}
        </p>
        {!!marks?.length && (
          <button className="link" aria-pressed={show} onClick={() => setShow(!show)}>
            {show ? 'Hide marks' : 'Show marks'}
          </button>
        )}
      </div>
      <p className="hint">
        {generator && (generator === 'classic' ? 'Classic walls. ' : 'Arachne walls. ')}
        {original
          ? 'This file matches the lighter lettering. Re-export the STL with Strengthen text on, then slice again.'
          : marks?.length
            ? generator === 'arachne'
              ? 'Try larger type or a bolder font, then slice again.'
              : 'Try Arachne walls and slice again. Enlarge any letters that still have gaps.'
            : 'Zoom in to check the paths. This preview estimates line width and can’t predict adhesion or flow.'}
      </p>
    </>
  )
}

function FileCheck({ card, composition, onClose }: Props & { onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [file, setFile] = useState<File>()
  const [result, setResult] = useState<Reply>()
  const selectFile = (next?: File) => {
    if (!next) return
    setResult(undefined)
    setFile(next)
  }
  useEffect(() => {
    if (!file) return
    if (file.size > MAX_SLICE_BYTES) {
      setResult({ error: 'Choose a G-code file up to 16 MB.' })
      return
    }
    // In a local HTML document WebKit cannot reliably read a File cloned
    // into a worker. Read the bytes asynchronously here and transfer them.
    const reader = new FileReader()
    let worker: Worker | undefined
    const fail = () => {
      setResult({ error: failed })
      worker?.terminate()
    }
    reader.onerror = fail
    reader.onload = () => {
      try {
        const bytes = reader.result as ArrayBuffer
        const { model, fields, lettering } = composition
        const { width, height } = model
        const references = [
          { width, height, letters: lettering },
          ...fields.map((field) => {
            const strip = testStrip(model, field)
            return { width: strip.width, height: strip.height, letters: strip.art.text }
          }),
        ]
        const original = card.strengthenText
          ? { width, height, letters: compose({ ...card, strengthenText: false }).lettering }
          : undefined
        worker = new SliceWorker()
        worker.onmessage = ({ data }: MessageEvent<Reply>) => {
          setResult(data)
          worker?.terminate()
        }
        worker.onerror = fail
        worker.postMessage({ bytes, references, original } satisfies SliceTask, [bytes])
      } catch {
        fail()
      }
    }
    reader.readAsArrayBuffer(file)
    return () => {
      reader.abort()
      worker?.terminate()
    }
  }, [file, card, composition])

  const loaded = result && 'report' in result
  return (
    <Modal
      title="Check sliced G-code"
      className={loaded ? 'slice-modal detail-modal' : 'slice-modal'}
      onClose={onClose}
    >
      <div className="modal-body">
        <input
          type="file"
          ref={input}
          accept=".gcode,.gco,.g"
          hidden
          onChange={(e) => {
            selectFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        {loaded ? (
          <>
            <div className="row slice-file">
              <span className="truncate" title={file?.name}>
                {file?.name}
              </span>
              <button className="link" onClick={() => input.current?.click()}>
                Change file
              </button>
            </div>
            <SlicePreview {...result} estimate={layerChange(composition.model, card)} />
          </>
        ) : (
          <>
            <p className="slice-intro">
              Find the color change layer and check for missing strokes. In OrcaSlicer, slice one
              raised card or test strip face up, without a raft or supports.
            </p>
            {file && !result ? (
              <div role="status" className="slice-drop">
                <LoaderCircle className="spinner" size={22} />
                Reading print paths…
              </div>
            ) : (
              <button
                className="slice-drop"
                data-over={dragging}
                onClick={() => input.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragging(false)
                  selectFile(e.dataTransfer.files[0])
                }}
              >
                <Upload size={22} />
                Choose a G-code file
                <span>or drop a .gcode file here · Up to 16 MB</span>
              </button>
            )}
            {result && 'error' in result && (
              <p role="alert" className="error-text">
                {result.error}
              </p>
            )}
            <p className="hint">
              Your file stays on this device. PrintCard only reads the paths and pause commands.
            </p>
          </>
        )}
      </div>
    </Modal>
  )
}

export function SlicedCheck({ card, composition }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        className="text-button"
        onClick={(e) => {
          e.currentTarget.focus({ preventScroll: true })
          setOpen(true)
        }}
      >
        <FileSearch size={16} />
        Check sliced G-code
      </button>
      {open && <FileCheck card={card} composition={composition} onClose={() => setOpen(false)} />}
    </>
  )
}
