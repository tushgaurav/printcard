import type { Point, Ring, Shape } from '../print/model'

export interface Camera {
  pitch: number
  yaw: number
  roll: number
}

export const studio: Camera = { pitch: 26, yaw: 9, roll: -11 }
export const straight: Camera = { pitch: 0, yaw: 0, roll: 0 }

/** A perspective camera looking down the z axis. World coordinates are in mm. */
export function cameraProjection(
  camera: Camera,
  width: number,
  height: number,
  scale: number,
  cx: number,
  cy: number,
) {
  const rad = Math.PI / 180
  const { sin, cos } = Math
  const a = camera.pitch * rad,
    b = camera.yaw * rad,
    c = camera.roll * rad
  const ix = cos(b) * cos(c),
    iy = cos(b) * sin(c),
    iz = -sin(b)
  const jx = sin(a) * sin(b) * cos(c) - cos(a) * sin(c)
  const jy = sin(a) * sin(b) * sin(c) + cos(a) * cos(c),
    jz = sin(a) * cos(b)
  const kx = cos(a) * sin(b) * cos(c) + sin(a) * sin(c)
  const ky = cos(a) * sin(b) * sin(c) - sin(a) * cos(c),
    kz = cos(a) * cos(b)
  const distance = Math.max(width, height) * 3.6

  function point(x: number, y: number, z: number): Point {
    x -= width / 2
    y -= height / 2
    const f = (scale * distance) / (distance - x * iz - y * jz - z * kz)
    return [cx + (ix * x + jx * y + kx * z) * f, cy + (iy * x + jy * y + ky * z) * f]
  }
  function trace(path: Path2D, ring: Ring, z: number) {
    for (let i = 0; i < ring.length; i++) {
      const [x, y] = point(ring[i][0], ring[i][1], z)
      if (i === 0) path.moveTo(x, y)
      else path.lineTo(x, y)
    }
    path.closePath()
  }
  function path(shape: Shape, z: number) {
    const p = new Path2D()
    for (const ring of shape) trace(p, ring, z)
    return p
  }
  return { point, path, nx: kx, ny: ky, nz: kz, ix, iy, jx, jy }
}
