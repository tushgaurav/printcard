import QRCode from 'qrcode'
import { paletteFor, type Card } from './templates'
import { clamp, contrast, luminance, rect } from './geometry'
import type { Ink, Shape } from '../print/model'

/** Size includes the four-cell quiet zone required on every side. */
export function qrDimensions(card: Card) {
  const { width, height } = card
  const max = Math.floor(Math.min(width * 0.46, height - 8) * 2) / 2
  const preferred = Math.round(Math.min((width * 30.5) / 85, (height * 42) / 55) * 2) / 2
  return { max, side: clamp(card.qrSize ?? preferred, 14, max) }
}

/** Empty is allowed in a vCard. A malformed link must never silently turn
 * into an unrelated HTTPS destination when the card is printed. */
export function websiteLink(card: Card): string | null {
  const raw = card.contacts.find((c) => c.type === 'website')?.value.trim()
  if (!raw) return ''
  const link = /^https?:\/\//i.test(raw) ? raw : 'https://' + raw.replace(/^\/\//, '')
  const address = link.replace(/^https?:\/\//i, '')
  if (!address || /^[/?#]|^[^/?#]+:\/\//.test(address) || /[\\\r\n\t]/.test(link)) return null
  try {
    const url = new URL(link)
    if (!url.hostname || url.username || url.password || /^https?$/i.test(url.hostname)) return null
    return link.replaceAll(' ', '%20')
  } catch {
    return null
  }
}

export function qrPayload(card: Card, link = websiteLink(card)): string {
  if (card.qrMode === 'custom') return card.qrValue.trim()
  if (link === null) return ''
  const field = (type: string) => card.contacts.find((c) => c.type === type)?.value.trim() ?? ''
  if (card.qrMode === 'website') return link
  const name = card.name.trim() || card.company.trim()
  if (!name) return ''
  const escape = (s: string) => s.replace(/([\\,;])/g, '\\$1').replace(/\r?\n/g, '\\n')
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    'FN:' + escape(name),
    'N:;' + escape(name) + ';;;',
    ...[
      ['ORG', card.company],
      ['TITLE', card.role],
      ['TEL', field('phone')],
      ['EMAIL', field('email')],
      ['URL', link],
      [
        'NOTE',
        card.contacts
          .filter((c) => ['social', 'address', 'custom'].includes(c.type))
          .map((c) => c.value.trim())
          .filter(Boolean)
          .join('\n'),
      ],
    ]
      .filter(([, value]) => value)
      .map(([key, value]) => key + ':' + escape(value)),
    'END:VCARD',
  ].join('\r\n')
}

export function qrArt(card: Card, side: number) {
  const link = card.qrMode === 'custom' ? '' : websiteLink(card)
  const value = qrPayload(card, link)
  const palette = paletteFor(card)
  const { base, accent, text } = palette
  const ink: Ink = contrast(base, text) >= contrast(base, accent) ? 'text' : 'accent'
  const runs: Shape = []
  if (link === null)
    return {
      shapes: [],
      ink,
      module: 0,
      error: 'Check the website in Contact details. Use an address like example.com.',
    }
  if (!value) return { shapes: [], ink, module: 0 }
  let code
  try {
    code = QRCode.create(value, { errorCorrectionLevel: 'M' })
  } catch {
    return {
      shapes: [],
      ink,
      module: 0,
      error: 'The QR code could not fit this content. Shorten the details or use a link.',
    }
  }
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
