import {
  Box,
  Mouse,
  Minus,
  Plus,
  RotateCcw,
  Maximize2,
  Minimize2,
  Focus,
  SquareDashedMousePointer,
  Ruler,
  Move,
  RotateCcwSquare,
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
import { clamp, fitOffset } from '../card/geometry'
import type { Point } from '../print/model'
import { pinchAnchor, zoomAround, type Anchor } from './gestures'
import { type Composition, type PlacedGroup } from '../card/compose'
import { alignDrag, type Guide } from './align'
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
  const touches = useRef(new Map<number, Point>())
  const pinch = useRef<{ start: Anchor; view: View } | undefined>(undefined)
  const paint = useRef<{ frame?: number; draw?: () => void }>({})
  const [frame, setFrame] = useState<Frame>({ w: 0, h: 0 })
  const [view, setView] = useState(initialView)
  const [moving, setMoving] = useState(false)
  const [guides, setGuides] = useState<Guide[]>()
  const [space, setSpace] = useState(false)
  const scale = fit(model, frame, flat).scale * view.zoom
  const left = frame.w / 2 + view.x - (card.width / 2) * scale
  const top = frame.h / 2 + view.y - (card.height / 2) * scale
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
    const resize = () => {
      const w = el.clientWidth,
        h = el.clientHeight
      setFrame((f) => (f.w === w && f.h === h ? f : { w, h }))
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    return () => {
      observer.disconnect()
      if (paint.current.frame !== undefined) cancelAnimationFrame(paint.current.frame)
    }
  }, [])
  useLayoutEffect(() => {
    if (!frame.w || !frame.h || !canvas.current) return
    const target = canvas.current
    const draw = () =>
      drawView(target, (ink.current ??= makeCanvas(1, 1)), model, frame, flat, view, !moving)
    // Consume the most recent pointer sample without repeatedly cancelling
    // the next paint when input arrives faster than the display refreshes.
    const pending = paint.current
    pending.draw = draw
    if (!moving) {
      if (pending.frame !== undefined) cancelAnimationFrame(pending.frame)
      pending.frame = undefined
      draw()
      return
    }
    pending.frame ??= requestAnimationFrame(() => {
      pending.frame = undefined
      pending.draw?.()
    })
  }, [frame, model, view, flat, moving])
  useEffect(() => {
    const el = root.current!
    let wheelTimer: number
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey && !e.altKey) return
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const x = e.clientX - rect.left - rect.width / 2
      const y = e.clientY - rect.top - rect.height / 2
      setMoving(true)
      setView((v) =>
        zoomAround(
          v,
          { w: rect.width, h: rect.height },
          { x, y, distance: 1 },
          { x, y, distance: Math.exp(-e.deltaY * 0.01) },
        ),
      )
      clearTimeout(wheelTimer)
      wheelTimer = window.setTimeout(() => {
        if (!drag.current && !pinch.current) setMoving(false)
      }, 110)
    }
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.code === 'Space' && (e.type === 'keyup' || e.target === el))
        setSpace(e.type === 'keydown')
    }
    const blur = () => {
      setSpace(false)
      setMoving(false)
      setGuides(undefined)
      drag.current = undefined
      pinch.current = undefined
      touches.current.clear()
    }
    el.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', key)
    window.addEventListener('blur', blur)
    return () => {
      clearTimeout(wheelTimer)
      el.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', key)
      window.removeEventListener('blur', blur)
    }
  }, [])
  const limitX = frame.w * 0.46,
    limitY = frame.h * 0.46
  function start(e: PointerEvent<HTMLElement>, group?: PlacedGroup) {
    if (group) e.stopPropagation()
    if (e.button === 2) return
    const el = root.current!
    if (e.pointerType === 'touch') {
      const points = touches.current
      if (e.isPrimary) points.clear()
      points.set(e.pointerId, [e.clientX, e.clientY])
      if (points.size >= 2) {
        e.currentTarget.setPointerCapture(e.pointerId)
        if (points.size === 2) {
          drag.current = undefined
          setGuides(undefined)
          pinch.current = { start: pinchAnchor(points, el.getBoundingClientRect()), view }
          setMoving(true)
        }
        return
      }
      // A 44 px touch area can cover the neighbours of a small line of text.
      // Prefer the closest actual outline box over an expanded hit area.
      if (flat) {
        const candidates = [...el.querySelectorAll<HTMLElement>('.drag-target')]
        let closest = Infinity
        candidates.forEach((target, i) => {
          const r = target.getBoundingClientRect()
          const dx = Math.max(0, r.left - e.clientX, e.clientX - r.right)
          const dy = Math.max(0, r.top - e.clientY, e.clientY - r.bottom)
          const d = Math.hypot(dx, dy)
          if (dx > Math.max(5, (44 - r.width) / 2) || dy > Math.max(5, (44 - r.height) / 2)) return
          if (d < closest || (d === closest && target === document.activeElement)) {
            closest = d
            group = groups[i]
          }
        })
      }
    }
    if (!e.isPrimary || drag.current) return
    if (space || e.button === 1 || e.shiftKey) group = undefined
    if (group) {
      e.preventDefault()
      el.querySelector<HTMLElement>('[data-group="' + group.id + '"]')?.focus({
        preventScroll: true,
      })
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      view,
      pan: space || e.shiftKey || e.button === 1 || flat,
      group,
      moved: false,
    }
  }
  function moveGroup(group: PlacedGroup, offset: Point, key: string) {
    const offsets = { ...card.offsets }
    if (offset.every((n) => Math.abs(n) < 1e-8)) {
      if (!offsets[group.id]) return
      delete offsets[group.id]
    } else {
      if (offsets[group.id]?.every((n, i) => n === offset[i])) return
      offsets[group.id] = offset
    }
    edit({ offsets }, key)
  }
  function move(e: PointerEvent<HTMLElement>) {
    const points = touches.current
    if (points.has(e.pointerId)) points.set(e.pointerId, [e.clientX, e.clientY])
    if (pinch.current && points.size >= 2) {
      const end = pinchAnchor(points, root.current!.getBoundingClientRect())
      setView(zoomAround(pinch.current.view, frame, pinch.current.start, end))
      return
    }
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 2) return
    d.moved = true
    const g = d.group
    if (g) {
      setMoving(true)
      const tolerance = e.altKey ? 0 : Math.min(0.8, (e.pointerType === 'touch' ? 6 : 4) / scale)
      const result = alignDrag(g, groups, card, [dx / scale, dy / scale], tolerance)
      setGuides(result.guides)
      moveGroup(g, result.offset, 'drag-' + g.id)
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
    touches.current.delete(e.pointerId)
    if (pinch.current && touches.current.size < 2) {
      pinch.current = undefined
      setMoving(false)
    }
    if (drag.current?.pointer !== e.pointerId) return
    drag.current = undefined
    setGuides(undefined)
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
            ? 'Flat view. Hold Alt while dragging to ignore guides. Arrow keys move elements by 1 mm, Alt by 0.1 mm or Shift by 5 mm. Home resets a position.'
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
          guides?.map(({ axis, at, from, to }) => {
            const length = (to - from) * scale + 16
            return (
              <i
                key={axis}
                className="alignment-guide"
                aria-hidden
                style={{
                  left: left + (axis === 0 ? at * scale : from * scale - 8),
                  top: top + (axis === 1 ? at * scale : from * scale - 8),
                  width: axis === 0 ? 1 : length,
                  height: axis === 1 ? 1 : length,
                }}
              />
            )
          })}
        {flat &&
          groups.map((g) => (
            <button
              key={g.id}
              data-group={g.id}
              data-conflict={g.conflict}
              className="drag-target"
              type="button"
              aria-label={'Move ' + groupLabels[g.id].toLowerCase()}
              aria-description={
                g.conflict &&
                (g.conflict === 'pattern'
                  ? 'May overlap the pattern.'
                  : 'May overlap another item.')
              }
              style={{
                left: left + g.x * scale,
                top: top + g.y * scale,
                width: g.w * scale,
                height: g.h * scale,
              }}
              onPointerDown={(e) => start(e, g)}
              onKeyDown={(e) => {
                const axis = axes[e.key]
                if (axis) {
                  e.preventDefault()
                  const step = e.altKey ? 0.1 : e.shiftKey ? 5 : 1
                  const offset = fitOffset(
                    g.min,
                    g.max,
                    [g.offset[0] + axis[0] * step, g.offset[1] + axis[1] * step],
                    g.innerRadius,
                  )
                  moveGroup(g, offset, 'nudge-' + g.id)
                }
                if (e.key === 'Home') {
                  e.preventDefault()
                  moveGroup(g, [0, 0], 'center-' + g.id)
                }
              }}
              onDoubleClick={(e) => {
                e.stopPropagation()
                moveGroup(g, [0, 0], 'center-' + g.id)
              }}
            >
              <span>
                {groupLabels[g.id]}
                {g.conflict && ' · Check overlap'}
              </span>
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
              <RotateCcwSquare size={15} />
              <span>
                Reset<span> layout</span>
              </span>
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
              {guides ? 'Alt to move freely' : 'Drag to position'}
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
            {changed ? <RotateCcw size={16} /> : <Focus size={17} />}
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
