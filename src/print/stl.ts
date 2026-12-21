import type { MeshData } from './geometry'

/** Binary STL (little endian, millimetres). The header never starts with "solid". */
export function writeStl(meshes: MeshData[], label = 'PrintCard'): Uint8Array {
  const triangles = meshes.reduce((n, m) => n + m.indices.length / 3, 0)
  const bytes = new Uint8Array(84 + triangles * 50)
  const view = new DataView(bytes.buffer)
  const header = ('PrintCard binary STL ' + label).replace(/[^\x20-\x7e]/g, '?').slice(0, 80)
  for (let i = 0; i < header.length; i++) bytes[i] = header.charCodeAt(i)
  view.setUint32(80, triangles, true)
  let o = 84
  for (const { positions: p, indices } of meshes) {
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3
      const b = indices[i + 1] * 3
      const c = indices[i + 2] * 3
      const ux = p[b] - p[a]
      const uy = p[b + 1] - p[a + 1]
      const uz = p[b + 2] - p[a + 2]
      const vx = p[c] - p[a]
      const vy = p[c + 1] - p[a + 1]
      const vz = p[c + 2] - p[a + 2]
      let nx = uy * vz - uz * vy
      let ny = uz * vx - ux * vz
      let nz = ux * vy - uy * vx
      const len = Math.hypot(nx, ny, nz) || 1
      nx /= len
      ny /= len
      nz /= len
      view.setFloat32(o, nx, true)
      view.setFloat32(o + 4, ny, true)
      view.setFloat32(o + 8, nz, true)
      o += 12
      for (const v of [a, b, c]) {
        view.setFloat32(o, p[v], true)
        view.setFloat32(o + 4, p[v + 1], true)
        view.setFloat32(o + 8, p[v + 2], true)
        o += 12
      }
      view.setUint16(o, 0, true)
      o += 2
    }
  }
  return bytes
}
