/**
 * Opt-in slicer check: ORCA_SLICER=/Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer npm test
 * Loads real exports in OrcaSlicer's CLI and checks what the slicer understood.
 */
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { exportPrint } from '../src/print/export.ts'
import type { PrintModel, Ring, Shape } from '../src/print/model.ts'

const ORCA = process.env.ORCA_SLICER

const rect = (x: number, y: number, w: number, h: number): Ring => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
]

function model(finish: PrintModel['finish']): PrintModel {
  const qr: Shape[] = []
  for (let y = 0; y < 25; y++)
    for (let x = 0; x < 25; x++)
      if ((x * 7 + y * 3) % 5 < 2) qr.push([rect(55 + x * 0.6, 12 + y * 0.6, 0.6, 0.6)])
  return {
    title: 'Orca Check',
    width: 85.6,
    height: 54,
    radius: 3.2,
    thickness: 1.6,
    relief: 0.6,
    finish,
    mode: 'multi',
    colors: { base: '#f5f0e6', text: '#1a1a1a', accent: '#c0392b' },
    art: {
      text: [[rect(6, 8, 40, 6), rect(10, 10, 4, 2)]],
      accent: [...qr, [rect(-2, 44, 90, 4)]],
    },
  }
}

describe('OrcaSlicer', { skip: !ORCA && 'set ORCA_SLICER to the OrcaSlicer binary' }, () => {
  const run = (...args: string[]) =>
    execFileSync(ORCA!, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 120_000,
    })

  for (const finish of ['raised', 'engraved', 'inlay'] as const)
    test(`${finish} 3MF: one object, named parts on their own extruders, manifold`, async () => {
      const dir = mkdtempSync(join(tmpdir(), 'printcard-orca-'))
      try {
        const input = join(dir, `${finish}.3mf`)
        writeFileSync(input, await exportPrint(model(finish), '3mf'))
        const info = run('--info', input)
        assert.match(info, /manifold = yes/)
        const output = join(dir, 'roundtrip.3mf')
        run('--export-3mf', output, input)
        const config = strFromU8(unzipSync(readFileSync(output))['Metadata/model_settings.config'])
        const parts = [...config.matchAll(/<part [\s\S]*?<\/part>/g)].map((m) => [
          m[0].match(/key="name" value="([^"]*)"/)?.[1],
          m[0].match(/key="extruder" value="(\d+)"/)?.[1],
        ])
        assert.equal(config.match(/<object /g)?.length, 1, 'one object')
        assert.deepEqual(parts, [
          ['Base', '1'],
          ['Text', '2'],
          ['Accent', '3'],
        ])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

  test('merged STL is manifold', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'printcard-orca-'))
    try {
      const input = join(dir, 'card.stl')
      writeFileSync(input, await exportPrint(model('raised'), 'stl'))
      assert.match(run('--info', input), /manifold = yes/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
