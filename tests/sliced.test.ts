import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mapShapes, rect } from '../src/card/geometry'
import { checkLetters } from '../src/print/letterCoverage'
import { inspectSlice, MAX_SLICE_BYTES } from '../src/print/sliced'
import { fixture } from './slicedFixture'

const letters = Array.from({ length: 8 }, (_, i) => [rect(5.79 + i * 2, 12, 0.42, 3)])
const reference = { width: 85, height: 55, letters }

test('Layer inspection reads the actual rim, excludes skirts and maps centre lines to card space', () => {
  const report = inspectSlice(fixture())
  assert.equal(report.baseZ, 1.2)
  assert.equal(report.generator, 'classic')
  assert.deepEqual(report.pauses, [])
  assert.ok(Math.abs(report.width - 85) < 1e-5 && Math.abs(report.height - 55) < 1e-5)
  assert.deepEqual(
    report.layers.map((l) => [l.number, l.z]),
    [
      [7, 1.4],
      [8, 1.6],
    ],
  )
  assert.deepEqual(
    Array.from(report.layers[0].paths.slice(0, 5), (n) => +n.toFixed(2)),
    [6, 14.79, 6, 12.21, 0.42],
  )
  const variant = fixture({ count: 4 })
    .replaceAll(';Z:', '; Z_HEIGHT: ')
    .replace('; Z_HEIGHT: 0.8', '; Z_HEIGHT: 0.78')
    .replaceAll(';TYPE:', '; FEATURE: ')
    .replaceAll(';WIDTH:', '; LINE_WIDTH: ')
  assert.equal(inspectSlice(variant).layers[0].number, 5)
  assert.equal(inspectSlice(variant).baseZ, 0.78)
})

test('Only actual pause commands count, on either side of the layer marker', () => {
  for (const command of ['PAUSE', 'M600', 'M601', 'M25', 'M1', 'M0']) {
    const data = fixture().replace(';Z:1.4', command + ' ; change\n;Z:1.4')
    assert.deepEqual(inspectSlice(data).pauses, [7])
  }
  assert.deepEqual(inspectSlice(fixture({ before: 6 })).pauses, [6])
  assert.deepEqual(inspectSlice(fixture({ before: 7 })).pauses, [7])
  assert.throws(() => inspectSlice(fixture().replace('G0 X18', 'M600\nG0 X18')), /partway/)
})

test('Absolute extrusion resets, relative XY and arcs are read without counting travel or primes', () => {
  const arc = fixture().replace(
    'G1 Y52.79 E0.1',
    [
      'M82',
      'G92 E5',
      'G1 E4',
      'G1 E5',
      'G91',
      'G1 Y1 E5.1',
      'G3 X1 Y1 I0 J1 E5.3',
      'G2 X1 Y-1 I0 J-1 E5.5',
      'G90',
      'M83',
    ].join('\n'),
  )
  const { paths } = inspectSlice(arc).layers[0]
  assert.equal(paths.length / 5, 1 + 14 + 14 + 7)
  assert.deepEqual(
    Array.from(paths.slice(0, 4), (n) => +n.toFixed(2)),
    [6, 14.79, 6, 13.79],
  )
  assert.deepEqual(
    Array.from(paths.slice(14 * 5 + 2, 14 * 5 + 4), (n) => +n.toFixed(2)),
    [7, 12.79],
  )
  assert.deepEqual(
    Array.from(paths.slice(28 * 5 + 2, 28 * 5 + 4), (n) => +n.toFixed(2)),
    [8, 13.79],
  )
})

test('Refuses unreadable, incomplete or ambiguous plates instead of inventing a pause', () => {
  const text = fixture()
  const invalid: [string, RegExp][] = [
    ['nothing', /plain/],
    ['\0' + text, /plain/],
    ['X'.repeat(MAX_SLICE_BYTES + 1), /complex/],
    [text.replace(';Z:0.4', ';Z:0.1'), /one raised/],
    [text.replace('M83', 'G20'), /millimetres/],
    [text.replace('M83', 'T1'), /one filament/],
    [text.replace('G1 Y52.79', 'G2 R1 Y52.79'), /arc fitting/],
    [text.replace('G0 X18', 'G0 X101'), /one raised/],
    [text.replace('copy 0', 'copy 1'), /one raised/],
    [text.replace(';TYPE:Skirt', ';TYPE:Support'), /one raised/],
    [text + '\n; raft_layers = 2', /one raised/],
    [text.slice(0, text.indexOf(';Z:1.4')), /No separate/],
    [text.replace('G1 X94.79 E1', 'G0 X94.79'), /solid rectangular/],
    [text.replace(';Z:0.4', ';Z:0.3\n;Z:0.4'), /plain/],
    [text.replace(';WIDTH:0.42', ';WIDTH:50000'), /plain/],
  ]
  for (const [file, message] of invalid) assert.throws(() => inspectSlice(file), message)
})

test('A dropped character is located against the right card or strip, including a rotated placement', () => {
  const report = inspectSlice(fixture().replace('G0 X20 Y50.21\nG1 Y52.79 E0.1', ''))
  const first = checkLetters(report, [reference])!
  assert.deepEqual(
    first.gaps.map((g) => g.length),
    [1, 0],
  )
  assert.ok(Math.abs(first.gaps[0][0].x - 9.79) < 1e-4)
  assert.equal(checkLetters(report, [{ ...reference, width: 60 }]), undefined)
  assert.equal(
    checkLetters(report, [{ ...reference, letters: mapShapes(letters, ([x, y]) => [x, y + 3]) }]),
    undefined,
  )
  const turn = { width: 55, height: 85, letters: mapShapes(letters, ([x, y]) => [55 - y, x]) }
  const rotated = checkLetters(report, [turn])!
  assert.deepEqual(
    rotated.gaps.map((g) => g.length),
    [1, 0],
  )
  assert.ok(Math.abs(rotated.gaps[0][0].x - 9.79) < 1e-4)
})

test('An interrupted stem is flagged even when most of the outline survives. Intentional dots stay separate.', () => {
  const report = inspectSlice(fixture())
  // Split the same 3 mm stroke in two, leaving a 0.08 mm break. One
  // connected glyph should be marked. A dot above a stem is intentional.
  for (const layer of report.layers) {
    layer.paths = new Float32Array([
      6,
      12.21,
      6,
      12.49,
      0.42,
      6,
      12.99,
      6,
      14.79,
      0.42,
      8,
      12.21,
      8,
      12.49,
      0.42,
      8,
      12.99,
      8,
      14.79,
      0.42,
      ...layer.paths.slice(10),
    ])
  }
  const dotted = [rect(7.79, 12, 0.42, 0.7), rect(7.79, 12.78, 0.42, 2.22)]
  const check = checkLetters(report, [
    { ...reference, letters: [letters[0], dotted, ...letters.slice(2)] },
  ])
  assert.ok(check)
  for (const marks of check.gaps) {
    assert.equal(marks.length, 1)
    assert.ok(Math.abs(marks[0].x - 5.79) < 1e-4)
  }
})

test('Small rounded corners on the sliced stroke are allowed', () => {
  const report = inspectSlice(fixture())
  const check = checkLetters(report, [reference])
  assert.ok(check)
  assert.deepEqual(check.gaps, [[], []])
})
