import { bounds, clamp, mapShapes, type Bounds } from '../card/geometry'
import type { Shape } from './model'
import type { SliceReport } from './sliced'

export type Reference = { width: number; height: number; letters: Shape[] }
export type LetterCheck = {
  /** Boxes around characters with substantial gaps, one list per artwork layer. */
  gaps: Bounds[][]
}

// Orca rounds sharp tips and varies line width along a path. Allow a small
// margin before calling part of a contour missing. This is a visual aid for
// finding dropped strokes, not an assessment of flow or layer adhesion.
const tolerance = 0.14

function covers(paths: Float32Array, i: number, x: number, y: number) {
  const dx = paths[i + 2] - paths[i]
  const dy = paths[i + 3] - paths[i + 1]
  const u = x - paths[i]
  const v = y - paths[i + 1]
  const t = clamp((u * dx + v * dy) / (dx * dx + dy * dy || 1), 0, 1)
  const r = paths[i + 4] / 2 + tolerance
  return (u - t * dx) ** 2 + (v - t * dy) ** 2 <= r * r
}

function compare(letters: Shape[], paths: Float32Array, budget: { left: number }) {
  const gaps: Bounds[] = []
  let error = 0
  for (const letter of letters) {
    const box = bounds([letter])
    const { x, y, w, h } = box
    const nearby: number[] = []
    budget.left -= paths.length / 5
    if (budget.left < 0) return
    for (let i = 0; i < paths.length; i += 5) {
      const r = paths[i + 4] / 2 + tolerance
      if (
        Math.min(paths[i], paths[i + 2]) - r <= x + w &&
        Math.max(paths[i], paths[i + 2]) + r >= x &&
        Math.min(paths[i + 1], paths[i + 3]) - r <= y + h &&
        Math.max(paths[i + 1], paths[i + 3]) + r >= y
      )
        nearby.push(i)
    }
    let total = 0
    let missing = 0
    let longest = 0
    for (const ring of letter) {
      let [x0, y0] = ring[ring.length - 1]
      let run = 0
      let start: number | undefined
      for (const [x1, y1] of ring) {
        const length = Math.hypot(x1 - x0, y1 - y0)
        const steps = Math.ceil(length / 0.08)
        budget.left -= steps * (nearby.length + 1)
        if (budget.left < 0) return
        total += length
        for (let j = 0; j < steps; j++) {
          const t = (j + 0.5) / steps
          const u = x0 + (x1 - x0) * t
          const v = y0 + (y1 - y0) * t
          if (nearby.some((i) => covers(paths, i, u, v))) {
            start ??= run
            run = 0
          } else {
            run += length / steps
            missing += length / steps
            longest = Math.max(longest, run)
          }
        }
        x0 = x1
        y0 = y1
      }
      // The start of a closed contour can be in the middle of a gap.
      longest = Math.max(longest, (start ?? 0) + run)
    }
    // Small, isolated losses at sharp corners are common on a complete
    // letter. Look for a continuous gap or a large fraction missing.
    if (missing > total * 0.1 && (longest > 0.4 || missing > total * 0.25)) gaps.push(box)
    error += missing / (total || 1)
  }
  return { gaps, error: error / letters.length }
}

/** Compare a full card or a 1:1 strip in any right-angle orientation.
 * If the design has since changed, show only the actual toolpaths. */
export function checkLetters(
  report: SliceReport,
  references: Reference[],
): LetterCheck | undefined {
  let best: { letters: Shape[]; gaps: Bounds[]; error: number } | undefined
  const budget = { left: 50_000_000 }
  for (const ref of references) {
    if (!ref.letters.length) continue
    for (let turn = 0; turn < 4; turn++) {
      const dx = report.width - (turn % 2 ? ref.height : ref.width)
      const dy = report.height - (turn % 2 ? ref.width : ref.height)
      if (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35) continue
      const letters = mapShapes(ref.letters, ([x, y]) => {
        for (let i = 0; i < turn; i++) [x, y] = [(i % 2 ? ref.width : ref.height) - y, x]
        return [x + dx / 2, y + dy / 2]
      })
      const match = compare(letters, report.layers[0].paths, budget)
      if (match && match.error < (best?.error ?? 0.2)) best = { ...match, letters }
    }
  }
  if (!best) return
  const gaps = [best.gaps]
  for (const layer of report.layers.slice(1)) {
    const check = compare(best.letters, layer.paths, budget)
    if (!check) return
    gaps.push(check.gaps)
  }
  return { gaps }
}
