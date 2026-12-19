import type { PrintModel, Shape } from '../print/model'
import { inks } from './templates'

const num = (value: number) => Math.round(value * 1000) / 1000
export function pathString(shape: Shape): string {
  return shape
    .map((ring) => 'M' + ring.map(([x, y]) => num(x) + ' ' + num(y)).join('L') + 'Z')
    .join('')
}

/** Fully outlined, millimetre sized artwork. No embedded text or external resources. */
export function makeSVG(model: PrintModel, showRelief = false): string {
  const { width, height, radius, art } = model
  const color = inks(model)
  const base = '<rect width="' + width + '" height="' + height + '" rx="' + radius + '"/>'
  const pattern = (['accent', 'text'] as const)
    .map(
      (ink) =>
        '<g fill="' +
        color[ink] +
        '">' +
        art[ink].map((shape) => '<path d="' + pathString(shape) + '"/>').join('') +
        '</g>',
    )
    .join('')
  const shaded = showRelief && model.finish !== 'inlay'
  const dy = model.finish === 'engraved' ? -0.28 : 0.28
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    'mm" height="' +
    height +
    'mm" viewBox="0 0 ' +
    width +
    ' ' +
    height +
    '">' +
    '<defs><clipPath id="card">' +
    base +
    '</clipPath>' +
    (shaded
      ? '<filter x="-10%" y="-10%" width="120%" height="120%" id="relief"><feDropShadow dx="0.07" dy="' +
        dy +
        '" stdDeviation=".14" flood-opacity=".52"/></filter>'
      : '') +
    '</defs>' +
    '<g fill="' +
    color.base +
    '">' +
    base +
    '</g><g clip-path="url(#card)" fill-rule="evenodd"><g' +
    (shaded ? ' filter="url(#relief)"' : '') +
    '>' +
    pattern +
    '</g></g></svg>'
  )
}
