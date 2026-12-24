import { bounds, clamp, mapShapes, type Bounds } from '../card/geometry'
import type { Shape } from './model'
import type { SliceReport } from './sliced'

export type Reference = { width: number; height: number; letters: Shape[] }
export type LetterCheck = {
  /** Boxes around characters with substantial gaps, one list per artwork layer. */
  gaps: Bounds[][]
}

// A single thin join can break while almost the entire letter survives.
// Rasterize just one glyph at a time. Bits 1 and 2 hold the intended ink
// and the sliced extrusion paths in the same physical coordinate system.
const resolution = 32 // samples per mm
const minimumArea = 0.03 * resolution ** 2
type Budget = { left: number }

// Count separate regions that overlap the design. The empty border on
// the mask keeps the four neighbours in bounds. Comparing both masks
// preserves intentional separate pieces such as the dot of an i.
function measure(mask: Uint8Array, width: number, bit: number, queue: Int32Array) {
  let count = 0
  let area = 0
  const visited = bit << 2
  const test = bit | visited
  for (let i = 0; i < mask.length; i++) {
    if ((mask[i] & test) !== bit) continue
    let end = 1
    let ink = 0
    queue[0] = i
    mask[i] |= visited
    for (let j = 0; j < end; j++) {
      const p = queue[j]
      ink += mask[p] & 1
      for (const other of [p - 1, p + 1, p - width, p + width]) {
        if ((mask[other] & test) === bit) {
          mask[other] |= visited
          queue[end++] = other
        }
      }
    }
    if (ink > minimumArea) count++
    area += ink
  }
  return { count, area }
}

function glyphCoverage(letter: Shape, paths: Float32Array, budget: Budget) {
  const box = bounds([letter])
  const width = Math.ceil(box.w * resolution) + 5
  const height = Math.ceil(box.h * resolution) + 5
  const samples = width * height
  const points = letter.reduce((n, ring) => n + ring.length, 0)
  budget.left -= samples + paths.length / 5 + height * points
  if (budget.left < 0 || samples > 4_000_000) return
  const mask = new Uint8Array(samples)
  const x0 = box.x - 1.5 / resolution
  const y0 = box.y - 1.5 / resolution

  // Scanline fill using the same even-odd rule as the solid model.
  for (let row = 2; row < height - 2; row++) {
    const y = row / resolution + y0
    const edges: number[] = []
    for (const ring of letter) {
      let [ax, ay] = ring[ring.length - 1]
      for (const [bx, by] of ring) {
        if (by > y !== ay > y) {
          const x = ax + ((bx - ax) * (y - ay)) / (by - ay)
          edges.push(Math.ceil((x - x0) * resolution))
        }
        ax = bx
        ay = by
      }
    }
    edges.sort((a, b) => a - b)
    for (let i = 0; i + 1 < edges.length; i += 2)
      mask.fill(1, row * width + edges[i], row * width + edges[i + 1])
  }

  // Draw round-ended strokes at the width recorded by the slicer. Limit
  // the work for large plates or files with many repeated paths.
  for (let i = 0; i < paths.length; i += 5) {
    const r = (paths[i + 4] * resolution) / 2
    const x = (paths[i] - x0) * resolution,
      y = (paths[i + 1] - y0) * resolution
    const dx = (paths[i + 2] - paths[i]) * resolution,
      dy = (paths[i + 3] - paths[i + 1]) * resolution
    const left = Math.max(1, Math.ceil(x + Math.min(0, dx) - r))
    const right = Math.min(width - 2, Math.floor(x + Math.max(0, dx) + r))
    if (left > right) continue
    const top = Math.max(1, Math.ceil(y + Math.min(0, dy) - r))
    const bottom = Math.min(height - 2, Math.floor(y + Math.max(0, dy) + r))
    if (top > bottom) continue
    budget.left -= (right - left + 1) * (bottom - top + 1)
    if (budget.left < 0) return
    const d2 = dx * dx + dy * dy || 1
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const a = col - x,
          b = row - y
        const t = clamp((a * dx + b * dy) / d2, 0, 1)
        if ((a - t * dx) ** 2 + (b - t * dy) ** 2 <= r * r) mask[row * width + col] |= 2
      }
    }
  }
  const queue = new Int32Array(samples)
  const intended = measure(mask, width, 1, queue)
  const sliced = measure(mask, width, 2, queue)
  const coverage = sliced.area / (intended.area || 1)
  return { box, coverage, gap: intended.count !== sliced.count || coverage < 0.7 }
}

function compare(letters: Shape[], paths: Float32Array, budget: Budget) {
  const gaps: Bounds[] = []
  let error = 0
  for (const letter of letters) {
    const result = glyphCoverage(letter, paths, budget)
    if (!result) return
    if (result.gap) gaps.push(result.box)
    error += 1 - result.coverage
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
  const budget = { left: 120_000_000 }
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
