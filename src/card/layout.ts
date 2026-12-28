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

/** Break a long address over spare rows when that prints larger letters than
 * squeezing it onto one line. More rows leave less height for each, so compare
 * the smallest row of every option. Keep the actual field untouched for copying
 * and vCards. */
export function contactRows(
  contacts: Contact[],
  style: TextStyle,
  room: (count: number) => { size: number; width: number },
) {
  const rows = contacts.map((contact) => ({ ...contact, continuation: false }))
  const spare = 5 - rows.length
  if (spare < 1 || !style.condense || !rows.length) return rows

  // Lines scale with the column, so measure each just once.
  const demand = (value: string) => {
    const { shapes } = lettering(value, 0, 0, { ...style, size: 1, width: 1000 })
    return shapes.length ? bounds(shapes).w : 0
  }
  const lines = rows.map(({ type, value }) => {
    const full = value.trim()
    let split = { parts: [full], width: demand(full) }
    const whole = split.width
    // Never divide a phone number.
    const breaks = (type === 'phone' ? [] : [...full.matchAll(/(?=@)|[\s._/\-]+/g)])
      .map((m) => m.index + m[0].length)
      .filter((at) => at > full.length * 0.2 && at < full.length * 0.8)
    // Prefer the domain on its own line, unless another break fits far better.
    const score = (width: number, at: number) => width * (full[at] === '@' ? 0.85 : 1)
    let best = whole
    for (const at of breaks) {
      const parts = [full.slice(0, at).trim(), full.slice(at).trim()]
      const width = Math.max(...parts.map(demand))
      if (width < whole / 1.15 && score(width, at) < best) {
        best = score(width, at)
        split = { parts, width }
      }
    }
    return { whole, split }
  })
  const order = lines
    .map((line, index) => ({ ...line, index }))
    .filter(({ split }) => split.parts.length > 1)
    .sort((a, b) => b.whole - a.whole)
  let chosen = new Set<number>()
  let largest = 0
  // An address on one line reads better. Unless it would be tiny, break it
  // only for a clear gain.
  for (let count = 0; count <= Math.min(spare, order.length); count++) {
    const broken = new Set(order.slice(0, count).map((line) => line.index))
    const { size, width } = room(rows.length + count)
    const smallest = Math.min(
      size,
      ...lines.map(({ whole, split }, i) => width / (broken.has(i) ? split.width : whole)),
    )
    if (smallest > largest * (largest < style.size * 0.75 ? 1.08 : 1.25)) {
      largest = smallest
      chosen = broken
    }
  }
  return rows.flatMap((row, index) =>
    chosen.has(index)
      ? lines[index].split.parts.map((value, i) => ({ ...row, value, continuation: i > 0 }))
      : [row],
  )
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
  const minimum = Math.min(style.size * 0.9, (style.lineWidth ?? 0) * 9)
  if (!style.condense || single.size >= minimum || !/\s/.test(value.trim())) return single
  const wrapped = splitText(
    value.trim().split(/\s+/),
    x,
    baseline,
    {
      ...style,
      condense: false,
      size: Math.min(style.size, Math.max(4.2 * scale, minimum)),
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

/** How far a mark can shrink to leave room for the text. */
export const smallestMark = (height: number, unit: number) =>
  Math.min(height, Math.max(height * 0.65, 4.5 * unit, height - 4 * unit))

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
  let height = rows.reduce((sum, r) => sum + r.box.h, 0)
  const overflow = height + gap - (bottom - top)
  const logo = rows.find((r) => r.id === 'logo')
  // A wrapped name and two long labels can exhaust the remaining column.
  // Shrink a large mark first so the letters keep their physical strokes.
  if (logo && overflow > 0) {
    const box = logo.box
    const reduction = Math.min(overflow, box.h - smallestMark(box.h, unit))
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
