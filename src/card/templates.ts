import type { Shape, Point, PrintModel, Ink } from '../print/model'
import { defaultLayers, type LayerSettings } from '../print/layers'

export const fontNames = {
  sans: 'DM Sans',
  space: 'Space Grotesk',
  fraunces: 'Fraunces',
  mono: 'IBM Plex Mono',
  archivo: 'Archivo Black',
  bodoni: 'Bodoni Moda',
  syne: 'Syne',
  oswald: 'Oswald',
  lora: 'Lora Italic',
  outfit: 'Outfit',
}
export type FontId = keyof typeof fontNames
export const detailFonts = [
  { id: 'sans', label: 'DM Sans' },
  { id: 'space', label: 'Space Grotesk' },
  { id: 'mono', label: 'IBM Plex Mono' },
  { id: 'outfit', label: 'Outfit Bold' },
] as const
export const markNames = {
  asterisk: 'Asterisk',
  peaks: 'Peaks',
  star: 'Spark',
  rays: 'Sunrise',
  grid: 'Windows',
  iris: 'Iris',
  orbit: 'Orbit',
  arch: 'Arch',
  plus: 'Cross',
  ribbon: 'Ribbon',
  stem: 'Leaves',
  bolt: 'Bolt',
  diamond: 'Gem',
  bars: 'Strata',
  initials: 'Initials',
}
export type MarkId = keyof typeof markNames
export type Layout = 'classic' | 'center' | 'split' | 'poster' | 'stack' | 'folio' | 'emblem'
export type Palette = PrintModel['colors']
export type Collection = 'Minimal' | 'Geometric' | 'Organic' | 'Bold'

function template<T extends string>(
  id: T,
  name: string,
  category: Collection,
  layout: Layout,
  font: FontId,
  mark: MarkId,
  base: string,
  text: string,
  accent: string,
) {
  return { id, name, category, layout, font, mark, colors: { base, text, accent } }
}

export const templates = [
  template(
    'contour',
    'Contour',
    'Organic',
    'classic',
    'sans',
    'asterisk',
    '#242527',
    '#fbf9f1',
    '#ff6024',
  ),
  template(
    'editorial',
    'Editorial',
    'Minimal',
    'center',
    'bodoni',
    'star',
    '#f0e9d8',
    '#22211e',
    '#22211e',
  ),
  template(
    'signal',
    'Signal',
    'Geometric',
    'split',
    'space',
    'bars',
    '#204be8',
    '#ffffff',
    '#ffffff',
  ),
  template(
    'bloom',
    'Bloom',
    'Organic',
    'classic',
    'outfit',
    'iris',
    '#f8c7db',
    '#631836',
    '#b21949',
  ),
  template(
    'orbit',
    'Orbit',
    'Geometric',
    'poster',
    'archivo',
    'orbit',
    '#d3f492',
    '#16382b',
    '#16382b',
  ),
  template('relay', 'Relay', 'Bold', 'stack', 'mono', 'plus', '#c5b2ff', '#201a2b', '#4d22b8'),
  template('swiss', 'Swiss', 'Bold', 'poster', 'archivo', 'plus', '#ff5b20', '#17191a', '#17191a'),
  template(
    'grove',
    'Grove',
    'Organic',
    'classic',
    'fraunces',
    'stem',
    '#153d31',
    '#fbefcf',
    '#b6d69b',
  ),
  template(
    'wave',
    'Wave',
    'Geometric',
    'split',
    'space',
    'ribbon',
    '#41239c',
    '#fffaf2',
    '#d3baff',
  ),
  template(
    'plain',
    'Essential',
    'Minimal',
    'folio',
    'sans',
    'initials',
    '#f6f5ef',
    '#16191d',
    '#16191d',
  ),
  template('metric', 'Metric', 'Bold', 'stack', 'oswald', 'peaks', '#fee04b', '#151716', '#151716'),
  template(
    'circuit',
    'Circuit',
    'Geometric',
    'split',
    'mono',
    'grid',
    '#0a2434',
    '#e9ffff',
    '#42e4ce',
  ),
  template('coast', 'Coast', 'Organic', 'folio', 'outfit', 'rays', '#ace1fa', '#07357e', '#1154ca'),
  template(
    'eclipse',
    'Eclipse',
    'Geometric',
    'classic',
    'syne',
    'diamond',
    '#221f24',
    '#fef5df',
    '#ecbf78',
  ),
  template(
    'atelier',
    'Atelier',
    'Minimal',
    'center',
    'lora',
    'arch',
    '#f8d7bb',
    '#6b2a18',
    '#a64021',
  ),
  template(
    'draft',
    'Blueprint',
    'Minimal',
    'folio',
    'mono',
    'grid',
    '#1b4480',
    '#ffffff',
    '#8ecaee',
  ),
  template(
    'facet',
    'Facet',
    'Geometric',
    'split',
    'syne',
    'peaks',
    '#b5f5ec',
    '#063539',
    '#007671',
  ),
  template(
    'dusk',
    'Dusk',
    'Organic',
    'poster',
    'fraunces',
    'rays',
    '#f6e4ca',
    '#6b2121',
    '#e1532c',
  ),
  template('index', 'Index', 'Minimal', 'stack', 'space', 'bars', '#e6e8ea', '#24272a', '#de3916'),
  template(
    'crosscut',
    'Crosscut',
    'Bold',
    'classic',
    'oswald',
    'bolt',
    '#232225',
    '#fffffe',
    '#f5ed44',
  ),
  template(
    'summit',
    'Summit',
    'Organic',
    'folio',
    'outfit',
    'peaks',
    '#f5ebcd',
    '#153c35',
    '#c34825',
  ),
  template(
    'monogram',
    'Monogram',
    'Minimal',
    'emblem',
    'space',
    'initials',
    '#e8e3ed',
    '#231d30',
    '#5c29bc',
  ),
  template(
    'kiln',
    'Kiln',
    'Geometric',
    'poster',
    'archivo',
    'grid',
    '#c12c17',
    '#fff3dc',
    '#ffd580',
  ),
  template(
    'cameo',
    'Cameo',
    'Minimal',
    'center',
    'fraunces',
    'diamond',
    '#481728',
    '#ffeccb',
    '#ecb876',
  ),
  template('pulse', 'Pulse', 'Bold', 'classic', 'space', 'ribbon', '#121416', '#f4f6ee', '#c1ff4e'),
  template(
    'ginkgo',
    'Ginkgo',
    'Organic',
    'split',
    'bodoni',
    'stem',
    '#e5f1d4',
    '#18382b',
    '#2e7146',
  ),
  template(
    'atlas',
    'Atlas',
    'Geometric',
    'classic',
    'mono',
    'orbit',
    '#ffaf82',
    '#381629',
    '#7c2135',
  ),
  template('press', 'Press', 'Bold', 'folio', 'oswald', 'bolt', '#d0f8e7', '#102b33', '#0159c3'),
  template('koi', 'Koi', 'Organic', 'classic', 'fraunces', 'iris', '#0f5b62', '#fdf5e6', '#ff9a6b'),
  template('focus', 'Focus', 'Minimal', 'emblem', 'sans', 'orbit', '#3a4652', '#f4f6f6', '#ff9384'),
  template(
    'tumble',
    'Tumble',
    'Bold',
    'poster',
    'archivo',
    'diamond',
    '#ff7396',
    '#2b0a1e',
    '#2b0a1e',
  ),
  template(
    'sonata',
    'Sonata',
    'Minimal',
    'stack',
    'bodoni',
    'bars',
    '#a8c0a6',
    '#17221b',
    '#17221b',
  ),
  template('loom', 'Loom', 'Geometric', 'split', 'outfit', 'grid', '#3b241c', '#fdeee0', '#f3a9bb'),
  template(
    'postal',
    'Postal',
    'Minimal',
    'center',
    'lora',
    'ribbon',
    '#f5f2ea',
    '#16266b',
    '#2347c5',
  ),
  template('warp', 'Warp', 'Bold', 'classic', 'space', 'star', '#17181c', '#ffffff', '#ffffff'),
  template(
    'terrazzo',
    'Terrazzo',
    'Organic',
    'split',
    'syne',
    'arch',
    '#6a6d38',
    '#fbf4de',
    '#f0cf8e',
  ),
  template(
    'deco',
    'Deco',
    'Geometric',
    'poster',
    'oswald',
    'rays',
    '#151c3f',
    '#fbf0d8',
    '#e3b964',
  ),
  template(
    'confetti',
    'Confetti',
    'Bold',
    'folio',
    'outfit',
    'asterisk',
    '#6fd6cc',
    '#221546',
    '#5a28c8',
  ),
] as const
export type Template = (typeof templates)[number]
export type TemplateId = Template['id']
export function getTemplate(id: TemplateId): Template {
  return templates.find((t) => t.id === id) ?? templates[0]
}

export const contactNames = {
  email: 'Email',
  phone: 'Phone',
  website: 'Website',
  social: 'Social handle',
  address: 'Location',
  custom: 'Custom text',
}
export type ContactId = keyof typeof contactNames
export type Group = 'name' | 'role' | 'company' | 'contacts' | 'logo' | 'qr'
export const groupLabels: Record<Group, string> = {
  name: 'Full name',
  role: 'Job title',
  company: 'Company',
  contacts: 'Contact details',
  logo: 'Logo',
  qr: 'QR code',
}
export type Contact = { type: ContactId; value: string }
export type Card = Omit<PrintModel, 'art'> & LayerSettings & {
  template: TemplateId
  name: string
  role: string
  company: string
  contacts: Contact[]
  font: FontId
  bodyFont: (typeof detailFonts)[number]['id']
  nameSize: number
  nameLines: 'auto' | 'one' | 'two'
  bodySize: number
  strengthenText: boolean
  lineWidth: number
  contactIcons: boolean
  logo: MarkId | 'custom'
  logoEnabled: boolean
  logoSize: number
  logoInk: Ink
  linkColors: boolean
  keepColors: boolean
  swapSides: boolean
  upload?: { name: string; shape: Shape }
  pattern: boolean
  qr: boolean
  qrSize?: number
  qrMode: 'website' | 'custom' | 'vcard'
  qrValue: string
  offsets: Partial<Record<Group, Point>>
}
export const defaultCard: Card = {
  ...defaultLayers,
  template: 'contour',
  title: 'Untitled card',
  name: 'Alex Morgan',
  role: 'Product Designer',
  company: '',
  contacts: [
    { type: 'email', value: 'alex@morgan.design' },
    { type: 'phone', value: '+1 415 555 0142' },
    { type: 'website', value: 'morgan.design' },
  ],
  font: 'sans',
  bodyFont: 'sans',
  nameSize: 100,
  nameLines: 'auto',
  bodySize: 100,
  strengthenText: true,
  lineWidth: 0.42,
  contactIcons: true,
  logo: 'asterisk',
  logoEnabled: true,
  linkColors: false,
  keepColors: false,
  swapSides: false,
  logoSize: 100,
  logoInk: 'accent',
  pattern: true,
  qr: false,
  qrMode: 'website',
  qrValue: '',
  offsets: {},
  width: 85,
  height: 55,
  radius: 3,
  thickness: 1.2,
  relief: 0.4,
  mode: 'multi',
  finish: 'raised',
  colors: templates[0].colors,
}

export function applyTemplate(card: Card, template: Template): Card {
  return {
    ...card,
    template: template.id,
    font: template.font,
    bodyFont: template.font === 'mono' ? 'mono' : 'sans',
    colors: card.keepColors ? card.colors : template.colors,
    nameSize: 100,
    bodySize: 100,
    logoSize: 100,
    pattern: true,
    offsets: {},
    logo: card.logo === 'custom' ? 'custom' : template.mark,
    logoInk: card.keepColors ? card.logoInk : 'accent',
    contactIcons: template.layout === 'classic' || template.id === 'circuit',
  }
}
/** Horizontal offsets are relative to the template anchors. Reflect them as
 * well, so that a custom arrangement survives changing the artwork side. */
export function swapLayout(card: Card): Partial<Card> {
  const offsets: Card['offsets'] = {}
  for (const id of Object.keys(card.offsets) as Group[]) {
    const p = card.offsets[id]
    if (p) offsets[id] = [-p[0], p[1]]
  }
  return { swapSides: !card.swapSides, offsets }
}
export function paletteFor(card: Card) {
  return card.linkColors ? { ...card.colors, accent: card.colors.text } : card.colors
}

/** Preserve the requested relief across temporary thickness changes. */
export function maxRelief(thickness: number) {
  return Math.min(1, +(thickness - 0.4).toFixed(2))
}

export function inks(model: Pick<PrintModel, 'mode' | 'colors'>) {
  const { colors } = model
  return model.mode === 'multi'
    ? colors
    : { base: colors.base, text: colors.base, accent: colors.base }
}
export function totalThickness(model: PrintModel) {
  const raised = model.finish === 'raised' && (model.art.accent.length || model.art.text.length)
  return +(model.thickness + (raised ? model.relief : 0)).toFixed(2)
}
export const cardSizes = [
  { name: 'European', width: 85, height: 55 },
  { name: 'US & Canada', width: 88.9, height: 50.8 },
  { name: 'Japanese', width: 91, height: 55 },
  { name: 'Credit card', width: 85.6, height: 53.98 },
  { name: 'Square', width: 65, height: 65 },
]
