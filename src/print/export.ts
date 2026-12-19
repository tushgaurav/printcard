import { strToU8, zipSync, type Zippable } from 'fflate'
import type { PrintFormat, PrintModel } from './model'
import { buildGeometry, ROLE_NAMES, type Filament } from './geometry'
import { writeStl } from './stl'
import { write3mf } from './threemf'
import { validateModel } from './validate'

export { setManifoldWasmUrl } from './manifold'
export { PrintExportError } from './validate'

export const PRINT_MIME: Record<PrintFormat, string> = {
  stl: 'model/stl',
  '3mf': 'model/3mf',
  parts: 'application/zip',
}

/** Download name for an export, e.g. `jane-doe.3mf` or `jane-doe-parts.zip`. */
export function printFileName(model: Pick<PrintModel, 'title'>, format: PrintFormat): string {
  const slug = slugify(model.title?.trim() || 'Card')
  return format === 'parts' ? `${slug}-parts.zip` : `${slug}.${format}`
}

/**
 * Build printable, watertight millimetre geometry for a card.
 *
 * - `stl`: one merged binary STL solid (single color, or multicolor raised/engraved).
 * - `3mf`: one object; multicolor cards are an assembly of Base/Text/Accent parts with
 *   per-part materials and extruder assignments.
 * - `parts`: ZIP of binary STLs, one per filament color, all in the same coordinate frame.
 *
 * Front face is +z with the card bottom on z = 0; x/y match the model with y flipped so the
 * print reads correctly from above. Throws PrintExportError for invalid input.
 */
export async function exportPrint(model: PrintModel, format: PrintFormat): Promise<Uint8Array> {
  validateModel(model, format)
  const title = model.title?.trim() || 'Card'

  if (format === 'stl') {
    const { bodies } = await buildGeometry(model, 'merged')
    return writeStl([bodies[0].mesh], title)
  }

  if (format === '3mf') {
    const { filaments, bodies } = await buildGeometry(
      model,
      model.mode === 'multi' ? 'role' : 'merged',
    )
    return write3mf({
      title,
      materials: filaments.map((f) => ({ name: filamentLabel(f), color: f.color })),
      parts: bodies.map((b) => ({ name: b.name, material: b.filament - 1, mesh: b.mesh })),
    })
  }

  const { filaments, bodies } = await buildGeometry(model, 'filament')
  const slug = slugify(title)
  const files: Zippable = {}
  const lines = [
    `${title}: one STL per filament, all in the same coordinate frame (mm).`,
    'Import every file together as ONE object with multiple parts (do not let the slicer',
    're-center them separately), then give each part the filament listed below.',
    '',
  ]
  for (const body of bodies) {
    const filament = filaments.find((f) => f.index === body.filament)!
    const name = `${slug}-filament-${filament.index}-${body.roles.join('-')}.stl`
    files[name] = writeStl([body.mesh], `${title} filament ${filament.index}`)
    lines.push(`Filament ${filament.index}  ${filament.color}  ${filamentLabel(filament)}  ${name}`)
  }
  files['README.txt'] = strToU8(lines.join('\n') + '\n')
  return zipSync(files, { level: 6 })
}

function filamentLabel(filament: Filament): string {
  return filament.roles.map((role) => ROLE_NAMES[role]).join(' + ')
}

function slugify(title: string): string {
  const slug = title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '')
  return slug || 'card'
}
