import type { PrintModel } from './model'

export type LayerSettings = { layerHeight: number; firstLayerHeight: number }
export const defaultLayers: LayerSettings = { layerHeight: 0.2, firstLayerHeight: 0.2 }

// Work in integer micrometres. In particular, 1.2 - 0.2 followed by
// division by a non-binary layer height must not move the pause a layer.
const units = (mm: number) => Math.round(mm * 1000)
const mm = (units: number) => units / 1000

/** One-based layer numbers for a flat-backed card, face up, with no raft.
 * At a non-integral boundary, estimate which layers intersect the base
 * using the midpoint of each slice. Exact rounding can vary by slicer. */
export function layerChange(model: PrintModel, settings: LayerSettings) {
  if (model.finish !== 'raised' || !(model.art.text.length || model.art.accent.length)) return null
  const base = units(model.thickness)
  const relief = units(model.relief)
  const step = units(settings.layerHeight)
  const first = units(settings.firstLayerHeight)
  if (!(step >= 40 && step <= 600 && first >= 40 && first <= 600)) return null

  const layersThrough = (height: number) => 1 + Math.round((height - first) / step)
  const z = (layer: number) => first + (layer - 1) * step
  const after = layersThrough(base)
  const total = layersThrough(base + relief)
  const artwork = total - after
  // Find nearby dimensions that land on full layers. Leave enough base
  // for the editor's 0.4 mm reserve and aim for two artwork layers.
  const artSteps = Math.min(
    Math.floor(1000 / step),
    Math.max(2, Math.round(relief / step), Math.ceil(100 / step)),
  )
  const alignedRelief = artSteps * step
  const minBase = Math.max(600, 400 + alignedRelief)
  const minLayers = 1 + Math.ceil((minBase - first) / step)
  const maxLayers = 1 + Math.floor((4000 - first) / step)
  const alignedBase = z(Math.min(maxLayers, Math.max(minLayers, after)))
  return {
    after,
    before: after + 1,
    baseZ: mm(z(after)),
    artworkZ: mm(z(after + 1)),
    exact: z(after) === base,
    artwork,
    total,
    fit:
      alignedBase !== base || alignedRelief !== relief
        ? { thickness: mm(alignedBase), relief: mm(alignedRelief) }
        : null,
  }
}

export type LayerChange = NonNullable<ReturnType<typeof layerChange>>
