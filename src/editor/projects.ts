import * as v from 'valibot'
import {
  contactNames,
  detailFonts,
  fontNames,
  groupLabels,
  markNames,
  templates,
  defaultCard,
  type Card,
} from '../card/templates'

const keys = <T extends object>(map: T) => Object.keys(map) as (keyof T & string)[]
const numeric = (a: number, b: number) =>
  v.pipe(v.number(), v.finite(), v.minValue(a), v.maxValue(b))
const string = (n: number) => v.pipe(v.string(), v.maxLength(n))
const color = v.pipe(v.string(), v.regex(/^#[0-9a-f]{6}$/i))
const coordinate = numeric(-0.001, 1.001)
const shape = v.pipe(
  v.array(v.pipe(v.array(v.tuple([coordinate, coordinate])), v.minLength(3), v.maxLength(8000))),
  v.minLength(1),
  v.maxLength(1500),
  v.check((rings) => rings.reduce((n, r) => n + r.length, 0) <= 8000),
)
const cardSchema = v.pipe(
  v.object({
    title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80)),
    name: string(72),
    role: string(80),
    company: string(80),
    contacts: v.pipe(
      v.array(v.object({ type: v.picklist(keys(contactNames)), value: string(100) })),
      v.maxLength(5),
    ),
    font: v.picklist(keys(fontNames)),
    bodyFont: v.picklist(detailFonts.map((f) => f.id)),
    nameSize: numeric(50, 160),
    nameLines: v.optional(v.picklist(['auto', 'one', 'two']), 'auto'),
    bodySize: numeric(60, 135),
    strengthenText: v.optional(v.boolean(), defaultCard.strengthenText),
    lineWidth: v.optional(numeric(0.1, 1), defaultCard.lineWidth),
    layerHeight: v.optional(numeric(0.04, 0.6), defaultCard.layerHeight),
    firstLayerHeight: v.optional(numeric(0.04, 0.6), defaultCard.firstLayerHeight),
    contactIcons: v.boolean(),
    logo: v.picklist([...keys(markNames), 'custom'] as const),
    logoEnabled: v.boolean(),
    linkColors: v.optional(v.boolean(), false),
    keepColors: v.optional(v.boolean(), false),
    swapSides: v.optional(v.boolean(), false),
    logoInk: v.picklist(['text', 'accent']),
    logoSize: numeric(40, 200),
    upload: v.optional(v.object({ name: string(300), shape })),
    pattern: v.boolean(),
    qr: v.boolean(),
    qrSize: v.optional(numeric(14, 51)),
    qrMode: v.picklist(['website', 'vcard', 'custom']),
    qrValue: string(500),
    template: v.picklist(templates.map((t) => t.id)),
    offsets: v.record(
      v.picklist(keys(groupLabels)),
      v.tuple([numeric(-120, 120), numeric(-120, 120)]),
    ),
    width: numeric(55, 110),
    height: numeric(40, 75),
    radius: numeric(0, 12),
    thickness: numeric(0.6, 4),
    relief: numeric(0.1, 1),
    mode: v.picklist(['single', 'multi']),
    finish: v.picklist(['raised', 'engraved', 'inlay']),
    colors: v.object({ base: color, accent: color, text: color }),
  }),
  v.check(
    (card) =>
      (card.logo !== 'custom' || !!card.upload) &&
      (card.mode === 'multi' ? card.finish !== 'engraved' : card.finish !== 'inlay'),
  ),
)

export function decodeCard(raw: unknown): Card | null {
  const parsed = v.safeParse(cardSchema, raw)
  return parsed.success ? parsed.output : null
}

export function encodeProject(card: Card) {
  return JSON.stringify({ format: 'printcard', version: 1, card })
}

export function decodeProject(data: string): Card {
  let parsed
  try {
    parsed = JSON.parse(data)
  } catch {
    throw new Error('Choose a PrintCard project saved as a .json file.')
  }
  // Files exported before the rename to PrintCard are tagged 'cardform'.
  const format = parsed?.format === 'printcard' || parsed?.format === 'cardform'
  const card = format && parsed?.version === 1 ? decodeCard(parsed.card) : null
  if (!card)
    throw new Error('This file is not a supported PrintCard project. Try another .json file.')
  return card
}

export function fileBase(card: Card) {
  const raw = card.title === 'Untitled card' ? card.name : card.title
  const slug = raw
    .trim()
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{Letter}\p{Mark}\p{Number}-]+/gu, '-')
  return (
    Array.from(slug)
      .slice(0, 70)
      .join('')
      .replace(/^-+|-+$/g, '') || 'printcard'
  )
}
export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

// These keys predate the rename to PrintCard; changing them would hide cards
// already saved in people's browsers.
export const projectKey = 'cardform.project.v1.'
export const activeKey = 'cardform.current'
export type Project = { id: string; card: Card; modified: number }

/** Keep edits recoverable during the session even if storage is unavailable
 * or a large outline file filled the origin's quota. */
const inMemory = new Map<string, Project>()
export const temporary = (id: string) => inMemory.has(id)

export function savedProjects(): Project[] {
  const projects: Project[] = Array.from(inMemory.values())
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(projectKey)) continue
      const id = key.slice(projectKey.length)
      if (!id || inMemory.has(id)) continue
      try {
        const data = JSON.parse(localStorage.getItem(key) ?? 'null')
        const card = decodeCard(data?.card)
        if (card)
          projects.push({
            card,
            id,
            modified:
              Number.isFinite(data.modified) && Math.abs(data.modified) <= 8.64e15
                ? data.modified
                : 0,
          })
      } catch {
        // Ignore a corrupt entry, keeping the others available.
      }
    }
  } catch {
    // Storage can be disabled in a private or embedded browser.
  }
  return projects.sort((a, b) => b.modified - a.modified)
}

export function currentProject() {
  const projects = savedProjects()
  try {
    const id = localStorage.getItem(activeKey)
    return projects.find((p) => p.id === id) ?? projects[0]
  } catch {
    return projects[0]
  }
}

export function removeProject(id: string) {
  try {
    localStorage.removeItem(projectKey + id)
  } catch {
    if (!inMemory.has(id))
      throw new Error('This browser blocked deletion. Check its storage settings.')
  }
  inMemory.delete(id)
}

export type Revision = { id: string; data: string | null }
/** Compare with the last observed revision to avoid overwriting an edit or
 * deletion in another tab. An existing project keeps its original edit date
 * when simply opened. */
export function storeProject(id: string, card: Card, previous?: Revision): Revision | 'conflict' {
  const item = { id, card, modified: Date.now() }
  const key = projectKey + id
  let data = previous?.id === id ? previous.data : null
  try {
    data = localStorage.getItem(key)
    if (previous?.id === id && data !== previous.data) return 'conflict'
    if (data === null || previous?.id === id || inMemory.has(id)) {
      const value = JSON.stringify({ card, modified: item.modified })
      localStorage.setItem(key, value)
      data = value
      inMemory.delete(id)
    }
  } catch {
    inMemory.set(id, item)
  }
  try {
    localStorage.setItem(activeKey, id)
  } catch {
    // Updating the last-opened pointer can fail independently of saving the card.
  }
  return { id, data }
}

function numberedTitle(desired: string, index: number) {
  const suffix = ' ' + index
  return desired.slice(0, 80 - suffix.length).trimEnd() + suffix
}

export function availableTitle(desired: string, projects = savedProjects()) {
  const used = new Set(projects.map((p) => p.card.title.toLowerCase()))
  let title = desired.slice(0, 80)
  for (let i = 2; used.has(title.toLowerCase()); i++) {
    title = numberedTitle(desired, i)
  }
  return title
}

export function copyTitle(card: Card) {
  const stem = card.title
    .replace(/ copy(?: \d+)?$/, '')
    .slice(0, 75)
    .trimEnd()
  return availableTitle(stem + ' copy')
}

/** Both sides have been decoded through cardSchema so property order and
 * defaults are canonical. Offset keys can be entered in any order. */
export function matchProject(card: Card) {
  const projects = savedProjects()
  const signature = (value: Card) =>
    JSON.stringify({
      ...decodeCard(value),
      title: card.title,
      offsets: Object.entries(value.offsets).sort(([a], [b]) => a.localeCompare(b)),
    })
  const wanted = signature(card)
  const sameTitle = projects.filter((p) => p.card.title.toLowerCase() === card.title.toLowerCase())
  if (!sameTitle.length) return
  const exact = sameTitle.find((p) => p.card.title === card.title && signature(p.card) === wanted)
  if (exact) return exact
  // An earlier import may have needed a numbered name. Only reuse it if
  // every design and contact field still matches the file.
  return projects.find((p) => {
    const index = Number(p.card.title.match(/ (\d+)$/)?.[1])
    return (
      index >= 2 &&
      p.card.title === numberedTitle(card.title, index) &&
      signature(p.card) === wanted
    )
  })
}
