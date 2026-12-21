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
function strokeGain(face: TextStyle['face'], size: number) {
  if (face === 'mono') return clamp((0.37 - size * 0.08) / 2, 0, size * 0.012)
  if (face === 'detail') return clamp((0.334 - size * 0.084) / 2, 0, size * 0.008)
  const stroke = fineStroke[face]
  return stroke ? clamp((0.39 - size * stroke) / 2, 0, Math.min(0.147, size * 0.021)) : 0
}

function reinforce(shape: Shape, distance: number) {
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
    return ring.map(([x, y], i): Point => {
      const a = normals[(i + ring.length - 1) % ring.length],
        b = normals[i]
      // Limit the miter at sharp joins like the apex of a capital A.
      const factor = distance / Math.max(0.58, 1 + a[0] * b[0] + a[1] * b[1])
      return [x + (a[0] + b[0]) * factor, y + (a[1] + b[1]) * factor]
    })
  })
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
    const font = fallbacks.find((f) => f.charToGlyphIndex(char) > 0)
    if (!font) missing.add(char)
    const f = font || primary
    const g = f.charToGlyph(font ? char : '?')
    if (prev !== undefined && lastFont === f)
      cursor += f.getKerningValue(prev, g.index) / f.unitsPerEm
    const shape = glyphShape(f, g.index)
    if (/[ij.:!;…]/.test(char)) dots.add(shapes.length)
    if (shape.length) shapes.push(shape.map((ring) => ring.map(([gx, gy]) => [gx + cursor, gy])))
    cursor +=
      (g.advanceWidth ?? f.unitsPerEm) / f.unitsPerEm + (serif ? 0.018 : style.tracking || 0)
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
  const weight = system ? 0 : strokeGain(style.face, size)
  const result = transform(shapes, x - (box.x + anchor * box.w) * size, y, size)
  for (const index of dots) result[index] = result[index].map(reinforceDot)
  return {
    shapes: system
      ? reinforceMarks(line, result[0], size)
      : weight
        ? result.map((shape) => reinforce(shape, weight))
        : result,
    size,
    missing,
    system: !!system,
  }
}
