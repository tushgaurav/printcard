import { bounds, transform } from './geometry'
import { groupLabels } from './templates'
import type { TextField } from './compose'
import type { PrintModel } from '../print/model'

/** Cut a small proof from the final outlines. Re-composing at a smaller
 * card size would change the very strokes this test is meant to check. */
export function testStrip(model: PrintModel, field: TextField): PrintModel {
  const { text, accent } = field.art
  const box = bounds([...text, ...accent])
  const width = Math.max(16, Math.ceil(box.w + 4))
  const height = Math.max(9, Math.ceil(box.h + 4))
  const x = (width - box.w) / 2 - box.x
  const y = (height - box.h) / 2 - box.y
  return {
    ...model,
    title: model.title + ' · ' + groupLabels[field.id] + ' test',
    width,
    height,
    radius: Math.min(2, model.radius),
    art: { text: transform(text, x, y), accent: transform(accent, x, y) },
  }
}
