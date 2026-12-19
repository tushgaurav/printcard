import QRCode from 'qrcode'
import { paletteFor, type Card } from './templates'
import { contrast, luminance, rect } from './geometry'
import type { Ink, Shape } from '../print/model'

export function qrPayload(card: Card): string {
  if (card.qrMode === 'custom') return card.qrValue.trim()
  const field = (type: string) => card.contacts.find((c) => c.type === type)?.value.trim() ?? ''
  const url = field('website')
  const link = url && !/^https?:\/\//i.test(url) ? 'https://' + url : url
  if (card.qrMode === 'website') return link
  const escape = (s: string) => s.replace(/([\\,;])/g, '\\$1').replace(/\r?\n/g, '\\n')
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    'FN:' + escape(card.name),
    'N:;' + escape(card.name) + ';;;',
    ...[
      ['ORG', card.company],
      ['TITLE', card.role],
      ['TEL', field('phone')],
      ['EMAIL', field('email')],
      ['URL', link],
    ]
      .filter(([, value]) => value)
      .map(([key, value]) => key + ':' + escape(value)),
    'END:VCARD',
  ].join('\r\n')
}

export function qrArt(card: Card, side: number) {
  const value = qrPayload(card)
  const palette = paletteFor(card)
  const { base, accent, text } = palette
  const ink: Ink = contrast(base, text) >= contrast(base, accent) ? 'text' : 'accent'
  const runs: Shape = []
  if (!value) return { shapes: [], ink, module: 0 }
  const code = QRCode.create(value, { errorCorrectionLevel: 'M' })
  const count = code.modules.size
  const unit = side / (count + 8)
  const invert = card.mode === 'multi' && luminance(palette[ink]) > luminance(base)
  const dark = (x: number, y: number) =>
    x >= 4 && y >= 4 && x < count + 4 && y < count + 4 && Boolean(code.modules.get(y - 4, x - 4))
  // Preserve the four-module quiet zone and keep the foreground dark on dark stock.
  for (let y = 0; y < count + 8; y++) {
    for (let x = 0; x < count + 8;) {
      if (dark(x, y) === invert) {
        x++
        continue
      }
      const start = x++
      while (x < count + 8 && dark(x, y) !== invert) x++
      runs.push(rect(start * unit, y * unit, (x - start) * unit, unit))
    }
  }
  // Adjacent runs share one fill, so anti-aliasing cannot introduce seams
  // across the quiet zone or the QR finder patterns.
  return { shapes: [runs], ink, module: unit }
}
