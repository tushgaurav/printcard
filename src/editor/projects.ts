import * as v from 'valibot'
import {
  contactNames,
  fontNames,
  groupLabels,
  markNames,
  templates,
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
    title: string(80),
    name: string(72),
    role: string(80),
    company: string(80),
    contacts: v.pipe(
      v.array(v.object({ type: v.picklist(keys(contactNames)), value: string(100) })),
      v.maxLength(5),
    ),
    font: v.picklist(keys(fontNames)),
    bodyFont: v.picklist(['sans', 'mono', 'space']),
    nameSize: numeric(50, 160),
    nameLines: v.optional(v.picklist(['auto', 'one', 'two']), 'auto'),
    bodySize: numeric(60, 135),
    contactIcons: v.boolean(),
    logo: v.picklist([...keys(markNames), 'custom'] as const),
    logoEnabled: v.boolean(),
    linkColors: v.optional(v.boolean(), false),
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
  return JSON.stringify({ format: 'cardform', version: 1, card })
}

export function decodeProject(data: string): Card {
  let parsed
  try {
    parsed = JSON.parse(data)
  } catch {
    throw new Error('Choose a Cardform project saved as a .json file.')
  }
  const card =
    parsed?.format === 'cardform' && parsed?.version === 1 ? decodeCard(parsed.card) : null
  if (!card)
    throw new Error('This file is not a supported Cardform project. Try another .json file.')
  return card
}

export function fileBase(card: Card) {
  const raw = card.title === 'Untitled card' ? card.name : card.title
  return (
    raw
      .trim()
      .toLowerCase()
      .replace(/[^\p{Letter}\p{Number}-]+/gu, '-')
      .slice(0, 70)
      .replace(/^-+|-+$/g, '') || 'cardform'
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

export const projectKey = 'cardform.project.v1.'
export const activeKey = 'cardform.current'
export type Project = { id: string; card: Card; modified: number }
export function savedProjects(): Project[] {
  const projects: Project[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(projectKey)) continue
    try {
      const data = JSON.parse(localStorage.getItem(key) ?? 'null')
      const card = decodeCard(data?.card)
      if (card)
        projects.push({
          card,
          id: key.slice(projectKey.length),
          modified: Number(data.modified) || 0,
        })
    } catch {
      /* A corrupt entry must not hide other work. */
    }
  }
  return projects.sort((a, b) => b.modified - a.modified)
}
