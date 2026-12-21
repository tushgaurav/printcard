import type { PrintModel } from '../print/model'
import { makeCanvas, renderCard, renderFlat } from './render'
import { cameraProjection, straight, studio, type Camera } from './projection'

export interface View {
  camera: Camera
  zoom: number
  x: number
  y: number
}
export const initialView: View = { camera: studio, zoom: 1, x: 0, y: 0 }
export interface Frame {
  w: number
  h: number
}

export function fit(model: PrintModel, frame: Frame, flat: boolean) {
  const { w, h } = frame
  const { width, height } = model
  const small = w < 620
  if (flat) {
    const scale = Math.min(
      (w * (small ? 0.86 : 0.76)) / width,
      (h - (small ? 96 : 124)) / height,
      (h * 0.79) / height,
    )
    return { scale: Math.max(scale, 1), dx: 0, dy: 0 }
  }
  const p = cameraProjection(studio, width, height, 1, 0, 0)
  const points = [
    p.point(0, 0, 0),
    p.point(width, 0, 0),
    p.point(width, height, 0),
    p.point(0, height, 0),
  ]
  const x = points.map((p) => p[0]),
    y = points.map((p) => p[1])
  const x0 = Math.min(...x),
    x1 = Math.max(...x),
    y0 = Math.min(...y),
    y1 = Math.max(...y)
  const scale = Math.min(
    (w * (small ? 0.86 : 0.73)) / (x1 - x0),
    (h * (small ? 0.707 : 0.765)) / (y1 - y0),
  )
  return { scale, dx: -(x0 + x1) * 0.5, dy: -(y0 + y1) * 0.5 - 1.1 }
}

export function drawView(
  canvas: HTMLCanvasElement,
  ink: HTMLCanvasElement,
  model: PrintModel,
  frame: Frame,
  flat: boolean,
  view: View,
  quality = true,
) {
  const { w, h } = frame
  const dpr = Math.min(
    quality ? Math.max(1.65, window.devicePixelRatio) : 1.15,
    Math.sqrt(5_400_000 / (w * h)),
    2.5,
  )
  const width = Math.round(w * dpr),
    height = Math.round(h * dpr)
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const fitted = fit(model, frame, flat)
  const scale = fitted.scale * dpr * view.zoom
  const cx = width / 2 + fitted.dx * scale + view.x * dpr
  const cy = height / 2 + fitted.dy * scale + view.y * dpr
  const ctx = canvas.getContext('2d')!
  const surface = { width, height, cx, cy, scale }
  if (flat) {
    ctx.clearRect(0, 0, width, height)
    if (model.mode === 'multi') renderFlat(ctx, model, surface)
    else renderCard(ctx, model, surface, straight, ink, quality)
  } else renderCard(ctx, model, surface, view.camera, ink, quality)
}

export const PNG_WIDTH = 2000
export const flatHeight = (model: PrintModel) =>
  Math.round((PNG_WIDTH * model.height) / model.width)

export async function previewPNG(model: PrintModel, flat: boolean) {
  const width = PNG_WIDTH,
    height = flat ? flatHeight(model) : 1500
  const canvas = makeCanvas(width, height)
  const ctx = canvas.getContext('2d')!
  if (flat) {
    const scale = width / model.width
    const surface = { width, height, cx: width / 2, cy: height / 2, scale }
    if (model.mode === 'multi') renderFlat(ctx, model, surface)
    else {
      // Monochrome lettering needs relief lighting. Clip the studio shadow
      // at the card perimeter, leaving just the rounded cutout.
      ctx.beginPath()
      ctx.roundRect(0, 0, width, height, model.radius * scale)
      ctx.clip()
      renderCard(ctx, model, surface, straight, makeCanvas(1, 1))
    }
  } else {
    const sizing = fit(model, { w: width, h: height }, false)
    renderCard(
      ctx,
      model,
      {
        width,
        height,
        cx: width / 2 + sizing.dx * sizing.scale,
        cy: height / 2 + sizing.dy * sizing.scale,
        scale: sizing.scale,
      },
      studio,
      makeCanvas(1, 1),
    )
    ctx.globalCompositeOperation = 'destination-over'
    ctx.fillStyle = '#f3f4f5'
    ctx.fillRect(0, 0, width, height)
  }
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The browser could not save the image.'))),
      'image/png',
    ),
  )
}
