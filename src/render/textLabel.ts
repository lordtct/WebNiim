import type { PrinterModel } from '../niimbot/models'
import { printBand } from './raster'

export interface TextLabel {
  text: string
  widthMm: number
  heightMm: number
  fontFamily: string
  bold: boolean
  italic: boolean
  /** gap kept clear inside the printable band, mm */
  paddingMm: number
}

const REF = 100 // px size used for measuring

/**
 * Draws text as large as fits inside the printable band, centred, at printer resolution.
 * Returns a canvas (white background, black ink) the size of the label in dots.
 */
export function renderTextLabel(l: TextLabel, model: PrinterModel): HTMLCanvasElement {
  const dpm = model.dotsPerMm
  const w = Math.max(1, Math.round(l.widthMm * dpm))
  const h = Math.max(1, Math.round(l.heightMm * dpm))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)

  const lines = l.text.split(/\r?\n/)
  if (!lines.some((s) => s.trim())) return canvas

  const band = printBand(h, model)
  const pad = l.paddingMm * dpm
  const box = { x: pad, y: band.top + pad, w: Math.max(1, w - 2 * pad), h: Math.max(1, band.count - 2 * pad) }
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  const font = (px: number) => `${l.italic ? 'italic ' : ''}${l.bold ? 'bold ' : ''}${px}px ${l.fontFamily}`

  ctx.fillStyle = '#000'
  ctx.textBaseline = 'alphabetic'

  if (lines.length === 1) {
    // single line: fit the ink itself, so the letters use all the space
    const fit = (px: number) => {
      ctx.font = font(px)
      const m = ctx.measureText(lines[0])
      const inkW = m.actualBoundingBoxLeft + m.actualBoundingBoxRight
      const inkH = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
      return { m, scale: inkW > 0 && inkH > 0 ? Math.min(box.w / inkW, box.h / inkH) : 0 }
    }
    let size = REF * fit(REF).scale
    if (size <= 0) return canvas
    // glyph metrics aren't perfectly linear in size; correct once more at the real size
    const second = fit(size)
    if (second.scale < 1) size *= second.scale
    const { m } = fit(size)
    ctx.textAlign = 'left'
    const x = cx - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2
    const y = cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
    ctx.fillText(lines[0], x, y)
    return canvas
  }

  // several lines: fit the block of line boxes
  ctx.font = font(REF)
  const ms = lines.map((s) => ctx.measureText(s))
  const ascent = ms[0].fontBoundingBoxAscent
  const lineH = ascent + ms[0].fontBoundingBoxDescent
  const blockW = Math.max(...ms.map((m) => m.actualBoundingBoxLeft + m.actualBoundingBoxRight), 1)
  const s = Math.min(box.w / blockW, box.h / (lineH * lines.length))
  ctx.font = font(REF * s)
  ctx.textAlign = 'center'
  const top = cy - (lineH * lines.length * s) / 2
  lines.forEach((line, i) => ctx.fillText(line, cx, top + (i * lineH + ascent) * s))
  return canvas
}
