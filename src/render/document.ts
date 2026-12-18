import type { LabelDoc } from '../model/types'
import type { PrinterModel } from '../niimbot/models'
import { loadCodes } from './codes'
import { ensureFont } from './fonts'
import { ensureImage } from './images'
import { rasterize, type MonoRaster } from './raster'
import { drawDocument } from './renderer'
import type { VariableContext } from './variables'

export interface RenderedLabel {
  raster: MonoRaster
  errors: string[]
  /** something was still loading; render again once it has */
  pending: boolean
}

export const labelDots = (doc: LabelDoc, model: PrinterModel) => ({
  w: Math.max(1, Math.round(doc.widthMm * model.dotsPerMm)),
  h: Math.max(1, Math.round(doc.heightMm * model.dotsPerMm)),
})

/** Renders a label at printer resolution and thresholds it to 1 bit. */
export function renderDocument(doc: LabelDoc, model: PrinterModel, vars: VariableContext): RenderedLabel {
  const { w, h } = labelDots(doc, model)
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  const errors: string[] = []
  const pending = { value: false }
  drawDocument(ctx, doc, { scale: model.dotsPerMm, dpm: model.dotsPerMm, vars, forPrint: true, errors, pending })
  return { raster: rasterize(canvas), errors, pending: pending.value }
}

/** Waits for everything a label needs to draw (fonts, barcode engine, images). */
export async function prepareDocument(doc: LabelDoc): Promise<void> {
  const jobs: Promise<unknown>[] = []
  for (const e of doc.elements) {
    if (e.type === 'text') jobs.push(ensureFont(e.fontFamily, e.bold, e.italic))
    else if (e.type === 'barcode' || e.type === 'matrix') {
      jobs.push(loadCodes())
      if (e.type === 'barcode' && e.showText) jobs.push(ensureFont('Roboto', false, false))
    } else if (e.type === 'image') jobs.push(ensureImage(e.data))
  }
  await Promise.all(jobs)
}
