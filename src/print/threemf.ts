import { strToU8, zipSync, type Zippable } from 'fflate'
import type { MeshData } from './geometry'

export interface ThreeMfMaterial {
  name: string
  /** #rrggbb */
  color: string
}

export interface ThreeMfPart {
  name: string
  /** Index into materials; also the 1-based slicer extruder (material + 1). */
  material: number
  mesh: MeshData
}

export interface ThreeMfDocument {
  title: string
  materials: ThreeMfMaterial[]
  parts: ThreeMfPart[]
}

const CORE = 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02'
const IDENTITY = '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1'

const escape = (s: string) =>
  s.replace(
    /[<>&"'\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c] ?? '',
  )

/** Nine significant digits round-trip every float32. Fixed decimal rounding
 * can flatten a triangle whose vertices are nearly, but not quite, collinear. */
const num = (v: number) => String(Number(v.toPrecision(9)))

function meshXml(mesh: MeshData, out: string[]): void {
  const { positions: p, indices: t } = mesh
  out.push('<mesh><vertices>')
  for (let i = 0; i < p.length; i += 3)
    out.push(`<vertex x="${num(p[i])}" y="${num(p[i + 1])}" z="${num(p[i + 2])}"/>`)
  out.push('</vertices><triangles>')
  for (let i = 0; i < t.length; i += 3)
    out.push(`<triangle v1="${t[i]}" v2="${t[i + 1]}" v3="${t[i + 2]}"/>`)
  out.push('</triangles></mesh>')
}

/**
 * Core-spec 3MF. Colors are core <basematerials> (displaycolor) on each mesh object. Multi-part
 * cards are one build item whose object is an assembly of <components>, one per part, plus a
 * Bambu Studio / OrcaSlicer Metadata/model_settings.config that names each part and assigns
 * extruder = material + 1, so the parts arrive as one object with filaments pre-assigned.
 */
export function write3mf(doc: ThreeMfDocument): Uint8Array {
  const title = doc.title.trim() || 'Card'
  const out: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<model unit="millimeter" xml:lang="en-US" xmlns="${CORE}">`,
    `<metadata name="Title">${escape(title)}</metadata>`,
    '<metadata name="Application">PrintCard</metadata>',
    '<resources>',
    '<basematerials id="1">',
    ...doc.materials.map(
      (m) => `<base name="${escape(m.name)}" displaycolor="${m.color.toUpperCase()}FF"/>`,
    ),
    '</basematerials>',
  ]
  const single = doc.parts.length === 1
  doc.parts.forEach((part, i) => {
    const name = single ? title : part.name
    out.push(
      `<object id="${i + 2}" type="model" name="${escape(name)}" pid="1" pindex="${part.material}">`,
    )
    meshXml(part.mesh, out)
    out.push('</object>')
  })
  const assembly = doc.parts.length + 2
  if (!single) {
    out.push(`<object id="${assembly}" type="model" name="${escape(title)}"><components>`)
    doc.parts.forEach((_, i) => out.push(`<component objectid="${i + 2}"/>`))
    out.push('</components></object>')
  }
  out.push(`</resources><build><item objectid="${single ? 2 : assembly}"/></build></model>`)

  const files: Zippable = {
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>' +
        '<Default Extension="config" ContentType="application/xml"/>' +
        '</Types>',
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>' +
        '</Relationships>',
    ),
    '3D/3dmodel.model': strToU8(out.join('')),
  }
  if (!single) {
    const config = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<config>',
      `  <object id="${assembly}">`,
      `    <metadata key="name" value="${escape(title)}"/>`,
      `    <metadata key="extruder" value="${doc.parts[0].material + 1}"/>`,
      ...doc.parts.flatMap((part, i) => [
        `    <part id="${i + 2}" subtype="normal_part">`,
        `      <metadata key="name" value="${escape(part.name)}"/>`,
        `      <metadata key="matrix" value="${IDENTITY}"/>`,
        `      <metadata key="extruder" value="${part.material + 1}"/>`,
        '    </part>',
      ]),
      '  </object>',
      '</config>',
      '',
    ]
    files['Metadata/model_settings.config'] = strToU8(config.join('\n'))
  }
  return zipSync(files, { level: 6 })
}
