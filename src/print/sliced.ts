/** Read-only inspection of a single face-up OrcaSlicer STL. Commands are
 * interpreted as geometry only. Nothing is written to the printer or file. */
export const MAX_SLICE_BYTES = 16 * 1024 * 1024
export type ToolLayer = {
  number: number
  z: number
  /** x0, y0, x1, y1, bead width in mm from the top-left of the card. */
  paths: Float32Array
}
export type SliceReport = {
  width: number
  height: number
  baseZ: number
  layers: ToolLayer[]
  pauses: number[]
  generator?: string
}

type RawLayer = {
  z: number
  paths: number[]
  left: number
  right: number
  bottom: number
  top: number
}

const invalid = 'Choose a plain .gcode file with layer comments from OrcaSlicer.'
const separate = 'Slice just one raised card or test strip, face up, without a raft or supports.'
const noBase = 'Could not find a solid rectangular base. ' + separate
const complex = 'This file is too complex to preview. ' + separate

// Check three points on each straight side. Even when a motif touches
// several edges, the first artwork layer loses the continuous outer rim.
function hasRim(layer: RawLayer) {
  const { left, right, top, bottom, paths } = layer
  const w = right - left,
    h = top - bottom
  const hits = new Set<number>()
  for (let i = 0; i < paths.length; i += 5) {
    const x = paths[i],
      y = paths[i + 1],
      x1 = paths[i + 2],
      y1 = paths[i + 3]
    const r = paths[i + 4] / 2 + 0.1
    for (let j = 0; j < 3; j++) {
      const f = 0.35 + j * 0.15
      const u = left + f * w,
        v = bottom + f * h
      if (Math.min(x, x1) - r <= u && Math.max(x, x1) + r >= u) {
        if (Math.max(y, y1) <= bottom + r) hits.add(j)
        if (Math.min(y, y1) >= top - r) hits.add(3 + j)
      }
      if (Math.min(y, y1) - r <= v && Math.max(y, y1) + r >= v) {
        if (Math.max(x, x1) <= left + r) hits.add(6 + j)
        if (Math.min(x, x1) >= right - r) hits.add(9 + j)
      }
    }
    if (hits.size === 12) return true
  }
  return hits.size >= 11
}

export function inspectSlice(text: string): SliceReport {
  if (text.length > MAX_SLICE_BYTES) throw new Error(complex)
  if (text.includes('\0') || !/^;\s*Z(?:_HEIGHT)?\s*:/im.test(text)) throw new Error(invalid)
  if (/^;\s*raft_layers\s*=\s*[1-9]/im.test(text)) throw new Error(separate)
  const layers: RawLayer[] = []
  const pauses: number[] = []
  const objects = new Set<string>()
  let current: RawLayer | undefined
  let x = 0,
    y = 0,
    e = 0
  let width = Number(text.match(/external perimeters extrusion width\s*=\s*([.\d]+)/i)?.[1]) || 0.42
  let relativeE = false,
    relativeXY = false,
    paused = false,
    skip = false
  let segments = 0
  let length = 0

  const add = (x0: number, y0: number, x1: number, y1: number) => {
    if (!current || (x0 === x1 && y0 === y1)) return
    length += Math.hypot(x1 - x0, y1 - y0)
    if (++segments > 300_000 || length > 500_000) throw new Error(complex)
    if (
      ![x0, x1, y0, y1].every((v) => Number.isFinite(v) && Math.abs(v) < 10_000) ||
      !(width > 0 && width <= 4)
    )
      throw new Error(invalid)
    if (paused) {
      if (current.paths.length)
        throw new Error('A pause occurs partway through a layer. Check the pause in your slicer.')
      pauses.push(layers.length)
      paused = false
    }
    current.paths.push(x0, y0, x1, y1, width)
    current.left = Math.min(current.left, Math.min(x0, x1) - width / 2)
    current.right = Math.max(current.right, Math.max(x0, x1) + width / 2)
    current.bottom = Math.min(current.bottom, Math.min(y0, y1) - width / 2)
    current.top = Math.max(current.top, Math.max(y0, y1) + width / 2)
  }

  for (const match of text.matchAll(/[^\r\n]+/g)) {
    const line = match[0].trim()
    if (line.startsWith(';')) {
      const layer = line.match(/^;\s*Z(?:_HEIGHT)?\s*:\s*([.\d]+)/i)
      if (layer) {
        const z = Number(layer[1])
        if (z === current?.z) continue
        if (!Number.isFinite(z) || z <= (current?.z ?? 0) || z > 6 || layers.length >= 180)
          throw new Error(separate)
        current = {
          z,
          paths: [],
          left: Infinity,
          right: -Infinity,
          bottom: Infinity,
          top: -Infinity,
        }
        layers.push(current)
        skip = false
        continue
      }
      const kind = line.match(/^;\s*(?:TYPE|FEATURE)\s*:\s*(.*)/i)?.[1]
      if (kind) {
        if (/raft|support|prime tower|wipe tower/i.test(kind)) throw new Error(separate)
        skip = /brim|skirt|custom|purge/i.test(kind)
      }
      const bead = line.match(/^;\s*(?:LINE_)?WIDTH\s*:\s*([.\d]+)/i)
      if (bead) width = Number(bead[1])
      const object = line.match(/^;\s*printing object\s+(.+)/i)
      if (object) {
        objects.add(object[1])
        if (objects.size > 1) throw new Error(separate)
      }
      continue
    }
    const command = line.split(';', 1)[0].trim().toUpperCase()
    const op = command.split(/\s+/, 1)[0]
    if (op === 'M82' || op === 'M83') relativeE = op === 'M83'
    if (op === 'G90' || op === 'G91') relativeXY = op === 'G91'
    if (op === 'G20') throw new Error('Use millimetres in your slicer.')
    if (/^T[1-9]\d*$/.test(op))
      throw new Error('For a manual change, slice the merged STL with one filament.')
    // The command can occur on either side of the Z comment. Associate
    // it with the next material deposited, never the current travel move.
    if (current && /^(PAUSE|M0|M1|M25|M600|M601)$/.test(op)) paused = true
    if (!/^(G[0123]|G92)$/.test(op)) continue
    const a: Record<string, number> = {}
    for (const arg of command.matchAll(/([XYEIJR])([-+]?(?:\d+\.?\d*|\.\d+))/g))
      a[arg[1]] = Number(arg[2])
    if (op === 'G92') {
      x = a.X ?? x
      y = a.Y ?? y
      e = a.E ?? e
      continue
    }
    const x1 = relativeXY ? x + (a.X ?? 0) : (a.X ?? x)
    const y1 = relativeXY ? y + (a.Y ?? 0) : (a.Y ?? y)
    const extruded = a.E === undefined ? 0 : relativeE ? a.E : a.E - e
    e += extruded
    if (current && !skip && extruded > 0) {
      if (op === 'G2' || op === 'G3') {
        if (a.R !== undefined || (a.I === undefined && a.J === undefined))
          throw new Error('Turn off arc fitting in your slicer and export the G-code again.')
        const cx = x + (a.I ?? 0),
          cy = y + (a.J ?? 0)
        const radius = Math.hypot(x - cx, y - cy)
        const from = Math.atan2(y - cy, x - cx)
        let arc = Math.atan2(y1 - cy, x1 - cx) - from
        if (op === 'G2' && arc >= 0) arc -= Math.PI * 2
        if (op === 'G3' && arc <= 0) arc += Math.PI * 2
        const count = Math.ceil((Math.abs(arc) * radius) / 0.12)
        if (!(count > 0 && count <= 10_000)) throw new Error(complex)
        for (let i = 1; i < count; i++) {
          const angle = from + (arc * i) / count
          const u = cx + radius * Math.cos(angle),
            v = cy + radius * Math.sin(angle)
          add(x, y, u, v)
          x = u
          y = v
        }
      }
      add(x, y, x1, y1)
    }
    x = x1
    y = y1
  }
  if (layers.length < 2 || layers.some((l) => !l.paths.length)) throw new Error(invalid)
  const base = layers[0]
  const isSolid = (l: RawLayer) =>
    Math.abs(l.left - base.left) < 0.8 &&
    Math.abs(l.right - base.right) < 0.8 &&
    Math.abs(l.top - base.top) < 0.8 &&
    Math.abs(l.bottom - base.bottom) < 0.8 &&
    hasRim(l)
  if (!isSolid(base)) throw new Error(noBase)
  const at = layers.findIndex((l) => !isSolid(l))
  if (at < 0)
    throw new Error(
      'No separate raised layer was found. Check the finish, layer height and artwork height.',
    )
  const last = layers[at - 1]
  const widthMM = last.right - last.left,
    heightMM = last.top - last.bottom
  if (Math.min(widthMM, heightMM) < 6 || Math.max(widthMM, heightMM) > 125) throw new Error(noBase)
  const details = layers.slice(at).map((l, index) => {
    if (
      l.left < last.left - 0.5 ||
      l.right > last.right + 0.5 ||
      l.top > last.top + 0.5 ||
      l.bottom < last.bottom - 0.5 ||
      (index > 0 && isSolid(l))
    )
      throw new Error(separate)
    const paths = new Float32Array(l.paths)
    for (let i = 0; i < paths.length; i += 5) {
      paths[i] -= last.left
      paths[i + 1] = last.top - paths[i + 1]
      paths[i + 2] -= last.left
      paths[i + 3] = last.top - paths[i + 3]
    }
    return { number: at + index + 1, z: l.z, paths }
  })
  return {
    width: widthMM,
    height: heightMM,
    baseZ: last.z,
    layers: details,
    pauses,
    generator: text.match(/^;\s*wall_generator\s*=\s*(classic|arachne)\b/im)?.[1]?.toLowerCase(),
  }
}
