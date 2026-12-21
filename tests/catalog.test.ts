import { describe, test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { compose } from '../src/card/compose'
import { applyTemplate, defaultCard, templates, type Card } from '../src/card/templates'
import { loadFonts } from '../src/card/type'
import { exportPrint } from '../src/print/export'
import { checkPrintFile } from './checkPrintFile'
import type { PrintFormat } from '../src/print/model'

await loadFonts(async (url) => Uint8Array.from(await readFile('public' + url)).buffer)

async function checkExport(card: Card, format: PrintFormat) {
  const { model } = compose(card)
  const bytes = await exportPrint(model, format)
  checkPrintFile(model, format, bytes)
}

// At five decimal places, two different float32 coordinates on this card
// become identical on disk. Check the serialized geometry, not just the source.
test('Square inlay with large round corners retains every triangle in 3MF', () =>
  checkExport({ ...defaultCard, finish: 'inlay', width: 65, height: 65, radius: 9 }, '3mf'))

describe(
  'Complete catalog in all print formats',
  { skip: !process.env.TEST_CATALOG && 'run npm run test:catalog' },
  () => {
    const cards = templates.map((t) => applyTemplate(defaultCard, t))
    cards.push(
      { ...defaultCard, title: 'Website QR', qr: true },
      { ...defaultCard, title: 'Contact QR', qr: true, qrMode: 'vcard' },
      { ...defaultCard, title: 'Square', width: 65, height: 65, radius: 9 },
      {
        ...defaultCard,
        title: 'Two-color reversed layout',
        swapSides: true,
        linkColors: true,
        bodyFont: 'outfit',
        name: 'Léonie Bê',
        company: 'Ligne Nord',
        offsets: { logo: [-1.75, 0.25] },
      },
      {
        ...defaultCard,
        title: 'Custom symbol with a cutout',
        logo: 'custom',
        upload: {
          name: 'kite.svg',
          shape: [
            [
              [0, 0.5],
              [0.5, 0],
              [1, 0.5],
              [0.5, 1],
            ],
            [
              [0.25, 0.5],
              [0.5, 0.75],
              [0.75, 0.5],
              [0.5, 0.25],
            ],
          ],
        },
      },
      {
        ...defaultCard,
        title: 'Custom layout',
        name: 'Thérèse Jędrzejczyk',
        role: 'Senior Director, Strategy & Communications',
        company: 'Museum of Science and Industry',
        logoSize: 170,
        bodySize: 130,
        nameSize: 150,
        offsets: { logo: [8, 20] },
      },
    )
    for (const card of cards) {
      test(card.title === defaultCard.title ? card.template : card.title, async () => {
        await checkExport(card, '3mf')
        await checkExport({ ...card, mode: 'single' }, 'stl')
        await checkExport({ ...card, mode: 'single', finish: 'engraved' }, 'stl')
        await checkExport({ ...card, finish: 'inlay' }, '3mf')
        await checkExport(card, 'parts')
      })
    }
  },
)
