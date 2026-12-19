import type { Ink, PrintModel, Point, Shape } from '../print/model'
import type { Card, Group } from './templates'
import { getTemplate, groupLabels } from './templates'
import { bounds, fitOffset, contrast, transform, type Bounds } from './geometry'
import { mark, contactMark } from './marks'
import { lettering, type TextStyle } from './type'
import { getPattern } from './patterns'
import { qrArt } from './qr'

export type Issue = { level: 'error' | 'warning'; message: string }
export type PlacedGroup = Bounds & {
  id: Group
  offset: Point
  min: Point
  max: Point
  innerRadius: number
}
export type Composition = {
  model: PrintModel
  groups: PlacedGroup[]
  issues: Issue[]
  minType: number
  module: number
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

function layoutFor(card: Card): Placement {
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
  if (card.qr) return { ...base, width: 42, contactWidth: 42 }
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
    case 'folio':
      return {
        ...base,
        logo: [72.5, 11.6, 10.3],
        nameY: 16.25,
        roleY: 23.5,
        nameSize: 10.4,
        width: id === 'coast' ? 55 : 54,
        contactWidth: 41,
      }
    default:
      return id === 'eclipse' ? { ...base, width: 34.1, contactWidth: 35.7 } : base
  }
}

/** Lay out once in physical units. The viewer, drag handles and downloads consume this same result. */
export function compose(card: Card): Composition {
  const { title, width, height, radius, thickness, relief, finish, mode, colors } = card
  const art: PrintModel['art'] = { text: [], accent: [] }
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
    for (const ink of ['text', 'accent'] as const) {
      const shapes = layers[ink]
      if (shapes) {
        const placed = dx || dy ? transform(shapes, dx, dy) : shapes
        art[ink].push(...placed)
        if (!zone) parts.push(...placed.map((shape) => bounds([shape])))
      }
    }
    inkBounds.set(id, zone ? [groups[groups.length - 1]] : parts)
  }
  const text = (value: string, x: number, y: number, style: TextStyle) => {
    const letters = lettering(value, x, y, style)
    if (letters.shapes.length) minType = Math.min(minType, letters.size)
    letters.missing.forEach((c) => missing.add(c))
    return letters.shapes
  }
  if (card.pattern && !card.qr) art.accent = transform(getPattern(card.template), 0, 0, sx, sy)
  const centered = layout.align === 'center'
  const bodyFont = card.bodyFont === 'sans' ? 'detail' : card.bodyFont
  const bodyScale = card.bodySize / 100
  const nameScale = card.nameSize / 100
  const contacts = card.contacts.filter((c) => c.value.trim())
  const hasCompany = Boolean(card.company.trim())
  const tight = contacts.length > 3 || hasCompany
  const bodyHeight = Math.min(3.35 * bodyScale, contacts.length >= 5 ? 3.05 : 4.2) * s
  const rowGap =
    Math.min(
      centered ? 4.42 : 5.12,
      (layout.contactBottom - (hasCompany ? 32.9 : 29.55)) / Math.max(contacts.length - 0.5, 1),
    ) * sy
  const contactY = layout.contactBottom * sy - (contacts.length - 1) * rowGap
  const shiftY = tight && !centered && layout.nameY > 19 ? -1.65 : 0
  const x = layout.x * sx
  const labelStyle: TextStyle = {
    face: bodyFont,
    size: 3.8 * s * bodyScale,
    width: layout.width * sx,
    align: layout.align,
  }
  const nameStyle: TextStyle = {
    face: card.font,
    size: layout.nameSize * nameScale * s,
    width: layout.width * sx,
    tracking: card.font === 'mono' ? -0.025 : -0.026,
    align: layout.align,
  }
  const names = card.name.trim().split(/\s+/)
  const heading: Shape[] = []
  if (layout.splitName && names.length > 1) {
    heading.push(
      ...text(names[0], x, layout.nameY * sy, {
        ...nameStyle,
        width: template.id === 'index' || !card.logoEnabled ? nameStyle.width : 30 * sx,
      }),
      ...text(names.slice(1).join(' '), x, 24 * sy, nameStyle),
    )
  } else {
    const nameY = (layout.nameY + shiftY + (layout.splitName ? 5 : 0)) * sy
    heading.push(...text(card.name, x, nameY, nameStyle))
  }
  add('name', { text: heading })
  const roleY = (layout.roleY + shiftY) * sy
  const role = text(card.role, x, roleY, labelStyle)
  add('role', { text: role })
  if (hasCompany) {
    const cy = roleY + (role.length ? 4.4 * sy : 0)
    add('company', {
      text: text(card.company, x, cy, { ...labelStyle, size: 3.38 * bodyScale * s }),
    })
  }
  const showLogo = card.logoEnabled
  if (showLogo) {
    const [mx, my, ms] = layout.logo
    const size = ((ms * card.logoSize) / 100) * s
    const logo = mark(card.logo, mx * sx, my * sy, size, card.name, card.font, card.upload?.shape)
    add('logo', { [card.logoInk]: logo })
  }
  const lines: Shape[] = [],
    icons: Shape[] = []
  const iconSize = Math.min(3.06 * bodyScale, 3.6, (rowGap / s) * 0.77) * s
  const iconSpace = card.contactIcons ? iconSize + 1.55 * s : 0
  contacts.forEach((contact, i) => {
    const baseline = contactY + i * rowGap
    const row = text(
      contact.value,
      layout.contactX * sx + (centered ? iconSpace / 2 : iconSpace),
      baseline,
      {
        face: bodyFont,
        size: Math.min(bodyHeight, rowGap * 0.9),
        width: layout.contactWidth * sx - iconSpace,
        align: layout.align,
        tracking: 0,
      },
    )
    lines.push(...row)
    if (card.contactIcons && row.length) {
      const left = centered ? bounds(row).x - iconSpace : layout.contactX * sx
      icons.push(
        ...contactMark(
          contact.type,
          left,
          baseline - Math.min(bodyHeight, rowGap * 0.9) * 0.34,
          iconSize,
        ),
      )
    }
  })
  add('contacts', { text: lines, accent: icons })
  if (card.qr) {
    const side = Math.min(30.5 * sx, 42 * sy)
    const qx = width - 4.25 * sx - side,
      qy = (height - side) / 2
    const qr = qrArt(card, side)
    module = qr.module
    if (!module)
      issues.push({
        level: 'error',
        message:
          card.qrMode === 'website'
            ? 'Add a website or change the QR code destination.'
            : 'Enter the text or link for the QR code.',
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
        message: 'This QR code has small cells. Use a shorter link or a finer nozzle.',
      })
  }
  if (missing.size)
    issues.push({
      level: 'error',
      message:
        'Replace unsupported characters before printing: ' + [...missing].slice(0, 8).join(' '),
    })
  if (mode === 'multi' && art.text.length && contrast(colors.base, colors.text) < 2.25)
    issues.push({
      level: 'warning',
      message: 'Text and base colors are close. Check legibility before printing.',
    })
  if (minType < 2.85)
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
  return { model, groups, issues, minType, module }
}
