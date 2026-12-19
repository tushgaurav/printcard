import type { Point, Ring, Shape } from '../print/model'

export const TAU = Math.PI * 2
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))
export const samples = (count: number, fn: (t: number, i: number) => Point): Ring =>
  Array.from({ length: count }, (_, i) => fn(i / count, i))
export const mapShapes = (shapes: Shape[], fn: (p: Point) => Point) =>
  shapes.map((shape) => shape.map((ring) => ring.map(fn)))
export const transform = (shapes: Shape[], x: number, y: number, sx = 1, sy = sx) =>
  mapShapes(shapes, ([px, py]) => [px * sx + x, py * sy + y])

export function rect(x: number, y: number, w: number, h: number): Ring {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ]
}

export function ellipse(
  x: number,
  y: number,
  rx: number,
  ry = rx,
  angle = 0,
  n = Math.max(20, Math.ceil(Math.sqrt(Math.max(rx, ry)) * 20)),
): Ring {
  const c = Math.cos(angle),
    s = Math.sin(angle)
  return samples(n, (t) => {
    const dx = rx * Math.cos(t * TAU),
      dy = ry * Math.sin(t * TAU)
    return [x + dx * c - dy * s, y + dx * s + dy * c]
  })
}

export function rotate(loop: Ring, a: number, cx = 0, cy = 0): Ring {
  const c = Math.cos(a),
    s = Math.sin(a)
  return loop.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c])
}

export function roundedRect(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  steps = 10,
): Ring {
  r = Math.min(r, w / 2, h / 2)
  if (r <= 0) return rect(x, y, w, h)
  const ring: Ring = []
  for (let i = 0; i < 4; i++) {
    const cx = x + (i === 0 || i === 3 ? w - r : r)
    const cy = y + (i < 2 ? h - r : r)
    for (let j = 0; j <= steps; j++) {
      const a = ((i + j / steps) * Math.PI) / 2
      const p: Point = [cx + Math.cos(a) * r, cy + Math.sin(a) * r]
      if (!ring.length || !samePoint(ring[ring.length - 1], p)) ring.push(p)
    }
  }
  if (samePoint(ring[0], ring[ring.length - 1])) ring.pop()
  return ring
}

export const samePoint = (a: Point, b: Point) =>
  Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 0.00001

/** Offset both sides of a sampled centreline, preserving its physical stroke width. */
export function line(points: Ring, width: number, loop = false): Shape {
  const side = (dir: number) =>
    points.map(([x, y], i): Point => {
      const a = points[i - 1] ?? (loop ? points[points.length - 1] : points[i])
      const b = points[i + 1] ?? (loop ? points[0] : points[i])
      const dx = b[0] - a[0],
        dy = b[1] - a[1]
      const k = (width * 0.5 * dir) / (Math.hypot(dx, dy) || 1)
      return [x - dy * k, y + dx * k]
    })
  return loop ? [side(1), side(-1)] : [[...side(1), ...side(-1).reverse()]]
}

export function bounds(shapes: Shape[]) {
  let x = Infinity,
    y = Infinity,
    right = -Infinity,
    bottom = -Infinity
  for (const shape of shapes)
    for (const ring of shape)
      for (const [px, py] of ring) {
        x = Math.min(x, px)
        y = Math.min(y, py)
        right = Math.max(right, px)
        bottom = Math.max(bottom, py)
      }
  return { x, y, w: right - x, h: bottom - y }
}
export type Bounds = ReturnType<typeof bounds>

export function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string) {
  const la = luminance(a),
    lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}
