import type { Shape } from '../print/model'
import type { Card } from './templates'
import { bounds, clamp, transform } from './geometry'
import { lettering, type TextStyle } from './type'

type TextRun = ReturnType<typeof lettering>
export type ColumnItem = {
  id: 'name' | 'role' | 'company' | 'logo'
  shapes: Shape[]
  size?: number
}

/** Pick a word boundary by actual ink demand on each line. The first line
 * can be narrower on templates with a mark beside the name. */
function breakName(words: string[], style: TextStyle, firstWidth: number) {
  const widths = words.map((word) => {
    const { shapes } = lettering(word, 0, 0, { ...style, size: 1, width: 100 })
    return (shapes.length ? bounds(shapes).w : 0) + 0.26
  })
  const total = widths.reduce((a, b) => a + b, 0)
  let used = 0,
    split = 1,
    best = Infinity
  for (let i = 1; i < words.length; i++) {
    used += widths[i - 1]
    const score = Math.max(used / firstWidth, (total - used) / style.width)
    if (score < best) {
      best = score
      split = i
    }
  }
  return [words.slice(0, split).join(' '), words.slice(split).join(' ')]
}

/** Keep the name prominent as a card fills up. Stacked layouts always
 * start on two lines. Other layouts wrap only when the name would shrink. */
export function nameBlock(
  card: Card,
  x: number,
  baseline: number,
  style: TextStyle,
  firstWidth: number,
  stacked: boolean,
  scale: number,
): TextRun & { lines: number } {
  const single = lettering(card.name, x, baseline, style)
  const words = card.name.trim().split(/\s+/)
  const threshold =
    card.nameSize > 100
      ? style.size * 0.92
      : Math.min(style.size * 0.8, (5.58 * scale * card.nameSize) / 100)
  const fitting = single.size >= threshold
  if (
    words.length < 2 ||
    card.nameLines === 'one' ||
    (card.nameLines !== 'two' && !stacked && fitting)
  ) {
    return { ...single, lines: 1 }
  }
  const [first, second] = breakName(words, style, firstWidth)
  const a = lettering(first, x, 0, { ...style, width: firstWidth })
  const b = lettering(second, x, baseline, style)
  const size = Math.min(a.size, b.size)
  if (!a.shapes.length || !b.shapes.length) return { ...single, lines: 1 }
  const top = a.size === size ? a : lettering(first, x, 0, { ...style, size, width: firstWidth })
  const bottom = b.size === size ? b : lettering(second, x, baseline, { ...style, size })
  const box = bounds(top.shapes)
  const gap = clamp(size * 0.155, 0.7 * scale, 1.6 * scale)
  const dy = bounds(bottom.shapes).y - gap - box.h - box.y
  return {
    shapes: [...transform(top.shapes, 0, dy), ...bottom.shapes],
    size,
    missing: new Set([...top.missing, ...bottom.missing]),
    system: top.system || bottom.system,
    lines: 2,
  }
}

/** Preserve the template positions where possible. Work
 * backwards to reserve room for downstream lines, then fit each row between
 * its neighbours. Measurements include accents, descenders and logo edges. */
export function fitColumn(
  items: ColumnItem[],
  anchor: number,
  top: number,
  bottom: number,
  unit: number,
) {
  const rows = items
    .filter((item) => item.shapes.length)
    .map((item) => ({
      ...item,
      box: bounds(item.shapes),
      gap: 0,
      latest: 0,
    }))
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1].id,
      b = rows[i].id
    rows[i].gap = unit * (a === 'logo' || b === 'logo' ? 1.55 : a === 'name' ? 0.96 : 0.65)
  }
  const gap = rows.reduce((sum, r) => sum + r.gap, 0)
  const height = rows.reduce((sum, r) => sum + r.box.h, 0)
  const scale = Math.min(1, (bottom - top - gap) / Math.max(height, 0.01))
  let limit = bottom
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]
    r.latest = limit - r.box.h * scale
    limit = r.latest - r.gap
  }
  let cursor = top
  return rows.map((r) => {
    const y = clamp(r.box.y, cursor + r.gap, r.latest)
    cursor = y + r.box.h * scale
    const shapes =
      scale === 1 && y === r.box.y
        ? r.shapes
        : transform(r.shapes, anchor * (1 - scale), y - r.box.y * scale, scale)
    return { id: r.id, shapes, size: r.size && r.size * scale, bottom: cursor }
  })
}

/** A second name line may extend below a side mark. When the contact area
 * pushes it upward, move the mark up to keep the requested word size. */
export function fitSideMark(logo: Shape[], heading: Shape[], top: number, unit: number) {
  if (!logo.length) return logo
  const box = bounds(logo)
  let bottom = box.y + box.h
  for (const letter of heading) {
    const glyph = bounds([letter])
    if (glyph.x + glyph.w > box.x - unit && glyph.x < box.x + box.w + unit)
      bottom = Math.min(bottom, glyph.y - 1.15 * unit)
  }
  if (bottom >= box.y + box.h || bottom <= top) return logo
  const scale = Math.min(1, (bottom - top) / box.h)
  return transform(logo, (box.x + box.w / 2) * (1 - scale), bottom - (box.y + box.h) * scale, scale)
}
