import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultCard, type Card } from '../src/card/templates'
import { reducer, startHistory, type History } from '../src/editor/history'
import {
  availableTitle,
  decodeCard,
  decodeProject,
  encodeProject,
  fileBase,
} from '../src/editor/projects'

function change(state: History, name: string, at: number) {
  return reducer(state, { type: 'edit', key: 'name', patch: { name }, at })
}
test('History coalesces typing, splits separate gestures and discards stale redo entries', () => {
  let s = startHistory('example')
  s = change(s, 'N', 5)
  s = change(s, 'Na', 70)
  s = change(s, 'Nae', 320)
  assert.equal(s.previous.length, 1)
  s = reducer(s, { type: 'endEdit' })
  s = change(s, 'Nael', 420)
  s = change(s, 'Naela', 2800)
  assert.equal(s.previous.length, 3)
  s = reducer(s, { type: 'undo' })
  assert.equal(s.present.name, 'Nael')
  const redone = reducer(s, { type: 'redo' })
  assert.equal(redone.present.name, 'Naela')
  assert.equal(change(s, 'Naeli', 4000).next.length, 0)
  for (let i = 0; i < 120; i++) s = change(s, String(i), 10000 + i * 3000)
  assert.equal(s.previous.length, 80)
  assert.equal(reducer(s, { type: 'load', id: 'new', card: defaultCard }).previous.length, 0)
})

test('Pausing during a drag keeps one undo step until release or cancellation', () => {
  const drag = (state: History, radius: number, at: number) =>
    reducer(state, { type: 'edit', key: 'radius', patch: { radius }, at, dragging: true })
  let state = drag(startHistory('example'), 5, 1)
  state = drag(state, 7, 4000)
  state = reducer(state, { type: 'endEdit' })
  state = drag(state, 11, 4100)
  assert.equal(state.previous.length, 2)
  state = reducer(state, { type: 'undo' })
  assert.equal(state.present.radius, 7)
  assert.equal(reducer(state, { type: 'undo' }).present.radius, defaultCard.radius)
})

test('Project files round-trip outlines, placements, Unicode and optional fields', () => {
  const card: Card = {
    ...defaultCard,
    title: 'Mór — Print 1',
    qrSize: 30.5,
    offsets: { logo: [0.4, -1.1] },
    logo: 'custom',
    upload: {
      name: 'Mark.svg',
      shape: [
        [
          [0, 0],
          [1, 1],
          [0, 1],
        ],
      ],
    },
  }
  assert.deepEqual(decodeProject(encodeProject(card)), card)
  assert.deepEqual(
    decodeProject(JSON.stringify({ format: 'cardform', version: 1, card })),
    card,
    'files saved before the rename still open',
  )
  assert.equal(fileBase(card), 'mór-print-1')
  assert.equal(fileBase({ ...defaultCard, name: 'Manon Noe\u0308l' }), 'manon-noël')
  assert.equal(fileBase({ ...defaultCard, name: 'अदिति सिंह' }), 'अदिति-सिंह')
  const prior = { ...card } as Partial<Card>
  delete prior.nameLines
  delete prior.linkColors
  delete prior.lineWidth
  delete prior.layerHeight
  delete prior.firstLayerHeight
  delete prior.strengthenText
  assert.deepEqual(decodeCard(prior), card)
})

test('Project import rejects malformed files and unbounded geometry', () => {
  assert.throws(() => decodeProject('{'))
  assert.throws(() =>
    decodeProject(JSON.stringify({ version: 4, card: defaultCard, format: 'printcard' })),
  )
  for (const patch of [
    { title: ' ' },
    { name: 'a'.repeat(73) },
    { lineWidth: 0 },
    { layerHeight: 0 },
    { firstLayerHeight: 0.9 },
    { strengthenText: 'yes' },
    { template: 'missing' },
    { mode: 'single', finish: 'inlay' },
    { thickness: Infinity },
    { radius: -1 },
    { logo: 'custom' },
    { colors: { ...defaultCard.colors, base: '<svg>' } },
    { offsets: { role: [0, NaN] } },
    { qrSize: 1000 },
    {
      upload: {
        name: 'x.svg',
        shape: [
          [
            [0, 0],
            [0, 1],
            [0, 9],
          ],
        ],
      },
    },
    { upload: { name: 'x.svg', shape: [Array(8001).fill([0, 1])] } },
  ])
    assert.equal(decodeCard({ ...defaultCard, ...patch }), null)
})

test('Automatic project names distinguish copies and stay within the title limit', () => {
  const titles = ['Untitled card', 'Untitled card 2', 'x'.repeat(80)]
  const projects = titles.map((title, i) => ({
    id: String(i),
    card: { ...defaultCard, title },
    modified: i,
  }))
  assert.equal(availableTitle(defaultCard.title, projects), 'Untitled card 3')
  assert.equal(availableTitle(titles[2], projects), 'x'.repeat(78) + ' 2')
})
