import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import { totalThickness } from '../src/card/templates'
import { analyzeMesh, read3mf, readStl } from '../src/print/inspect'
import type { PrintFormat, PrintModel } from '../src/print/model'

// Check final bytes, including STL precision loss and every part of a multi-color file.
export function checkPrintFile(model: PrintModel, format: PrintFormat, bytes: Uint8Array) {
  const meshes =
    format === '3mf'
      ? read3mf(bytes).objects.flatMap((object) => (object.mesh ? [object.mesh] : []))
      : format === 'stl'
        ? [readStl(bytes)]
        : Object.entries(unzipSync(bytes))
            .filter(([name]) => name.endsWith('.stl'))
            .map(([, data]) => readStl(data))
  assert.ok(meshes.length > 0)
  const reports = meshes.map((mesh) => analyzeMesh(mesh))
  for (const report of reports) {
    assert.equal(report.badEdges, 0)
    assert.equal(report.degenerate, 0)
    assert.ok(report.shellVolumes.every((volume) => volume > 0))
  }
  const size = [model.width, model.height, totalThickness(model)]
  size.forEach((dimension, axis) => {
    assert.ok(Math.abs(Math.min(...reports.map((r) => r.min[axis]))) < 0.001)
    assert.ok(Math.abs(Math.max(...reports.map((r) => r.max[axis])) - dimension) < 0.001)
  })
}
