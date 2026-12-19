/**
 * Browser-side custom logo import: PNG, JPEG, WebP or SVG → one even-odd Shape
 * in the unit square (see traceRaster for the exact output contract).
 *
 * Safety: raster files are decoded by the browser's image decoder. SVG is never
 * put in the DOM. Its root tag is rewritten as text (size + namespace only) and
 * it is rendered through an <img> from a local blob: URL, where browsers run no
 * scripts and fetch no external resources. Files with XML entity declarations
 * are refused. Nothing leaves the machine.
 */
import type { Shape } from '../print/model'
import {
  LOGO_LIMITS,
  LogoImportError,
  prepareTrace,
  type RasterImage,
  type TraceOptions,
} from './logoTrace'

export { LOGO_LIMITS, LogoImportError, analyzeInk, traceRaster } from './logoTrace'
export type {
  LogoErrorCode,
  RasterImage,
  TraceOptions,
  InkAnalysis,
  BackgroundKind,
} from './logoTrace'

export type ImportLogoOptions = TraceOptions
export type LogoFormat = 'png' | 'jpeg' | 'webp' | 'svg'

const ACCEPTED = 'Use a PNG, JPEG, WebP or SVG file.'
const DECODE_TIMEOUT_MS = 15_000

/** File-input `accept` value matching what importLogo reads. */
export const LOGO_ACCEPT =
  'image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg'

export async function importLogo(file: File, options: ImportLogoOptions = {}): Promise<Shape> {
  return (await prepareLogo(file)).trace(options)
}

export async function prepareLogo(file: File) {
  if (!file || file.size === 0) {
    throw new LogoImportError('empty-file', `This file is empty. ${ACCEPTED}`)
  }
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer())
  const format = sniffLogoFormat(head, file.name, file.type)
  const limit = format === 'svg' ? LOGO_LIMITS.maxSvgBytes : LOGO_LIMITS.maxRasterBytes
  if (file.size > limit) {
    throw new LogoImportError(
      'file-too-large',
      `This ${format.toUpperCase()} is ${mb(file.size)}. The limit is ${mb(limit)}. ${
        format === 'svg'
          ? 'Simplify or optimise the SVG'
          : 'Export a smaller image (about 1000–2000 px across is plenty)'
      }.`,
    )
  }
  const raster =
    format === 'svg' ? await rasterizeSvg(await file.text()) : await rasterizeBitmap(file)
  return prepareTrace(raster)
}

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(bytes < 1024 * 1024 ? 2 : 0)} MB`

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v)
const ascii = (b: Uint8Array, from: number, to: number) =>
  String.fromCharCode(...b.subarray(from, to))

/**
 * Identifies the format from the file's bytes (the name and MIME type only help
 * with SVG). Throws an actionable LogoImportError for anything unsupported.
 */
export function sniffLogoFormat(head: Uint8Array, name = '', type = ''): LogoFormat {
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png'
  if (startsWith(head, [0xff, 0xd8, 0xff])) return 'jpeg'
  if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 12) === 'WEBP') return 'webp'

  const lower = name.toLowerCase()
  if (ascii(head, 0, 4) === 'GIF8') {
    throw new LogoImportError(
      'unsupported-type',
      `GIF isn't supported. Save the logo as PNG instead.`,
    )
  }
  if (ascii(head, 0, 4) === '%PDF' || ascii(head, 0, 4) === '%!PS') {
    throw new LogoImportError(
      'unsupported-type',
      `PDF, EPS and Illustrator files aren't supported. Export the logo as SVG or PNG.`,
    )
  }
  if (startsWith(head, [0x1f, 0x8b])) {
    throw new LogoImportError(
      'unsupported-type',
      lower.endsWith('.svgz')
        ? "Compressed SVG (.svgz) isn't supported. Save it as a plain .svg."
        : `Compressed files aren't supported. ${ACCEPTED}`,
    )
  }
  if (ascii(head, 4, 8) === 'ftyp') {
    const brand = ascii(head, 8, 12)
    const kind = /^avi/.test(brand) ? 'AVIF' : 'HEIC/HEIF'
    throw new LogoImportError(
      'unsupported-type',
      `${kind} isn't supported. Export the logo as PNG or JPEG.`,
    )
  }
  if (ascii(head, 0, 2) === 'BM') {
    throw new LogoImportError('unsupported-type', `BMP isn't supported. ${ACCEPTED}`)
  }

  const text = new TextDecoder('utf-8', { fatal: false })
    .decode(head)
    .replace(/^\uFEFF/, '')
    .trimStart()
  const hinted = lower.endsWith('.svg') || type === 'image/svg+xml'
  if (text.startsWith('<') && (/<svg[\s>/:]/i.test(text) || hinted)) return 'svg'
  throw new LogoImportError('unsupported-type', `This doesn't look like an image file. ${ACCEPTED}`)
}

const UNIT_PX: Record<string, number> = {
  '': 1,
  px: 1,
  pt: 4 / 3,
  pc: 16,
  mm: 96 / 25.4,
  cm: 96 / 2.54,
  in: 96,
  em: 16,
  ex: 8,
}

function parseLength(v: string | undefined): number | null {
  if (v === undefined) return null
  const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(px|pt|pc|mm|cm|in|em|ex)?\s*$/i.exec(v)
  if (!m) return null
  const n = Number(m[1]) * UNIT_PX[(m[2] ?? '').toLowerCase()]
  return Number.isFinite(n) && n > 0 ? n : null
}

function parseViewBox(v: string | undefined): { w: number; h: number } | null {
  if (v === undefined) return null
  const parts = v
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  if (parts.length !== 4 || !parts.every(Number.isFinite) || parts[2] <= 0 || parts[3] <= 0)
    return null
  return { w: parts[2], h: parts[3] }
}

interface Attr {
  name: string
  value: string
  raw: string
}

function parseAttributes(s: string): Attr[] {
  const out: Attr[] = []
  const re = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>/]+)))?/g
  for (let m = re.exec(s); m; m = re.exec(s)) {
    out.push({ name: m[1], value: m[2] ?? m[3] ?? m[4] ?? '', raw: m[0] })
  }
  return out
}

export interface PreparedSvg {
  svg: string
  width: number
  height: number
}

/**
 * Rewrites only the root <svg> tag so the document renders at `maxSide` pixels
 * on its longest side with its intended aspect ratio, and declares the SVG
 * namespace (an <img> renders nothing without it). Works on text; nothing is
 * parsed into a DOM.
 */
export function prepareSvgForRaster(
  text: string,
  maxSide: number = LOGO_LIMITS.workingSize,
): PreparedSvg {
  const src = text.replace(/^\uFEFF/, '')
  if (/<!ENTITY/i.test(src)) {
    throw new LogoImportError(
      'invalid-svg',
      'This SVG declares XML entities, which aren\'t allowed for safety. Re-export it as a plain or "optimized" SVG, or as PNG.',
    )
  }
  // Blank out comments (same length) so a commented-out <svg> isn't mistaken for the root.
  const searchable = src.replace(/<!--[\s\S]*?-->/g, (m) => ' '.repeat(m.length))
  const start = searchable.search(/<svg[\s>/]/i)
  if (start < 0)
    throw new LogoImportError(
      'invalid-svg',
      'No <svg> element was found in this file. Re-export it as SVG or PNG.',
    )
  let end = -1
  let quote = ''
  for (let i = start + 4; i < src.length; i++) {
    const ch = src[i]
    if (quote) {
      if (ch === quote) quote = ''
    } else if (ch === '"' || ch === "'") quote = ch
    else if (ch === '>') {
      end = i
      break
    }
  }
  if (end < 0)
    throw new LogoImportError(
      'invalid-svg',
      'This SVG is malformed (its <svg> tag never closes). Re-export it as SVG or PNG.',
    )

  let body = src.slice(start + 4, end)
  const selfClosing = /\/\s*$/.test(body)
  if (selfClosing) body = body.replace(/\/\s*$/, '')
  const attrs = parseAttributes(body)
  const get = (n: string) => attrs.find((a) => a.name === n)?.value

  const vb = parseViewBox(get('viewBox'))
  const w = parseLength(get('width'))
  const h = parseLength(get('height'))
  const stretch = (get('preserveAspectRatio') ?? '').trim().toLowerCase().startsWith('none')

  let aw: number
  let ah: number
  const extra: string[] = []
  if (vb && !(stretch && w && h)) {
    aw = vb.w
    ah = vb.h
  } else if (w && h) {
    aw = w
    ah = h
    if (!vb) extra.push(`viewBox="0 0 ${w} ${h}"`)
  } else {
    throw new LogoImportError(
      'invalid-svg',
      'This SVG has no viewBox or width/height, so its size is unknown. Add a viewBox (most editors do this when you "fit page to drawing") or export as PNG.',
    )
  }
  const scale = maxSide / Math.max(aw, ah)
  const width = Math.max(1, Math.round(aw * scale))
  const height = Math.max(1, Math.round(ah * scale))
  extra.unshift(`width="${width}"`, `height="${height}"`)
  if (!attrs.some((a) => a.name === 'xmlns')) extra.push('xmlns="http://www.w3.org/2000/svg"')
  if (/\bxlink:/.test(src) && !attrs.some((a) => a.name === 'xmlns:xlink')) {
    extra.push('xmlns:xlink="http://www.w3.org/1999/xlink"')
  }
  const kept = attrs.filter((a) => a.name !== 'width' && a.name !== 'height').map((a) => a.raw)
  const tag = `<svg ${[...extra, ...kept].join(' ')}${selfClosing ? '/' : ''}>`
  return { svg: src.slice(0, start) + tag + src.slice(end + 1), width, height }
}

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

function createContext(width: number, height: number): Ctx2D {
  let ctx: Ctx2D | null = null
  if (typeof OffscreenCanvas !== 'undefined') {
    ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  } else if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    ctx = canvas.getContext('2d', { willReadFrequently: true })
  }
  if (!ctx) {
    throw new LogoImportError(
      'unsupported-environment',
      "This browser can't process images here. Try a current version of Chrome, Firefox, Safari or Edge.",
    )
  }
  return ctx
}

function drawToRaster(source: CanvasImageSource, srcW: number, srcH: number): RasterImage {
  if (!(srcW > 0 && srcH > 0)) {
    throw new LogoImportError('decode-failed', 'The image has no size. Try re-exporting it as PNG.')
  }
  const s = LOGO_LIMITS.workingSize / Math.max(srcW, srcH)
  const width = Math.max(1, Math.round(srcW * s))
  const height = Math.max(1, Math.round(srcH * s))
  const ctx = createContext(width, height)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(source, 0, 0, width, height)
  try {
    return ctx.getImageData(0, 0, width, height)
  } catch {
    throw new LogoImportError(
      'unreadable-pixels',
      "The browser blocked reading this image's pixels (usually an SVG with embedded HTML or external content). Export the logo as PNG instead.",
    )
  }
}

function loadImage(url: string, failure: LogoImportError): Promise<HTMLImageElement> {
  if (typeof Image === 'undefined') {
    return Promise.reject(
      new LogoImportError('unsupported-environment', 'Image import needs a browser.'),
    )
  }
  return new Promise((resolve, reject) => {
    const img = new Image()
    const timer = setTimeout(() => {
      img.src = ''
      reject(
        new LogoImportError(
          'decode-failed',
          'The image took too long to render. Simplify it or export it as PNG.',
        ),
      )
    }, DECODE_TIMEOUT_MS)
    img.onload = () => {
      clearTimeout(timer)
      resolve(img)
    }
    img.onerror = () => {
      clearTimeout(timer)
      reject(failure)
    }
    img.decoding = 'async'
    img.src = url
  })
}

async function rasterizeSvg(text: string): Promise<RasterImage> {
  const prepared = prepareSvgForRaster(text)
  const url = URL.createObjectURL(new Blob([prepared.svg], { type: 'image/svg+xml' }))
  try {
    const img = await loadImage(
      url,
      new LogoImportError(
        'invalid-svg',
        "This SVG couldn't be rendered; it may be malformed. Open and re-save it in a vector editor, or export as PNG.",
      ),
    )
    return drawToRaster(img, prepared.width, prepared.height)
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function rasterizeBitmap(file: File): Promise<RasterImage> {
  const failure = new LogoImportError(
    'decode-failed',
    "This image couldn't be read. It may be damaged or use an unusual encoding; open it and save it again as PNG.",
  )
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      throw failure
    }
    try {
      return drawToRaster(bitmap, bitmap.width, bitmap.height)
    } finally {
      bitmap.close?.()
    }
  }
  if (typeof URL.createObjectURL !== 'function') {
    throw new LogoImportError('unsupported-environment', 'Image import needs a browser.')
  }
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url, failure)
    return drawToRaster(img, img.naturalWidth, img.naturalHeight)
  } finally {
    URL.revokeObjectURL(url)
  }
}
