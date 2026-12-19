import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyzeInk, traceRaster, LogoImportError, LOGO_LIMITS, type RasterImage } from '../src/card/logoTrace.ts'
import type { Shape } from '../src/print/model.ts'

type RGBA = [number, number, number, number]

/** Synthetic raster with 4×4 supersampling, so edges are anti-aliased like real exports. */
function raster(w: number, h: number, paint: (x: number, y: number) => RGBA): RasterImage {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const acc = [0, 0, 0, 0]
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) {
          const c = paint(x + (sx + 0.5) / 4, y + (sy + 0.5) / 4)
          for (let k = 0; k < 4; k++) acc[k] += c[k]
        }
      }
      for (let k = 0; k < 4; k++) data[(y * w + x) * 4 + k] = Math.round(acc[k] / 16)
    }
  }
  return { width: w, height: h, data }
}

const WHITE: RGBA = [255, 255, 255, 255]
const BLACK: RGBA = [0, 0, 0, 255]
const CLEAR: RGBA = [0, 0, 0, 0]
const inDisk = (x: number, y: number, cx: number, cy: number, r: number) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r
const inRect = (x: number, y: number, x0: number, y0: number, x1: number, y1: number) => x >= x0 && x < x1 && y >= y0 && y < y1

function area(r: [number, number][]): number {
  let s = 0
  for (let i = 0; i < r.length; i++) {
    const [ax, ay] = r[i]
    const [bx, by] = r[(i + 1) % r.length]
    s += ax * by - bx * ay
  }
  return s / 2
}
const evenOddArea = (s: Shape) => s.reduce((sum, r) => sum + area(r), 0)
const points = (s: Shape) => s.reduce((n, r) => n + r.length, 0)

function bounds(s: Shape) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const r of s) for (const [x, y] of r) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x)
    minY = Math.min(minY, y); maxY = Math.max(maxY, y)
  }
  return { minX, minY, maxX, maxY }
}

function assertWellFormed(s: Shape) {
  assert.ok(s.length > 0)
  for (const r of s) {
    assert.ok(r.length >= 3, 'ring has at least 3 points')
    const [fx, fy] = r[0]
    const [lx, ly] = r[r.length - 1]
    assert.ok(fx !== lx || fy !== ly, 'first point is not repeated')
    for (const [x, y] of r) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y))
      assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1)
    }
  }
  const b = bounds(s)
  // Longest extent exactly 1, centred on the other axis.
  const ew = b.maxX - b.minX
  const eh = b.maxY - b.minY
  assert.ok(Math.abs(Math.max(ew, eh) - 1) < 1e-5)
  assert.ok(Math.abs(b.minX + b.maxX - 1) < 1e-5)
  assert.ok(Math.abs(b.minY + b.maxY - 1) < 1e-5)
}

test('disk on a transparent background traces as one smooth ring', () => {
  const img = raster(400, 300, (x, y) => (inDisk(x, y, 200, 150, 100) ? BLACK : CLEAR))
  assert.equal(analyzeInk(img).background, 'transparent')
  const s = traceRaster(img)
  assertWellFormed(s)
  assert.equal(s.length, 1)
  assert.ok(area(s[0]) > 0, 'outer ring has positive area (y down)')
  assert.ok(Math.abs(area(s[0]) - Math.PI / 4) < 0.01, `area ${area(s[0])}`)
  assert.ok(s[0].length >= 24 && s[0].length <= 200, `${s[0].length} points`)
  for (const [x, y] of s[0]) {
    assert.ok(Math.abs(Math.hypot(x - 0.5, y - 0.5) - 0.5) < 0.006, 'points lie on the circle')
  }
})

test('annulus on white keeps its hole with opposite orientation', () => {
  const img = raster(300, 300, (x, y) => (inDisk(x, y, 150, 150, 120) && !inDisk(x, y, 150, 150, 60) ? BLACK : WHITE))
  const a = analyzeInk(img)
  assert.equal(a.background, 'solid')
  assert.deepEqual(a.backgroundColor, [255, 255, 255])
  const s = traceRaster(img)
  assertWellFormed(s)
  assert.equal(s.length, 2)
  assert.ok(area(s[0]) > 0 && area(s[1]) < 0)
  assert.ok(Math.abs(evenOddArea(s) - (Math.PI / 4) * (1 - 0.25)) < 0.01)
})

test('disconnected regions are kept, wide aspect is preserved and centred', () => {
  const img = raster(500, 300, (x, y) =>
    inRect(x, y, 50, 100, 150, 200) || inRect(x, y, 250, 100, 450, 200) ? BLACK : WHITE,
  )
  const s = traceRaster(img)
  assertWellFormed(s)
  assert.equal(s.length, 2)
  const b = bounds(s)
  assert.ok(Math.abs(b.maxY - b.minY - 0.25) < 0.01, 'height is 100/400 of width')
  assert.ok(Math.abs(evenOddArea(s) - (100 * 100 + 200 * 100) / 400 ** 2) < 0.01)
  for (const r of s) assert.ok(r.length <= 12, `rectangle simplified to ${r.length} points`)
})

test('light logo on a dark background', () => {
  const img = raster(200, 200, (x, y) => (inDisk(x, y, 100, 100, 60) ? WHITE : [20, 20, 30, 255]))
  const a = analyzeInk(img)
  assert.equal(a.background, 'solid')
  assert.deepEqual(a.backgroundColor, [20, 20, 30])
  const s = traceRaster(img)
  assert.equal(s.length, 1)
  assert.ok(Math.abs(area(s[0]) - Math.PI / 4) < 0.01)
})

test('coloured logo on a coloured background', () => {
  const img = raster(200, 200, (x, y) => (inRect(x, y, 40, 70, 160, 130) ? [250, 200, 0, 255] : [0, 90, 160, 255]))
  const s = traceRaster(img)
  assert.equal(s.length, 1)
  assert.ok(Math.abs(evenOddArea(s) - 0.5) < 0.01)
})

test('rounded app icon with transparent corners traces the glyph, not the tile', () => {
  const tile = (x: number, y: number) => {
    const r = 40
    const cx = Math.min(Math.max(x, r), 256 - r)
    const cy = Math.min(Math.max(y, r), 256 - r)
    return inDisk(x, y, cx, cy, r)
  }
  const img = raster(256, 256, (x, y) => (!tile(x, y) ? CLEAR : inDisk(x, y, 128, 128, 60) ? WHITE : [200, 30, 60, 255]))
  assert.equal(analyzeInk(img).background, 'solid')
  const s = traceRaster(img)
  assert.equal(s.length, 1)
  assert.ok(Math.abs(area(s[0]) - Math.PI / 4) < 0.01)
})

test('invert traces the background as a frame with the logo knocked out', () => {
  const img = raster(300, 200, (x, y) => (inDisk(x, y, 150, 100, 50) ? BLACK : WHITE))
  const s = traceRaster(img, { invert: true })
  assertWellFormed(s)
  assert.equal(s.length, 2)
  assert.ok(area(s[0]) > 0 && area(s[1]) < 0)
  const b = bounds(s)
  assert.ok(Math.abs(b.maxY - b.minY - 200 / 300) < 0.01, 'frame keeps the image aspect')
  const hole = -area(s[1])
  assert.ok(Math.abs(hole - Math.PI * (50 / 300) ** 2) < 0.005)
})

test('threshold override separates light and dark ink; auto keeps both', () => {
  const grey: RGBA = [155, 155, 155, 255] // strength 100 against white
  const img = raster(300, 150, (x, y) => (inRect(x, y, 20, 40, 120, 110) ? grey : inRect(x, y, 180, 40, 280, 110) ? BLACK : WHITE))
  assert.equal(traceRaster(img).length, 2)
  assert.equal(traceRaster(img, { threshold: 50 }).length, 2)
  assert.equal(traceRaster(img, { threshold: 150 }).length, 1)
  assert.ok(analyzeInk(img).autoThreshold <= 96)
})

test('JPEG-like noise does not create specks', () => {
  let seed = 7
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
  const img = raster(240, 240, (x, y) => {
    const n = Math.round((rand() - 0.5) * 50)
    return inDisk(x, y, 120, 120, 80) ? [10 + n, 10 + n, 10 + n, 255] : [245 + n, 245 + n, 245 + n, 255]
  })
  const s = traceRaster(img)
  assert.equal(s.length, 1)
  assert.ok(Math.abs(area(s[0]) - Math.PI / 4) < 0.02)
})

test('regions touching at a corner trace without crashing and keep their area', () => {
  const img = raster(200, 200, (x, y) => ((x < 100) !== (y < 100) ? BLACK : WHITE))
  const s = traceRaster(img, { threshold: 128 })
  assertWellFormed(s)
  assert.ok(Math.abs(evenOddArea(s) - 0.5) < 0.02)
})

test('blank images explain what to try', () => {
  for (const fill of [WHITE, CLEAR, BLACK]) {
    const img = raster(64, 64, () => fill)
    assert.throws(
      () => traceRaster(img),
      (e: unknown) => e instanceof LogoImportError && e.code === 'no-shape' && /threshold/.test(e.message),
    )
  }
})

test('point budget holds for busy but legitimate logos', () => {
  const img = raster(1024, 1024, (x, y) => {
    const cx = Math.floor(x / 34) * 34 + 17
    const cy = Math.floor(y / 34) * 34 + 17
    return inDisk(x, y, cx, cy, 13) ? BLACK : WHITE
  })
  const s = traceRaster(img)
  assert.equal(s.length, 30 * 30)
  assert.ok(points(s) <= LOGO_LIMITS.maxPoints, `${points(s)} points`)
})

test('photo-like detail is refused as too complex', () => {
  const img = raster(1024, 1024, (x, y) => (inDisk(x % 10, y % 10, 5, 5, 2.6) ? BLACK : WHITE))
  assert.throws(
    () => traceRaster(img),
    (e: unknown) => e instanceof LogoImportError && e.code === 'too-complex',
  )
})
