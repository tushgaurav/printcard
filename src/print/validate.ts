import type { Ink, PrintFormat, PrintModel } from './model'

export const FORMATS: readonly PrintFormat[] = ['stl', '3mf', 'parts']
export const INKS: readonly Ink[] = ['text', 'accent']

export class PrintExportError extends Error {
  override name = 'PrintExportError'
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

/** Lower-case #rrggbb, accepting #rgb and missing '#'. */
export function normalizeColor(value: unknown, label: string): string {
  const raw = typeof value === 'string' ? value.trim().replace(/^#/, '').toLowerCase() : ''
  const hex = /^[0-9a-f]{3}$/.test(raw) ? raw.replace(/./g, (c) => c + c) : raw
  if (!/^[0-9a-f]{6}$/.test(hex)) throw new PrintExportError(`Invalid ${label} color: ${value}`)
  return '#' + hex
}

/** Throws a PrintExportError for anything the exporter cannot turn into a printable solid. */
export function validateModel(model: PrintModel, format: PrintFormat): void {
  if (!FORMATS.includes(format)) throw new PrintExportError(`Unknown print format: ${format}`)
  if (!model || typeof model !== 'object') throw new PrintExportError('Missing print model')
  const { width, height, radius, thickness, relief } = model
  if (!finite(width) || !finite(height) || width <= 0 || height <= 0)
    throw new PrintExportError('Card width and height must be positive')
  if (!finite(radius) || radius < 0) throw new PrintExportError('Corner radius must be 0 or more')
  if (!finite(thickness) || thickness <= 0)
    throw new PrintExportError('Card thickness must be positive')
  if (!finite(relief) || relief <= 0 || relief >= thickness)
    throw new PrintExportError('Relief must be positive and less than the card thickness')
  if (!['raised', 'engraved', 'inlay'].includes(model.finish))
    throw new PrintExportError(`Unknown finish: ${model.finish}`)
  if (model.mode !== 'single' && model.mode !== 'multi')
    throw new PrintExportError(`Unknown color mode: ${model.mode}`)
  if (model.finish === 'inlay' && model.mode !== 'multi')
    throw new PrintExportError('The inlay finish needs multicolor mode')
  if (model.finish === 'inlay' && format === 'stl')
    throw new PrintExportError(
      'An inlay is flush, so a single merged STL would be a blank card. Export 3MF or per-filament parts.',
    )
  if (!model.colors || typeof model.colors !== 'object')
    throw new PrintExportError('Missing card colors')
  normalizeColor(model.colors.base, 'base')
  if (model.mode === 'multi') for (const ink of INKS) normalizeColor(model.colors[ink], ink)
  if (!model.art || typeof model.art !== 'object') throw new PrintExportError('Missing card art')
  for (const ink of INKS) {
    const shapes = model.art[ink] ?? []
    if (!Array.isArray(shapes)) throw new PrintExportError(`Art layer ${ink} must be an array`)
  }
}
