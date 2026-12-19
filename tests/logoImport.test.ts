import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveObjectURL } from 'node:buffer'
import {
  importLogo,
  prepareSvgForRaster,
  sniffLogoFormat,
  LogoImportError,
  LOGO_LIMITS,
} from '../src/card/importLogo.ts'

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)))
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const isCode = (code: string) => (e: unknown) => e instanceof LogoImportError && e.code === code

test('sniffs formats from bytes, not names', () => {
  assert.equal(sniffLogoFormat(bytes(PNG), 'logo.jpg'), 'png')
  assert.equal(sniffLogoFormat(bytes([0xff, 0xd8, 0xff, 0xe0])), 'jpeg')
  assert.equal(sniffLogoFormat(bytes('RIFF', [1, 2, 3, 4], 'WEBPVP8 ')), 'webp')
  assert.equal(sniffLogoFormat(bytes([0xef, 0xbb, 0xbf], '  <?xml version="1.0"?><svg viewBox="0 0 1 1">')), 'svg')
  assert.equal(sniffLogoFormat(bytes('<!-- long header -->'), 'mark.SVG'), 'svg')
  assert.equal(sniffLogoFormat(bytes('<?xml version="1.0"?>'), 'x', 'image/svg+xml'), 'svg')
})

test('unsupported files get specific, actionable messages', () => {
  const cases: [Uint8Array, string, RegExp][] = [
    [bytes('GIF89a'), 'a.gif', /GIF.*PNG/],
    [bytes('%PDF-1.7'), 'logo.ai', /SVG or PNG/],
    [bytes([0x1f, 0x8b, 8]), 'logo.svgz', /plain \.svg/],
    [bytes([0, 0, 0, 0x18], 'ftypheic'), 'IMG.HEIC', /HEIC.*PNG or JPEG/],
    [bytes('hello world'), 'notes.txt', /PNG, JPEG, WebP or SVG/],
    [bytes('<html><body>'), 'page.html', /PNG, JPEG, WebP or SVG/],
  ]
  for (const [head, name, msg] of cases) {
    assert.throws(() => sniffLogoFormat(head, name), (e: unknown) => isCode('unsupported-type')(e) && msg.test((e as Error).message))
  }
})

test('SVG with only a viewBox is sized to the working resolution', () => {
  const p = prepareSvgForRaster('<svg viewBox="0 0 200 100"><path d="M0 0h10v10z"/></svg>')
  assert.equal(p.width, LOGO_LIMITS.workingSize)
  assert.equal(p.height, LOGO_LIMITS.workingSize / 2)
  assert.match(p.svg, /^<svg width="1024" height="512" xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 200 100">/)
  assert.match(p.svg, /<path d="M0 0h10v10z"\/><\/svg>$/)
})

test('SVG with physical width/height and no viewBox gets a viewBox in px', () => {
  const p = prepareSvgForRaster(
    '<?xml version="1.0"?>\n<!-- <svg width="1"> -->\n<svg xmlns="http://www.w3.org/2000/svg" width="20mm" height="10mm"><rect/></svg>',
    500,
  )
  assert.equal(p.width, 500)
  assert.equal(p.height, 250)
  const px = 20 * (96 / 25.4)
  assert.ok(p.svg.includes(`viewBox="0 0 ${px} ${px / 2}"`))
  assert.ok(p.svg.includes('<!-- <svg width="1"> -->'), 'comments untouched')
  assert.equal((p.svg.match(/xmlns=/g) ?? []).length, 1)
})

test('SVG root parsing respects quotes and preserveAspectRatio="none"', () => {
  const p = prepareSvgForRaster(
    `<svg data-x='a > b' viewBox="0 0 10 10" width="300" height="100" preserveAspectRatio="none" xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="#a"/></svg>`,
  )
  assert.equal(p.width, 1024)
  assert.equal(p.height, 341)
  assert.ok(p.svg.includes(`data-x='a > b'`))
  assert.equal((p.svg.match(/xmlns:xlink=/g) ?? []).length, 1)
})

test('unsafe or unsizable SVGs are refused', () => {
  assert.throws(
    () => prepareSvgForRaster('<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaa">]><svg viewBox="0 0 1 1">&a;</svg>'),
    isCode('invalid-svg'),
  )
  assert.throws(() => prepareSvgForRaster('<svg width="100%" height="100%"><rect/></svg>'), (e: unknown) =>
    isCode('invalid-svg')(e) && /viewBox/.test((e as Error).message),
  )
  assert.throws(() => prepareSvgForRaster('<html></html>'), isCode('invalid-svg'))
  assert.throws(() => prepareSvgForRaster('<svg viewBox="0 0 1 1"'), isCode('invalid-svg'))
})

test('importLogo rejects empty, unknown and oversized files before decoding', async () => {
  await assert.rejects(importLogo(new File([], 'empty.png')), isCode('empty-file'))
  await assert.rejects(importLogo(new File(['just text'], 'a.txt')), isCode('unsupported-type'))
  const big = new Uint8Array(LOGO_LIMITS.maxRasterBytes + 1)
  big.set(PNG)
  await assert.rejects(importLogo(new File([big], 'huge.png')), (e: unknown) =>
    isCode('file-too-large')(e) && /25 MB/.test((e as Error).message),
  )
})

/** Minimal canvas stand-in whose pixels are a black disk filling the canvas's short side. */
function installCanvasStub(log: { draws: [number, number][] }) {
  class FakeCtx {
    imageSmoothingEnabled = false
    imageSmoothingQuality = 'low'
    constructor(private w: number, private h: number) {}
    clearRect() {}
    drawImage(_src: unknown, _x: number, _y: number, w: number, h: number) {
      log.draws.push([w, h])
    }
    getImageData(_x: number, _y: number, w: number, h: number) {
      const data = new Uint8ClampedArray(w * h * 4)
      const r = Math.min(w, h) * 0.4
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if ((x + 0.5 - w / 2) ** 2 + (y + 0.5 - h / 2) ** 2 <= r * r) data[(y * w + x) * 4 + 3] = 255
      }
      return { width: w, height: h, data }
    }
  }
  class FakeOffscreenCanvas {
    constructor(private w: number, private h: number) {}
    getContext() {
      return new FakeCtx(this.w, this.h)
    }
  }
  const g = globalThis as Record<string, unknown>
  const saved = { OffscreenCanvas: g.OffscreenCanvas, createImageBitmap: g.createImageBitmap, Image: g.Image }
  g.OffscreenCanvas = FakeOffscreenCanvas
  return () => Object.assign(g, saved)
}

test('importLogo decodes a raster through createImageBitmap and returns a unit shape', async () => {
  const log = { draws: [] as [number, number][] }
  const restore = installCanvasStub(log)
  const g = globalThis as Record<string, unknown>
  g.createImageBitmap = async () => ({ width: 3000, height: 1500, close() {} })
  try {
    const shape = await importLogo(new File([bytes(PNG, [0, 0, 0, 0])], 'logo.png', { type: 'image/png' }))
    assert.deepEqual(log.draws, [[1024, 512]], 'downscaled to the working size, aspect kept')
    assert.equal(shape.length, 1)
    const xs = shape[0].map((p) => p[0])
    assert.ok(Math.min(...xs) < 1e-4 && Math.max(...xs) > 1 - 1e-4)
  } finally {
    restore()
  }
})

test('importLogo renders SVG via an image element from a blob URL', async () => {
  const log = { draws: [] as [number, number][] }
  const restore = installCanvasStub(log)
  const g = globalThis as Record<string, unknown>
  let rendered = ''
  g.Image = class {
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    decoding = ''
    set src(url: string) {
      if (!url) return
      void resolveObjectURL(url)!.text().then((t) => {
        rendered = t
        this.onload?.()
      })
    }
  }
  try {
    const svg = '<svg viewBox="0 0 50 100"><script>alert(1)</script><circle cx="25" cy="50" r="20"/></svg>'
    const shape = await importLogo(new File([svg], 'logo.svg', { type: 'image/svg+xml' }))
    assert.match(rendered, /^<svg width="512" height="1024" xmlns=/)
    assert.deepEqual(log.draws, [[512, 1024]])
    assert.equal(shape.length, 1)
  } finally {
    restore()
  }
})

test('importLogo explains missing browser APIs instead of crashing', async () => {
  await assert.rejects(
    importLogo(new File([bytes(PNG, [0, 0, 0, 0])], 'logo.png')),
    (e: unknown) => e instanceof LogoImportError && ['unsupported-environment', 'decode-failed'].includes(e.code),
  )
})
