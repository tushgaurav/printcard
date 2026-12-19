import type { Point, Shape } from '../print/model'
import { bounds, clamp, rect, rotate, signedArea, touchesBox, transform } from './geometry'
import { traceLettering } from './logoTrace'

const em = 160
const pad = 5
const runs = new Map<string, Shape | null>()
const coverage = new Map<string, boolean>()

/** A glyph can have a normal advance even when the OS has substituted a
 * missing-letter box. Check the pixels against known missing characters.
 * Everything stays in memory and the shape cache is bounded. */
function available(ctx: CanvasRenderingContext2D, char: string) {
  if (coverage.has(char)) return coverage.get(char)
  if (char === '\u200c' || char === '\u200d') return true
  if (!/[\p{L}\p{M}\p{N}\p{P}\p{Zs}]/u.test(char)) return false
  if (/\p{Zs}/u.test(char)) return true
  ctx.font = '700 36px system-ui, sans-serif'
  const ink = (value: string) => {
    ctx.clearRect(0, 0, 96, 72)
    ctx.fillText(value, 14, 50)
    return ctx.getImageData(0, 0, 96, 72).data
  }
  const sample = ink(char)
  const ok =
    sample.some((v) => v > 0) &&
    ['\u0378', '\uffff', '\ufffd'].every((missing) => {
      const empty = ink(missing)
      for (let i = 3; i < empty.length; i += 4) if (sample[i] !== empty[i]) return true
      return false
    })
  if (coverage.size >= 512) coverage.clear()
  coverage.set(char, ok)
  return ok
}

/** Shape an entire line using the browser's text engine, so cursive joining,
 * vowel placement and bidirectional ordering are resolved before tracing. */
function outline(text: string, missing: Set<string>): Shape | null {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx || ![...missing].every((c) => available(ctx, c))) return null
  const first = text.match(/\p{L}/u)?.[0] ?? ''
  const rtl =
    /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u.test(
      first,
    )
  function setup(context: CanvasRenderingContext2D) {
    context.font = '700 ' + em + 'px system-ui, sans-serif'
    context.direction = rtl ? 'rtl' : 'ltr'
    context.textAlign = 'left'
    context.textBaseline = 'alphabetic'
  }
  setup(ctx)
  const m = ctx.measureText(text)
  const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight
  const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
  if (!(w > 0 && h > 0)) return null
  const scale = Math.min(1, (4096 - 2 * pad) / w, (512 - 2 * pad) / h)
  canvas.width = Math.ceil(w * scale) + 2 * pad
  canvas.height = Math.ceil(h * scale) + 2 * pad
  setup(ctx)
  ctx.scale(scale, scale)
  const baseline = pad / scale + m.actualBoundingBoxAscent
  ctx.fillText(text, pad / scale + m.actualBoundingBoxLeft, baseline)
  const rings = traceLettering(ctx.getImageData(0, 0, canvas.width, canvas.height))
  if (!rings.length) return null
  // The connected body of Arabic letters occupies less of the em than
  // Latin capitals. Leave more physical room for the detached dots.
  const unit = (/\p{Script=Arabic}/u.test(text) ? 1.16 : 1) / em
  return rings.map((ring) =>
    ring.map(([x, y]) => [(x / scale) * unit, (y / scale - baseline) * unit]),
  )
}

export function systemLettering(text: string, missing: Set<string>): Shape | null {
  if (typeof document === 'undefined' || !/\p{L}/u.test(text)) return null
  if (runs.has(text)) return runs.get(text)!
  let shape: Shape | null = null
  try {
    shape = outline(text, missing)
  } catch {
    // Keep the normal unavailable-character warning when canvas readback
    // is disabled or a device cannot render the line.
  }
  if (runs.size >= 64) runs.delete(runs.keys().next().value!)
  runs.set(text, shape)
  return shape
}

const markOffsets: Point[] = Array.from({ length: 17 * 17 }, (_, i): Point => [
  ((i % 17) - 8) * 0.1,
  (Math.floor(i / 17) - 8) * 0.1,
]).sort(([x, y], [u, v]) => x * x + y * y - u * u - v * v)

/** Tiny diamond dots and dakuten can disappear completely in an FDM
 * slicer. Preserve their count and placement with short straight edges,
 * keeping these islands separate from the letter outlines and counters. */
export function reinforceMarks(line: string, shape: Shape, size: number): Shape[] {
  const arabic = /\p{Script=Arabic}/u.test(line)
  const kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(line)
  if ((!arabic && !kana) || size < 2.75) return [shape]
  const letters: Shape = []
  const dots: { x: number; y: number; side: number; pair: boolean }[] = []
  const marks: Shape[] = []
  for (const ring of shape) {
    const { x, y, w, h } = bounds([[ring]])
    const ratio = w / h
    const fill = signedArea(ring) / (w * h)
    // Holes wind in the other direction. Skip them and full-size strokes.
    const small = h > 0.26 && h < 0.82 && fill >= 0.4 && fill < 0.87
    const pair = ratio > 1.75 && ratio < 2.55 && fill < 0.71
    if (small && arabic && (pair || (ratio > 0.78 && ratio < 1.26))) {
      dots.push({ x: x + w / 2, y: y + h / 2, side: clamp(h * 0.94, 0.54, 0.68), pair })
    } else if (small && kana && ratio > 0.68 && ratio < 1.06 && fill > 0.48 && fill < 0.77) {
      const cx = x + w / 2 + 0.04,
        cy = y + h / 2
      const height = clamp(h, 0.58, 0.8)
      marks.push([rotate(rect(cx - 0.24, cy - height / 2, 0.48, height), -0.43, cx, cy)])
    } else letters.push(ring)
  }
  const singles = new Set(dots.filter((dot) => !dot.pair))
  function place(cluster: Shape[]) {
    // A pair and its third dot move as one. Limited room inside an open
    // counter can require a more compact cluster.
    const { x, y, w, h } = bounds(cluster)
    for (const [scale, pad] of [
      [1, 0.1],
      [1, 0.07],
      [0.94, 0.065],
    ]) {
      const candidate =
        scale === 1
          ? cluster
          : transform(cluster, (x + w / 2) * (1 - scale), (y + h / 2) * (1 - scale), scale)
      const boxes = candidate.map((dot) => bounds([dot]))
      const free = markOffsets.find(([dx, dy]) =>
        boxes.every((b) => {
          const region = {
            x: b.x + dx - pad,
            y: b.y + dy - pad,
            w: b.w + pad * 2,
            h: b.h + pad * 2,
          }
          return !touchesBox(letters, region) && !marks.some((mark) => touchesBox(mark, region))
        }),
      )
      if (free) {
        marks.push(...transform(candidate, free[0], free[1]))
        return
      }
    }
    marks.push(...cluster)
  }
  for (const { x, y, side, pair } of dots) {
    if (!pair) continue
    const third = [...singles].find(
      (d) => Math.abs(d.x - x) < side * 0.4 && Math.abs(d.y - y) < side * 1.2,
    )
    const cluster: Shape[] = [
      [rect(x - side - 0.1, y - side / 2, side, side)],
      [rect(x + 0.1, y - side / 2, side, side)],
    ]
    if (third) {
      const cy = y + Math.sign(third.y - y) * ((third.side + side) / 2 + 0.14)
      cluster.push([rect(x - third.side / 2, cy - third.side / 2, third.side, third.side)])
      singles.delete(third)
    }
    place(cluster)
  }
  for (const { x, y, side } of singles) place([[rect(x - side / 2, y - side / 2, side, side)]])
  return letters.length ? [letters, ...marks] : marks
}
