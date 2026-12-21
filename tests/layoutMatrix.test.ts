import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { loadFonts } from '../src/card/type'
import { compose } from '../src/card/compose'
import { applyTemplate, cardSizes, defaultCard, templates, type Card } from '../src/card/templates'

const five: Card['contacts'] = [
  ...defaultCard.contacts,
  { type: 'social', value: '@alexmorgan' },
  { type: 'address', value: 'San Francisco, CA' },
]
const variants: Partial<Card>[] = [
  {},
  { name: 'Maria Fernanda Rodríguez-López', company: 'Morgan Design', contacts: five },
  { company: 'Morgan Design', contacts: five, name: 'Taylor Winters', bodySize: 135 },
  { nameSize: 160, bodySize: 135, logoSize: 160 },
  { logoSize: 200 },
  { logoSize: 200, nameSize: 160, bodySize: 135 },
  { logoSize: 200, nameSize: 160, bodySize: 135, company: 'Morgan Design', contacts: five },
  {
    logoSize: 200,
    name: 'Evelyn de la Croix',
    role: 'Design Director & Co-founder',
    bodySize: 135,
    company: 'Morgan Design',
    contacts: five,
  },
]
const sizes = [
  ...cardSizes.map(({ width, height }) => ({ width, height })),
  { width: 55, height: 40 },
  { width: 110, height: 40 },
  { width: 55, height: 75 },
]

test(
  'Catalog layouts stay clear at all presets, extreme sizes, QR sizes and both placements',
  {
    skip: !process.env.TEST_LAYOUTS && 'run npm run test:layouts',
  },
  async () => {
    await loadFonts(async (url) => Uint8Array.from(await readFile('public' + url)).buffer)
    for (const template of templates) {
      const design = applyTemplate(defaultCard, template)
      for (const dimensions of sizes)
        for (const [index, content] of variants.entries()) {
          for (const swapSides of [false, true])
            for (const qrSize of [0, 14, undefined, 50]) {
              const card = {
                ...design,
                ...dimensions,
                ...content,
                swapSides,
                qr: qrSize !== 0,
                qrSize,
              }
              const { issues, groups } = compose(card)
              const label = [
                template.id,
                dimensions.width,
                dimensions.height,
                index,
                swapSides,
                qrSize,
              ].join(' / ')
              assert.deepEqual(
                issues.filter((i) => i.level === 'error' || i.message.includes('overlap')),
                [],
                label,
              )
              assert.ok(
                groups.every(
                  (g) =>
                    g.w > 0 &&
                    g.h > 0 &&
                    g.x >= 0.9999 &&
                    g.x + g.w <= card.width - 0.9999 &&
                    g.y >= 0.9999 &&
                    g.y + g.h <= card.height - 0.9999,
                ),
                label,
              )
            }
        }
    }
  },
)
