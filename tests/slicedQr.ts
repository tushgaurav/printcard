import jsQR from 'jsqr'
import type { Bounds } from '../src/card/geometry'
import { totalThickness } from '../src/card/templates'
import type { PrintModel } from '../src/print/model'

// This fixture uses a centered card, a 200 mm square bed, relative extrusion,
// straight G1 paths, dark stock and white text on tool 1. Sample the actual
// top-layer beads in the QR area, including the quiet zone.
export function readSlicedQr(gcode: string, model: PrintModel, qr: Bounds) {
  const scale = 48
  const side = Math.round(qr.w * scale)
  const beads = new Uint8Array(side * side)
  const left = 100 - model.width / 2 + qr.x
  const top = 100 + model.height / 2 - qr.y
  const height = totalThickness(model)
  let x = 0,
    y = 0,
    z = 0,
    tool = 0,
    width = 0.4

  function dot(cx: number, cy: number, radius: number) {
    if (cx + radius < 0 || cx - radius >= side || cy + radius < 0 || cy - radius >= side) return
    for (let v = Math.max(0, Math.ceil(cy - radius)); v <= Math.min(side - 1, cy + radius); v++)
      for (let u = Math.max(0, Math.ceil(cx - radius)); u <= Math.min(side - 1, cx + radius); u++) {
        if ((u - cx) ** 2 + (v - cy) ** 2 > radius ** 2) continue
        beads[v * side + u] = tool === 1 ? 255 : 0
      }
  }

  for (const line of gcode.split('\n')) {
    if (line.startsWith(';Z:')) z = Number(line.slice(3))
    if (line.startsWith(';WIDTH:')) width = Number(line.slice(7))
    if (/^T\d+/.test(line)) tool = parseInt(line.slice(1))
    if (!line.startsWith('G1 ')) continue
    const cmd = Object.fromEntries(
      line
        .split(';')[0]
        .trim()
        .split(/\s+/)
        .slice(1)
        .map((word) => [word[0], Number(word.slice(1))]),
    )
    const dx = (cmd.X ?? x) - x
    const dy = (cmd.Y ?? y) - y
    if (z === height && cmd.E > 0 && (dx || dy)) {
      const steps = Math.ceil(Math.hypot(dx, dy) * scale)
      for (let i = 0; i <= steps; i++) {
        dot(
          (x + (dx * i) / steps - left) * scale,
          (top - y - (dy * i) / steps) * scale,
          (width * scale) / 2,
        )
      }
    }
    x += dx
    y += dy
  }
  // Average each pixel's footprint to avoid aliasing a hairline gap between
  // adjacent beads into a full-width black stripe through a finder pattern.
  return [4, 6, 8].map((step) => {
    const size = Math.floor(side / step)
    const rgba = new Uint8ClampedArray(size * size * 4)
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        let sum = 0
        for (let v = row * step; v < (row + 1) * step; v++)
          for (let u = col * step; u < (col + 1) * step; u++) sum += beads[v * side + u]
        const index = (row * size + col) * 4
        rgba.fill(sum / (step * step), index, index + 3)
        rgba[index + 3] = 255
      }
    }
    return { size, payload: jsQR(rgba, size, size)?.data }
  })
}
