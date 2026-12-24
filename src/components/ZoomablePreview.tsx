import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Minus, Plus } from 'lucide-react'
import { clamp } from '../card/geometry'
import { IconButton } from './Controls'

export function ZoomablePreview({
  label,
  aspect,
  controls,
  children,
}: {
  label: string
  aspect: number
  controls: ReactNode
  children: ReactNode
}) {
  const [zoom, setZoom] = useState(1)
  const pane = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const focus = useRef({ x: 0.5, y: 0.5 })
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
    <>
      <div className="row detail-toolbar">
        {controls}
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
        style={{ aspectRatio: aspect, maxWidth: 52 * aspect + 'dvh' }}
        role="region"
        aria-label={label}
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
        <div className="detail-sheet" style={{ width: zoom * 100 + '%', height: zoom * 100 + '%' }}>
          {children}
        </div>
      </div>
    </>
  )
}
