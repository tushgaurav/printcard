/**
 * Opt-in slicer check: ORCA_SLICER=/Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer npm test
 * Loads real exports in OrcaSlicer's CLI and checks what the slicer understood.
 */
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { compose } from '../src/card/compose'
import { testStrip } from '../src/card/testStrip'
import { layerChange } from '../src/print/layers'
import { inspectSlice } from '../src/print/sliced'
import { checkLetters } from '../src/print/letterCoverage'
import { qrPayload } from '../src/card/qr'
import { applyTemplate, defaultCard, templates } from '../src/card/templates'
import { loadFonts } from '../src/card/type'
import { readSlicedQr } from './slicedQr'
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
  const run = (dir: string, ...args: string[]) => {
    const data = join(dir, 'data')
    mkdirSync(data, { recursive: true })
    return execFileSync(ORCA!, ['--datadir', data, ...args], {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 120_000,
    })
  }

  function slice(
    dir: string,
    input: string,
    colors: string[],
    generator: string,
    step = '0.2',
    wallWidth = 0.42,
  ) {
    const profile = join(dir, 'test-machine.json')
    const filament = (v: string) => colors.map(() => v)
    // Minimal standalone settings matching the tested K1 line widths.
    writeFileSync(
      profile,
      JSON.stringify({
        type: 'machine',
        name: 'Generic 0.4 nozzle',
        from: 'system',
        version: '2.5.3',
        instantiation: 'true',
        printer_model: 'Generic',
        nozzle_diameter: ['0.4'],
        printable_area: ['0x0', '200x0', '200x200', '0x200'],
        layer_height: step,
        initial_layer_print_height: '0.2',
        outer_wall_line_width: String(wallWidth),
        line_width: '0.42',
        inner_wall_line_width: '0.45',
        initial_layer_line_width: '0.5',
        wall_generator: generator,
        gap_fill_target: 'everywhere',
        precise_outer_wall: '0',
        only_one_wall_top: '1',
        resolution: '0.012',
        detect_thin_wall: '0',
        enable_arc_fitting: '0',
        machine_pause_gcode: 'PAUSE',
        before_layer_change_gcode: 'G92 E0',
        layer_change_gcode: 'G92 E0',
        filament_settings_id: filament('Generic PLA'),
        filament_colour: colors,
        filament_type: filament('PLA'),
        filament_diameter: filament('1.75'),
        filament_density: filament('1.24'),
        filament_max_volumetric_speed: filament('12'),
      }),
    )
    run(
      dir,
      '--load-settings',
      profile,
      '--arrange',
      '1',
      '--slice',
      '0',
      '--strict',
      '--export-statistics',
      '--outputdir',
      dir,
      input,
    )
    return {
      gcode: readFileSync(join(dir, 'plate_1.gcode'), 'utf8'),
      stats: JSON.parse(readFileSync(join(dir, 'plate_1.statistics.json'), 'utf8')).summary,
    }
  }

  const designs = process.env.TEST_CATALOG
    ? templates.map((template) => applyTemplate(defaultCard, template))
    : [defaultCard]
  if (process.env.TEST_CATALOG) {
    const mono = designs.find((d) => d.template === 'relay')!
    for (const lineWidth of [0.4, 0.45, 0.48]) designs.push({ ...mono, lineWidth })
    designs.push(
      {
        ...defaultCard,
        name: 'Dana Lee',
        role: 'Senior Director, Strategy & Communications',
        company: 'Museum of Science and Industry',
      },
      // Two-part letters, and digits with narrow joins.
      ...(['eclipse', 'atlas', 'ginkgo'] as const).map((id) => ({
        ...applyTemplate(
          defaultCard,
          templates.find((t) => t.id === id)!,
        ),
        name: 'Jack Quimby',
        role: 'Backend Developer',
        contacts: [
          { type: 'email' as const, value: 'jack@quimby.dev' },
          { type: 'phone' as const, value: '+91 88860 53792' },
        ],
      })),
      {
        ...defaultCard,
        name: 'Karthik Venkataraman',
        role: 'Software Development Engineer',
        company: 'Manufacturing Lab',
        contacts: [
          { type: 'email', value: 'karthik.venkataraman@example.com' },
          { type: 'phone', value: '+91 89123 45678' },
          { type: 'address', value: 'Bengaluru, India' },
        ],
      },
    )
  }
  for (const generator of ['classic', 'arachne']) {
    for (const design of [...designs, null]) {
      const strip = design === null
      const label = design
        ? `${design.template} for ${design.name} at ${design.lineWidth} mm`
        : 'contact strip'
      test(`Sliced ${label} keeps lettering using ${generator} and agrees with the manual swap`, async () => {
        await loadFonts(async (url) => Uint8Array.from(readFileSync('public' + url)).buffer)
        const card = compose(design ?? defaultCard)
        const model = strip
          ? testStrip(
              card.model,
              card.fields.find((f) => f.id === 'contacts')!,
            )
          : card.model
        const letters = strip ? model.art.text : card.lettering
        const settings = { ...defaultCard, layerHeight: strip ? 0.16 : 0.2 }
        const dir = mkdtempSync(join(tmpdir(), 'printcard-orca-'))
        try {
          const input = join(dir, 'proof.stl')
          writeFileSync(input, await exportPrint(model, 'stl'))
          const { gcode, stats } = slice(
            dir,
            input,
            [model.colors.base],
            generator,
            String(settings.layerHeight),
            design?.lineWidth,
          )
          const plan = layerChange(model, settings)!
          const report = inspectSlice(gcode)
          assert.equal(stats.layer_count, plan.total)
          assert.equal(report.generator, generator)
          assert.equal(report.baseZ, plan.baseZ)
          assert.equal(report.layers[0].number, plan.before)
          assert.equal(report.layers[0].z, plan.artworkZ)
          assert.equal(report.layers.length, plan.artwork)
          const check = checkLetters(report, [
            { width: model.width, height: model.height, letters },
          ])
          assert.ok(check, 'sliced paths should line up with design')
          for (const gaps of check.gaps) assert.deepEqual(gaps, [])
        } finally {
          rmSync(dir, { recursive: true, force: true })
        }
      })
    }
  }

  test('Orca pause markers land before the selected layer, including either side of the change', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'printcard-orca-'))
    try {
      const card: PrintModel = {
        ...defaultCard,
        mode: 'single',
        art: { text: [[rect(6, 10, 20, 3)]], accent: [] },
      }
      const input = join(dir, 'with-pauses.3mf')
      const plan = layerChange(card, defaultCard)!
      const project = unzipSync(await exportPrint(card, '3mf'))
      // Set slicer markers in this test copy only. Orca must emit the actual
      // commands so the reader encounters its native ordering of Z and PAUSE.
      const marks = [1.2, 1.4, 1.6].map(
        (z) => `<layer top_z="${z}" type="1" extruder="1" color="" extra="" gcode="PAUSE"/>`,
      )
      project['Metadata/custom_gcode_per_layer.xml'] = strToU8(
        '<custom_gcodes_per_layer><plate><plate_info id="1"/>' +
          marks.join('') +
          '<mode value="SingleExtruder"/></plate></custom_gcodes_per_layer>',
      )
      writeFileSync(input, zipSync(project))
      const { gcode } = slice(dir, input, [card.colors.base], 'classic')
      const report = inspectSlice(gcode)
      assert.equal(report.layers[0].number, plan.before)
      assert.deepEqual(report.pauses, [plan.before - 1, plan.before, plan.before + 1])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  for (const finish of ['raised', 'engraved', 'inlay'] as const)
    test(`${finish} 3MF: one object, named parts on their own extruders, manifold`, async () => {
      const dir = mkdtempSync(join(tmpdir(), 'printcard-orca-'))
      try {
        const input = join(dir, `${finish}.3mf`)
        writeFileSync(input, await exportPrint(model(finish), '3mf'))
        const info = run(dir, '--info', input)
        assert.match(info, /manifold = yes/)
        const output = join(dir, 'roundtrip.3mf')
        run(dir, '--export-3mf', output, input)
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
      assert.match(run(dir, '--info', input), /manifold = yes/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  for (const qrMode of ['website', 'vcard'] as const) {
    test(`A sliced ${qrMode} code decodes from the top layer of the 3MF`, async () => {
      await loadFonts(async (url) => Uint8Array.from(readFileSync('public' + url)).buffer)
      const card = { ...defaultCard, qr: true, qrMode, swapSides: qrMode === 'vcard' }
      const { model, groups } = compose(card)
      const qr = groups.find((g) => g.id === 'qr')
      assert.ok(qr)
      const dir = mkdtempSync(join(tmpdir(), 'printcard-orca-'))
      try {
        const input = join(dir, 'qr.3mf')
        writeFileSync(input, await exportPrint(model, '3mf'))
        const { gcode, stats } = slice(
          dir,
          input,
          [model.colors.base, model.colors.text, model.colors.accent],
          'arachne',
        )
        assert.equal(stats.layer_count, 8)
        assert.equal(stats.filaments.length, 3)
        for (const filament of stats.filaments) assert.ok(filament.model.volume > 0)
        assert.match(gcode, /^M83/m)
        for (const { size, payload } of readSlicedQr(gcode, model, qr)) {
          assert.equal(payload, qrPayload(card), `QR code at ${size} px`)
        }
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  }
})
