import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bounds, rect, signedArea, touchesBox } from '../src/card/geometry'
import { traceLettering } from '../src/card/logoTrace'
import { reinforceMarks } from '../src/card/systemType'
import type { Ring } from '../src/print/model'

test('The lettering trace retains small isolated marks on a wide line and keeps counters open', () => {
  const width = 3500,
    height = 28
  const data = new Uint8ClampedArray(width * height * 4)
  const block = (x: number, y: number, w: number, h: number, alpha: number) => {
    for (let row = y; row < y + h; row++)
      for (let col = x; col < x + w; col++) data[(row * width + col) * 4 + 3] = alpha
  }
  block(6, 9, 24, 17, 255)
  block(10, 12, 15, 10, 0)
  block(17, 1, 4, 4, 255)
  block(3450, 12, 12, 8, 255)
  const outline = traceLettering({ width, height, data })
  assert.equal(outline.length, 4)
  assert.equal(outline.filter((r) => signedArea(r) < 0).length, 1)
  assert.equal(touchesBox(outline, { x: 18, y: 2, w: 1, h: 1 }), true)
  assert.equal(touchesBox(outline, { x: 13, y: 14, w: 8, h: 4 }), false)
})

test('Small isolated Arabic dots remain separate and do not collide with the letter', () => {
  const pair: Ring = [
    [0, 0.3],
    [0.3, 0],
    [0.55, 0.23],
    [0.8, 0],
    [1.1, 0.3],
    [0.8, 0.6],
    [0.55, 0.37],
    [0.3, 0.6],
  ]
  const third: Ring = [
    [0.3, -0.25],
    [0.55, -0.5],
    [0.8, -0.25],
    [0.55, 0],
  ]
  const letter = rect(-0.25, 0.6, 1.6, 1)
  const parts = reinforceMarks('ش', [letter, pair, third], 3.8)
  assert.equal(parts.length, 4)
  const marked = parts.slice(1)
  for (const [index, shape] of marked.entries()) {
    const box = bounds([shape])
    assert.ok(box.w >= 0.5 && box.h >= 0.5)
    assert.equal(touchesBox([letter], box), false)
    for (const other of marked.slice(index + 1)) assert.equal(touchesBox(other, box), false)
  }
  assert.deepEqual(reinforceMarks('Latin', [letter, pair, third], 3.8), [[letter, pair, third]])
})
