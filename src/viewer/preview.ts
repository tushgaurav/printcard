import type { PrintModel } from '../print/model'
import { makeCanvas, renderCard, renderFlat } from './render'
import { cameraProjection, studio, type Camera } from './projection'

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
    else renderCard(ctx, model, surface, { pitch: 0, yaw: 0, roll: 0 }, ink, quality)
  } else renderCard(ctx, model, surface, view.camera, ink, quality)
}

export async function previewPNG(model: PrintModel, flat: boolean, view: View) {
  const width = 2000,
    height = 1500
  const canvas = makeCanvas(width, height)
  const ctx = canvas.getContext('2d')!
  if (flat) {
    canvas.height = Math.round((width * model.height) / model.width)
    renderFlat(
      ctx,
      model,
      {
        width,
        height: canvas.height,
        cx: width / 2,
        cy: canvas.height / 2,
        scale: width / model.width,
      },
      true,
    )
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
      view.camera,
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
