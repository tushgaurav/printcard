import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultCard } from '../src/card/templates'
import { defaultLayers, layerChange } from '../src/print/layers'
import { rect } from '../src/card/geometry'
import type { PrintModel } from '../src/print/model'

const raised: PrintModel = { ...defaultCard, art: { text: [[rect(5, 5, 2, 2)]], accent: [] } }

test('Pause after the base, before the first raised layer, for both one and multiple colors', () => {
  for (const mode of ['single', 'multi'] as const) {
    assert.deepEqual(layerChange({ ...raised, mode }, defaultLayers), {
      after: 6,
      before: 7,
      baseZ: 1.2,
      artworkZ: 1.4,
      artwork: 2,
      total: 8,
      exact: true,
      fit: null,
    })
  }
  assert.equal(layerChange({ ...raised, finish: 'engraved' }, defaultLayers), null)
  assert.equal(layerChange({ ...raised, finish: 'inlay' }, defaultLayers), null)
  assert.equal(layerChange({ ...raised, art: { text: [], accent: [] } }, defaultLayers), null)
})

test('The first layer counts once, with exact and midpoint estimates from K1 slices', () => {
  // Last full base Z and next raised Z observed with OrcaSlicer 2.5.3.
  for (const [firstLayerHeight, layerHeight, after, baseZ, artworkZ, total] of [
    [0.2, 0.1, 11, 1.2, 1.3, 15],
    [0.22, 0.14, 8, 1.2, 1.34, 11],
    [0.2, 0.12, 9, 1.16, 1.28, 13],
    [0.2, 0.16, 7, 1.16, 1.32, 10],
    [0.16, 0.16, 8, 1.28, 1.44, 10],
    [0.2, 0.18, 7, 1.28, 1.46, 9],
    [0.2, 0.24, 5, 1.16, 1.4, 7],
    [0.2, 0.28, 5, 1.32, 1.6, 6],
    [0.28, 0.2, 6, 1.28, 1.48, 8],
  ]) {
    const plan = layerChange(raised, { firstLayerHeight, layerHeight })!
    assert.equal(plan.after, after)
    assert.equal(plan.before, after + 1)
    assert.equal(plan.exact, baseZ === raised.thickness)
    assert.equal(plan.baseZ, baseZ)
    assert.equal(plan.artworkZ, artworkZ)
    assert.equal(plan.total, total)
  }
})

test('A shallow design can disappear. Fitting to whole layers stays within the editor limits and is stable', () => {
  const shallow = { ...raised, thickness: 0.6, relief: 0.1 }
  assert.equal(layerChange(shallow, { layerHeight: 0.4, firstLayerHeight: 0.2 })?.artwork, 0)
  for (const layerHeight of [
    0.04, 0.05, 0.08, 0.12, 0.15, 0.16, 0.2, 0.24, 0.28, 0.31, 0.48, 0.6,
  ]) {
    for (const firstLayerHeight of [0.04, 0.2, 0.25, 0.6]) {
      const options = { firstLayerHeight, layerHeight }
      for (const model of [shallow, raised, { ...raised, thickness: 4, relief: 1 }]) {
        const plan = layerChange(model, options)!
        const fit = { ...model, ...plan.fit }
        assert.ok(fit.thickness >= 0.6 && fit.thickness <= 4)
        assert.ok(fit.relief >= 0.1 && fit.relief <= Math.min(1, fit.thickness - 0.39999))
        const next = layerChange(fit, options)!
        assert.ok(next.exact && next.artwork >= 1)
        assert.equal(next.fit, null)
      }
    }
  }
})
