import {
  Box,
  Mouse,
  Minus,
  Plus,
  RotateCcw,
  Maximize2,
  Minimize2,
  Scan,
  SquareDashedMousePointer,
  Ruler,
  Move,
  Undo2,
  Hand,
} from 'lucide-react'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type KeyboardEvent,
} from 'react'
import { groupLabels, totalThickness, type Card } from '../card/templates'
import { clamp } from '../card/geometry'
import { type Composition, type PlacedGroup } from '../card/compose'
import { IconButton, Segmented } from '../components/Controls'
import { initialView, fit, drawView, type Frame, type View } from './preview'
import { studio } from './projection'
import { makeCanvas } from './render'

type Drag = {
  pointer: number
  x: number
  y: number
  view: View
  pan: boolean
  group?: PlacedGroup
  moved: boolean
}
export type StageProps = {
  composition: Composition
  card: Card
  edit: (patch: Partial<Card>, key?: string) => void
  flat: boolean
  onFlat: (flat: boolean) => void
  expanded: boolean
  onExpand: () => void
}

export function Stage({ composition, card, edit, flat, onFlat, expanded, onExpand }: StageProps) {
  const { model, groups } = composition
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const ink = useRef<HTMLCanvasElement | null>(null)
  const drag = useRef<Drag | undefined>(undefined)
  const [frame, setFrame] = useState<Frame>({ w: 0, h: 0 })
  const [view, setView] = useState(initialView)
  const [moving, setMoving] = useState(false)
  const [space, setSpace] = useState(false)
  const scale = fit(model, frame, flat).scale * view.zoom
  const zoomTo = (zoom: number) =>
    setView((v) => ({
      ...v,
      zoom: clamp(Math.round(zoom * 100) / 100, 0.5, 2.5),
      ...(zoom <= 1 ? { x: 0, y: 0 } : {}),
    }))
  const reset = () => setView(initialView)
  const changeMode = (next: boolean) => {
    if (flat !== next) {
      reset()
      onFlat(next)
    }
  }

  useLayoutEffect(() => {
    const el = root.current!
    const resize = () => setFrame({ w: el.clientWidth, h: el.clientHeight })
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (!frame.w || !frame.h || !canvas.current) return
    const target = canvas.current
    const draw = () =>
      drawView(target, (ink.current ??= makeCanvas(1, 1)), model, frame, flat, view, !moving)
    if (!moving) {
      draw()
      return
    }
    const raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [frame, model, view, flat, moving])
  useEffect(() => {
    const el = root.current!
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey && !e.altKey) return
      e.preventDefault()
      setView((v) => ({ ...v, zoom: clamp(v.zoom * Math.exp(-e.deltaY * 0.01), 0.5, 2.5) }))
    }
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.code === 'Space' && (e.type === 'keyup' || e.target === el))
        setSpace(e.type === 'keydown')
    }
    const blur = () => {
      setSpace(false)
      setMoving(false)
      drag.current = undefined
    }
    el.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', key)
    window.addEventListener('blur', blur)
    return () => {
      el.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', key)
      window.removeEventListener('blur', blur)
    }
  }, [])
  const limitX = frame.w * 0.46,
    limitY = frame.h * 0.46
  function start(e: PointerEvent<HTMLElement>, group?: PlacedGroup) {
    if (!e.isPrimary || drag.current || e.button === 2) return
    if (group) e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      view,
      pan: space || e.shiftKey || e.button === 1 || flat,
      group: space ? undefined : group,
      moved: false,
    }
  }
  function moveGroup(group: PlacedGroup, x: number, y: number, key: string) {
    const dx = clamp(Math.round(x * 10) / 10, group.min[0], group.max[0])
    const dy = clamp(Math.round(y * 10) / 10, group.min[1], group.max[1])
    edit({ offsets: { ...card.offsets, [group.id]: [dx, dy] } }, key)
  }
  function move(e: PointerEvent<HTMLElement>) {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 2) return
    d.moved = true
    const g = d.group
    if (g) {
      moveGroup(g, g.offset[0] + dx / scale, g.offset[1] + dy / scale, 'drag-' + g.id)
      return
    }
    setMoving(true)
    if (d.pan) {
      setView({
        ...d.view,
        x: clamp(d.view.x + dx, -limitX, limitX),
        y: clamp(d.view.y + dy, -limitY, limitY),
      })
      return
    }
    const s = Math.min(1.1, 440 / Math.max(250, frame.w * 0.76))
    const camera = d.view.camera
    setView({
      ...d.view,
      camera: {
        yaw: camera.yaw + dx * s,
        pitch: clamp(camera.pitch - dy * s, -88, 88),
        roll: camera.roll,
      },
    })
  }
  function end(e: PointerEvent<HTMLElement>) {
    if (drag.current?.pointer !== e.pointerId) return
    drag.current = undefined
    setMoving(false)
  }
  function keyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.target !== e.currentTarget) return
    const axis = axes[e.key]
    if (axis) {
      e.preventDefault()
      if (flat || e.shiftKey) {
        setView({
          ...view,
          x: clamp(view.x + 16 * axis[0], -limitX, limitX),
          y: clamp(view.y + 16 * axis[1], -limitY, limitY),
        })
      } else {
        const { camera } = view
        setView({
          ...view,
          camera: {
            ...camera,
            yaw: camera.yaw + 8 * axis[0],
            pitch: clamp(camera.pitch - 8 * axis[1], -88, 88),
          },
        })
      }
      return
    }
    if (e.key === '+' || e.key === '=') zoomTo(view.zoom + 0.1)
    if (e.key === '-') zoomTo(view.zoom - 0.1)
    if (e.key === 'Home' || e.key === '0') reset()
    if (e.code === 'Space') e.preventDefault()
  }
  const changed = !!view.x || !!view.y || view.zoom !== 1 || view.camera !== studio
  return (
    <section className={'stage' + (expanded ? ' expanded' : '')} aria-label="Card preview">
      <div
        ref={root}
        className={
          'canvas-area' +
          (moving ? ' moving' : '') +
          (flat ? ' flat' : '') +
          (space ? ' panning' : '')
        }
        role="group"
        aria-label={
          flat
            ? 'Flat view. Drag elements or focus them and use arrow keys.'
            : '3D card. Drag or use arrow keys to rotate. Shift and drag to pan. Press Home to reset.'
        }
        tabIndex={0}
        onPointerDown={(e) => start(e)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
        onKeyDown={keyDown}
        onDoubleClick={reset}
      >
        <canvas ref={canvas} aria-label={'Preview for ' + (card.name || card.title)} role="img" />
        {flat &&
          groups.map((g) => (
            <button
              key={g.id}
              className="drag-target"
              type="button"
              aria-label={'Move ' + groupLabels[g.id].toLowerCase()}
              style={{
                left: frame.w / 2 + view.x + (g.x - card.width / 2) * scale,
                top: frame.h / 2 + view.y + (g.y - card.height / 2) * scale,
                width: g.w * scale,
                height: g.h * scale,
              }}
              onPointerDown={(e) => start(e, g)}
              onKeyDown={(e) => {
                const axis = axes[e.key]
                if (axis) {
                  e.preventDefault()
                  const step = e.shiftKey ? 1 : 0.1
                  moveGroup(
                    g,
                    g.offset[0] + axis[0] * step,
                    g.offset[1] + axis[1] * step,
                    'nudge-' + g.id,
                  )
                }
                if (e.key === 'Home' || e.key === 'Enter') moveGroup(g, 0, 0, 'center-' + g.id)
              }}
              onDoubleClick={(e) => {
                e.stopPropagation()
                moveGroup(g, 0, 0, 'center-' + g.id)
              }}
            >
              <span>{groupLabels[g.id]}</span>
            </button>
          ))}
      </div>
      <div className="stage-top">
        <Segmented
          className="view-switch floating"
          label="View"
          value={flat ? 'flat' : '3d'}
          onChange={(v) => changeMode(v === 'flat')}
          items={[
            {
              id: '3d',
              label: (
                <>
                  <Box size={16} />
                  3D view
                </>
              ),
            },
            {
              id: 'flat',
              label: (
                <>
                  <SquareDashedMousePointer size={16} />
                  Flat view
                </>
              ),
            },
          ]}
        />
        <div className="inline-actions">
          {flat && Object.keys(card.offsets).length > 0 && (
            <button className="button floating reset-layout" onClick={() => edit({ offsets: {} })}>
              <Undo2 size={15} />
              Reset layout
            </button>
          )}
          <IconButton
            className="floating fullscreen"
            label={expanded ? 'Exit full screen' : 'Full screen'}
            side="bottom"
            onClick={onExpand}
          >
            {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          </IconButton>
        </div>
      </div>
      <div className="stage-bottom">
        <span className="dimension-caption">
          <Ruler size={16} />
          {model.width} × {model.height} × {totalThickness(model)} mm
        </span>
        <span className="gesture-hint">
          {flat ? (
            <>
              <Move size={15} />
              Drag to position
            </>
          ) : space ? (
            <>
              <Hand size={15} />
              Drag to pan
            </>
          ) : (
            <>
              <Mouse size={15} />
              Drag to rotate
            </>
          )}
        </span>
        <div className="zoom floating">
          <IconButton
            label="Zoom out"
            onClick={() => zoomTo(view.zoom - 0.1)}
            disabled={view.zoom <= 0.5}
          >
            <Minus size={16} />
          </IconButton>
          <button
            className="zoom-level"
            aria-label={Math.round(view.zoom * 100) + '%, reset zoom'}
            onClick={() => zoomTo(1)}
          >
            {Math.round(view.zoom * 100)}%
          </button>
          <IconButton
            label="Zoom in"
            onClick={() => zoomTo(view.zoom + 0.1)}
            disabled={view.zoom >= 2.5}
          >
            <Plus size={16} />
          </IconButton>
          <i className="divider" />
          <IconButton label="Reset view" onClick={reset}>
            {changed ? <RotateCcw size={16} /> : <Scan size={17} />}
          </IconButton>
        </div>
      </div>
    </section>
  )
}
const axes: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}
