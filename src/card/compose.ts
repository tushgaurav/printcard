import type { Ink, PrintModel, Point, Shape } from '../print/model'
import type { Card, Group } from './templates'
import { getTemplate, groupLabels, paletteFor, maxRelief } from './templates'
import { bounds, fitOffset, contrast, touchesBox, transform, type Bounds } from './geometry'
import { mark, contactMark } from './marks'
import { lettering, type TextStyle } from './type'
import { getPattern } from './patterns'
import { qrArt, qrDimensions } from './qr'
import {
  contactRows,
  fitColumn,
  fitSideMark,
  labelBlock,
  nameBlock,
  type ColumnItem,
} from './layout'

export type Issue = { level: 'error' | 'warning'; message: string }
export type TextField = { id: Exclude<Group, 'qr' | 'logo'>; art: PrintModel['art'] }
export type PlacedGroup = Bounds & {
  id: Group
  offset: Point
  min: Point
  max: Point
  innerRadius: number
  conflict?: 'pattern' | 'content'
}
export type Composition = {
  model: PrintModel
  fields: TextField[]
  lettering: Shape[]
  groups: PlacedGroup[]
  issues: Issue[]
  minType: number
  nameLines: number
  nameSize: number
  module: number
  usesSystemType: boolean
}

type Placement = {
  x: number
  nameY: number
  roleY: number
  width: number
  nameSize: number
  logo: [number, number, number]
  contactX: number
  contactBottom: number
  contactWidth: number
  align?: 'left' | 'center' | 'right'
  splitName?: boolean
}

function presetLayout(card: Card): Placement {
  const base: Placement = {
    x: 6.3,
    nameY: 23.65,
    roleY: 29.15,
    width: 41.5,
    nameSize: 7.8,
    logo: [10.4, 9.5, 8.2],
    contactX: 6.4,
    contactBottom: 49,
    contactWidth: 40.5,
  }
  const { layout, id } = getTemplate(card.template)
  switch (layout) {
    case 'center':
      return {
        ...base,
        x: 42.5,
        nameY: 23,
        roleY: 29,
        logo: [42.5, 10.3, 7.35],
        width: 69,
        nameSize: 9.25,
        contactX: 42.5,
        contactBottom: 48.1,
        contactWidth: 68,
        align: 'center',
      }
    case 'split':
      return {
        ...base,
        nameY: 13.5,
        roleY: 19.3,
        logo: [10.2, 28.8, 7.8],
        nameSize: 7.45,
        width: 40,
        contactWidth: 39,
      }
    case 'poster':
      return { ...base, nameY: 24, roleY: 30.1, logo: [10, 8.8, 7.4], nameSize: 9, width: 40.5 }
    case 'stack':
      return {
        ...base,
        nameY: 14.3,
        roleY: 30,
        logo: id === 'index' ? [73.5, 11.1, 9.5] : [43.1, 9.86, 6.8],
        nameSize: 11.4,
        width: 40.4,
        splitName: true,
      }
    case 'emblem':
      return {
        ...base,
        nameY: 18.2,
        roleY: 24.15,
        width: 36.2,
        contactWidth: 36.5,
        nameSize: 8.9,
        logo: [64.5, 27.5, 19],
      }
    case 'folio':
      return {
        ...base,
        logo: [72.5, 11.6, 10.3],
        nameY: 16.25,
        roleY: 23.5,
        nameSize: id === 'press' ? 12.5 : 10.4,
        width: id === 'coast' ? 55 : 54,
        contactWidth: 41,
      }
    default:
      return id === 'eclipse' ? { ...base, width: 34.1, contactWidth: 35.7 } : base
  }
}

/** Keep each template's hierarchy and reserve a clear square for the QR. */
function layoutFor(card: Card): Placement {
  const base = presetLayout(card)
  if (!card.qr) return base
  const { layout } = getTemplate(card.template)
  const width = 85 - 4.25 - (qrDimensions(card).side * 85) / card.width - 6.3 - 2.5
  const fit = { ...base, width, contactWidth: width }
  if (layout === 'center') {
    const x = 6.3 + width / 2
    return { ...fit, x, contactX: x, logo: [x, 10.3, 7.35] }
  }
  if (layout === 'folio' || layout === 'emblem')
    return { ...fit, nameY: 14.25, roleY: 20.8, nameSize: 8, logo: [10.2, 29.3, 7.8] }
  if (layout === 'stack') return { ...fit, logo: [6.3 + width - 3.4, 9.86, 6.8] }
  return fit
}

/** Lay out once in physical units. The viewer, drag handles and downloads consume this same result. */
export function compose(card: Card): Composition {
  const { title, width, height, radius, thickness, finish, mode } = card
  const colors = paletteFor(card)
  const relief = Math.min(card.relief, maxRelief(thickness))
  const art: PrintModel['art'] = { text: [], accent: [] }
  const typeShapes: Shape[] = []
  const fields: TextField[] = []
  const model: PrintModel = {
    title,
    width,
    height,
    radius,
    thickness,
    relief,
    finish,
    mode,
    colors,
    art,
  }
  const groups: PlacedGroup[] = [],
    issues: Issue[] = []
  const sx = width / 85,
    sy = height / 55,
    s = Math.min(sx, sy)
  const template = getTemplate(card.template)
  const layout = layoutFor(card)
  const missing = new Set<string>()
  const inkBounds = new Map<Group, Bounds[]>()
  let usesSystemType = false
  let minType = Infinity,
    module = 0

  const add = (id: Group, layers: Partial<Record<Ink, Shape[]>>, zone?: Bounds) => {
    const b = zone || bounds([...(layers.text ?? []), ...(layers.accent ?? [])])
    if (!Number.isFinite(b.x)) return
    const inset = 1
    const innerRadius = radius - inset
    const min: Point = [inset - b.x, inset - b.y],
      max: Point = [width - inset - b.x - b.w, height - inset - b.y - b.h]
    const [dx, dy] = fitOffset(min, max, card.offsets[id] || [0, 0], innerRadius)
    groups.push({ ...b, x: b.x + dx, y: b.y + dy, id, min, max, innerRadius, offset: [dx, dy] })
    const parts: Bounds[] = []
    const field: PrintModel['art'] = { text: [], accent: [] }
    for (const ink of ['text', 'accent'] as const) {
      const shapes = layers[ink]
      if (shapes) {
        const placed = dx || dy ? transform(shapes, dx, dy) : shapes
        art[ink].push(...placed)
        field[ink] = placed
        if (!zone) parts.push(...placed.map((shape) => bounds([shape])))
      }
    }
    if (id !== 'qr' && id !== 'logo' && field.text.length) {
      typeShapes.push(...field.text)
      fields.push({ id, art: field })
    }
    inkBounds.set(id, zone ? [groups[groups.length - 1]] : parts)
  }
  const text = (value: string, x: number, y: number, style: TextStyle) => {
    const letters = lettering(value, x, y, style)
    if (letters.system) usesSystemType = true
    if (letters.shapes.length) minType = Math.min(minType, letters.size)
    letters.missing.forEach((c) => missing.add(c))
    return letters.shapes
  }
  const centered = layout.align === 'center'
  // Only the background motif reflects. Re-anchor letters, marks and the code
  // on the opposite side without reversing any of their outlines.
  const swap = card.swapSides && (!centered || card.qr)
  const align = centered ? 'center' : swap ? 'right' : 'left'
  const anchor = (x: number) => (swap ? width - x : x)
  let motif =
    card.pattern && !card.qr
      ? transform(getPattern(card.template), anchor(0), 0, swap ? -sx : sx, sy)
      : []
  const sideMark = template.layout === 'folio' || template.layout === 'emblem'
  const split = template.layout === 'split' || (card.qr && sideMark)
  const sideLogo = (!card.qr && sideMark) || template.layout === 'stack'
  const separator = card.pattern && !card.qr && template.id === 'editorial'
  const openColumn =
    !card.qr &&
    (!card.pattern || template.id === 'plain') &&
    !(template.layout === 'emblem' && card.logoEnabled)
  const [mx, my, ms] = layout.logo
  const logoSize = ((ms * card.logoSize) / 100) * s
  // Grow corner marks into the text column instead of across the edge
  // of the reserved pattern or the QR quiet zone.
  const logoRight =
    template.layout === 'stack' && (template.id !== 'index' || card.qr)
      ? (layout.x + layout.width) * sx
      : template.id === 'draft' && motif.length
        ? 78 * sx
        : width - s
  const logoTop = template.id === 'press' && motif.length ? 3.65 * sy : s
  const logoX = anchor(Math.min(mx * sx, logoRight - logoSize / 2))
  const logoY = Math.max(my * sy, logoTop + logoSize / 2)
  const logo = card.logoEnabled
    ? mark(card.logo, logoX, logoY, logoSize, card.name, card.font, card.upload?.shape)
    : []
  const logoBox = bounds(logo)
  const x = anchor(layout.x * sx)
  const columnWidth = openColumn && !centered ? width - layout.x * sx * 2 : layout.width * sx
  const logoGap = swap ? x - logoBox.x - logoBox.w : logoBox.x - x
  const firstWidth =
    sideLogo && logo.length
      ? Math.min(columnWidth, logoGap - (template.id === 'plain' ? 6 : 2) * s)
      : columnWidth
  const bodyFont = card.bodyFont === 'sans' ? 'detail' : card.bodyFont
  const lineWidth = card.strengthenText ? card.lineWidth : undefined
  const protect = !!lineWidth && lineWidth > 0.3
  const tracking = protect ? (bodyFont === 'mono' ? 0.012 : 0.026) : 0
  const bodyScale = card.bodySize / 100
  const nameScale = card.nameSize / 100
  const targetIcon = Math.min((protect ? 3.46 : 3.06) * bodyScale, 3.6) * s
  const iconGap = (protect ? 1.4 : 1.55) * s
  const contactWidth =
    openColumn && !centered ? width - 2 * layout.contactX * sx : layout.contactWidth * sx
  const detailStyle = { face: bodyFont, lineWidth, tracking, condense: protect, align } as const
  const idealHeight = Math.min((protect ? 3.72 : 3.35) * bodyScale, 4.2) * s
  const contacts = contactRows(
    card.contacts.filter((c) => c.value.trim()),
    {
      ...detailStyle,
      size: idealHeight,
      width: contactWidth - (card.contactIcons ? targetIcon + iconGap : 0),
    },
  )
  const hasCompany = Boolean(card.company.trim())
  const tight = contacts.length > 3 || hasCompany
  const bodyHeight = contacts.length >= 5 ? Math.min(idealHeight, 3.05 * s) : idealHeight
  const rowGap =
    Math.min(
      centered ? 4.42 : 5.12,
      (layout.contactBottom - (hasCompany ? 32.9 : 29.55)) / Math.max(contacts.length - 0.5, 1),
    ) * sy
  const contactY = layout.contactBottom * sy - (contacts.length - 1) * rowGap
  const shiftY = tight && !centered && layout.nameY > 19 ? -1.65 : 0
  const lines: Shape[] = [],
    icons: Shape[] = []
  const iconSize = Math.min(targetIcon, rowGap * 0.77)
  const iconSpace = card.contactIcons ? iconSize + iconGap : 0
  contacts.forEach((contact, i) => {
    const baseline = contactY + i * rowGap
    const row = text(
      contact.value,
      centered
        ? anchor(layout.contactX * sx) + iconSpace / 2
        : anchor(layout.contactX * sx + iconSpace),
      baseline,
      {
        ...detailStyle,
        size: Math.min(bodyHeight, rowGap * 0.9),
        width: contactWidth - iconSpace,
      },
    )
    lines.push(...row)
    if (card.contactIcons && row.length && !contact.continuation) {
      const left = centered
        ? bounds(row).x - iconSpace
        : anchor(layout.contactX * sx) - (swap ? iconSize : 0)
      icons.push(
        ...contactMark(
          contact.type,
          left,
          baseline - Math.min(bodyHeight, rowGap * 0.9) * 0.34,
          iconSize,
          lineWidth,
        ),
      )
    }
  })
  const contactTop = bounds([...lines, ...icons]).y
  const nameY = (layout.splitName ? 24 : layout.nameY + shiftY) * sy
  const stack = !!layout.splitName
  const nameWidth =
    sideLogo && (!stack || logoBox.y + logoBox.h > 15.2 * sy) ? firstWidth : columnWidth
  const name = nameBlock(
    card,
    x,
    nameY,
    {
      face: card.font,
      lineWidth,
      size: layout.nameSize * nameScale * s,
      width: nameWidth,
      tracking: card.font === 'mono' ? -0.025 : -0.026,
      align,
    },
    firstWidth,
    stack,
    s,
  )
  name.missing.forEach((c) => missing.add(c))
  if (name.system) usesSystemType = true
  const identity: ColumnItem[] = [{ id: 'name', shapes: name.shapes, size: name.size }]
  const roleY = (layout.roleY + shiftY) * sy
  const addLabel = (id: 'role' | 'company', y: number, size: number) => {
    const row = labelBlock(
      card[id],
      x,
      y,
      {
        ...detailStyle,
        size:
          card.nameLines === 'auto' && name.lines === 2 && card.bodySize === 100
            ? Math.min(size * s, Math.max(3.02 * s, name.size * (id === 'role' ? 0.81 : 0.74)))
            : size * s * bodyScale,
        width:
          sideLogo && sideMark && logo.length
            ? Math.min(columnWidth, logoGap - 1.65 * s)
            : columnWidth,
      },
      s,
    )
    row.missing.forEach((c) => missing.add(c))
    if (row.system) usesSystemType = true
    identity.push({ id, shapes: row.shapes, size: row.size })
  }
  addLabel('role', roleY, protect ? 4.05 : 3.8)
  if (hasCompany)
    addLabel('company', roleY + (card.role.trim() ? 4.4 * sy : 0), protect ? 3.7 : 3.38)
  if (logo.length && !sideLogo) {
    const item: ColumnItem = { id: 'logo', shapes: logo }
    if (split) identity.push(item)
    else identity.unshift(item)
  }
  const top = (template.id === 'atelier' && card.pattern ? 4.95 : 4.45) * sy
  const bottom = Math.min(50 * sy, contactTop - (separator ? 3.3 : 1.85) * s)
  const column = fitColumn(identity, x, top, bottom, s, protect)
  let nameSize = 0
  for (const row of column) {
    if (row.id === 'name') nameSize = row.size || 0
    if (row.size) minType = Math.min(minType, row.size)
    add(row.id, { [row.id === 'logo' ? card.logoInk : 'text']: row.shapes })
  }
  if (sideLogo) {
    const heading = column.find((row) => row.id === 'name')?.shapes || []
    add('logo', { [card.logoInk]: fitSideMark(logo, heading, top, s) })
  }
  if (template.id === 'coast' && motif.length) {
    // Let the waterline follow a tall heading without chasing manual drags.
    // Rows which stop before the waves have no effect on this alignment.
    let bottom = 0
    for (const row of column) {
      const box = bounds(row.shapes)
      const edge = swap ? width - box.x : box.x + box.w
      if (edge > 48 * sx) bottom = Math.max(bottom, row.bottom)
    }
    if (bottom > 20 * sy) motif = transform(motif, 0, bottom - 20 * sy)
  }
  if (separator) {
    const contentBottom = column.at(-1)?.bottom
    if (contentBottom !== undefined && Number.isFinite(contactTop)) {
      const target = (contentBottom + contactTop) / 2
      motif[0] = transform([motif[0]], 0, target - 33.74 * sy)[0]
    } else motif.shift()
  }
  art.accent.unshift(...motif)
  add('contacts', { text: lines, accent: icons })
  if (card.qr) {
    const { side } = qrDimensions(card)
    const qx = swap ? 4.25 * sx : width - 4.25 * sx - side,
      qy = (height - side) / 2
    const qr = qrArt(card, side)
    module = qr.module
    if (!module)
      issues.push({
        level: 'error',
        message:
          qr.error ??
          {
            website: 'Add a website or change the QR code destination.',
            custom: 'Enter the text or link for the QR code.',
            vcard: 'Add a name or company to the contact card.',
          }[card.qrMode],
      })
    else add('qr', { [qr.ink]: transform(qr.shapes, qx, qy) }, { x: qx, y: qy, w: side, h: side })
    if (mode === 'single')
      issues.push({
        level: 'warning',
        message:
          'A one-color QR code may be hard to scan. Use contrasting filaments for reliable scanning.',
      })
    else if (contrast(colors[qr.ink], colors.base) < 4)
      issues.push({
        level: 'warning',
        message: 'Increase contrast between the QR code and the base for easier scanning.',
      })
    if (module && module < 0.48)
      issues.push({
        level: 'warning',
        message:
          'The QR cells are small. Enlarge the code, shorten the link or use a finer nozzle.',
      })
  }
  if (missing.size)
    issues.push({
      level: 'error',
      message:
        'Replace unsupported characters before printing: ' + [...missing].slice(0, 8).join(' '),
    })
  const invisible = (['accent', 'text'] as const).filter(
    (ink) => art[ink].length && colors[ink].toLowerCase() === colors.base.toLowerCase(),
  )
  if (finish === 'inlay' && invisible.length)
    issues.push({
      level: 'warning',
      message:
        'An inlay in the base color will be invisible. Choose a contrasting filament or use raised artwork.',
    })
  else if (mode === 'multi' && art.text.length && contrast(colors.base, colors.text) < 2.25)
    issues.push({
      level: 'warning',
      message: 'Text and base colors are close. Check legibility before printing.',
    })
  if (nameSize && nameSize < 3.4 && name.lines === 1)
    issues.push({
      level: 'warning',
      message: 'The name is small. Try two lines, a condensed font or a wider layout.',
    })
  else if (minType < 2.85)
    issues.push({
      level: 'warning',
      message:
        'Some type is small. Shorten long lines or use a fine nozzle, then check the sliced preview.',
    })
  if (!art.accent.length && !art.text.length)
    issues.push({ level: 'warning', message: 'The card has no artwork. Only the base will print.' })
  const overlaps = (a: Bounds, b: Bounds) =>
    Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.15 &&
    Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.15
  for (const [i, a] of groups.entries()) {
    const b = groups
      .slice(i + 1)
      .find(
        (b) =>
          overlaps(a, b) &&
          inkBounds.get(a.id)?.some((p) => inkBounds.get(b.id)?.some((q) => overlaps(p, q))),
      )
    if (b) {
      a.conflict = b.conflict = 'content'
      issues.push({
        level: 'warning',
        message:
          groupLabels[a.id] +
          ' and ' +
          groupLabels[b.id].toLowerCase() +
          ' may overlap. Reposition them in the flat view.',
      })
      break
    }
  }
  if (motif.length) {
    const elements = motif.map((shape) => ({ shape, box: bounds([shape]) }))
    for (const group of groups) {
      if (group.conflict) continue
      const collision = elements.some(
        ({ shape, box }) =>
          overlaps(group, box) &&
          inkBounds.get(group.id)?.some((part) => overlaps(part, box) && touchesBox(shape, part)),
      )
      if (!collision) continue
      group.conflict = 'pattern'
      issues.push({
        level: 'warning',
        message:
          groupLabels[group.id] +
          ' may overlap the pattern. Move it in Flat view or hide the pattern in Design.',
      })
      break
    }
  }
  return {
    model,
    fields,
    lettering: typeShapes,
    groups,
    issues,
    minType,
    module,
    nameLines: name.lines,
    nameSize,
    usesSystemType,
  }
}
