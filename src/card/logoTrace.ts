/**
 * Pure raster → silhouette tracing for custom logos. No DOM access, so it runs
 * unchanged in the browser and under Node for tests.
 *
 * Pipeline: detect background → per-pixel "ink strength" (0–255) → light blur →
 * sub-pixel iso-contour (marching squares) → drop specks → Douglas–Peucker
 * simplification within a point budget → normalise into the unit square.
 */
import type { Point, Ring, Shape } from '../print/model'

export type LogoErrorCode =
  | 'empty-file'
  | 'file-too-large'
  | 'unsupported-type'
  | 'invalid-svg'
  | 'decode-failed'
  | 'unreadable-pixels'
  | 'unsupported-environment'
  | 'no-shape'
  | 'too-complex'

/** Every failure from logo import. `message` is written to be shown to the user as is. */
export class LogoImportError extends Error {
  readonly code: LogoErrorCode
  constructor(code: LogoErrorCode, message: string) {
    super(message)
    this.name = 'LogoImportError'
    this.code = code
  }
}

export const LOGO_LIMITS = {
  /** Largest PNG/JPEG/WebP file accepted. */
  maxRasterBytes: 25 * 1024 * 1024,
  /** Largest SVG file accepted. */
  maxSvgBytes: 5 * 1024 * 1024,
  /** Longest side, in pixels, that images are rasterised to before tracing. */
  workingSize: 1024,
  /** Largest raster traceRaster will accept on either side. */
  maxTraceSide: 4096,
  /** Most separate rings (outlines + holes) in a result. */
  maxRings: 1500,
  /** Most points across all rings in a result. */
  maxPoints: 8000,
} as const

/** 8-bit RGBA, row-major, not premultiplied. ImageData satisfies this. */
export interface RasterImage {
  width: number
  height: number
  data: ArrayLike<number>
}

export interface TraceOptions {
  /** Trace the background instead of the logo (a knockout bounded by the image frame). */
  invert?: boolean
  /**
   * 0–255. A pixel is ink when its strength (difference from the detected
   * background, or alpha for transparent images) is at least this. Omit for auto.
   */
  threshold?: number
}

export type BackgroundKind = 'transparent' | 'solid' | 'mixed'

export interface InkAnalysis {
  /**
   * transparent: strength is alpha. solid: strength is colour distance from a
   * uniform border colour. mixed: border not uniform; distance from white or black,
   * whichever the border is closer to on average.
   */
  background: BackgroundKind
  backgroundColor: [number, number, number] | null
  /** Default threshold for this image. */
  autoThreshold: number
  /** Per-pixel ink strength, 0 = background, 255 = full ink. */
  strength: Uint8Array
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

function assertRaster(img: RasterImage) {
  const { width: w, height: h, data } = img
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1) {
    throw new LogoImportError(
      'decode-failed',
      'The image has no pixels. Try re-exporting it as PNG.',
    )
  }
  if (w > LOGO_LIMITS.maxTraceSide || h > LOGO_LIMITS.maxTraceSide) {
    throw new LogoImportError(
      'too-complex',
      `The image is too large to trace (${w}×${h}). Scale it down first.`,
    )
  }
  if (data.length < w * h * 4) {
    throw new LogoImportError(
      'decode-failed',
      'The image data is incomplete. Try re-exporting it as PNG.',
    )
  }
}

/** Calls fn for every pixel index in a band around the image edge. */
function forEachBorder(w: number, h: number, fn: (i: number) => void) {
  const band = clamp(Math.round(Math.min(w, h) * 0.01), 1, 4)
  for (let y = 0; y < h; y++) {
    const edgeRow = y < band || y >= h - band
    for (let x = 0; x < w; x++) {
      if (edgeRow || x < band || x >= w - band) fn(y * w + x)
    }
  }
}

function median(hist: Uint32Array, count: number): number {
  let seen = 0
  for (let v = 0; v < 256; v++) {
    seen += hist[v]
    if (seen * 2 >= count) return v
  }
  return 255
}

/** Otsu's method; returns the smallest value counted as foreground. */
function otsu(hist: Uint32Array, total: number): number {
  let sum = 0
  for (let v = 0; v < 256; v++) sum += v * hist[v]
  let sumB = 0
  let wB = 0
  let best = -1
  let bestT = 127
  for (let t = 0; t < 256; t++) {
    wB += hist[t]
    if (wB === 0) continue
    const wF = total - wB
    if (wF === 0) break
    sumB += t * hist[t]
    const mB = sumB / wB
    const mF = (sum - sumB) / wF
    const between = wB * wF * (mB - mF) * (mB - mF)
    if (between > best) {
      best = between
      bestT = t
    }
  }
  return bestT + 1
}

/** Decides what the background is and how strongly each pixel differs from it. */
export function analyzeInk(img: RasterImage): InkAnalysis {
  assertRaster(img)
  const { width: w, height: h, data } = img
  const n = w * h

  let transparentAll = 0
  for (let i = 0; i < n; i++) if (data[i * 4 + 3] < 128) transparentAll++

  let borderCount = 0
  let borderTransparent = 0
  const hr = new Uint32Array(256)
  const hg = new Uint32Array(256)
  const hb = new Uint32Array(256)
  // Border colours are composited over white so faint alpha reads as light.
  const over = (c: number, a: number) => Math.round((c * a + 255 * (255 - a)) / 255)
  forEachBorder(w, h, (i) => {
    borderCount++
    const a = data[i * 4 + 3]
    if (a < 128) {
      borderTransparent++
      return
    }
    hr[over(data[i * 4], a)]++
    hg[over(data[i * 4 + 1], a)]++
    hb[over(data[i * 4 + 2], a)]++
  })

  const strength = new Uint8Array(n)

  if (borderTransparent / borderCount >= 0.3 || transparentAll / n >= 0.15) {
    for (let i = 0; i < n; i++) strength[i] = data[i * 4 + 3]
    return { background: 'transparent', backgroundColor: null, autoThreshold: 128, strength }
  }

  const opaque = borderCount - borderTransparent
  let bg: [number, number, number] = [median(hr, opaque), median(hg, opaque), median(hb, opaque)]
  let agree = 0
  let lumSum = 0
  forEachBorder(w, h, (i) => {
    const a = data[i * 4 + 3]
    if (a < 128) return
    const r = over(data[i * 4], a)
    const g = over(data[i * 4 + 1], a)
    const b = over(data[i * 4 + 2], a)
    if (Math.max(Math.abs(r - bg[0]), Math.abs(g - bg[1]), Math.abs(b - bg[2])) <= 40) agree++
    lumSum += 0.2126 * r + 0.7152 * g + 0.0722 * b
  })
  let background: BackgroundKind = 'solid'
  if (agree / opaque < 0.6) {
    background = 'mixed'
    bg = lumSum / opaque >= 128 ? [255, 255, 255] : [0, 0, 0]
  }

  const hist = new Uint32Array(256)
  for (let i = 0; i < n; i++) {
    const a = data[i * 4 + 3]
    const d = Math.max(
      Math.abs(data[i * 4] - bg[0]),
      Math.abs(data[i * 4 + 1] - bg[1]),
      Math.abs(data[i * 4 + 2] - bg[2]),
    )
    // Compositing over the background scales the difference by alpha.
    const s = Math.round((d * a) / 255)
    strength[i] = s
    hist[s]++
  }
  const autoThreshold = clamp(otsu(hist, n), 40, 96)
  return { background, backgroundColor: bg, autoThreshold, strength }
}

/** 3×3 binomial blur of the strength map, written into a zero-padded grid. */
function buildField(strength: Uint8Array, w: number, h: number, invert: boolean): Float32Array {
  const tmp = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) {
      const l = strength[row + (x > 0 ? x - 1 : x)]
      const r = strength[row + (x < w - 1 ? x + 1 : x)]
      tmp[row + x] = (l + 2 * strength[row + x] + r) / 4
    }
  }
  const gw = w + 2
  const field = new Float32Array(gw * (h + 2))
  for (let y = 0; y < h; y++) {
    const up = (y > 0 ? y - 1 : y) * w
    const dn = (y < h - 1 ? y + 1 : y) * w
    const row = y * w
    for (let x = 0; x < w; x++) {
      const v = (tmp[up + x] + 2 * tmp[row + x] + tmp[dn + x]) / 4
      field[(y + 1) * gw + x + 1] = invert ? 255 - v : v
    }
  }
  return field
}

// Marching squares lookup. Cell edges: 0 top, 1 right, 2 bottom, 3 left.
// Corner bits: top-left 8, top-right 4, bottom-right 2, bottom-left 1.
const EDGE_MID = [
  [0.5, 0],
  [1, 0.5],
  [0.5, 1],
  [0, 0.5],
] as const
const CORNERS = [
  [0, 0, 8],
  [1, 0, 4],
  [1, 1, 2],
  [0, 1, 1],
] as const

/** Index = case, or case + 16 for a saddle whose centre is ink. Segments run with ink on the +cross side. */
const SEGMENTS: [number, number][][] = (() => {
  const T = 0,
    R = 1,
    B = 2,
    L = 3
  const pairs: [number, number][][] = []
  pairs[1] = [[L, B]]
  pairs[2] = [[B, R]]
  pairs[3] = [[L, R]]
  pairs[4] = [[T, R]]
  pairs[5] = [
    [T, R],
    [L, B],
  ] // centre background: two separate ink corners
  pairs[21] = [
    [L, T],
    [B, R],
  ] // centre ink: ink joins across the cell
  pairs[6] = [[T, B]]
  pairs[7] = [[L, T]]
  pairs[8] = [[L, T]]
  pairs[9] = [[T, B]]
  pairs[10] = [
    [L, T],
    [B, R],
  ]
  pairs[26] = [
    [T, R],
    [L, B],
  ]
  pairs[11] = [[T, R]]
  pairs[12] = [[L, R]]
  pairs[13] = [[B, R]]
  pairs[14] = [[L, B]]
  const table: [number, number][][] = []
  for (let k = 0; k < 32; k++) {
    const bits = k & 15
    table[k] = (pairs[k] ?? []).map(([e1, e2]) => {
      const [ax, ay] = EDGE_MID[e1]
      const [bx, by] = EDGE_MID[e2]
      const mx = (ax + bx) / 2
      const my = (ay + by) / 2
      let corner: (typeof CORNERS)[number] = CORNERS[0]
      let bestD = Infinity
      for (const c of CORNERS) {
        const d = (c[0] - mx) ** 2 + (c[1] - my) ** 2
        if (d < bestD - 1e-9) {
          bestD = d
          corner = c
        }
      }
      const inside = (bits & corner[2]) !== 0
      const cross = (bx - ax) * (corner[1] - ay) - (by - ay) * (corner[0] - ax)
      return cross > 0 === inside ? ([e1, e2] as [number, number]) : ([e2, e1] as [number, number])
    })
  }
  return table
})()

/**
 * Closed iso-contours of a zero-padded field at `level`, as flat [x0,y0,x1,y1,…]
 * arrays in unpadded pixel coordinates (pixel centres at +0.5). Ink is on the
 * right-hand side when walking in y-down coordinates, so outer boundaries have
 * positive shoelace area and holes negative.
 */
function isoContours(field: Float32Array, gw: number, gh: number, level: number): number[][] {
  const inside = new Uint8Array(field.length)
  for (let i = 0; i < field.length; i++) inside[i] = field[i] >= level ? 1 : 0
  const next = new Int32Array(field.length * 2).fill(-1)
  for (let y = 0; y < gh - 1; y++) {
    for (let x = 0; x < gw - 1; x++) {
      const i = y * gw + x
      const c = (inside[i] << 3) | (inside[i + 1] << 2) | (inside[i + gw + 1] << 1) | inside[i + gw]
      if (c === 0 || c === 15) continue
      let key = c
      if (c === 5 || c === 10) {
        const centre = (field[i] + field[i + 1] + field[i + gw] + field[i + gw + 1]) / 4
        if (centre >= level) key += 16
      }
      const ids = [i * 2, (i + 1) * 2 + 1, (i + gw) * 2, i * 2 + 1]
      for (const [from, to] of SEGMENTS[key]) next[ids[from]] = ids[to]
    }
  }
  const rings: number[][] = []
  for (let start = 0; start < next.length; start++) {
    if (next[start] < 0) continue
    const ring: number[] = []
    let e = start
    while (next[e] >= 0) {
      const idx = e >> 1
      const gx = idx % gw
      const gy = (idx - gx) / gw
      const a = field[idx]
      if ((e & 1) === 0) {
        const t = (level - a) / (field[idx + 1] - a)
        ring.push(gx + t - 0.5, gy - 0.5)
      } else {
        const t = (level - a) / (field[idx + gw] - a)
        ring.push(gx - 0.5, gy + t - 0.5)
      }
      const n = next[e]
      next[e] = -1
      e = n
    }
    rings.push(ring)
  }
  return rings
}

function flatArea(r: ArrayLike<number>): number {
  let s = 0
  const n = r.length
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n
    s += r[i] * r[j + 1] - r[j] * r[i + 1]
  }
  return s / 2
}

function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0
  t = clamp(t, 0, 1)
  const ex = ax + t * dx - px
  const ey = ay + t * dy - py
  return ex * ex + ey * ey
}

/** Douglas–Peucker on a closed flat ring. */
function simplifyRing(r: number[], tol: number): number[] {
  const n = r.length / 2
  if (n <= 4) return r.slice()
  const tol2 = tol * tol
  const X = (k: number) => r[(k % n) * 2]
  const Y = (k: number) => r[(k % n) * 2 + 1]
  let far = 0
  let farD = -1
  for (let k = 1; k < n; k++) {
    const d = (X(k) - X(0)) ** 2 + (Y(k) - Y(0)) ** 2
    if (d > farD) {
      farD = d
      far = k
    }
  }
  const keep = new Uint8Array(n)
  keep[0] = 1
  keep[far] = 1
  const stack: number[] = [0, far, far, n]
  while (stack.length) {
    const b = stack.pop()!
    const a = stack.pop()!
    if (b - a < 2) continue
    const ax = X(a),
      ay = Y(a),
      bx = X(b),
      by = Y(b)
    let worst = -1
    let worstD = tol2
    for (let k = a + 1; k < b; k++) {
      const d = segDist2(X(k), Y(k), ax, ay, bx, by)
      if (d > worstD) {
        worstD = d
        worst = k
      }
    }
    if (worst >= 0) {
      keep[worst] = 1
      stack.push(a, worst, worst, b)
    }
  }
  const out: number[] = []
  for (let k = 0; k < n; k++) if (keep[k]) out.push(r[k * 2], r[k * 2 + 1])
  return out
}

const SIMPLIFY_TOLERANCES = [0.35, 0.6, 1, 1.5, 2.5] // pixels at working size

/** Trace antialiased lettering in its original pixel coordinates. Preserve
 * small diacritics even when the full line spans thousands of pixels. */
export function traceLettering({ data, width: w, height: h }: RasterImage): Shape {
  const alpha = new Uint8Array(w * h)
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[4 * i + 3]
  const raw = isoContours(buildField(alpha, w, h, false), w + 2, h + 2, 127.5)
  const rings: Shape = []
  for (const contour of raw) {
    if (Math.abs(flatArea(contour)) < 1) continue
    const points = simplifyRing(contour, 0.32)
    if (points.length < 6) continue
    const ring: Ring = []
    for (let i = 0; i < points.length; i += 2) ring.push([points[i], points[i + 1]])
    rings.push(ring)
  }
  return rings
}

/**
 * Traces the ink of an RGBA raster into one even-odd Shape, fit into the unit
 * square: longest side exactly 1, centred, aspect preserved, y down. Outer
 * boundaries have positive shoelace area in these coordinates, holes negative.
 */
export function traceRaster(img: RasterImage, options: TraceOptions = {}): Shape {
  return prepareTrace(img).trace(options)
}

/** An interactive threshold edit reuses the original ink analysis. Drop
 * the full RGBA image after decoding, retaining one byte per pixel. */
export function prepareTrace(img: RasterImage) {
  const analysis = analyzeInk(img)
  const { width, height } = img
  return {
    autoThreshold: analysis.autoThreshold,
    trace: (options: TraceOptions = {}) => traceInk(width, height, analysis, options),
  }
}

function traceInk(w: number, h: number, analysis: InkAnalysis, options: TraceOptions): Shape {
  const invert = options.invert === true
  const threshold =
    typeof options.threshold === 'number' && Number.isFinite(options.threshold)
      ? clamp(Math.round(options.threshold), 1, 255)
      : analysis.autoThreshold
  // Integer strengths ≥ threshold are ink; with invert, those < threshold are.
  const level = invert ? 255.5 - threshold : threshold - 0.5

  const field = buildField(analysis.strength, w, h, invert)
  const raw = isoContours(field, w + 2, h + 2, level)

  const side = Math.max(w, h)
  const minArea = Math.max(2, (side * 0.004) ** 2)
  const rings = raw.filter((r) => r.length >= 6 && Math.abs(flatArea(r)) >= minArea)

  if (rings.length === 0) {
    throw new LogoImportError(
      'no-shape',
      invert
        ? 'Inverting left nothing to print. Turn off invert or adjust the threshold.'
        : 'No logo shape was found. The image may be blank or too faint against its background. Try lowering the threshold, turning on invert, or using a higher-contrast image.',
    )
  }
  if (rings.length > LOGO_LIMITS.maxRings) {
    throw new LogoImportError(
      'too-complex',
      `This image has too much fine detail to print as a silhouette (${rings.length} separate outlines). Use a simpler logo or one on a plain background, or raise the threshold.`,
    )
  }

  let simplified: number[][] = []
  for (const tol of SIMPLIFY_TOLERANCES) {
    simplified = []
    let total = 0
    for (const r of rings) {
      const s = simplifyRing(r, tol)
      if (s.length < 6 || Math.abs(flatArea(s)) < minArea / 2) continue
      simplified.push(s)
      total += s.length / 2
    }
    if (total <= LOGO_LIMITS.maxPoints) break
    if (tol === SIMPLIFY_TOLERANCES[SIMPLIFY_TOLERANCES.length - 1]) {
      throw new LogoImportError(
        'too-complex',
        'This logo has too much fine detail to print cleanly. Use a simpler version of the logo (for example an icon or monochrome mark), or raise the threshold.',
      )
    }
  }
  if (simplified.length === 0) {
    throw new LogoImportError(
      'no-shape',
      'No printable logo shape was found. Try lowering the threshold or using a larger image.',
    )
  }

  simplified.sort((a, b) => Math.abs(flatArea(b)) - Math.abs(flatArea(a)))
  return normalize(simplified)
}

function normalize(rings: number[][]): Shape {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const r of rings) {
    for (let i = 0; i < r.length; i += 2) {
      if (r[i] < minX) minX = r[i]
      if (r[i] > maxX) maxX = r[i]
      if (r[i + 1] < minY) minY = r[i + 1]
      if (r[i + 1] > maxY) maxY = r[i + 1]
    }
  }
  const bw = maxX - minX
  const bh = maxY - minY
  const s = 1 / Math.max(bw, bh)
  const ox = (1 - bw * s) / 2
  const oy = (1 - bh * s) / 2
  const round = (v: number) => clamp(Math.round(v * 1e6) / 1e6, 0, 1)
  return rings.map((r): Ring => {
    const ring: Point[] = []
    for (let i = 0; i < r.length; i += 2) {
      ring.push([round((r[i] - minX) * s + ox), round((r[i + 1] - minY) * s + oy)])
    }
    return ring
  })
}
