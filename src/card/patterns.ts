import { ellipse, line, rect, rotate, roundedRect, samples, TAU } from './geometry'
import type { Ring, Shape } from '../print/model'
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
    case 'summit': {
      // Two separate ridges with a sliver of sky between their silhouettes.
      shapes.push(
        [ellipse(57.2, 32.7, 4.1)],
        [
          [
            [44, 56],
            [64.5, 34.2],
            [70.6, 40.7],
            [55.2, 56],
          ],
          [
            [57.8, 43.5],
            [64.5, 36.45],
            [68.25, 40.45],
            [65.3, 39.4],
            [63.15, 41.9],
            [62, 40.8],
          ],
        ],
        [
          [
            [57.5, 56],
            [82.25, 30.2],
            [89, 37.6],
            [89, 56],
          ],
          [
            [70, 45.6],
            [82.25, 32.8],
            [87.5, 38.6],
            [87.5, 41.9],
            [84, 38.6],
            [82, 41],
            [80.5, 38.8],
            [76.3, 43.1],
            [76.4, 41.6],
          ],
        ],
      )
      break
    }
    case 'monogram':
      for (const y of [5.5, 49]) shapes.push([rect(50.8, y, 27.4, 0.5)])
      break
    case 'kiln': {
      // Six relief tiles, each cut from a quarter of a broad arch.
      const turns = [1, 2, 0, 3, 3, 0]
      for (const [i, turn] of turns.entries()) {
        const cx = 57.7 + (i % 2) * 14.7,
          cy = 12.8 + Math.floor(i / 2) * 14.7
        const corner = (radius: number, t: number) => {
          const a = (t * PI) / 2
          return [cx - 6.8 + radius * cos(a), cy - 6.8 + radius * sin(a)] as [number, number]
        }
        const arc: Ring = [
          ...samples(46, (_, j) => corner(13.6, j / 45)),
          ...samples(25, (_, j) => corner(6.35, 1 - j / 24)),
        ]
        shapes.push([rotate(arc, (turn * PI) / 2, cx, cy)])
      }
      break
    }
    case 'cameo': {
      // Stepped corners on a fine engraved stationery border.
      const frame = (d: number): Ring => {
        const x = 3 + d,
          y = 2.9 + d,
          s = 4.6 - d
        return [
          [x + s, y],
          [85 - x - s, y],
          [85 - x, y + s],
          [85 - x, 55 - y - s],
          [85 - x - s, 55 - y],
          [x + s, 55 - y],
          [x, 55 - y - s],
          [x, y + s],
        ]
      }
      shapes.push([frame(0), frame(0.55)])
      for (const x of [3.65, 81.35])
        for (const y of [3.55, 51.45])
          shapes.push([rotate(rect(x - 0.79, y - 0.79, 1.58, 1.58), PI / 4, x, y)])
      break
    }
    case 'pulse': {
      const levels = [4, 8, 4, 12, 23, 14, 7, 11, 19, 32, 46, 37, 25, 10, 6, 14, 24, 15, 7, 4]
      levels.forEach((h, i) =>
        shapes.push([roundedRect(50.7 + i * 1.63, 27.5 - h / 2, 1.02, h, 0.51)]),
      )
      break
    }
    case 'ginkgo': {
      const blade = (a: number, distance: number) => {
        const r = distance * (22.5 - 5 * Math.exp(-80 * a * a) - 2.8 * a * a)
        return [66 + sin(a * 1.1) * r * 0.94, 36 - cos(a * 1.1) * r] as [number, number]
      }
      for (let i = 0; i < 14; i++) {
        const start = -1 + i / 7,
          end = start + 1 / 7
        const petal: Ring = [
          ...samples(16, (t) => blade(start + 0.023 * t, t)),
          ...samples(14, (t) =>
            blade(start + 0.023 + t * (1 / 7 - 0.046), 1 + 0.044 * sin(t * PI)),
          ),
          ...samples(16, (t) => blade(end - 0.023 * (1 - t), 1 - t)),
        ]
        shapes.push([petal])
      }
      shapes.push(
        line(
          samples(44, (t) => [66 - 3.4 * t * t, 33.9 + 16 * t]),
          1.32,
        ),
        [ellipse(66, 35.2, 1.05)],
      )
      break
    }
    case 'atlas': {
      const globe: Shape[] = [
        [ellipse(0, 0, 16.9), ellipse(0, 0, 16.1)],
        [rect(-0.33, -16.3, 0.66, 32.6)],
      ]
      for (const r of [6.65, 12.6])
        globe.push([ellipse(0, 0, r + 0.34, 16.56), ellipse(0, 0, r - 0.34, 15.9)])
      for (const y of [-12.4, -6.65, 0, 6.65, 12.4]) {
        const half = Math.sqrt(16.4 ** 2 - y * y)
        globe.push([rect(-half, y - 0.33, half * 2, 0.66)])
      }
      for (const shape of globe)
        shapes.push(shape.map((ring) => rotate(ring, 0.38).map(([x, y]) => [x * 0.96 + 66.75, y * 0.96 + 27.4])))
      for (const [x, y] of [
        [54.25, 9.65],
        [79.6, 46.15],
      ]) {
        shapes.push(
          [roundedRect(x - 0.46, y - 3.4, 0.92, 6.8, 0.45)],
          [roundedRect(x - 3.4, y - 0.46, 6.8, 0.92, 0.45)],
        )
      }
      break
    }
    case 'press': {
      for (const y of [0, 52.8]) {
        for (let i = -1; i < 18; i++)
          shapes.push([
            [
              [5 * i, y],
              [5 * i + 3, y],
              [5 * i + 5.2, y + 2.2],
              [5 * i + 2.2, y + 2.2],
            ],
          ])
      }
      for (let i = 0; i < 4; i++) {
        const x = 62.6 + 4.35 * i
        shapes.push([rect(x, 45.2, 3.4, 3.4), ...(i > 0 ? [rect(x + 0.5, 45.7, 2.4, 2.4)] : [])])
      }
      break
    }
  }
  return shapes
}

const motifs = new Map<TemplateId, Shape[]>()
export function getPattern(id: TemplateId) {
  if (!motifs.has(id)) motifs.set(id, pattern(id))
  return motifs.get(id)!
}
