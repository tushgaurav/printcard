import type { Shape } from '../print/model'
import type { Card, Contact } from './templates'
import { bounds, clamp, transform } from './geometry'
import { lettering, type TextStyle } from './type'

type TextRun = ReturnType<typeof lettering>
export type ColumnItem = {
  id: 'name' | 'role' | 'company' | 'logo'
  shapes: Shape[]
  size?: number
}

/** Use a spare contact row to avoid squeezing a long address below a
 * printable size. Keep the actual field untouched for copying and vCards. */
export function contactRows(contacts: Contact[], style: TextStyle) {
  const minimum = Math.min(3.65, (style.lineWidth ?? 0) * 6.8)
  const rows = contacts.map((contact) => ({ ...contact, continuation: false }))
  const spare = 5 - rows.length
  if (!spare || !style.condense || style.size < minimum) return rows

  const fit = (value: string) => lettering(value, 0, 0, style).size
  const candidates = rows.flatMap((row, index) => {
    const value = row.value.trim()
    if (value.length < 7) return []
    const size = fit(value)
    if (size >= minimum) return []
    const splits = [...value.matchAll(/(?=@)|[\s._/\-]+/g)]
      .map((m) => m.index + m[0].length)
      .filter((at) => at > value.length * 0.2 && at < value.length * 0.8)
      .sort((a, b) => {
        const score = (at: number) => (value[at] === '@' ? 0 : Math.abs(value.length / 2 - at))
        return score(a) - score(b)
      })
    let best = size
    let parts: string[] = []
    for (const at of splits.slice(0, 4)) {
      const lines = [value.slice(0, at).trim(), value.slice(at).trim()]
      const result = Math.min(...lines.map(fit))
      if (result > best) {
        best = result
        parts = lines
      }
      if (best >= minimum) break
    }
    return best >= size * 1.15 ? [{ index, parts, size }] : []
  })
  const selected = candidates.sort((a, b) => a.size - b.size).slice(0, spare)
  return rows.flatMap((row, index) => {
    const split = selected.find((c) => c.index === index)
    return split ? split.parts.map((value, i) => ({ ...row, value, continuation: i > 0 })) : [row]
  })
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
  // Give high-contrast Bodoni room to keep the hairlines on its lowercase
  // joins. An explicit one-line name still wins.
  const joinLimit = style.face === 'bodoni' ? (style.lineWidth ?? 0) * 15.5 : 0
  const fitting = single.size >= Math.max(threshold, joinLimit)
  if (
    words.length < 2 ||
    card.nameLines === 'one' ||
    (card.nameLines !== 'two' && !stacked && fitting)
  ) {
    return { ...single, lines: 1 }
  }
  return splitText(words, x, baseline, style, firstWidth, scale) ?? { ...single, lines: 1 }
}

/** At contact sizes, use a word boundary for long titles and organizations.
 * Preserve the original text for vCards and never wrap an unbroken word. */
export function labelBlock(
  value: string,
  x: number,
  baseline: number,
  style: TextStyle,
  scale: number,
) {
  const single = lettering(value, x, baseline, style)
  const minimum = Math.min(style.size * 0.9, (style.lineWidth ?? 0) * 7)
  if (!style.condense || single.size >= minimum || !/\s/.test(value.trim())) return single
  const wrapped = splitText(
    value.trim().split(/\s+/),
    x,
    baseline,
    {
      ...style,
      condense: false,
      size: Math.min(style.size, Math.max(3.35 * scale, minimum)),
    },
    style.width,
    scale,
  )
  return wrapped && wrapped.size > single.size * 1.15 ? wrapped : single
}

function splitText(
  words: string[],
  x: number,
  baseline: number,
  style: TextStyle,
  firstWidth: number,
  scale: number,
) {
  const [first, second] = breakName(words, style, firstWidth)
  const a = lettering(first, x, 0, { ...style, width: firstWidth })
  const b = lettering(second, x, baseline, style)
  const size = Math.min(a.size, b.size)
  if (!a.shapes.length || !b.shapes.length) return null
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
  protectType: boolean,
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
  let height = rows.reduce((sum, r) => sum + r.box.h, 0)
  const overflow = height + gap - (bottom - top)
  const logo = rows.find((r) => r.id === 'logo')
  // A wrapped name and two long labels can exhaust the remaining column.
  // Shrink a large mark first so the letters keep their physical strokes.
  if (protectType && logo && overflow > 0) {
    const box = logo.box
    const reduction = Math.min(overflow, box.h * 0.35, box.h - 4.5 * unit, 4 * unit)
    if (reduction > 0) {
      const k = 1 - reduction / box.h
      logo.shapes = transform(logo.shapes, anchor * (1 - k), (box.y + box.h / 2) * (1 - k), k)
      logo.box = bounds(logo.shapes)
      height -= reduction
    }
  }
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
