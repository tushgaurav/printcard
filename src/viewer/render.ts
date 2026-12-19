import { clamp, roundedRect } from '../card/geometry'
import { inks, type Palette } from '../card/templates'
import type { Point, PrintModel, Ring, Shape } from '../print/model'
import { cameraProjection, straight, type Camera } from './projection'

type Context = CanvasRenderingContext2D
type CameraProjection = ReturnType<typeof cameraProjection>
export type Surface = { width: number; height: number; scale: number; cx: number; cy: number }
export function makeCanvas(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas
}

function projectedArt(p: CameraProjection, art: PrintModel['art'], z: number) {
  const project = (shape: Shape) => p.path(shape, z)
  return { accent: art.accent.map(project), text: art.text.map(project) }
}

function paintArt(
  ctx: Context,
  paths: ReturnType<typeof projectedArt>,
  colors: Palette,
  gain = 1,
  light = 0,
) {
  for (const id of ['accent', 'text'] as const) {
    ctx.fillStyle = gain === 1 && !light ? colors[id] : tinted(colors[id], gain, light)
    for (const path of paths[id]) ctx.fill(path, 'evenodd')
  }
}

export function renderFlat(
  ctx: Context,
  model: PrintModel,
  surface: Surface,
  monochromeInk = false,
) {
  const { width, height, radius, art } = model
  const p = cameraProjection(straight, width, height, surface.scale, surface.cx, surface.cy)
  const colors = monochromeInk ? inks(model) : model.colors
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(
    surface.cx - (width * surface.scale) / 2,
    surface.cy - (height * surface.scale) / 2,
    width * surface.scale,
    height * surface.scale,
    radius * surface.scale,
  )
  ctx.clip()
  ctx.fillStyle = colors.base
  ctx.fillRect(0, 0, surface.width, surface.height)
  paintArt(ctx, projectedArt(p, art, 0), colors)
  ctx.restore()
}

/** A small repeatable noise tile stays stable when the camera moves. */
let noise: HTMLCanvasElement
function grainSource() {
  if (noise) return noise
  const side = 384
  noise = makeCanvas(side, side)
  const ctx = noise.getContext('2d')!
  const data = ctx.createImageData(side, side)
  let seed = 1497
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < data.data.length; i += 4) {
    const value = random() + random() + random() - 1.5
    const rgb = value < 0 ? 0 : 255
    data.data[i] = data.data[i + 1] = data.data[i + 2] = rgb
    data.data[i + 3] = Math.floor(Math.abs(value) * (value < 0 ? 42 : 22))
  }
  ctx.putImageData(data, 0, 0)
  return noise
}

function material(ctx: Context, p: CameraProjection, s: Surface, blur: boolean) {
  const { width, height, scale, cx, cy } = s
  const u = p.ix * scale,
    v = p.iy * scale
  const a = p.jx * scale,
    b = p.jy * scale
  ctx.save()
  // Long, closely spaced filament passes. Their pitch follows the model, not the viewport.
  if (!blur && Math.abs(p.nz) > 0.18 && scale > 3) {
    ctx.save()
    ctx.setTransform(u, v, a, b, cx, cy)
    ctx.rotate(-Math.PI / 4)
    const extent = Math.min(250, Math.max(width, height) / scale / Math.abs(p.nz))
    ctx.beginPath()
    for (let i = -extent; i < extent; i += 0.32) {
      ctx.moveTo(-extent, i)
      ctx.lineTo(extent, i)
    }
    ctx.lineWidth = 0.092
    ctx.strokeStyle = 'rgba(0,0,0,.058)'
    ctx.stroke()
    ctx.translate(0, 0.081)
    ctx.strokeStyle = 'rgba(255,255,255,.027)'
    ctx.lineWidth = 0.052
    ctx.stroke()
    ctx.restore()
  }
  const tile = ctx.createPattern(grainSource(), 'repeat')!
  const size = clamp(scale / 13, 0.72, 2.4)
  tile.setTransform(new DOMMatrix([p.ix * size, p.iy * size, p.jx * size, p.jy * size, cx, cy]))
  ctx.fillStyle = tile
  ctx.globalAlpha = blur ? 0.48 : 0.84
  ctx.fillRect(0, 0, width, height)
  ctx.restore()
}

function shadow(ctx: Context, path: Path2D, scale: number, quality: boolean, nz: number) {
  const count = quality ? 3 : 1
  const light = clamp(Math.abs(nz), 0.2, 1)
  for (let i = 0; i < count; i++) {
    const [offset, radius, alpha] = [
      [3.8, 5.3, 0.195],
      [1.7, 2, 0.14],
      [0.68, 0.48, 0.12],
    ][i]
    ctx.save()
    ctx.fillStyle = '#111015'
    ctx.shadowColor = 'rgba(20,21,25,' + alpha * light + ')'
    ctx.shadowOffsetX = offset * scale * 0.22
    ctx.shadowOffsetY = offset * scale
    ctx.shadowBlur = radius * scale
    ctx.fill(path)
    ctx.restore()
  }
}

function tinted(hex: string, gain: number, light = 0) {
  return (
    'rgb(' +
    [1, 3, 5]
      .map((i) => clamp(Math.round(parseInt(hex.slice(i, i + 2), 16) * gain + light), 0, 255))
      .join(',') +
    ')'
  )
}

// A rounded plate is convex. Project both perimeters and join their outer
// edges so the side is continuous even when the face is exactly edge-on.
function silhouette(p: CameraProjection, perimeter: Ring, thickness: number) {
  const points = perimeter.flatMap(([x, y]) => [p.point(x, y, 0), p.point(x, y, -thickness)])
  points.sort(([ax, ay], [bx, by]) => ax - bx || ay - by)
  const turn = (a: Point, b: Point, c: Point) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  function chain(points: Point[]) {
    const edge: Point[] = []
    for (const point of points) {
      while (edge.length >= 2 && turn(edge[edge.length - 2], edge[edge.length - 1], point) <= 0)
        edge.pop()
      edge.push(point)
    }
    edge.pop()
    return edge
  }
  const path = new Path2D()
  const hull = [...chain(points), ...chain(points.reverse())]
  path.moveTo(...hull[0])
  for (let i = 1; i < hull.length; i++) path.lineTo(...hull[i])
  path.closePath()
  return path
}

function plate(
  ctx: Context,
  model: PrintModel,
  card: Shape,
  p: CameraProjection,
  s: Surface,
  quality: boolean,
) {
  const {
    width,
    height,
    thickness,
    colors: { base },
  } = model
  const { scale, cx, cy } = s
  const outline = silhouette(p, card[0], thickness)
  shadow(ctx, outline, scale, quality, p.nz)
  const gl = ctx.createLinearGradient(
    cx - width * 0.48 * scale,
    cy - height * scale * 0.25,
    cx + width * 0.49 * scale,
    cy + height * 0.35 * scale,
  )
  gl.addColorStop(0, tinted(base, 0.86, 7))
  gl.addColorStop(0.12, tinted(base, 0.48))
  gl.addColorStop(0.8, tinted(base, 0.51))
  gl.addColorStop(1, tinted(base, 0.78))
  ctx.fillStyle = gl
  ctx.fill(outline)
  if (quality && Math.abs(p.nz) < 0.999) {
    ctx.save()
    ctx.clip(outline)
    ctx.strokeStyle = 'rgba(0,0,0,.105)'
    ctx.lineWidth = scale * 0.055
    for (let z = -0.2; z > -thickness; z -= 0.2) ctx.stroke(p.path(card, z))
    ctx.restore()
  }
}

function castRelief(
  ctx: Context,
  ink: HTMLCanvasElement,
  p: CameraProjection,
  s: Surface,
  model: PrintModel,
  paths: ReturnType<typeof projectedArt>,
  palette: Palette,
  quality: boolean,
) {
  const { scale } = s
  const height = scale * model.relief
  const dx = -p.nx * height,
    dy = -p.ny * height
  const mono = model.mode === 'single'
  if (model.finish === 'raised') {
    ctx.save()
    ctx.shadowBlur = quality ? height * 0.67 : 0
    ctx.shadowOffsetX = height * 0.5 + dx
    ctx.shadowOffsetY = height * 0.6 + dy
    ctx.shadowColor = 'rgba(0,0,0,' + (mono ? 0.84 : 0.7) + ')'
    ctx.drawImage(ink, 0, 0)
    ctx.restore()
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) * 0.76))
    for (let j = n; j > 0; j--) ctx.drawImage(ink, (j / n) * dx, (j / n) * dy)
    if (quality || mono) {
      ctx.save()
      ctx.globalAlpha = mono ? 0.85 : 0.72
      ctx.translate((mono ? -0.07 : -0.038) * scale, (mono ? -0.095 : -0.061) * scale)
      paintArt(ctx, paths, palette, 1.35, mono ? 82 : 0)
      ctx.restore()
    }
    if (mono) {
      ctx.save()
      ctx.shadowBlur = height * 0.22
      ctx.shadowColor = 'rgba(255,255,255,.32)'
      ctx.shadowOffsetX = -scale * 0.035
      ctx.shadowOffsetY = -scale * 0.051
      ctx.drawImage(ink, 0, 0)
      ctx.restore()
    }
    paintArt(ctx, paths, palette, 1, mono ? 7 : 0)
  } else if (model.finish === 'engraved') {
    ctx.save()
    ctx.shadowColor = 'rgba(255,255,255,.67)'
    ctx.shadowOffsetY = Math.max(height * 0.21, scale * 0.08)
    ctx.shadowOffsetX = Math.max(height * 0.16, scale * 0.06)
    ctx.shadowBlur = height * 0.19
    ctx.drawImage(ink, 0, 0)
    ctx.restore()
    // Only light the floor visible through the mouth of each recess.
    const floor = ink.getContext('2d')!
    floor.save()
    floor.globalCompositeOperation = 'destination-in'
    floor.drawImage(ink, height * 0.35 - dx * 0.35, height * 0.33 - dy * 0.35)
    floor.globalCompositeOperation = 'source-in'
    floor.fillStyle = tinted(palette.base, 0.68)
    floor.fillRect(0, 0, s.width, s.height)
    floor.restore()
    ctx.drawImage(ink, 0, 0)
  }
}

/**
 * A software perspective renderer. The same polygon loops as the slicer define
 * the top faces. The projected perimeter gives the side walls their thickness.
 * Rendering on demand keeps a static editor idle, including on non-WebGL devices.
 */
export function renderCard(
  ctx: Context,
  model: PrintModel,
  s: Surface,
  camera: Camera,
  ink: HTMLCanvasElement,
  quality = true,
) {
  const { width, height, radius, art } = model
  const p = cameraProjection(camera, width, height, s.scale, s.cx, s.cy)
  const card = [roundedRect(0, 0, width, height, radius, 16)]
  const palette = inks(model)
  ctx.clearRect(0, 0, s.width, s.height)
  const back = p.nz < 0
  const backZ = back ? -model.thickness : 0
  const face = p.path(card, backZ)
  plate(ctx, model, card, p, s, quality)
  if (Math.abs(p.nz) < 0.0001) return
  ctx.save()
  ctx.clip(face)
  ctx.fillStyle = palette.base
  ctx.fill(face)
  if (!back) {
    if (ink.width !== s.width) ink.width = s.width
    if (ink.height !== s.height) ink.height = s.height
    const layer = ink.getContext('2d')!
    layer.clearRect(0, 0, ink.width, ink.height)
    const top = model.finish === 'raised' ? model.relief : 0
    const paths = projectedArt(p, art, top)
    if (model.finish === 'inlay') paintArt(ctx, paths, palette)
    else {
      // Shade the actual paths. Canvas filter support varies across engines.
      ctx.save()
      ctx.clip(p.path(card, top))
      paintArt(layer, paths, palette, model.finish === 'raised' ? 0.49 : 0.28)
      castRelief(ctx, ink, p, s, model, paths, palette, quality)
      ctx.restore()
    }
  }
  // Broad studio light and edge glint remain fixed in world space while the card rotates.
  const { cx, cy, scale } = s
  const size = Math.max(width, height) * scale
  const incidence = clamp((p.nx * -0.42 - p.ny * 0.58 + p.nz * 0.68) * (back ? -1 : 1), 0, 1)
  const light = ctx.createLinearGradient(
    cx - 0.37 * size,
    cy - 0.45 * size,
    cx + 0.38 * size,
    cy + 0.38 * size,
  )
  light.addColorStop(0, 'rgba(255,255,255,' + (0.05 + 0.091 * incidence) + ')')
  light.addColorStop(0.52, 'rgba(255,255,255,.005)')
  light.addColorStop(1, 'rgba(0,0,0,.11)')
  ctx.fillStyle = light
  ctx.fillRect(0, 0, s.width, s.height)
  if (incidence < 0.64) {
    ctx.fillStyle = 'rgba(0,0,0,' + (0.64 - incidence) * 0.51 + ')'
    ctx.fill(face)
  }
  material(ctx, p, s, !quality)
  const rim = ctx.createLinearGradient(
    cx - 0.16 * size,
    cy - size * 0.36,
    cx + 0.09 * size,
    cy + size * 0.34,
  )
  rim.addColorStop(0, 'rgba(255,255,255,.68)')
  rim.addColorStop(0.43, 'rgba(255,255,255,.13)')
  rim.addColorStop(0.92, 'rgba(255,255,255,.26)')
  rim.addColorStop(1, 'rgba(255,255,255,.045)')
  ctx.lineWidth = scale * 0.22
  ctx.strokeStyle = rim
  ctx.stroke(face)
  ctx.restore()
}
