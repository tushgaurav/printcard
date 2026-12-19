import { ellipse, line, rect, rotate, samples, TAU } from './geometry'
import type { Shape } from '../print/model'
import type { TemplateId } from './templates'

/** The print engine and preview both trim these motifs at the rounded card outline. */
function pattern(id: TemplateId): Shape[] {
  const shapes: Shape[] = []
  const { cos, sin, PI } = Math
  switch (id) {
    case 'contour': {
      // A distorted relief map. Warp the whole plane, keeping neighbouring contours nested.
      for (let i = 0; i < 17; i++) {
        const r = 2.1 + i * 1.98
        const curve = samples(176, (t) => {
          const u = r * cos(t * TAU),
            v = r * sin(t * TAU)
          const y = v * 1.34 + 22 + 3.1 * sin(u * 0.18 + 0.6) + u * 0.13
          const x =
            u * 0.84 +
            80.75 +
            4.55 * sin(y * 0.154 - 0.69) -
            (y - 26) * 0.07 +
            0.98 * cos(0.264 * y + 0.3) -
            0.85 * cos(u * 0.109)
          return [x, y]
        })
        shapes.push(line(curve, 0.69, true))
      }
      break
    }
    case 'editorial':
      shapes.push([rect(38.75, 33.5, 7.5, 0.48)])
      break
    case 'signal': {
      for (let i = 0; i < 5; i++) {
        const x = 53 + i * 6.9
        // Keep the cut between the five parallel folded strips open.
        shapes.push([
          [
            [x, 46],
            [x, 28],
            [x + 4.65, 23.35],
            [x + 4.65, 41.35],
          ],
        ])
        shapes.push([
          [
            [x, 24],
            [x, 13],
            [x + 4.65, 8.35],
            [x + 4.65, 19.35],
          ],
        ])
      }
      break
    }
    case 'bloom': {
      const cx = 74,
        cy = 31
      const outer = samples(400, (t) => {
        const a = t * TAU
        const r = 17.7 + 6.45 * Math.cos(9 * a + 0.5)
        return [cx + cos(a) * r, cy + sin(a) * r]
      })
      shapes.push([outer, ellipse(cx, cy, 4.4)])
      break
    }
    case 'orbit':
      for (let i = 0; i < 10; i++) {
        const r = 3.6 + i * 3.66
        shapes.push([ellipse(86, 39, r), ellipse(86, 39, r - 2)])
      }
      break
    case 'relay':
      for (let i = 0; i < 10; i++) {
        const r = 17.7 - i * 1.52
        shapes.push([
          rotate(rect(67 - r, 27.5 - r, r * 2, r * 2), i * 0.069, 67, 27.5),
          rotate(
            rect(67 - r + 0.65, 27.5 - r + 0.65, r * 2 - 1.3, r * 2 - 1.3),
            i * 0.069,
            67,
            27.5,
          ),
        ])
      }
      break
    case 'swiss':
      for (let i = 0; i < 6; i++)
        for (let j = 0; j < 8; j++)
          shapes.push([ellipse(53 + i * 5, 9.4 + j * 5, 2.3 - (i + j) * 0.105)])
      break
    case 'grove':
      for (let i = 0; i < 8; i++) {
        const y = 5.7 + i * 6.55
        const x = 71 + sin(i * 0.65) * 3
        for (const d of [-1, 1]) {
          const cy = y + (d > 0 ? 1.4 : 0),
            span = (d > 0 ? 11 : 17) * (0.78 + 0.2 * sin(i * 0.48 + 0.26))
          shapes.push([
            samples(72, (t) => {
              const q = Math.min(t, 1 - t) * 2
              return [
                x + d * (1 + q * span),
                cy - (6 + 2 * sin(i * 0.84)) * q + (t < 0.5 ? 1 : -1) * sin(q * PI) * 2.35,
              ]
            }),
          ])
        }
      }
      break
    case 'wave':
      for (let i = 0; i < 15; i++) {
        const a = i * 0.102 - 0.9
        shapes.push([ellipse(68, 27.5, 12, 24, a), ellipse(68, 27.5, 11.4, 23.4, a)])
      }
      break
    case 'plain':
      break
    case 'metric':
      for (let i = 0; i < 21; i++)
        shapes.push([
          rect(51.5 + 1.35 * i, 6.25, 0.5 + ((i * 7) % 5) * 0.13, i % 3 === 0 ? 43 : 38),
        ])
      break
    case 'circuit':
      for (let i = 0; i < 8; i++) {
        const x = 51 + i * 3.7
        const y = 22.4 + i * 1.76
        const route: [[number, number], [number, number], [number, number]] = [
          [x, -1],
          [x, y - 10],
          [x + 10, y],
        ]
        shapes.push(
          line(route, 0.62),
          [ellipse(x + 10, y, 1.55), ellipse(x + 10, y, 0.8)],
          line(
            [
              [x - 3, 56],
              [x - 3, y + 13],
              [x + 5, y + 5],
            ],
            0.62,
          ),
          [ellipse(x + 5, y + 5, 1.3)],
        )
      }
      break
    case 'coast':
      for (let i = 0; i < 7; i++) {
        shapes.push(
          line(
            samples(128, (t) => [
              49 + t * 48,
              25.7 + 4 * i + 4 * sin(TAU * t + i * 0.18) + 0.7 * cos(TAU * t * 2),
            ]),
            1.22,
          ),
        )
      }
      break
    case 'eclipse':
      shapes.push([ellipse(67, 27.5, 13.75), ellipse(70.9, 24, 8.2)])
      for (const r of [17, 20, 23]) shapes.push([ellipse(67, 27.5, r), ellipse(67, 27.5, r - 0.5)])
      break
    case 'atelier':
      shapes.push([rect(3, 3, 79, 49), rect(3.6, 3.6, 77.8, 47.8)])
      break
    case 'draft':
      for (const x of [3.6, 81.4])
        for (const y of [3.6, 51.4])
          shapes.push([rect(x - 2, y - 0.23, 4, 0.46)], [rect(x - 0.23, y - 2, 0.46, 4)])
      for (let i = 0; i < 14; i++)
        shapes.push([
          rect(56 + i * 1.68, 48.75 - (i % 4 === 0 ? 3.1 : 1.8), 0.58, i % 4 === 0 ? 3.1 : 1.8),
        ])
      break
    case 'facet':
      for (let i = 0; i < 3; i++) {
        const x = 51 + i * 12
        shapes.push(
          [
            [
              [x, 29],
              [x, 10],
              [x + 10, 19.5],
            ],
          ],
          [
            [
              [x, 31.5],
              [x + 10, 22],
              [x + 10, 41],
            ],
            [
              [x + 3.4, 31.5],
              [x + 8, 27.1],
              [x + 8, 36],
            ],
          ],
        )
      }
      break
    case 'dusk': {
      const cx = 67,
        cy = 28,
        r = 16
      shapes.push([
        samples(81, (_, i) => [cx + r * cos((PI * i) / 80), cy - r * sin((PI * i) / 80)]),
      ])
      for (let i = 0; i < 7; i++) {
        const w = 2 * Math.sqrt(r * r - (2.2 * i) ** 2)
        shapes.push([rect(cx - w / 2, cy + 1.4 + i * 2.25, w, 1.68 - i * 0.155)])
      }
      break
    }
    case 'index':
      shapes.push([rect(51, 5.5, 0.5, 44)])
      break
    case 'crosscut':
      for (let i = 0; i < 7; i++) {
        const y = 8.2 * i
        shapes.push([
          [
            [51, y + 15],
            [51, y + 9.6],
            [86, y - 4.4],
            [86, y + 1],
          ],
        ])
      }
      break
  }
  return shapes
}

const motifs = new Map<TemplateId, Shape[]>()
export function getPattern(id: TemplateId) {
  if (!motifs.has(id)) motifs.set(id, pattern(id))
  return motifs.get(id)!
}
