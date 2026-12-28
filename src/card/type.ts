import { parse, type Font, type PathCommand } from 'opentype.js'
import type { Point, Ring, Shape } from '../print/model'
import type { FontId } from './templates'
import { bounds, clamp, rect, samePoint, signedArea, transform } from './geometry'
import { systemLettering, reinforceMarks } from './systemType'
import { cardAsset } from './assets'

export const fontFiles = {
  sans: 'dm-sans-latin-700-normal',
  detail: 'dm-sans-latin-600-normal',
  space: 'space-grotesk-latin-700-normal',
  fraunces: 'fraunces-latin-600-normal',
  mono: 'ibm-plex-mono-latin-600-normal',
  archivo: 'archivo-black-latin-400-normal',
  bodoni: 'bodoni-moda-latin-700-normal',
  syne: 'syne-latin-700-normal',
  oswald: 'oswald-latin-600-normal',
  lora: 'lora-latin-600-italic',
  outfit: 'outfit-latin-700-normal',
  extended: 'noto-sans-latin-ext-600-normal',
  vietnamese: 'noto-sans-vietnamese-600-normal',
  cyrillic: 'noto-sans-cyrillic-600-normal',
  greek: 'noto-sans-greek-600-normal',
}

type Fonts = Record<keyof typeof fontFiles, Font>
let faces: Fonts
let loading: Promise<void> | undefined
export function loadFonts(
  read = async (url: string) => {
    const response = await fetch(cardAsset(url))
    if (!response.ok) throw new Error('Could not load the card typefaces.')
    return response.arrayBuffer()
  },
) {
  loading ??= Promise.all(
    Object.entries(fontFiles).map(async ([id, name]) => {
      const data = await read('/type/' + name + '.woff')
      return [id, parse(data)]
    }),
  )
    .then((entries) => {
      faces = Object.fromEntries(entries)
    })
    .catch((error) => {
      loading = undefined
      throw error
    })
  return loading
}

const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

/** Flatten at a fixed tolerance in em space so screen zoom never changes the mesh. */
function curve(ring: Ring, a: Point, b: Point, c: Point, d: Point, depth = 0) {
  const flatness = Math.max(
    Math.hypot(2 * b[0] - a[0] - c[0], 2 * b[1] - a[1] - c[1]),
    Math.hypot(2 * c[0] - b[0] - d[0], 2 * c[1] - b[1] - d[1]),
  )
  if (depth >= 8 || flatness < 0.0038) {
    ring.push(d)
    return
  }
  const ab = mid(a, b),
    bc = mid(b, c),
    cd = mid(c, d),
    abc = mid(ab, bc),
    bcd = mid(bc, cd),
    p = mid(abc, bcd)
  curve(ring, a, ab, abc, p, depth + 1)
  curve(ring, p, bcd, cd, d, depth + 1)
}

function outlines(commands: PathCommand[]) {
  let ring: Ring = []
  const rings: Shape = []
  function close() {
    if (ring.length > 1 && samePoint(ring[0], ring[ring.length - 1])) ring.pop()
    if (ring.length >= 3) rings.push(ring)
    ring = []
  }
  for (const cmd of commands) {
    if (cmd.type === 'Z') {
      close()
      continue
    }
    const to: Point = [cmd.x, cmd.y]
    const from = ring[ring.length - 1]
    if (cmd.type === 'M') {
      close()
      ring.push(to)
    } else if (cmd.type === 'L') {
      if (!samePoint(from, to)) ring.push(to)
    } else if (cmd.type === 'Q') {
      const a: Point = [(from[0] + 2 * cmd.x1) / 3, (from[1] + 2 * cmd.y1) / 3]
      const b: Point = [(to[0] + 2 * cmd.x1) / 3, (to[1] + 2 * cmd.y1) / 3]
      curve(ring, from, a, b, to)
    } else {
      curve(ring, from, [cmd.x1, cmd.y1], [cmd.x2, cmd.y2], to)
    }
  }
  close()
  return rings
}

const cache = new WeakMap<Font, Map<number, Shape>>()
function glyphShape(font: Font, id: number) {
  let map = cache.get(font)
  if (!map) {
    map = new Map()
    cache.set(font, map)
  }
  let shape = map.get(id)
  if (!shape) {
    shape = outlines(font.glyphs.get(id).getPath(0, 0, 1).commands)
    map.set(id, shape)
  }
  return shape
}

export type TextStyle = {
  face: FontId | 'detail'
  size: number
  width: number
  tracking?: number
  /** Outer line width in millimetres. Omit for the original font weight. */
  lineWidth?: number
  /** Let a tight detail line keep some height before scaling down. */
  condense?: boolean
  align?: 'left' | 'center' | 'right'
}

// The finest cross strokes on these display faces are thinner than one
// extrusion. Reinforce the contours in physical space, including counters.
const fineStroke: Partial<Record<FontId, number>> = {
  bodoni: 0.014,
  fraunces: 0.029,
  lora: 0.035,
}

// At contact sizes, small arches (m, n) and bowls (d, b) can split into
// separate strokes in the slicer. These gains are in mm per side. Cap them
// relative to the em so even small text keeps its interior spaces open.
function originalGain(face: TextStyle['face'], size: number) {
  if (face === 'mono') return clamp((0.37 - size * 0.08) / 2, 0, size * 0.012)
  if (face === 'detail') return clamp((0.334 - size * 0.084) / 2, 0, size * 0.008)
  const stroke = fineStroke[face]
  return stroke ? clamp((0.39 - size * stroke) / 2, 0, Math.min(0.147, size * 0.021)) : 0
}

// Narrow strokes in em units, and a per-side gain limit. The limit keeps
// the counters of small a, e, g and @ open even when a line is too long.
// The added margin covers the small loss at curves in fixed-width slicing.
const strokes: Record<TextStyle['face'], [number, number]> = {
  detail: [0.084, 0.032],
  sans: [0.093, 0.028],
  space: [0.1, 0.025],
  mono: [0.077, 0.034],
  outfit: [0.107, 0.02],
  archivo: [0.11, 0.018],
  oswald: [0.079, 0.025],
  syne: [0.05, 0.027],
  fraunces: [0.029, 0.026],
  bodoni: [0.009, 0.035],
  lora: [0.035, 0.025],
}

function strokeGain(face: TextStyle['face'], size: number, lineWidth?: number) {
  const original = originalGain(face, size)
  if (!lineWidth) return original
  const [stem, limit] = strokes[face]
  if (face === 'mono' && size > 5)
    return Math.max(original, Math.min((1.09 * lineWidth - size * 0.059) / 2, size * 0.011))
  // A narrow outer wall can still meet a wider inner extrusion at the
  // arches of Plex Mono. Leave extra room there, bounded for fine nozzles.
  // Contact details also keep a bold weight once they are larger than that,
  // or the arches of m and n thin out as the letters grow.
  const bold = face === 'mono' ? 0.11 : face === 'detail' ? 0.108 : 0
  const target = Math.max(
    lineWidth * 1.09,
    face === 'mono' ? Math.min(0.44, lineWidth * 1.22) : 0,
    size * bold,
  )
  return Math.max(original, Math.min((target - size * stem) / 2, size * limit))
}

// Offsetting a tight join can fold the contour back across itself. The
// even-odd fill would turn that little loop into a slot through the join.
function trimFolds(ring: Ring, distance: number): Ring {
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length]
    const dx = b[0] - a[0],
      dy = b[1] - a[1]
    const minX = Math.min(a[0], b[0]),
      maxX = Math.max(a[0], b[0])
    const minY = Math.min(a[1], b[1]),
      maxY = Math.max(a[1], b[1])
    for (let j = i + 2; j < ring.length - (i === 0 ? 1 : 0); j++) {
      const c = ring[j],
        d = ring[(j + 1) % ring.length]
      if (
        (c[0] < minX && d[0] < minX) ||
        (c[0] > maxX && d[0] > maxX) ||
        (c[1] < minY && d[1] < minY) ||
        (c[1] > maxY && d[1] > maxY)
      )
        continue
      const ex = d[0] - c[0],
        ey = d[1] - c[1],
        det = dx * ey - dy * ex
      if (Math.abs(det) < 1e-10) continue
      const x = c[0] - a[0],
        y = c[1] - a[1]
      const u = (x * ey - y * ex) / det,
        v = (x * dy - y * dx) / det
      if (u < 0 || u > 1 || v < 0 || v > 1) continue
      const p: Point = [a[0] + u * dx, a[1] + u * dy]
      const l = [p, ...ring.slice(i + 1, j + 1)]
      const r = [p, ...ring.slice(j + 1), ...ring.slice(0, i + 1)]
      const [small, large] = Math.abs(signedArea(l)) < Math.abs(signedArea(r)) ? [l, r] : [r, l]
      if (large.length < 3 || Math.abs(signedArea(small)) > distance * distance * 8) continue
      return trimFolds(large, distance)
    }
  }
  return ring
}

function reinforce(shape: Shape, distance: number, horizontal: number, clean: boolean) {
  const areas = shape.map(signedArea)
  const outer = Math.sign(areas.reduce((a, b) => (Math.abs(a) > Math.abs(b) ? a : b)))
  return shape.map((ring) => {
    const normals = ring.map(([x, y], i): Point => {
      const b = ring[(i + 1) % ring.length]
      const dx = b[0] - x,
        dy = b[1] - y
      const d = outer / (Math.hypot(dx, dy) || 1)
      return [dy * d, -dx * d]
    })
    const offset = ring.map(([x, y], i): Point => {
      const a = normals[(i + ring.length - 1) % ring.length],
        b = normals[i]
      // Clip projecting tips, but let the two inset edges meet at an
      // inside corner. Clipping both sides tapers stems like the left of
      // Bodoni's M below a single extrusion just before their junction.
      const dot = 1 + a[0] * b[0] + a[1] * b[1]
      let limit = 0.58
      if (dot < limit && (a[0] * b[1] - a[1] * b[0]) * outer < 0) {
        const length = (p: Point) => Math.hypot(x - p[0], y - p[1])
        const run = Math.min(
          length(ring[(i + 1) % ring.length]),
          length(ring[(i + ring.length - 1) % ring.length]),
        )
        limit = clamp((2 * distance ** 2) / (distance ** 2 + (run * 0.85) ** 2), 0.02, limit)
      }
      const factor = 1 / Math.max(limit, dot)
      return [x + (a[0] + b[0]) * factor * horizontal, y + (a[1] + b[1]) * factor * distance]
    })
    return clean ? trimFolds(offset, distance) : offset
  })
}

/** Join two outlines that cross. Even-odd fill would otherwise cut away the
 * area they share. Follow the outside, changing ring at every crossing. */
function weld(a: Ring, b: Ring): Ring | undefined {
  type Node = { at: Point; twin?: Node; next?: Node }
  type Hit = { t: number; node: Node }
  const hits: Hit[][][] = [a.map(() => []), b.map(() => [])]
  for (const [i, p] of a.entries()) {
    const q = a[(i + 1) % a.length]
    for (const [j, r] of b.entries()) {
      const s = b[(j + 1) % b.length]
      const dx = q[0] - p[0],
        dy = q[1] - p[1],
        ex = s[0] - r[0],
        ey = s[1] - r[1]
      const det = dx * ey - dy * ex
      if (Math.abs(det) < 1e-10) continue
      const x = r[0] - p[0],
        y = r[1] - p[1]
      const t = (x * ey - y * ex) / det,
        u = (x * dy - y * dx) / det
      if (t < 0 || t >= 1 || u < 0 || u >= 1) continue
      const at: Point = [p[0] + t * dx, p[1] + t * dy]
      const first: Node = { at },
        second: Node = { at, twin: first }
      first.twin = second
      hits[0][i].push({ t, node: first })
      hits[1][j].push({ t: u, node: second })
    }
  }
  if (!hits[0].some((edge) => edge.length)) return
  const [first, second] = [a, b].map((ring, k) => {
    const nodes = ring.flatMap((at, i): Node[] => [
      { at },
      ...hits[k][i].sort((m, n) => m.t - n.t).map((hit) => hit.node),
    ])
    nodes.forEach((node, i) => (node.next = nodes[(i + 1) % nodes.length]))
    return nodes
  })
  const all = [...first, ...second]
  // The leftmost corner is always on the outside.
  const start = all.reduce((m, n) => (n.at[0] < m.at[0] ? n : m))
  const outline: Ring = []
  let node = start
  do {
    if (!outline.length || !samePoint(outline[outline.length - 1], node.at)) outline.push(node.at)
    node = (node.twin ?? node).next!
    if (outline.length > all.length) return
  } while (node !== start && node.twin !== start)
  return outline
}

function weldOverlaps(glyph: Shape): Shape {
  for (let i = 0; i < glyph.length; i++)
    for (let j = i + 1; j < glyph.length; j++) {
      if (signedArea(glyph[i]) * signedArea(glyph[j]) <= 0) continue
      const joined = weld(glyph[i], glyph[j])
      if (joined)
        return weldOverlaps(glyph.map((r, k) => (k === i ? joined : r)).filter((_, k) => k !== j))
    }
  return glyph
}

function reinforceDot(ring: Ring) {
  const { x, y, w, h } = bounds([[ring]])
  // Arachne drops some sub-0.8 mm circular islands. Short straight sides
  // give it a centreline to follow, preserving punctuation on small type.
  if (w >= 0.8 || h >= 0.8 || !w || !h || w / h < 0.73 || w / h > 1.35) return ring
  const side = clamp(Math.max(w, h), 0.54, 0.8)
  const dot = rect(x + (w - side) / 2, y + h - side, side, side)
  return signedArea(ring) < 0 ? dot.reverse() : dot
}

// Plex Mono has a dotted zero. A round dot can disappear, and expanding it
// along with both walls can close the opening. Keep a short straight edge for
// the slicer, or use an open zero when the dot has no clearance.
function monoZero(glyph: Shape, width: number): Shape {
  if (glyph.length !== 3) return glyph
  const [rim, opening, dot] = [...glyph].sort(
    (a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)),
  )
  const { x, y, w, h } = bounds([[dot]])
  if (w >= 0.8) return glyph
  const side = Math.max(0.54, width * 1.3)
  if (bounds([[opening]]).w - side < width * 0.55) return [rim, opening]
  const mark = rect(x + (w - side) / 2, y + (h - side) / 2, side, side)
  return [rim, opening, signedArea(dot) < 0 ? mark.reverse() : mark]
}

// Give dots and detached accents their clearance back after increasing
// stroke weight. Use the original contours to distinguish marks from holes.
function separateMarks(source: Shape, glyph: Shape, lineWidth: number) {
  if (source.length < 2) return
  const areas = source.map((ring) => Math.abs(signedArea(ring)))
  const main = areas.indexOf(Math.max(...areas))
  const body = bounds([[source[main]]])
  const printed = bounds([[glyph[main]]])
  const above: number[] = [],
    below: number[] = []
  source.forEach((ring, i) => {
    if (i === main) return
    const b = bounds([[ring]])
    if (b.y + b.h <= body.y) above.push(i)
    if (b.y >= body.y + body.h) below.push(i)
  })
  for (const ids of [above, below]) {
    if (!ids.length) continue
    const b = bounds([ids.map((i) => glyph[i])])
    const gap = ids === above ? printed.y - b.y - b.h : b.y - printed.y - printed.h
    if (gap >= lineWidth * 0.29) continue
    const dy = (lineWidth * 0.45 - gap) * (ids === above ? -1 : 1)
    for (const i of ids) glyph[i] = glyph[i].map(([x, y]) => [x, y + dy])
  }
}

/** x is the alignment anchor, y the baseline. Fit by optical ink width. */
export function lettering(
  text: string,
  x: number,
  y: number,
  style: TextStyle,
): {
  shapes: Shape[]
  size: number
  missing: Set<string>
  system?: boolean
} {
  const primary = faces[style.face]
  const shapes: Shape[] = []
  const chars: string[] = []
  const dots = new Set<number>()
  const serif = style.face !== 'detail' && fineStroke[style.face]
  const missing = new Set<string>()
  const fallbacks = [
    primary,
    faces.detail,
    faces.extended,
    faces.vietnamese,
    faces.cyrillic,
    faces.greek,
  ]
  let cursor = 0,
    prev: number | undefined,
    lastFont: Font | undefined
  const line = text.trim().normalize('NFC')
  for (const char of line) {
    // The monospaced @ has three hairline strokes in the width of an i.
    // Use a full-width symbol to preserve its loop on a filament printer.
    const font =
      char === '@' && style.face === 'mono' && style.condense
        ? faces.detail
        : fallbacks.find((f) => f.charToGlyphIndex(char) > 0)
    if (!font) missing.add(char)
    const f = font || primary
    const g = f.charToGlyph(font ? char : '?')
    if (prev !== undefined && lastFont === f)
      cursor += f.getKerningValue(prev, g.index) / f.unitsPerEm
    const shape = glyphShape(f, g.index)
    if (/[ij.:!;…]/.test(char)) dots.add(shapes.length)
    if (shape.length) {
      chars.push(char)
      shapes.push(shape.map((ring) => ring.map(([gx, gy]) => [gx + cursor, gy])))
    }
    cursor +=
      (g.advanceWidth ?? f.unitsPerEm) / f.unitsPerEm +
      (serif ? (style.lineWidth && style.face === 'bodoni' ? 0.058 : 0.018) : style.tracking || 0)
    prev = g.index
    lastFont = f
  }
  const system = missing.size ? systemLettering(line, missing) : null
  if (system) {
    shapes.splice(0, shapes.length, system)
    missing.clear()
    dots.clear()
  }
  if (!shapes.length) return { shapes: [], size: style.size, missing }
  const box = bounds(shapes)
  const size = Math.min(style.size, style.width / box.w)
  const anchor = style.align === 'center' ? 0.5 : style.align === 'right' ? 1 : 0
  const weight = system ? 0 : strokeGain(style.face, size, style.lineWidth)
  const height = style.condense && !system ? Math.min(style.size, size * 1.16) : size
  const result = transform(shapes, x - (box.x + anchor * box.w) * size, y, size, height)
  for (const index of dots) result[index] = result[index].map(reinforceDot)
  const protectedWidth =
    style.lineWidth && style.lineWidth > 0.3 ? Math.min(style.lineWidth, size * 0.15) : 0
  const printed = system
    ? reinforceMarks(line, result[0], size)
    : result.map((shape, i) => {
        const char = chars[i]
        let gain = weight
        if (style.lineWidth && weight) {
          if (style.face === 'bodoni' && /[AMNW4]/.test(char)) gain += 0.06 * style.lineWidth
          if (style.face === 'detail' && /[wW]/.test(char)) gain += 0.04 * style.lineWidth
          if (style.face === 'detail' && char === '8') gain += 0.07 * style.lineWidth
          // The arms of this k only touch its stem at a point.
          if (style.face === 'syne' && char === 'k') gain += 0.1 * style.lineWidth
        }
        // The shoulder is narrower than the main stem in these letters.
        if (protectedWidth && style.face === 'sans' && /[hmnu]/.test(char))
          gain = Math.max(
            gain,
            Math.min(0.09 * protectedWidth, (1.07 * protectedWidth - size * 0.066) / 2),
          )
        // On Plex Mono, give narrow joins extra material. The three stems of
        // a small m share one cell, so reinforce its arches vertically and
        // leave more room between the stems.
        let horizontal = gain
        if (protectedWidth && style.face === 'mono') {
          if (size > 5 && /[hmnru]/.test(char)) gain += 0.09 * protectedWidth
          else if (char === 'g') gain += 0.13 * protectedWidth
          else if (/[bdpq5]/.test(char)) gain += 0.08 * protectedWidth
          horizontal = gain
          // The dotted zero has wide side walls already. Adding the full
          // gain sideways would weld the center dot to the surrounding oval.
          if (char === '0') horizontal = Math.min(horizontal, size * 0.006)
          if (char === 'm' && size <= 5) {
            gain += 0.12 * protectedWidth
            horizontal = Math.max(0, horizontal - 0.015 * protectedWidth)
          }
        }
        const glyph = gain ? reinforce(shape, gain, horizontal, !!style.lineWidth) : shape
        if (protectedWidth && style.face === 'mono' && char === '0')
          return monoZero(glyph, protectedWidth)
        if (protectedWidth && (/[ij]/.test(char) || char.normalize('NFD') !== char))
          separateMarks(shape, glyph, protectedWidth)
        return gain && glyph.length > 1 ? weldOverlaps(glyph) : glyph
      })
  return {
    shapes: printed,
    size,
    missing,
    system: !!system,
  }
}
