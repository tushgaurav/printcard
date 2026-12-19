import { clamp } from '../card/geometry'
import type { View, Frame } from './preview'
import type { Point } from '../print/model'

export function pinchAnchor(points: Map<number, Point>, rect: DOMRect) {
  const [[x, y], [x2, y2]] = Array.from(points.values())
  return {
    x: (x + x2 - rect.width) / 2 - rect.left,
    y: (y + y2 - rect.height) / 2 - rect.top,
    distance: Math.max(1, Math.hypot(x - x2, y - y2)),
  }
}

export type Anchor = ReturnType<typeof pinchAnchor>

/** Anchor the zoom at the content under the fingers or trackpad cursor. */
export function zoomAround(view: View, frame: Frame, start: Anchor, end: Anchor): View {
  const zoom = clamp((view.zoom * end.distance) / start.distance, 0.5, 2.5)
  const ratio = zoom / view.zoom
  return {
    ...view,
    zoom,
    x: clamp(end.x - (start.x - view.x) * ratio, -frame.w * 0.46, frame.w * 0.46),
    y: clamp(end.y - (start.y - view.y) * ratio, -frame.h * 0.46, frame.h * 0.46),
  }
}
