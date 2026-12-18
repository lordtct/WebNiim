// Draws a label with Canvas 2D. Used for the editor and for the print bitmap, so they match.
import type {
  BarcodeElement,
  ImageElement,
  LabelDoc,
  LabelElement,
  MatrixElement,
  ShapeElement,
  TextElement,
} from '../model/types'
import { kindName, summary } from '../model/document'
import { CodeError, CodesLoading, linear, matrix } from './codes'
import { cssFont, fontReady } from './fonts'
import { grayImage, monoBitmap } from './images'
import { VariableContext } from './variables'

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

export interface RenderOptions {
  /** output pixels (CSS px or dots) per millimetre */
  scale: number
  originX?: number
  originY?: number
  /** printer resolution; codes and images are quantised to it so the screen matches the print */
  dpm: number
  vars: VariableContext
  forPrint?: boolean
  /** problems found while drawing (bad barcode data…) */
  errors?: string[]
  /** set when something (font, image, encoder) is still loading */
  pending?: { value: boolean }
}

const INK = '#000'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export const viewRect = (e: LabelElement, o: RenderOptions): Rect => ({
  x: (o.originX ?? 0) + e.x * o.scale,
  y: (o.originY ?? 0) + e.y * o.scale,
  w: Math.max(0.5, e.width * o.scale),
  h: Math.max(0.5, e.height * o.scale),
})

const vx = (o: RenderOptions, mm: number) => (o.originX ?? 0) + mm * o.scale
const vy = (o: RenderOptions, mm: number) => (o.originY ?? 0) + mm * o.scale

export function drawDocument(ctx: Ctx, doc: LabelDoc, o: RenderOptions): void {
  for (const e of doc.elements) drawElement(ctx, e, o)
}

class ElementProblem extends Error {}

export function drawElement(ctx: Ctx, e: LabelElement, o: RenderOptions): void {
  const r = viewRect(e, o)
  ctx.save()
  try {
    switch (e.type) {
      case 'text':
        drawText(ctx, e, o, r)
        break
      case 'barcode':
        drawBarcode(ctx, e, o)
        break
      case 'matrix':
        drawMatrix(ctx, e, o)
        break
      case 'image':
        drawImage(ctx, e, o, r)
        break
      case 'shape':
        drawShape(ctx, e, o, r)
        break
    }
  } catch (ex) {
    ctx.restore()
    ctx.save()
    if (ex instanceof CodesLoading) {
      if (o.pending) o.pending.value = true
      if (!o.forPrint) drawPlaceholder(ctx, r, 'Loading…')
    } else if (ex instanceof CodeError || ex instanceof ElementProblem) {
      const s = summary(e)
      o.errors?.push(`${kindName(e)} “${s.length > 30 ? s.slice(0, 30) + '…' : s}”: ${ex.message}`)
      if (!o.forPrint) drawProblem(ctx, r, ex.message)
    } else {
      throw ex
    }
  } finally {
    ctx.restore()
  }
}

function drawProblem(ctx: Ctx, r: Rect, message: string) {
  ctx.fillStyle = 'rgba(220,40,40,0.16)'
  ctx.fillRect(r.x, r.y, r.w, r.h)
  ctx.strokeStyle = 'rgb(220,40,40)'
  ctx.lineWidth = 1.5
  ctx.setLineDash([5, 3])
  ctx.strokeRect(r.x, r.y, r.w, r.h)
  ctx.setLineDash([])
  ctx.fillStyle = 'rgb(200,30,30)'
  const size = Math.max(8, Math.min(13, r.h / 4))
  ctx.font = cssFont('Roboto', size, false, false)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  wrapLines(ctx, '⚠ ' + message, r.w - 4).forEach((line, i, all) =>
    ctx.fillText(line, r.x + r.w / 2, r.y + r.h / 2 + (i - (all.length - 1) / 2) * size * 1.15, r.w - 4),
  )
}

function drawPlaceholder(ctx: Ctx, r: Rect, text: string) {
  ctx.strokeStyle = '#9aa1ad'
  ctx.lineWidth = 1
  ctx.setLineDash([3, 3])
  ctx.strokeRect(r.x, r.y, r.w, r.h)
  ctx.setLineDash([])
  ctx.fillStyle = '#9aa1ad'
  ctx.font = cssFont('Roboto', Math.max(8, Math.min(12, r.h / 3)), false, false)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, r.x + r.w / 2, r.y + r.h / 2, r.w)
}

// ---------------- text ----------------

function wrapLines(ctx: Ctx, text: string, maxWidth: number): string[] {
  const out: string[] = []
  for (const para of text.split(/\r?\n/)) {
    const words = para.split(/(\s+)/)
    let line = ''
    for (const w of words) {
      const next = line + w
      if (line && ctx.measureText(next.trimEnd()).width > maxWidth) {
        out.push(line.trimEnd())
        line = w.trimStart()
        // break very long words
        while (line && ctx.measureText(line).width > maxWidth && line.length > 1) {
          let k = line.length - 1
          while (k > 1 && ctx.measureText(line.slice(0, k)).width > maxWidth) k--
          out.push(line.slice(0, k))
          line = line.slice(k)
        }
      } else line = next
    }
    out.push(line.trimEnd())
  }
  return out
}

interface LineMetrics {
  text: string
  left: number // actualBoundingBoxLeft
  right: number // actualBoundingBoxRight
  ascent: number
  descent: number
}

function drawText(ctx: Ctx, t: TextElement, o: RenderOptions, r: Rect) {
  const text = o.vars.apply(t.text)
  if (t.invert) {
    ctx.fillStyle = INK
    ctx.fillRect(r.x, r.y, r.w, r.h)
  }
  const color = t.invert ? '#fff' : INK
  if (!text) return
  if (!fontReady(t.fontFamily, t.bold, t.italic) && o.pending) o.pending.value = true

  ctx.beginPath()
  ctx.rect(r.x, r.y, r.w, r.h)
  ctx.clip()
  ctx.fillStyle = color
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'

  if (!t.autoFit) {
    const px = ((t.fontSize * 25.4) / 72) * o.scale
    ctx.font = cssFont(t.fontFamily, px, t.bold, t.italic)
    const lines = wrapLines(ctx, text, r.w)
    const m0 = ctx.measureText('Hg')
    const asc = m0.fontBoundingBoxAscent
    const lineH = asc + m0.fontBoundingBoxDescent
    const blockH = lineH * lines.length
    let y = t.vAlign === 'Top' ? r.y : t.vAlign === 'Bottom' ? r.y + r.h - blockH : r.y + (r.h - blockH) / 2
    for (const line of lines) {
      const w = ctx.measureText(line).width
      const x = t.hAlign === 'Left' ? r.x : t.hAlign === 'Right' ? r.x + r.w - w : r.x + (r.w - w) / 2
      ctx.fillText(line, x, y + asc)
      if (t.underline) underline(ctx, x, x + w, y + asc, px)
      y += lineH
    }
    return
  }

  // Auto-fit: scale so the ink (not the line box) fills the frame, then align the ink.
  const lines = text.split(/\r?\n/)
  const layout = (px: number) => {
    ctx.font = cssFont(t.fontFamily, px, t.bold, t.italic)
    const ms: LineMetrics[] = lines.map((s) => {
      const m = ctx.measureText(s)
      return {
        text: s,
        left: m.actualBoundingBoxLeft,
        right: m.actualBoundingBoxRight,
        ascent: m.actualBoundingBoxAscent,
        descent: m.actualBoundingBoxDescent,
      }
    })
    const fm = ctx.measureText('Hg')
    const lineH = fm.fontBoundingBoxAscent + fm.fontBoundingBoxDescent
    const widths = ms.map((m) => (m.text.trim() ? m.left + m.right : 0))
    const inkW = Math.max(...widths, 0)
    // baseline of line i is at i*lineH; ink top/bottom from first/last non-empty lines
    let top = Infinity
    let bottom = -Infinity
    ms.forEach((m, i) => {
      if (!m.text.trim()) return
      top = Math.min(top, i * lineH - m.ascent)
      bottom = Math.max(bottom, i * lineH + Math.max(m.descent, t.underline ? px * 0.18 : 0))
    })
    return { ms, lineH, widths, inkW, top, bottom, inkH: bottom - top }
  }

  const probe = 100
  let L = layout(probe)
  if (!(L.inkW > 0 && L.inkH > 0 && Number.isFinite(L.inkH))) return
  let size = probe * Math.min(r.w / L.inkW, r.h / L.inkH)
  if (size < 0.5) return
  L = layout(size)
  // second pass corrects small non-linearities in glyph metrics
  const k2 = Math.min(r.w / L.inkW, r.h / L.inkH)
  if (k2 < 0.999) {
    size *= k2 * 0.995
    L = layout(size)
  }
  const inkX = t.hAlign === 'Left' ? r.x : t.hAlign === 'Right' ? r.x + r.w - L.inkW : r.x + (r.w - L.inkW) / 2
  const inkY = t.vAlign === 'Top' ? r.y : t.vAlign === 'Bottom' ? r.y + r.h - L.inkH : r.y + (r.h - L.inkH) / 2
  L.ms.forEach((m, i) => {
    if (!m.text.trim()) return
    const w = L.widths[i]
    const lineInkX = t.hAlign === 'Left' ? inkX : t.hAlign === 'Right' ? inkX + L.inkW - w : inkX + (L.inkW - w) / 2
    const x = lineInkX + m.left
    const baseline = inkY - L.top + i * L.lineH
    ctx.fillText(m.text, x, baseline)
    if (t.underline) underline(ctx, lineInkX, lineInkX + w, baseline, size)
  })
}

function underline(ctx: Ctx, x0: number, x1: number, baseline: number, px: number) {
  const th = Math.max(1, px * 0.06)
  ctx.fillRect(x0, baseline + px * 0.1, x1 - x0, th)
}

// ---------------- barcodes ----------------

function drawBarcode(ctx: Ctx, b: BarcodeElement, o: RenderOptions) {
  const content = o.vars.apply(b.content)
  const code = linear(content, b.format)
  const bars = code.bars
  const dpm = o.dpm
  const boxDots = Math.floor(b.width * dpm)
  const md = Math.floor(boxDots / bars.length)
  if (md < 1) throw new ElementProblem(`Too narrow: needs at least ${(Math.ceil((bars.length / dpm) * 10) / 10).toFixed(1)} mm.`)
  const totalMm = (bars.length * md) / dpm
  const x0 = Math.round((b.x + (b.width - totalMm) / 2) * dpm) / dpm
  const y0 = Math.round(b.y * dpm) / dpm

  const textH = b.showText ? Math.min(3, Math.max(1.2, b.height * 0.26)) : 0
  const barH = Math.max(0.5, b.height - textH - (b.showText ? 0.2 : 0))

  ctx.fillStyle = INK
  for (let i = 0; i < bars.length; ) {
    if (!bars[i]) {
      i++
      continue
    }
    let j = i
    while (j < bars.length && bars[j]) j++
    ctx.fillRect(vx(o, x0 + (i * md) / dpm), vy(o, y0), ((j - i) * md * o.scale) / dpm, barH * o.scale)
    i = j
  }

  if (b.showText) {
    const px = textH * 0.95 * o.scale
    ctx.font = cssFont('Roboto', px, false, false)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    const m = ctx.measureText(code.text)
    ctx.fillText(code.text, vx(o, b.x + b.width / 2), vy(o, b.y + b.height) - m.actualBoundingBoxDescent, b.width * o.scale)
  }
}

function drawMatrix(ctx: Ctx, m: MatrixElement, o: RenderOptions) {
  const content = o.vars.apply(m.content)
  const g = matrix(content, m.format, m.errorCorrection)
  const dpm = o.dpm
  const md = Math.floor(Math.min(Math.floor(m.width * dpm) / g.cols, Math.floor(m.height * dpm) / g.rows))
  if (md < 1)
    throw new ElementProblem(`Too small: needs at least ${(Math.ceil((Math.max(g.cols, g.rows) / dpm) * 10) / 10).toFixed(1)} mm.`)
  const wMm = (g.cols * md) / dpm
  const hMm = (g.rows * md) / dpm
  const x0 = Math.round((m.x + (m.width - wMm) / 2) * dpm) / dpm
  const y0 = Math.round((m.y + (m.height - hMm) / 2) * dpm) / dpm
  const cell = (md / dpm) * o.scale
  const seam = o.forPrint ? 0 : 0.3 // tiny overlap avoids hairline seams on screen
  ctx.fillStyle = INK
  for (let y = 0; y < g.rows; y++) {
    for (let x = 0; x < g.cols; ) {
      if (!g.cells[y * g.cols + x]) {
        x++
        continue
      }
      let x2 = x
      while (x2 < g.cols && g.cells[y * g.cols + x2]) x2++
      ctx.fillRect(vx(o, x0 + (x * md) / dpm), vy(o, y0 + (y * md) / dpm), cell * (x2 - x) + seam, cell + seam)
      x = x2
    }
  }
}

// ---------------- images ----------------

function drawImage(ctx: Ctx, im: ImageElement, o: RenderOptions, r: Rect) {
  if (!im.data) {
    if (!o.forPrint) drawPlaceholder(ctx, r, 'No image')
    return
  }
  const src = grayImage(im.data)
  if (src instanceof Error) throw new ElementProblem(src.message)
  if (!src) {
    if (o.pending) o.pending.value = true
    if (!o.forPrint) drawPlaceholder(ctx, r, 'Loading…')
    return
  }
  const dpm = o.dpm
  const boxW = Math.max(1, Math.round(im.width * dpm))
  const boxH = Math.max(1, Math.round(im.height * dpm))
  let w = boxW
  let h = boxH
  if (im.keepAspect) {
    const k = Math.min(boxW / src.width, boxH / src.height)
    w = Math.max(1, Math.round(src.width * k))
    h = Math.max(1, Math.round(src.height * k))
  }
  const bmp = monoBitmap(im.data, src, w, h, im.threshold, im.dither, im.invert)
  const ox = Math.round((im.x + (im.width - w / dpm) / 2) * dpm) / dpm
  const oy = Math.round((im.y + (im.height - h / dpm) / 2) * dpm) / dpm
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(bmp, vx(o, ox), vy(o, oy), (w / dpm) * o.scale, (h / dpm) * o.scale)
}

// ---------------- shapes ----------------

function drawShape(ctx: Ctx, s: ShapeElement, o: RenderOptions, r: Rect) {
  const t = s.stroke * o.scale
  ctx.fillStyle = INK
  ctx.strokeStyle = INK
  switch (s.shape) {
    case 'HorizontalLine':
      ctx.fillRect(r.x, r.y + r.h / 2 - t / 2, r.w, t)
      break
    case 'VerticalLine':
      ctx.fillRect(r.x + r.w / 2 - t / 2, r.y, t, r.h)
      break
    case 'Ellipse':
      ctx.beginPath()
      if (s.filled) {
        ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.lineWidth = t
        ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, Math.max(0, r.w / 2 - t / 2), Math.max(0, r.h / 2 - t / 2), 0, 0, Math.PI * 2)
        ctx.stroke()
      }
      break
    default: {
      const rad = Math.min(s.cornerRadius * o.scale, r.w / 2, r.h / 2)
      ctx.beginPath()
      if (s.filled) {
        ctx.roundRect(r.x, r.y, r.w, r.h, rad)
        ctx.fill()
      } else {
        ctx.lineWidth = t
        const ri = Math.max(0, rad - t / 2)
        ctx.roundRect(r.x + t / 2, r.y + t / 2, Math.max(0, r.w - t), Math.max(0, r.h - t), ri)
        ctx.stroke()
      }
    }
  }
}
