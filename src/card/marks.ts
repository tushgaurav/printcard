import type { Point, Ring, Shape } from '../print/model'
import type { ContactId, FontId, MarkId } from './templates'
import {
  bounds,
  ellipse,
  line,
  rect,
  rotate,
  roundedRect,
  samples,
  TAU,
  transform,
} from './geometry'
import { lettering } from './type'

const graphemes =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null
const firstLetter = (value: string) =>
  graphemes?.segment(value).containing(0)?.segment ?? Array.from(value)[0] ?? ''

function fit(shapes: Shape[], x: number, y: number, size: number) {
  const b = bounds(shapes)
  const scale = size / Math.max(b.w, b.h)
  return transform(shapes, x - (b.x + b.w / 2) * scale, y - (b.y + b.h / 2) * scale, scale)
}

export function mark(
  id: MarkId | 'custom',
  x: number,
  y: number,
  size: number,
  name: string,
  font: FontId,
  upload?: Shape,
): Shape[] {
  let shapes: Shape[] = []
  switch (id) {
    case 'custom':
      if (upload) return transform([upload], x - size / 2, y - size / 2, size)
      return []
    case 'initials': {
      const words = name.trim().split(/\s+/)
      const initials = (
        firstLetter(words[0]) + (words.length > 1 ? firstLetter(words.at(-1)!) : '')
      ).toUpperCase()
      const letters = lettering(initials, 0, 0, {
        face: font,
        size: 12,
        width: 24,
        tracking: -0.025,
      })
      return letters.shapes.length ? fit(letters.shapes, x, y, size) : []
    }
    case 'asterisk':
      // Each opposing pair of arms is one continuous stripe through the centre.
      for (let i = 0; i < 6; i++) shapes.push([rotate(rect(-0.56, -5, 1.12, 10), (i * TAU) / 12)])
      break
    case 'peaks':
      shapes = [
        [
          [
            [0, 9],
            [4.5, 1],
            [6, 3.7],
            [3, 9],
          ],
        ],
        [
          [
            [4.1, 9],
            [7.3, 3.2],
            [10.5, 9],
          ],
        ],
      ]
      break
    case 'star':
      shapes = [
        [
          samples(80, (t) => {
            const q = (t * 4) % 1
            return rotate([[(1 - q) ** 2, q * q]], (Math.floor(t * 4) * Math.PI) / 2)[0]
          }),
        ],
      ]
      break
    case 'rays':
      for (let i = 0; i < 11; i++)
        shapes.push([rotate(rect(-0.38, -5, 0.76, 3), Math.PI * (i / 10 - 0.5))])
      shapes.push([rect(-5, 1, 10, 0.8)])
      break
    case 'grid':
      for (let i = 0; i < 4; i++)
        shapes.push([
          rotate(roundedRect(0.5, 0.5, 4.5, 4.5, i % 2 === 0 ? 2.25 : 0.35), (Math.PI * i) / 2),
        ])
      break
    case 'iris':
      for (let i = 0; i < 7; i++) shapes.push([rotate(ellipse(0, 2.2, 1.62, 2.77), (i * TAU) / 7)])
      break
    case 'orbit':
      shapes = [
        [ellipse(0, 0, 5), ellipse(0, 0, 3.9)],
        [ellipse(0, 0, 3), ellipse(0, 0, 1.9)],
        [ellipse(0, 0, 1)],
      ]
      break
    case 'arch':
      for (const r of [5, 3, 1]) {
        const arc: Ring = [
          [-r, 5],
          ...samples(31, (_, i) => [
            -r * Math.cos((i * Math.PI) / 30),
            -r * Math.sin((i * Math.PI) / 30),
          ]),
          [r, 5],
        ]
        shapes.push(line(arc, 1))
      }
      break
    case 'plus':
      shapes = [[rect(-5, -1.55, 10, 3.1)], [rect(-1.55, -5, 3.1, 10)]]
      break
    case 'ribbon':
      for (let i = -1; i <= 1; i++)
        shapes.push(
          line(
            samples(32, (t) => [t * 10, Math.cos(t * TAU) * 1.5 + 2.8 * i]),
            1.6,
          ),
        )
      break
    case 'stem':
      for (let i = 0; i < 2; i++) {
        const leaf = samples(40, (t) => [
          t * 3 + Math.sin(Math.PI * t) * 1.25,
          -t * 4 + Math.sin(Math.PI * t) * 0.7,
        ])
        const other = samples(40, (t) => [
          (1 - t) * 3 - Math.sin(Math.PI * t) * 1.25,
          -(1 - t) * 4 - Math.sin(Math.PI * t) * 0.7,
        ])
        shapes.push([
          [...leaf, ...other].map(([a, b]) => [(a + 0.25) * (i ? 1 : -1), b - (i ? 2 : 0)]),
        ])
      }
      break
    case 'bolt':
      shapes = [
        [
          [
            [5, 0],
            [9, 0],
            [5.7, 4.1],
            [9.5, 4.1],
            [1, 12],
            [3.7, 6.4],
            [0, 6.4],
          ],
        ],
      ]
      break
    case 'diamond':
      shapes = [
        [rotate(rect(-4, -4, 8, 8), TAU / 8), rotate(rect(-2, -2, 4, 4), TAU / 8)],
        [ellipse(0, 0, 1.25)],
      ]
      break
    case 'bars':
      for (let i = 0; i < 3; i++)
        shapes.push([
          [
            [i * 3, 8],
            [i * 3 + 2.2, 8],
            [i * 3 + 5.7, 0],
            [i * 3 + 3.5, 0],
          ],
        ])
      break
  }
  return fit(shapes, x, y, size)
}

/** Keep the rings of the globe and the envelope at least one bead wide
 * wherever the space between them allows. Coordinates use a 10-unit grid. */
export function contactMark(
  kind: ContactId,
  x: number,
  y: number,
  size: number,
  lineWidth = 0,
): Shape[] {
  let shapes: Shape[]
  const gain = Math.min(1.48, (lineWidth * 11) / size)
  const rim = Math.max(1.22, gain)
  switch (kind) {
    case 'email':
      shapes = [
        [roundedRect(0, 1, 10, 8, 1.4), roundedRect(rim, 1 + rim, 10 - 2 * rim, 8 - 2 * rim, 0.35)],
        [
          [
            [0.4, 2.7 + (rim - 1.22)],
            [1.16, 1.75],
            [5, 4.78],
            [8.84, 1.75],
            [9.6, 2.7 + (rim - 1.22)],
            [5, 6.4 + (rim - 1.22)],
          ],
        ],
      ]
      break
    case 'phone': {
      const path: Point[] = [
        [0.95, 0],
        [2.85, 0],
        [3.85, 2.85],
        [2.71, 3.9],
        [3.11, 4.78],
        [4.2, 6.03],
        [5.46, 6.95],
        [6.2, 7.2],
        [7.2, 6.07],
        [10, 7.1],
        [10, 9.17],
        [9.42, 9.95],
        [8.16, 10],
        [6.32, 9.58],
        [4.28, 8.53],
        [2.24, 6.74],
        [0.76, 4.46],
        [0.06, 2.41],
        [0, 1.05],
        [0.31, 0.38],
      ]
      shapes = [[path]]
      break
    }
    case 'website': {
      const wall = Math.max(1.08, gain)
      shapes = [
        [ellipse(5, 5, 5), ellipse(5, 5, 5 - wall)],
        [ellipse(5, 5, 2.45, 4.86), ellipse(5, 5, 2.45 - wall, 5 - wall)],
        [rect(0.5, 5 - wall / 2, 9, wall)],
      ]
      break
    }
    case 'address':
      shapes = [
        [
          [
            [5, 10],
            ...samples(31, (_, i) => [
              5 - 4 * Math.cos((i * Math.PI) / 30),
              4 - 4 * Math.sin((i * Math.PI) / 30),
            ]),
          ],
          ellipse(5, 4, 1.62),
        ],
      ]
      break
    case 'social': {
      const wall = Math.max(1.15, gain)
      shapes = [
        [
          roundedRect(0, 0, 10, 10, 3),
          roundedRect(wall, wall, 10 - 2 * wall, 10 - 2 * wall, 3 - wall),
        ],
        [ellipse(5, 5, 2.5), ellipse(5, 5, 2.5 - wall)],
        [rect(6.8, 1.7, 1.5, 1.5)],
      ]
      break
    }
    case 'custom':
      shapes = [[rotate(rect(2, 2, 6, 6), TAU / 8, 5, 5)]]
  }
  return transform(shapes, x, y - size / 2, size / 10)
}
