import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkDetails } from '../src/print/geometry'
import { defaultCard } from '../src/card/templates'
import { rect, bounds } from '../src/card/geometry'
import type { PrintModel, Shape } from '../src/print/model'

const model = (text: Shape[], accent: Shape[] = []): PrintModel => ({
  ...defaultCard,
  art: { text, accent },
})

test('Line width covers substantial strokes and ignores ordinary square corners', async () => {
  const card = model([[rect(4, 2, 20, 0.4)], [rect(8, 22, 0.3, 11)]])
  assert.deepEqual(await checkDetails(card, 0.3), [])
  const highlights = await checkDetails(card, 0.4)
  assert.equal(highlights.length, 1)
  const box = bounds(highlights)
  assert.ok(Math.abs(box.x - 8) < 0.001 && Math.abs(box.y - 22) < 0.001)
  assert.ok(Math.abs(box.w - 0.3) < 0.001 && Math.abs(box.h - 11) < 0.001)
  assert.equal((await checkDetails(card, 0.6)).length, 2)
})

test('A tiny disconnected dot near a large shape and an attached hairline both survive filtering', async () => {
  const card = model([[rect(4, 4, 20, 10)], [rect(3.85, 7, 0.1, 0.1)], [rect(23, 6, 5, 0.08)]])
  const highlights = await checkDetails(card, 0.4)
  assert.equal(highlights.length, 2)
  assert.ok(highlights.some((h) => bounds([h]).w < 0.11))
  assert.ok(highlights.some((h) => bounds([h]).w > 3.5))
})

test('Line checks respect the print boundary and the actual material on the face', async () => {
  const card = model(
    [[rect(-1, -1, 1.1, 1.1)], [rect(4, 2, 20, 0.27)]],
    [[rect(4, 2.27, 20, 0.27)]],
  )
  assert.equal((await checkDetails(card, 0.4)).length, 2)
  const linked = { ...card, colors: { ...card.colors, accent: card.colors.text } }
  assert.deepEqual(await checkDetails(linked, 0.4), [])
  assert.deepEqual(await checkDetails({ ...card, mode: 'single' }, 0.4), [])
  assert.equal((await checkDetails({ ...card, finish: 'inlay' }, 0.4)).length, 2)
  const recesses = model([[rect(6, 4, 3, 7)], [rect(9.25, 4, 3, 7)]])
  assert.deepEqual(await checkDetails(recesses, 0.4), [])
  const highlights = await checkDetails({ ...recesses, mode: 'single', finish: 'engraved' }, 0.4)
  assert.equal(highlights.length, 1)
  assert.ok(bounds(highlights).h > 5)
})

test('Invalid line widths cannot reach the geometry kernel', async () => {
  for (const width of [0, -0.2, NaN, Infinity, 3])
    await assert.rejects(checkDetails(model([]), width), /line width/)
})
