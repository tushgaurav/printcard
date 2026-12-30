import { ellipse, line, rect, rotate, roundedRect, samples, transform, TAU } from './geometry'
import type { Point, Ring, Shape } from '../print/model'
import type { TemplateId } from './templates'

/** Each motif keeps to the right of x = 59.5, leaving the wider side of the card
 * for contact details at a printable size. The print engine and preview both
 * trim it at the rounded card outline. */
function pattern(id: TemplateId): Shape[] {
  const shapes: Shape[] = []
  const { cos, sin, PI } = Math
  switch (id) {
    case 'contour': {
      // A distorted relief map. Warp the whole plane, keeping neighbouring contours nested.
      for (let i = 0; i < 15; i++) {
        const r = 2.1 + i * 1.98
        const curve = samples(176, (t) => {
          const u = r * cos(t * TAU),
            v = r * sin(t * TAU)
          const y = v * 1.34 + 22 + 3.1 * sin(u * 0.18 + 0.6) + u * 0.13
          const x =
            u * 0.84 +
            88.7 +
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
      for (let i = 0; i < 4; i++) {
        const x = 60.6 + i * 6.9
        // Keep the cut between the parallel folded strips open.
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
      const cx = 80.5,
        cy = 27.5
      const outer = samples(400, (t) => {
        const a = t * TAU
        const r = 15.1 + 5.5 * Math.cos(9 * a + 0.5)
        return [cx + cos(a) * r, cy + sin(a) * r]
      })
      shapes.push([outer, ellipse(cx, cy, 3.8)])
      break
    }
    case 'orbit':
      for (let i = 0; i < 7; i++) {
        const r = 3.6 + i * 3.66
        shapes.push([ellipse(86, 34, r), ellipse(86, 34, r - 2)])
      }
      break
    case 'relay': {
      const cx = 78.5
      for (let i = 0; i < 10; i++) {
        const r = 17.7 - i * 1.52
        shapes.push([
          rotate(rect(cx - r, 27.5 - r, r * 2, r * 2), i * 0.069, cx, 27.5),
          rotate(
            rect(cx - r + 0.65, 27.5 - r + 0.65, r * 2 - 1.3, r * 2 - 1.3),
            i * 0.069,
            cx,
            27.5,
          ),
        ])
      }
      break
    }
    case 'swiss':
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 8; j++)
          shapes.push([ellipse(62.4 + i * 5, 9.4 + j * 5, 2.3 - (i + j) * 0.12)])
      break
    case 'grove':
      for (let i = 0; i < 8; i++) {
        const y = 5.7 + i * 6.55
        const x = 76 + sin(i * 0.65) * 2
        for (const d of [-1, 1]) {
          const cy = y + (d > 0 ? 1.4 : 0),
            span = (d > 0 ? 11 : 14) * (0.78 + 0.2 * sin(i * 0.48 + 0.26))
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
        shapes.push([ellipse(77, 27.5, 10.4, 21, a), ellipse(77, 27.5, 9.8, 20.4, a)])
      }
      break
    case 'plain':
      break
    case 'metric':
      for (let i = 0; i < 14; i++)
        shapes.push([
          rect(60.8 + 1.35 * i, 6.25, 0.5 + ((i * 7) % 5) * 0.13, i % 3 === 0 ? 43 : 38),
        ])
      break
    case 'circuit':
      for (let i = 0; i < 6; i++) {
        const x = 62.6 + i * 3.7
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
              60 + t * 40,
              25.7 + 4 * i + 4 * sin(TAU * t + i * 0.18) + 0.7 * cos(TAU * t * 2),
            ]),
            1.22,
          ),
        )
      }
      break
    case 'eclipse':
      shapes.push([ellipse(75.5, 27.5, 9.2), ellipse(78.1, 25.2, 5.5)])
      for (const r of [11.4, 13.7, 16])
        shapes.push([ellipse(75.5, 27.5, r), ellipse(75.5, 27.5, r - 0.55)])
      break
    case 'atelier':
      shapes.push([rect(3, 3, 79, 49), rect(3.6, 3.6, 77.8, 47.8)])
      break
    case 'draft':
      for (const x of [3.6, 81.4])
        for (const y of [3.6, 51.4])
          shapes.push([rect(x - 2, y - 0.23, 4, 0.46)], [rect(x - 0.23, y - 2, 0.46, 4)])
      for (let i = 0; i < 10; i++)
        shapes.push([
          rect(62.7 + i * 1.68, 48.75 - (i % 4 === 0 ? 3.1 : 1.8), 0.58, i % 4 === 0 ? 3.1 : 1.8),
        ])
      break
    case 'facet':
      for (let i = 0; i < 2; i++) {
        const x = 63 + i * 12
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
      const cx = 78.5,
        cy = 28,
        r = 18
      shapes.push([
        samples(81, (_, i) => [cx + r * cos((PI * i) / 80), cy - r * sin((PI * i) / 80)]),
      ])
      for (let i = 0; i < 7; i++) {
        const w = 2 * Math.sqrt(r * r - (2.45 * i) ** 2)
        shapes.push([rect(cx - w / 2, cy + 1.4 + i * 2.5, w, 1.85 - i * 0.165)])
      }
      break
    }
    case 'index':
      shapes.push([rect(60.5, 5.5, 0.55, 44)])
      break
    case 'crosscut':
      for (let i = 0; i < 7; i++) {
        const y = 8.2 * i
        shapes.push([
          [
            [61, y + 11],
            [61, y + 5.6],
            [86, y - 4.4],
            [86, y + 1],
          ],
        ])
      }
      break
    case 'summit': {
      // Two separate ridges with a sliver of sky between their silhouettes.
      const range: Shape[] = [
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
      ]
      shapes.push(...transform(range, 23.1, 14.56, 0.74))
      break
    }
    case 'monogram':
      for (const y of [5.5, 49]) shapes.push([rect(60.6, y, 18.1, 0.55)])
      break
    case 'kiln': {
      // Eight relief tiles, each cut from a quarter of a broad arch.
      const turns = [1, 2, 0, 3, 3, 0, 2, 1]
      const k = 0.69
      for (const [i, turn] of turns.entries()) {
        const cx = 64.6 + (i % 2) * 14.7 * k,
          cy = 12.29 + Math.floor(i / 2) * 14.7 * k
        const corner = (radius: number, t: number) => {
          const a = (t * PI) / 2
          return [cx + (radius * cos(a) - 6.8) * k, cy + (radius * sin(a) - 6.8) * k] as [
            number,
            number,
          ]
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
      const levels = [5, 11, 21, 12, 7, 19, 33, 46, 36, 22, 9, 15, 6]
      levels.forEach((h, i) =>
        shapes.push([roundedRect(60.6 + i * 1.63, 27.5 - h / 2, 1.02, h, 0.51)]),
      )
      break
    }
    case 'ginkgo': {
      const blade = (a: number, distance: number) => {
        const r = distance * (15.6 - 3.4 * Math.exp(-80 * a * a) - 1.9 * a * a)
        return [72.4 + sin(a * 1.1) * r * 0.94, 31.5 - cos(a * 1.1) * r] as [number, number]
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
          samples(44, (t) => [72.4 - 2.6 * t * t, 30 + 13 * t]),
          1.32,
        ),
        [ellipse(72.4, 30.9, 1)],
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
        shapes.push(
          shape.map((ring) => rotate(ring, 0.38).map(([x, y]) => [x * 0.96 + 78, y * 0.96 + 27.4])),
        )
      for (const [x, y] of [
        [64.6, 9],
        [64.6, 46],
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
    case 'koi': {
      // Draw one fish along a swaying spine from its nose at t = 0. The other
      // is the same outline after half a turn around the pond.
      const spine = (t: number): Point => [66.4 + 2.5 * sin(t * 4.6 - 0.9), 5.2 + 26 * t]
      const beside = (t: number, offset: number): Point => {
        const [x, y] = spine(t),
          [ax, ay] = spine(t - 0.001),
          [bx, by] = spine(t + 0.001)
        const k = offset / Math.hypot(bx - ax, by - ay)
        return [x - (by - ay) * k, y + (bx - ax) * k]
      }
      const girth = (t: number) => 6.7 * t ** 0.5 * (1 - t) ** 0.85 + 0.9 * t
      const spot = (t: number, offset: number, rx: number, ry: number, turn = 0) => {
        const [x, y] = beside(t, offset)
        return ellipse(x, y, rx, ry, turn)
      }
      const fish: Shape[] = [
        [
          [
            ...samples(60, (t) => beside(t, girth(t))),
            ...samples(60, (t) => beside(1 - t, -girth(1 - t))),
          ],
          spot(0.12, 1.15, 0.5, 0.5),
          spot(0.12, -1.15, 0.5, 0.5),
          spot(0.35, 0.45, 1.4, 2, 0.4),
          spot(0.53, -0.8, 1.15, 1.9, -0.2),
          spot(0.74, 0.25, 0.8, 1.35, -0.3),
        ],
      ]
      for (const d of [-1, 1]) {
        // A fin behind the gills, then half of the tail.
        const petal = (from: number, length: number, spread: number, width: number, base: number) =>
          samples(56, (t) => {
            const q = Math.min(t, 1 - t) * 2
            const swell = (t < 0.5 ? 1 : -1) * width * sin(PI * q ** 0.8)
            return beside(from + length * q - swell * 0.03, d * (base + spread * q ** 1.3 + swell))
          })
        fish.push([petal(0.25, 0.17, 2.7, 0.95, 2.5)], [petal(0.93, 0.33, 2.9, 1.15, 0.2)])
      }
      shapes.push(...fish)
      for (const shape of fish) shapes.push(shape.map((ring) => rotate(ring, PI, 72.6, 27.5)))
      break
    }
    case 'focus': {
      // Viewfinder corners, a record light and an exposure scale. They stay above
      // and below the middle so the lens can grow between them.
      for (const [x, dx] of [
        [60.4, 1],
        [79, -1],
      ])
        for (const [y, dy] of [
          [5.4, 1],
          [49.6, -1],
        ])
          shapes.push([
            [
              [x, y],
              [x + 5.6 * dx, y],
              [x + 5.6 * dx, y + 0.95 * dy],
              [x + 0.95 * dx, y + 0.95 * dy],
              [x + 0.95 * dx, y + 5.6 * dy],
              [x, y + 5.6 * dy],
            ],
          ])
      shapes.push([ellipse(75.6, 8.8, 1.15)])
      for (let i = -2; i <= 2; i++) {
        const h = i ? 1.5 : 2.7
        shapes.push([rect(69.7 + i * 1.75 - 0.3, 47.2 - h, 0.6, h)])
      }
      break
    }
    case 'tumble': {
      // Isometric blocks piled against the right edge. Outline the top, shade the
      // left with slats and fill the right, so each reads as a solid.
      const a = 4.86,
        w = (a * Math.sqrt(3)) / 2
      for (let row = 0; row < 9; row++)
        for (let x = 64.2 + row * w; x < 85 + w; x += 2 * w) {
          const y = 52.8 - row * a * 1.5
          // Shrink each face towards its centre to leave a seam.
          const face = (dx: number, dy: number, points: Ring, k: number): Ring =>
            points.map(([px, py]) => [x + dx + (px - dx) * k, y + dy + (py - dy) * k])
          const top: Ring = [
            [0, -a],
            [w, -a / 2],
            [0, 0],
            [-w, -a / 2],
          ]
          const right: Ring = [
            [0, 0],
            [w, -a / 2],
            [w, a / 2],
            [0, a],
          ]
          shapes.push(
            [face(0, -a / 2, top, 0.88), face(0, -a / 2, top, 0.5)],
            [face(w / 2, a / 4, right, 0.88)],
          )
          for (let i = 0; i < 3; i++) {
            const edge = -a / 2 + 0.36 + i * 1.6
            shapes.push([
              [
                [x - w + 0.25, y + edge + 0.14],
                [x - 0.25, y + edge + a / 2 - 0.14],
                [x - 0.25, y + edge + a / 2 + 0.76],
                [x - w + 0.25, y + edge + 1.04],
              ],
            ])
          }
        }
      break
    }
    case 'sonata': {
      // One octave from the front edge of the keys. The sharps are the tallest
      // feature on a real keyboard too.
      const key = 55 / 7
      shapes.push([rect(61, -1, 0.7, 57)])
      for (let i = 1; i < 7; i++) shapes.push([rect(61.4, i * key - 0.3, 25, 0.6)])
      for (const i of [1, 2, 4, 5, 6]) shapes.push([roundedRect(70.2, i * key - 2.3, 17, 4.6, 0.7)])
      break
    }
    case 'loom': {
      // Bands of three threads pass over and under each other on the bias.
      const pitch = 5.9,
        thread = 1.12,
        step = 1.62,
        length = 6.2
      for (let i = -6; i <= 6; i++)
        for (let j = -6; j <= 6; j++) {
          const upright = (i + j) % 2 === 0
          for (let k = -1; k <= 1; k++) {
            const [[x, y]] = rotate(
              [[i * pitch + (upright ? k * step : 0), j * pitch + (upright ? 0 : k * step)]],
              PI / 4,
            )
            const cx = x + 76.6,
              cy = y + 27.5
            // Skip strands that the card edge would trim to a sliver.
            if (cx < 62.5 || cx > 84.4 || cy < 0.6 || cy > 54.4) continue
            const strand = roundedRect(cx - length / 2, cy - thread / 2, length, thread, 0.5)
            shapes.push([rotate(strand, upright ? -PI / 4 : PI / 4, cx, cy)])
          }
        }
      break
    }
    case 'postal':
      // Perforations around the edge of a stamp.
      for (let i = 1; i < 20; i++)
        for (const y of [0, 55]) shapes.push([ellipse(4.25 * i, y, 1.45)])
      for (let i = 1; i < 13; i++)
        for (const x of [0, 85]) shapes.push([ellipse(x, (55 / 13) * i, 1.45)])
      break
    case 'warp': {
      // Swell a checkerboard over a sphere. Sample each edge to keep the
      // neighbouring squares aligned along their curves.
      const size = 55 / 13,
        reach = 12.4
      const bulge = (x: number, y: number): Point => {
        const dx = x - 72.4,
          dy = y - 27.5
        const r = Math.hypot(dx, dy)
        if (r >= reach || r < 0.001) return [x, y]
        const k = 1 + (0.62 * reach * sin((PI * r) / reach)) / (PI * r)
        return [72.4 + dx * k, 27.5 + dy * k]
      }
      for (let i = 0; i < 6; i++)
        for (let j = 0; j < 13; j++) {
          if ((i + j) % 2) continue
          const x = 59.8 + i * size,
            y = j * size
          const corners = rect(x, y, size, size)
          shapes.push([
            corners.flatMap(([ax, ay], n) => {
              const [bx, by] = corners[(n + 1) % 4]
              return samples(10, (t) => bulge(ax + (bx - ax) * t, ay + (by - ay) * t))
            }),
          ])
        }
      break
    }
    case 'terrazzo': {
      // Scatter stone chips, large ones first, then fill the gaps with smaller
      // ones. A fixed seed keeps every card and export identical.
      let seed = 20
      const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
      const chips: [number, number, number][] = []
      for (const [size, growth] of [
        [2.6, 1.7],
        [1.5, 0.7],
        [0.95, 0.3],
      ])
        for (let i = 0; i < 1600; i++) {
          const x = 60 + random() * 27,
            y = random() * 57 - 1
          const r = (size + growth * Math.min(1, (x - 60) / 22)) * (0.92 + random() * 0.16)
          const clear = chips.every(([a, b, c]) => Math.hypot(a - x, b - y) > (c + r) * 0.94 + 0.6)
          if (x - r > 60 && clear) chips.push([x, y, r])
        }
      for (const [i, [x, y, r]] of chips.entries()) {
        const sides = 5 + (i % 3)
        shapes.push([
          samples(sides, (t, k) => {
            const a = TAU * t + i * 1.7 + 0.32 * sin(k * 5 + i)
            const reach = r * (0.86 + 0.14 * cos(k * 3 + i * 2.3))
            return [x + reach * cos(a), y + reach * sin(a)]
          }),
        ])
      }
      break
    }
    case 'deco': {
      // A sunburst with stepped rays, rising from the right edge.
      const cx = 86,
        cy = 27.5
      const at = (r: number, a: number): Point => [cx - r * cos(a), cy + r * sin(a)]
      shapes.push([ellipse(cx, cy, 4.4)], [ellipse(cx, cy, 7), ellipse(cx, cy, 5.6)])
      for (let i = -7; i <= 7; i++) {
        const a = (i * PI) / 16
        const long = i % 2 === 0
        const outer = long ? 26 : 19.5
        shapes.push([
          [
            at(8.4, a - 0.055),
            at(outer - 1.4, a - 0.055),
            at(outer, a),
            at(outer - 1.4, a + 0.055),
            at(8.4, a + 0.055),
          ],
        ])
        if (!long) {
          const [x, y] = at(23, a)
          shapes.push([rotate(rect(x - 0.85, y - 0.85, 1.7, 1.7), PI / 4 - a, x, y)])
        }
      }
      break
    }
    case 'confetti': {
      // Cut paper and streamers, clear of the logo in the corner above.
      const streamer = (x: number, y: number, length: number, turn: number) =>
        line(
          rotate(
            samples(72, (t) => [x + t * length, y + 1.45 * sin(t * TAU * 2.5)]),
            turn,
            x,
            y,
          ),
          1.6,
        )
      const triangle = (x: number, y: number, r: number, turn: number) =>
        samples(3, (t): Point => [x + r * cos(t * TAU + turn), y + r * sin(t * TAU + turn)])
      const strip = (x: number, y: number, turn: number) =>
        rotate(rect(x - 2.3, y - 0.75, 4.6, 1.5), turn, x, y)
      shapes.push(
        streamer(68.6, 27.6, 13.5, 0.16),
        streamer(62, 50.4, 14, -0.42),
        [triangle(64.9, 29.4, 3.3, 0.4)],
        [triangle(80, 49.8, 4.1, 2.3), triangle(80, 49.8, 1.7, 2.3)],
        [ellipse(71.2, 37.4, 3.3), ellipse(71.2, 37.4, 1.7)],
        [
          [
            ...samples(
              33,
              (_, i) => rotate([[4 * cos((PI * i) / 32), 4 * sin((PI * i) / 32)]], 2.5)[0],
            ),
          ].map(([x, y]): Point => [x + 80.4, y + 38]),
        ],
        [strip(64, 37.2, 0.9)],
        [strip(78, 44.6, -0.35)],
        [strip(72.8, 51.6, 0.5)],
        [ellipse(62.2, 43.4, 1.05)],
        [ellipse(76.6, 33.4, 1.05)],
        [ellipse(83, 44.6, 1.05)],
        [ellipse(68.4, 43.2, 1.05)],
      )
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
