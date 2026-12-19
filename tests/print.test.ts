import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { strFromU8, unzipSync } from 'fflate'
import { exportPrint, PRINT_MIME, PrintExportError, printFileName } from '../src/print/export.ts'
import { ENGRAVED_INK_DEPTH } from '../src/print/geometry.ts'
import type { MeshData } from '../src/print/geometry.ts'
import { analyzeMesh, read3mf, readStl, type MeshReport } from '../src/print/inspect.ts'
import { loadManifold } from '../src/print/manifold.ts'
import type { PrintFormat, PrintModel, Ring, Shape } from '../src/print/model.ts'

// Capture the WASM linear memory (before manifold loads) to check exports do not leak.
const memories: WebAssembly.Memory[] = []
type Instantiate = (
  ...args: unknown[]
) => Promise<WebAssembly.WebAssemblyInstantiatedSource | WebAssembly.Instance>
const instantiate = WebAssembly.instantiate.bind(WebAssembly) as Instantiate
;(WebAssembly as unknown as { instantiate: Instantiate }).instantiate = async (...args) => {
  const result = await instantiate(...args)
  const instance = 'instance' in result ? result.instance : result
  for (const value of Object.values(instance.exports))
    if (value instanceof WebAssembly.Memory) memories.push(value)
  return result
}

const W = 85.6
const H = 54
const R = 3.2
const T = 1.6
const RELIEF = 0.6
const CARD_AREA = W * H - (4 - Math.PI) * R * R

const rect = (x: number, y: number, w: number, h: number): Ring => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
]
const ellipse = (cx: number, cy: number, rx: number, ry = rx, n = 64): Ring =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as [number, number]
  })
const polygonArea = (ring: Ring) =>
  Math.abs(
    ring.reduce((s, [x, y], i) => {
      const [nx, ny] = ring[(i + 1) % ring.length]
      return s + x * ny - nx * y
    }, 0),
  ) / 2

function card(over: Partial<PrintModel> = {}, art: Partial<PrintModel['art']> = {}): PrintModel {
  return {
    title: 'Test Card',
    width: W,
    height: H,
    radius: R,
    thickness: T,
    relief: RELIEF,
    finish: 'raised',
    mode: 'single',
    colors: { base: '#ffffff', text: '#111111', accent: '#c03020' },
    art: { text: [], accent: [], ...art },
    ...over,
  }
}

/** Checkerboard of separate modules: every dark module touches its neighbours only at corners. */
function checkerboard(x0: number, y0: number, unit: number, count: number): Shape[] {
  const shapes: Shape[] = []
  for (let y = 0; y < count; y++)
    for (let x = 0; x < count; x++)
      if ((x + y) % 2 === 0) shapes.push([rect(x0 + x * unit, y0 + y * unit, unit, unit)])
  return shapes
}

/** QR-like runs of modules, as src/card/qr.ts emits them. */
function qrRuns(x0: number, y0: number, unit: number, count: number, seed = 11): Shape[] {
  let s = seed
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647
  const shapes: Shape[] = []
  for (let y = 0; y < count; y++)
    for (let x = 0; x < count;) {
      if (rand() < 0.5) {
        x++
        continue
      }
      const start = x++
      while (x < count && rand() < 0.5) x++
      shapes.push([rect(x0 + start * unit, y0 + y * unit, (x - start) * unit, unit)])
    }
  return shapes
}

async function stl(model: PrintModel) {
  const bytes = await exportPrint(model, 'stl')
  const mesh = readStl(bytes)
  return { bytes, mesh, report: analyzeMesh(mesh) }
}

async function parts3mf(model: PrintModel) {
  const doc = read3mf(await exportPrint(model, '3mf'))
  const parts = new Map<
    string,
    { mesh: MeshData; report: MeshReport; pindex?: number; id: number }
  >()
  for (const o of doc.objects)
    if (o.mesh)
      parts.set(o.name, { mesh: o.mesh, report: analyzeMesh(o.mesh), pindex: o.pindex, id: o.id })
  return { doc, parts }
}

function assertSolid(report: MeshReport, label = 'mesh') {
  assert.equal(report.badEdges, 0, `${label}: every welded edge has exactly two opposite faces`)
  assert.equal(report.degenerate, 0, `${label}: no zero-area triangles`)
  assert.ok(report.volume > 0, `${label}: outward-facing`)
  for (const v of report.shellVolumes)
    assert.ok(v > 1e-3, `${label}: no inverted or noise shell (${v})`)
}

const near = (actual: number, expected: number, tol: number, label: string) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${label}: ${actual} ≉ ${expected} ± ${tol}`)

/** Every triangle has solid just behind it and empty space just in front of it. */
async function assertOutward(mesh: MeshData, label: string) {
  const wasm = await loadManifold()
  const solid = new wasm.Manifold(
    new wasm.Mesh({ numProp: 3, vertProperties: mesh.positions, triVerts: mesh.indices }),
  )
  try {
    assert.equal(solid.status(), 'NoError', `${label}: float32 mesh re-imports as a manifold`)
    const { positions: p, indices: t } = mesh
    const points: [number, number, number][] = []
    const d = 1e-4
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [t[i], t[i + 1], t[i + 2]].map((v) => [
        p[v * 3],
        p[v * 3 + 1],
        p[v * 3 + 2],
      ])
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
      const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
      const len = Math.hypot(n[0], n[1], n[2])
      const m = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3)
      points.push(
        [m[0] - (n[0] / len) * d, m[1] - (n[1] / len) * d, m[2] - (n[2] / len) * d],
        [m[0] + (n[0] / len) * d, m[1] + (n[1] / len) * d, m[2] + (n[2] / len) * d],
      )
    }
    const winding = solid.windingNumber(points)
    let inverted = 0
    for (let i = 0; i < winding.length; i += 2)
      if (Math.round(winding[i]) !== 1 || Math.round(winding[i + 1]) !== 0) inverted++
    assert.equal(inverted, 0, `${label}: triangles facing the wrong way`)
  } finally {
    solid.delete()
  }
}

/** Area of triangles lying flat at height z and facing `dir` (+1 up, -1 down). */
function flatArea(mesh: MeshData, z: number, dir: 1 | -1) {
  const { positions: p, indices: t } = mesh
  let area = 0
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i], t[i + 1], t[i + 2]].map((v) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]])
    if ([a, b, c].some((v) => Math.abs(v[2] - z) > 1e-4)) continue
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if (Math.sign(nz) === dir) area += Math.abs(nz) / 2
  }
  return area
}

describe('single color', () => {
  test('raised STL is one watertight, outward solid with exact dimensions and volume', async () => {
    const model = card({}, { text: [[rect(10, 10, 20, 5)]], accent: [[rect(40, 30, 10, 10)]] })
    const { bytes, mesh, report } = await stl(model)
    assert.equal(bytes.length, 84 + report.triangles * 50)
    assertSolid(report)
    assert.equal(report.shells, 1)
    near(report.volume, CARD_AREA * T + 200 * RELIEF, 0.3, 'volume')
    report.min.forEach((v, i) => near(v, 0, 1e-4, `min[${i}]`))
    ;[W, H, T + RELIEF].forEach((v, i) => near(report.max[i], v, 1e-4, `max[${i}]`))
    near(flatArea(mesh, T + RELIEF, 1), 200, 0.01, 'raised top faces')
    await assertOutward(mesh, 'raised')
  })

  test('engraved STL cuts pockets exactly `relief` deep', async () => {
    const model = card({ finish: 'engraved' }, { text: [[rect(10, 10, 20, 5)]] })
    const { mesh, report } = await stl(model)
    assertSolid(report)
    assert.equal(report.shells, 1)
    near(report.max[2], T, 1e-5, 'top stays at thickness')
    near(report.volume, CARD_AREA * T - 100 * RELIEF, 0.3, 'volume')
    near(flatArea(mesh, T - RELIEF, 1), 100, 0.01, 'pocket floor')
    near(flatArea(mesh, T, 1), CARD_AREA - 100, 0.2, 'front face')
    await assertOutward(mesh, 'engraved')
  })

  test('y is flipped so art reads correctly from above', async () => {
    const { mesh } = await stl(card({}, { text: [[rect(5, 2, 10, 3)]] }))
    const { positions: p } = mesh
    let lowY = Infinity
    for (let i = 0; i < p.length; i += 3) if (p[i + 2] > T + 1e-4) lowY = Math.min(lowY, p[i + 1])
    near(lowY, H - 5, 0.02, 'art near the top edge in model space sits near y = H in print space')
  })

  test('art is clipped to the rounded card', async () => {
    const corner: Shape = [ellipse(W, H, 6)]
    const bleed: Shape = [rect(-10, 20, W + 20, 4)]
    const { report } = await stl(card({}, { accent: [corner, bleed] }))
    assertSolid(report)
    report.min.forEach((v, i) => near(v, 0, 1e-4, `min[${i}]`))
    ;[W, H].forEach((v, i) => near(report.max[i], v, 1e-4, `max[${i}]`))
    // Full-bleed art is exactly the card outline: nothing overhangs the rounded corners.
    const full = await stl(card({}, { text: [[rect(-5, -5, W + 10, H + 10)]] }))
    assertSolid(full.report)
    near(full.report.volume, CARD_AREA * (T + RELIEF), 0.5, 'full-bleed volume')
  })

  test('even-odd holes, overlapping and disjoint shapes', async () => {
    const holed: Shape = [rect(10, 10, 10, 10), rect(13, 13, 4, 4)] // same winding, still a hole
    const overlapA: Shape = [rect(30, 10, 10, 10)]
    const overlapB: Shape = [rect(35, 15, 10, 10)]
    const disjoint: Shape = [rect(60, 10, 5, 5)]
    const glyphO: Shape = [ellipse(70, 30, 4, 5), ellipse(70, 30, 2, 3, 48)]
    const area = 84 + 175 + 25 + polygonArea(glyphO[0]) - polygonArea(glyphO[1])
    const model = card({ mode: 'multi' }, { text: [holed, overlapA, overlapB, disjoint, glyphO] })
    const { parts } = await parts3mf(model)
    const text = parts.get('Text')!
    assertSolid(text.report, 'text')
    assert.equal(text.report.shells, 4)
    near(text.report.volume, area * RELIEF, 0.05, 'text volume')
    // genus: the holed square and the O are rings, visible as holes in the top face.
    near(flatArea(text.mesh, T + RELIEF, 1), area, 0.05, 'text top area')
  })

  test('rejects inlay without multicolor and invalid input', async () => {
    const bad: [Partial<PrintModel>, PrintFormat][] = [
      [{ finish: 'inlay' }, '3mf'],
      [{ finish: 'inlay', mode: 'multi' }, 'stl'],
      [{ relief: T }, 'stl'],
      [{ relief: 0 }, 'stl'],
      [{ width: 0 }, 'stl'],
      [{ thickness: Number.NaN }, 'stl'],
      [{ colors: { base: 'white', text: '#000000', accent: '#000000' } }, 'stl'],
      [{}, 'obj' as PrintFormat],
    ]
    for (const [over, format] of bad)
      await assert.rejects(exportPrint(card(over), format), PrintExportError, JSON.stringify(over))
  })
})

describe('multicolor', () => {
  test('raised parts sit on the base; text wins over accent without slivers', async () => {
    const text: Shape = [rect(10, 10, 20, 5)]
    // Accent covers the text, and a second accent edge is 1e-7 mm off the text edge.
    const accent: Shape[] = [[rect(5, 5, 50, 20)], [rect(10, 15.0000001, 20, 5)]]
    const model = card({ mode: 'multi' }, { text: [text], accent })
    const { doc, parts } = await parts3mf(model)
    assert.deepEqual([...parts.keys()], ['Base', 'Text', 'Accent'])
    for (const [name, part] of parts) assertSolid(part.report, name)
    near(parts.get('Base')!.report.volume, CARD_AREA * T, 0.3, 'base')
    near(parts.get('Text')!.report.volume, 100 * RELIEF, 0.01, 'text')
    near(parts.get('Accent')!.report.volume, (1000 - 100) * RELIEF, 0.01, 'accent minus text')
    assert.equal(parts.get('Accent')!.report.shells, 1, 'no sliver shells next to the text')
    near(parts.get('Text')!.report.min[2], T, 1e-5, 'art starts on the base top')
    assert.equal(doc.materials.length, 3)
    await assertNoOverlap([...parts.values()].map((p) => p.mesh))
  })

  test('inlay parts are flush and partition the card', async () => {
    const model = card(
      { mode: 'multi', finish: 'inlay' },
      { text: [[rect(10, 10, 20, 5)]], accent: [[rect(20, 12, 30, 10)], [ellipse(70, 30, 6)]] },
    )
    const { parts } = await parts3mf(model)
    let total = 0
    for (const [name, part] of parts) {
      assertSolid(part.report, name)
      near(part.report.max[2], T, 1e-5, `${name} flush with the front`)
      total += part.report.volume
      await assertOutward(part.mesh, name)
    }
    near(parts.get('Text')!.report.min[2], T - RELIEF, 1e-5, 'inlay depth')
    near(total, CARD_AREA * T, 0.3, 'parts fill the card with no voids')
    await assertNoOverlap([...parts.values()].map((p) => p.mesh))
  })

  test('engraved multicolor prints the pocket floors in the ink color', async () => {
    const model = card({ mode: 'multi', finish: 'engraved' }, { text: [[rect(10, 10, 20, 5)]] })
    const floor = Math.min(ENGRAVED_INK_DEPTH, (T - RELIEF) / 2)
    const { parts } = await parts3mf(model)
    assert.deepEqual([...parts.keys()], ['Base', 'Text'])
    const text = parts.get('Text')!.report
    const base = parts.get('Base')!.report
    assertSolid(text, 'text')
    assertSolid(base, 'base')
    near(text.min[2], T - RELIEF - floor, 1e-5, 'ink floor bottom')
    near(text.max[2], T - RELIEF, 1e-5, 'ink floor top = pocket floor')
    near(base.volume, CARD_AREA * T - 100 * (RELIEF + floor), 0.3, 'base minus pocket and ink')
    // The merged STL is the plain engraved card.
    const merged = await stl(model)
    assertSolid(merged.report)
    near(merged.report.volume, CARD_AREA * T - 100 * RELIEF, 0.3, 'merged engraved')
  })

  test('merged STL of a multicolor raised card is a single solid', async () => {
    const model = card(
      { mode: 'multi' },
      { text: [[rect(10, 10, 20, 5)]], accent: [[rect(5, 5, 50, 20)]] },
    )
    const { mesh, report } = await stl(model)
    assertSolid(report)
    assert.equal(report.shells, 1)
    near(report.volume, CARD_AREA * T + 1000 * RELIEF, 0.3, 'union volume')
    await assertOutward(mesh, 'merged')
  })
})

describe('contacts, noise and scale', () => {
  for (const finish of ['raised', 'engraved'] as const)
    test(`QR modules touching at corners stay 2-manifold (${finish})`, async () => {
      const qr = checkerboard(50, 10, 0.5, 21)
      const { mesh, report } = await stl(card({ finish }, { accent: qr }))
      assertSolid(report, finish)
      assert.equal(report.shells, 1)
      await assertOutward(mesh, finish)
      const { parts } = await parts3mf(card({ finish, mode: 'multi' }, { accent: qr }))
      for (const [name, part] of parts) assertSolid(part.report, `${finish} ${name}`)
      if (finish === 'raised') assert.equal(parts.get('Accent')!.report.shells, qr.length)
    })

  test('hairline gaps close and slivers vanish', async () => {
    const accent: Shape[] = [
      [rect(10, 10, 10, 5)],
      [rect(10, 15.000001, 10, 5)], // 1 µm gap
      [rect(19.9999999, 10, 5, 10)], // 0.1 µm overlap
      [rect(40, 10, 10, 0.005)], // 5 µm sliver: unprintable noise
      [rect(60, 10, 0.002, 30)],
    ]
    const { parts } = await parts3mf(card({ mode: 'multi' }, { accent }))
    const report = parts.get('Accent')!.report
    assertSolid(report, 'accent')
    assert.equal(report.shells, 1)
    near(report.volume, 150 * RELIEF, 0.01, 'merged blocks only')
  })

  test('dozens of curves, glyphs and a QR export quickly in every format', async () => {
    const text: Shape[] = []
    for (let i = 0; i < 40; i++) {
      const cx = 5 + (i % 20) * 2.2
      const cy = 8 + Math.floor(i / 20) * 4
      text.push([ellipse(cx, cy, 1.25, 1.6, 96), ellipse(cx, cy, 0.6, 1, 64)]) // overlapping O's
    }
    const accent: Shape[] = [
      ...qrRuns(55, 22, 0.55, 37),
      [rect(0, 44, W, 3)],
      [ellipse(20, 35, 8, 4, 200)],
    ]
    const formats: PrintFormat[] = ['stl', '3mf', 'parts']
    for (const finish of ['raised', 'engraved', 'inlay'] as const)
      for (const format of formats) {
        const model = card({ finish, mode: 'multi' }, { text, accent })
        if (finish === 'inlay' && format === 'stl') continue
        const start = performance.now()
        const bytes = await exportPrint(model, format)
        const ms = performance.now() - start
        assert.ok(ms < 3000, `${finish} ${format} took ${ms.toFixed(0)} ms`)
        const meshes: [string, MeshData][] =
          format === 'stl'
            ? [['stl', readStl(bytes)]]
            : format === '3mf'
              ? read3mf(bytes).objects.flatMap((o) =>
                  o.mesh ? [[o.name, o.mesh] as [string, MeshData]] : [],
                )
              : Object.entries(unzipSync(bytes))
                  .filter(([name]) => name.endsWith('.stl'))
                  .map(([name, data]) => [name, readStl(data)])
        for (const [name, mesh] of meshes) {
          assertSolid(analyzeMesh(mesh), `${finish} ${format} ${name}`)
          if (format === '3mf') await assertOutward(mesh, `${finish} ${name}`)
        }
      }
  })

  test('repeated exports do not grow WASM memory', async () => {
    const model = card(
      { mode: 'multi', finish: 'inlay' },
      { text: [[rect(10, 10, 20, 5)]], accent: qrRuns(50, 10, 0.5, 29) },
    )
    for (let i = 0; i < 3; i++) await exportPrint(model, 'parts')
    assert.equal(memories.length, 1, 'captured the manifold heap')
    const before = memories[0].buffer.byteLength
    for (let i = 0; i < 12; i++) await exportPrint(model, i % 2 ? '3mf' : 'parts')
    assert.equal(memories[0].buffer.byteLength, before)
  })
})

describe('file formats', () => {
  test('download names and MIME types', () => {
    assert.equal(printFileName({ title: 'Jane Doé — Studio' }, '3mf'), 'jane-doe-studio.3mf')
    assert.equal(printFileName({ title: '  ' }, 'parts'), 'card-parts.zip')
    assert.equal(PRINT_MIME.stl, 'model/stl')
  })

  test('binary STL header and facet normals', async () => {
    const { bytes, mesh } = await stl(card({}, { text: [[rect(10, 10, 20, 5)]] }))
    const header = strFromU8(bytes.subarray(0, 5))
    assert.notEqual(header.toLowerCase(), 'solid', 'binary STL must not look like ASCII')
    const view = new DataView(bytes.buffer, bytes.byteOffset)
    const { positions: p, indices: t } = mesh
    for (let f = 0; f < t.length / 3; f++) {
      const n = [0, 4, 8].map((o) => view.getFloat32(84 + f * 50 + o, true))
      const [a, b, c] = [t[f * 3], t[f * 3 + 1], t[f * 3 + 2]].map((v) => [
        p[v * 3],
        p[v * 3 + 1],
        p[v * 3 + 2],
      ])
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
      const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
      const cross = [
        u[1] * w[2] - u[2] * w[1],
        u[2] * w[0] - u[0] * w[2],
        u[0] * w[1] - u[1] * w[0],
      ]
      near(Math.hypot(n[0], n[1], n[2]), 1, 1e-5, 'unit normal')
      assert.ok(
        n[0] * cross[0] + n[1] * cross[1] + n[2] * cross[2] > 0,
        'normal agrees with winding',
      )
    }
  })

  test('3MF assembly: materials, parts, components and slicer extruders', async () => {
    const model = card(
      { mode: 'multi', colors: { base: '#F5F0E6', text: '#1a1a1a', accent: '#c0392b' } },
      { text: [[rect(10, 10, 20, 5)]], accent: [[rect(40, 30, 10, 10)]] },
    )
    const { doc, parts } = await parts3mf(model)
    for (const file of ['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model'])
      assert.ok(doc.files[file], file)
    assert.match(strFromU8(doc.files['_rels/.rels']), /Target="\/3D\/3dmodel.model"/)
    assert.equal(doc.unit, 'millimeter')
    assert.match(doc.model, /<metadata name="Title">Test Card<\/metadata>/)
    assert.deepEqual(
      doc.materials.map((m) => m.color),
      ['#F5F0E6FF', '#1A1A1AFF', '#C0392BFF'],
    )
    const assembly = doc.objects.find((o) => o.components.length)!
    assert.deepEqual(doc.build, [assembly.id])
    assert.equal(assembly.name, 'Test Card')
    assert.deepEqual(
      assembly.components,
      [...parts.values()].map((p) => p.id),
    )
    for (const [name, part] of parts) {
      const index = ['Base', 'Text', 'Accent'].indexOf(name)
      assert.equal(part.pindex, index, `${name} material`)
      assert.equal(doc.extruders.get(part.id), index + 1, `${name} extruder`)
      assertSolid(part.report, name)
    }
  })

  test('3MF shares a filament between identical colors and drops empty layers', async () => {
    const model = card(
      { mode: 'multi', colors: { base: '#ffffff', text: '#FFF', accent: '#000000' } },
      { text: [[rect(10, 10, 20, 5)]] },
    )
    const { doc, parts } = await parts3mf(model)
    assert.deepEqual([...parts.keys()], ['Base', 'Text'])
    assert.equal(doc.materials.length, 1)
    assert.equal(parts.get('Text')!.pindex, 0)
    assert.equal(doc.extruders.get(parts.get('Text')!.id), 1)
  })

  test('single-color 3MF is one plain mesh object', async () => {
    const { doc } = await parts3mf(card({ finish: 'engraved' }, { text: [[rect(10, 10, 20, 5)]] }))
    assert.equal(doc.objects.length, 1)
    assert.deepEqual(doc.build, [doc.objects[0].id])
    assert.equal(doc.files['Metadata/model_settings.config'], undefined)
    assert.deepEqual(doc.materials, [{ name: 'Base', color: '#FFFFFFFF' }])
  })

  test('parts ZIP: one aligned STL per filament, shared colors merged watertight', async () => {
    const qr = checkerboard(50, 10, 0.5, 15)
    const model = card(
      {
        mode: 'multi',
        finish: 'engraved',
        colors: { base: '#ffffff', text: '#ffffff', accent: '#203040' },
      },
      {
        text: [[rect(10, 10, 20, 5)], [ellipse(30, 35, 5)]],
        accent: [...qr, [rect(5, 30, 40, 5)]],
      },
    )
    const files = unzipSync(await exportPrint(model, 'parts'))
    const names = Object.keys(files).sort()
    assert.deepEqual(names, [
      'README.txt',
      'test-card-filament-1-base-text.stl',
      'test-card-filament-2-accent.stl',
    ])
    assert.match(strFromU8(files['README.txt']), /Filament 2 {2}#203040 {2}Accent/)
    const meshes = names.filter((n) => n.endsWith('.stl')).map((n) => readStl(files[n]))
    const reports = meshes.map((m) => analyzeMesh(m))
    reports.forEach((r, i) => assertSolid(r, names[i + 1]))
    // Aligned: same frame as the merged STL and the 3MF parts.
    near(reports[0].min[0], 0, 1e-4, 'base x0')
    near(reports[0].max[1], H, 1e-4, 'base y1')
    const { parts } = await parts3mf(model)
    near(reports[1].volume, parts.get('Accent')!.report.volume, 1e-3, 'accent file = accent part')
    // Merging a filament's parts also closes the hairline seams between them (< 0.02 mm wide).
    const seams =
      reports[0].volume - parts.get('Base')!.report.volume - parts.get('Text')!.report.volume
    assert.ok(seams > -1e-3 && seams < 0.25, `base+text file = merged parts (+${seams} mm³ seams)`)
    near(reports[1].min[2], parts.get('Accent')!.report.min[2], 1e-6, 'z aligned')
    await assertNoOverlap(meshes)
  })
})

async function assertNoOverlap(meshes: MeshData[]) {
  const wasm = await loadManifold()
  const solids = meshes.map(
    (m) =>
      new wasm.Manifold(
        new wasm.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }),
      ),
  )
  try {
    for (let i = 0; i < solids.length; i++)
      for (let j = i + 1; j < solids.length; j++) {
        const overlap = solids[i].intersect(solids[j])
        try {
          assert.ok(
            overlap.volume() < 1e-3,
            `parts ${i} and ${j} overlap by ${overlap.volume()} mm³`,
          )
        } finally {
          overlap.delete()
        }
      }
  } finally {
    for (const s of solids) s.delete()
  }
}
