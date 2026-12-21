import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultCard } from '../src/card/templates'
import { rect } from '../src/card/geometry'
import { measureFilaments } from '../src/print/geometry'
import { filamentUsage } from '../src/print/materials'
import { exportPrint } from '../src/print/export'
import { read3mf, analyzeMesh } from '../src/print/inspect'
import type { PrintModel } from '../src/print/model'

test('Filament weight and length scale with quantity, density and cross-sectional area', () => {
  const spool = filamentUsage(1000, 25, 2, 1.24)
  assert.equal(spool.grams, 31)
  assert.equal(spool.meters, 25 / Math.PI)
  assert.equal(filamentUsage(1000, 25, 1, 1.24).meters, spool.meters * 4)
})

const model: PrintModel = {
  ...defaultCard,
  art: {
    text: [[rect(2, 4, 30, 5), rect(4, 5, 4, 1)]],
    accent: [[rect(-1, 0, 12, 20)]],
  },
}

test('Filament estimates agree with exported solid volumes per slot, including shared colors', async () => {
  for (const design of [
    model,
    { ...model, colors: { ...model.colors, text: model.colors.accent } },
    { ...model, finish: 'inlay' },
    { ...model, finish: 'inlay', colors: { ...model.colors, base: model.colors.text } },
    { ...model, mode: 'single' },
    { ...model, mode: 'single', finish: 'engraved' },
    { ...model, art: { text: [], accent: [] } },
  ] as PrintModel[]) {
    const measured = await measureFilaments(design)
    const file = read3mf(await exportPrint(design, '3mf'))
    assert.equal(file.materials.length, measured.length)
    for (const slot of measured) {
      const volume = file.objects.reduce(
        (sum, part) =>
          part.mesh && part.pindex === slot.index - 1 ? sum + analyzeMesh(part.mesh).volume : sum,
        0,
      )
      assert.ok(slot.volume > 0)
      assert.ok(
        Math.abs(volume - slot.volume) < 0.005,
        `${slot.roles.join('+')} ${volume} vs ${slot.volume}`,
      )
    }
  }
})
