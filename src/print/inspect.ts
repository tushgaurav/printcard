/**
 * Readers and mesh checks for exported files. Used by tests and handy for integration checks;
 * not needed at export time.
 */
import { strFromU8, unzipSync } from 'fflate'
import type { MeshData } from './geometry'

/** Parse binary STL and weld vertices by exact float32 position, as slicers do. */
export function readStl(bytes: Uint8Array): MeshData & { header: string } {
  if (bytes.length < 84) throw new Error('STL too short')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const count = view.getUint32(80, true)
  if (bytes.length !== 84 + count * 50) throw new Error('STL size does not match triangle count')
  const header = String.fromCharCode(...bytes.subarray(0, 80)).replace(/\0+$/, '')
  const ids = new Map<string, number>()
  const positions: number[] = []
  const indices = new Uint32Array(count * 3)
  for (let t = 0; t < count; t++) {
    for (let k = 0; k < 3; k++) {
      const o = 84 + t * 50 + 12 + k * 12
      const x = view.getFloat32(o, true)
      const y = view.getFloat32(o + 4, true)
      const z = view.getFloat32(o + 8, true)
      const key = x + ',' + y + ',' + z
      let id = ids.get(key)
      if (id === undefined) {
        ids.set(key, (id = positions.length / 3))
        positions.push(x, y, z)
      }
      indices[t * 3 + k] = id
    }
  }
  return { header, positions: Float32Array.from(positions), indices }
}

export interface ThreeMfObject {
  id: number
  name: string
  pid?: number
  pindex?: number
  mesh?: MeshData
  components: number[]
}

export interface ThreeMfContents {
  files: Record<string, Uint8Array>
  model: string
  unit: string | undefined
  materials: { name: string; color: string }[]
  objects: ThreeMfObject[]
  build: number[]
  /** part object id -> extruder, from Metadata/model_settings.config */
  extruders: Map<number, number>
}

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]

/** Minimal 3MF reader for the subset this exporter writes. */
export function read3mf(bytes: Uint8Array): ThreeMfContents {
  const files = unzipSync(bytes)
  const model = strFromU8(files['3D/3dmodel.model'])
  const materials = [...model.matchAll(/<base\s[^>]*>/g)].map((m) => ({
    name: attr(m[0], 'name') ?? '',
    color: attr(m[0], 'displaycolor') ?? '',
  }))
  const objects: ThreeMfObject[] = []
  for (const m of model.matchAll(/<object\s([^>]*)>([\s\S]*?)<\/object>/g)) {
    const head = ' ' + m[1]
    const body = m[2]
    const object: ThreeMfObject = {
      id: Number(attr(head, 'id')),
      name: attr(head, 'name') ?? '',
      components: [...body.matchAll(/<component\s[^>]*>/g)].map((c) =>
        Number(attr(c[0], 'objectid')),
      ),
    }
    const pid = attr(head, 'pid')
    if (pid !== undefined) object.pid = Number(pid)
    const pindex = attr(head, 'pindex')
    if (pindex !== undefined) object.pindex = Number(pindex)
    if (body.includes('<mesh>')) {
      const positions: number[] = []
      for (const v of body.matchAll(/<vertex\s[^>]*>/g))
        positions.push(Number(attr(v[0], 'x')), Number(attr(v[0], 'y')), Number(attr(v[0], 'z')))
      const indices: number[] = []
      for (const t of body.matchAll(/<triangle\s[^>]*>/g))
        indices.push(Number(attr(t[0], 'v1')), Number(attr(t[0], 'v2')), Number(attr(t[0], 'v3')))
      object.mesh = { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }
    }
    objects.push(object)
  }
  const build = [...model.matchAll(/<item\s[^>]*>/g)].map((m) => Number(attr(m[0], 'objectid')))
  const extruders = new Map<number, number>()
  const config = files['Metadata/model_settings.config']
  if (config)
    for (const m of strFromU8(config).matchAll(/<part id="(\d+)"[\s\S]*?<\/part>/g)) {
      const extruder = m[0].match(/key="extruder" value="(\d+)"/)?.[1]
      if (extruder) extruders.set(Number(m[1]), Number(extruder))
    }
  return {
    files,
    model,
    unit: model.match(/<model\s[^>]*unit="([^"]*)"/)?.[1],
    materials,
    objects,
    build,
    extruders,
  }
}

export interface MeshReport {
  vertices: number
  triangles: number
  /** Undirected edges not shared by exactly one forward and one reverse half-edge. */
  badEdges: number
  /** Triangles with (near) zero area or repeated vertices. */
  degenerate: number
  minArea: number
  /** Signed volume, positive for outward-facing triangles (mm³). */
  volume: number
  area: number
  /** Connected components (separate shells). */
  shells: number
  /** Signed volume of each shell, ascending. */
  shellVolumes: number[]
  min: [number, number, number]
  max: [number, number, number]
}

/** Watertightness / orientation / degeneracy report for an indexed triangle mesh. */
export function analyzeMesh(mesh: MeshData, minArea = 1e-10): MeshReport {
  const { positions: p, indices: t } = mesh
  const n = t.length / 3
  const edges = new Map<string, number>()
  let degenerate = 0
  let smallest = Infinity
  let volume = 0
  let area = 0
  const min: [number, number, number] = [Infinity, Infinity, Infinity]
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < p.length; i += 3)
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p[i + k])
      max[k] = Math.max(max[k], p[i + k])
    }
  const parent = new Int32Array(p.length / 3).map((_, i) => i)
  const find = (x: number): number => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]]
    return x
  }
  for (let f = 0; f < n; f++) {
    const v = [t[f * 3], t[f * 3 + 1], t[f * 3 + 2]]
    const [a, b, c] = v.map((i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]])
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const cross = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const triArea = Math.hypot(cross[0], cross[1], cross[2]) / 2
    area += triArea
    smallest = Math.min(smallest, triArea)
    if (triArea < minArea || v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) degenerate++
    volume +=
      (a[0] * (b[1] * c[2] - b[2] * c[1]) -
        a[1] * (b[0] * c[2] - b[2] * c[0]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6
    for (let k = 0; k < 3; k++) {
      const from = v[k]
      const to = v[(k + 1) % 3]
      parent[find(from)] = find(to)
      // +1 for the forward direction, +1000 for reverse; a closed oriented edge sums to 1001.
      const key = from < to ? from + ',' + to : to + ',' + from
      edges.set(key, (edges.get(key) ?? 0) + (from < to ? 1 : 1000))
    }
  }
  let badEdges = 0
  for (const count of edges.values()) if (count !== 1001) badEdges++
  const shellVolume = new Map<number, number>()
  for (let f = 0; f < n; f++) {
    const [a, b, c] = [t[f * 3], t[f * 3 + 1], t[f * 3 + 2]].map((i) => [
      p[i * 3],
      p[i * 3 + 1],
      p[i * 3 + 2],
    ])
    const root = find(t[f * 3])
    const signed =
      (a[0] * (b[1] * c[2] - b[2] * c[1]) -
        a[1] * (b[0] * c[2] - b[2] * c[0]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6
    shellVolume.set(root, (shellVolume.get(root) ?? 0) + signed)
  }
  return {
    vertices: p.length / 3,
    triangles: n,
    badEdges,
    degenerate,
    minArea: smallest,
    volume,
    area,
    shells: shellVolume.size,
    shellVolumes: [...shellVolume.values()].sort((x, y) => x - y),
    min,
    max,
  }
}
