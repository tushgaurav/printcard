import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PlacedGroup } from '../src/card/compose'
import { alignDrag } from '../src/viewer/align'

const card = { width: 85, height: 55 }
const logo: PlacedGroup = {
  id: 'logo',
  x: 6,
  y: 5,
  w: 8,
  h: 8,
  min: [-5, -4],
  max: [70, 41],
  innerRadius: 2,
  offset: [0, 0],
}
const name: PlacedGroup = { ...logo, id: 'name', x: 22.35, y: 20, w: 34, h: 6 }
const groups = [logo, name]

test('The center of the card aligns precisely even for a move that started offset', () => {
  const moved: PlacedGroup = { ...logo, x: 21, y: 8, offset: [15, 3] }
  const result = alignDrag(moved, groups, card, [17.25, 15.7], 0.4)
  assert.deepEqual(result.offset, [32.5, 18.5])
  assert.deepEqual(result.guides, [
    { axis: 0, at: 42.5, from: 0, to: 55 },
    { axis: 1, at: 27.5, from: 0, to: 85 },
  ])
})

test('Edges and centers snap to their nearest counterpart, preserving sub-tenth precision', () => {
  const left = alignDrag(logo, groups, card, [16.2, 0], 0.4)
  assert.equal(left.offset[0] + logo.x, name.x)
  assert.deepEqual(left.guides, [{ axis: 0, at: name.x, from: 5, to: 26 }])
  const right = alignDrag(logo, groups, card, [42.5, 14.9], 0.4)
  assert.equal(right.offset[0] + logo.x + logo.w, name.x + name.w)
  assert.equal(right.offset[1] + logo.y, name.y)
  const center = alignDrag(logo, groups, card, [29.25, 13.9], 0.4)
  assert.deepEqual(center.offset, [29.35, 14])
  assert.equal(center.guides.length, 2)
})

test('Free dragging bypasses guides, and a vertical move never shifts sideways', () => {
  const free = alignDrag(logo, groups, card, [16.235, 15.218], 0)
  assert.deepEqual(free, { offset: [16.235, 15.218], guides: [] })
  const vertical = alignDrag(logo, [logo, { ...name, x: 6.25 }], card, [0, 4.1], 0.5)
  assert.deepEqual(vertical, { offset: [0, 4.1], guides: [] })
})

test('Guides never claim alignment after a rounded corner limits placement', () => {
  const corner = { ...logo, innerRadius: 11 }
  const result = alignDrag(corner, [corner, { ...name, x: 1 }], card, [-5, -4], 0.5)
  assert.ok(result.offset[0] > -5 && result.offset[1] > -4)
  assert.deepEqual(result.guides, [])
})

test('A nearby text edge cannot pull a logo off the centre of the card', () => {
  const text = { ...name, x: 6.3, w: 40.55 }
  const near = alignDrag(logo, [logo, text], card, [32.72, 18.5], 0.4)
  assert.equal(near.offset[0], 32.5)
  assert.equal(near.guides[0].at, 42.5)
  const right = alignDrag(logo, [logo, text], card, [32.85, 18.5], 0.4)
  assert.equal(right.guides[0].at, text.x + text.w)
})
