import type { PlacedGroup } from '../card/compose'
import { fitOffset } from '../card/geometry'
import type { Point, PrintModel } from '../print/model'

type Axis = 0 | 1
type Match = { offset: number; at: number; target?: PlacedGroup }
export type Guide = { axis: Axis; at: number; from: number; to: number }

function start(group: PlacedGroup, axis: Axis) {
  return axis === 0 ? group.x : group.y
}

function size(group: PlacedGroup, axis: Axis) {
  return axis === 0 ? group.w : group.h
}

function matchAxis(
  group: PlacedGroup,
  groups: PlacedGroup[],
  axis: Axis,
  center: number,
  delta: number,
  tolerance: number,
): Match | undefined {
  if (!tolerance) return
  const origin = start(group, axis) - group.offset[axis]
  const requested = group.offset[axis] + delta
  // A perfectly vertical drag must not also shift an almost-aligned horizontal position.
  let closest = delta === 0 ? 1e-8 : tolerance
  let match: Match | undefined
  function consider(at: number, fraction: number, target?: PlacedGroup) {
    const offset = at - origin - size(group, axis) * fraction
    const distance = Math.abs(offset - requested)
    if (distance > closest || offset < group.min[axis] || offset > group.max[axis]) return
    closest = distance - 1e-8
    match = { offset: Math.abs(offset) < 1e-8 ? 0 : offset, at, target }
  }
  consider(center, 0.5)
  // Keep the card centre accessible when another edge is only a few
  // pixels away. The outer part of the snap range still favours that edge.
  if (match && closest <= tolerance * 0.75) return match
  for (const other of groups) {
    if (other.id === group.id) continue
    for (const fraction of [0, 1, 0.5]) {
      consider(start(other, axis) + size(other, axis) * fraction, fraction, other)
    }
  }
  return match
}

/** All coordinates are millimetres. Measure from the original pointer-down
 * position, so passing several guides never accumulates rounding or drift. */
export function alignDrag(
  group: PlacedGroup,
  groups: PlacedGroup[],
  card: Pick<PrintModel, 'width' | 'height'>,
  delta: Point,
  tolerance: number,
) {
  const dimensions = [card.width, card.height]
  const axes = [0, 1] as const
  const matches = axes.map((i) =>
    matchAxis(group, groups, i, dimensions[i] / 2, delta[i], tolerance),
  )
  // Pointer coordinates can already be rounded to whole pixels by the
  // browser. A second rounding in mm causes visible jumps at high zoom.
  const requested = (i: Axis) => matches[i]?.offset ?? group.offset[i] + delta[i]
  const offset = fitOffset(group.min, group.max, [requested(0), requested(1)], group.innerRadius)
  const guides: Guide[] = []
  for (const axis of axes) {
    const match = matches[axis]
    // The rounded card edge can push a group off a guide. Only show real matches.
    if (!match || match.offset !== offset[axis]) continue
    const cross = axis === 0 ? 1 : 0
    const { at, target } = match
    const a = start(group, cross) + offset[cross] - group.offset[cross]
    const b = target ? start(target, cross) : 0
    guides.push({
      axis,
      at,
      from: Math.min(a, b),
      to: Math.max(a + size(group, cross), b + (target ? size(target, cross) : dimensions[cross])),
    })
  }
  return { offset, guides }
}
