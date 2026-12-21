import type { Ink, PrintModel } from './model'
import { normalizeColor } from './validate'

export type Role = 'base' | Ink
export const ROLES: readonly Role[] = ['base', 'text', 'accent']
export const ROLE_NAMES: Record<Role, string> = { base: 'Base', text: 'Text', accent: 'Accent' }

export interface Filament {
  /** 1-based slicer filament number. */
  index: number
  color: string
  roles: Role[]
}

/** Solid volume in cubic millimeters, before slicer-specific adjustments. */
export type FilamentVolume = Filament & { volume: number }

export function filamentUsage(volume: number, cards: number, diameter: number, density: number) {
  const cubicCm = (volume * cards) / 1000
  const area = Math.PI * (diameter / 2) ** 2
  return { grams: cubicCm * density, meters: cubicCm / area }
}

/** Setup and export assign slots in the same order. At export time the
 * geometry kernel can omit additional parts that vanished during cleanup. */
export function filamentPlan(
  model: PrintModel,
  present = ROLES.filter(
    (role) => role === 'base' || (model.mode === 'multi' && model.art[role].length > 0),
  ),
) {
  const filaments: Filament[] = []
  for (const role of present) {
    const color = normalizeColor(model.colors[role], role)
    let filament = filaments.find((f) => f.color === color)
    if (!filament) {
      filament = { index: filaments.length + 1, color, roles: [] }
      filaments.push(filament)
    }
    filament.roles.push(role)
  }
  return filaments
}

export function filamentLabel(filament: Filament) {
  return filament.roles.map((role) => ROLE_NAMES[role]).join(' + ')
}

export function canSwap(model: PrintModel) {
  const filaments = filamentPlan(model)
  return model.finish === 'raised' && filaments.length === 2 && filaments[0].roles.length === 1
}
