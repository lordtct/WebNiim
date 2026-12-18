import type { PrinterModel } from '../niimbot/models'
import type { PrintPage } from '../niimbot/printer'

/** A label at printer resolution, landscape (as designed). 1 = black dot. */
export interface MonoRaster {
  width: number
  height: number
  black: Uint8Array
}

/** Thresholds a canvas (drawn on white) to 1 bit per dot. */
export function rasterize(canvas: HTMLCanvasElement | OffscreenCanvas): MonoRaster {
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
  const { width, height } = canvas
  const px = ctx.getImageData(0, 0, width, height).data
  const black = new Uint8Array(width * height)
  for (let i = 0; i < black.length; i++) {
    const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2], a = px[i * 4 + 3] / 255
    // composite on white, then luminance
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) * a + 255 * (1 - a)
    black[i] = lum < 128 ? 1 : 0
  }
  return { width, height, black }
}

/** Rows across the print head that will actually be printed (the head is narrower than some labels). */
export function printBand(heightDots: number, model: PrinterModel): { top: number; count: number } {
  if (heightDots <= model.headDots) return { top: 0, count: heightDots }
  return { top: Math.floor((heightDots - model.headDots) / 2), count: model.headDots }
}

/** Rotates for a D-series head (it prints across the label's short side) and packs 1-bit rows. */
export function toPrintPage(r: MonoRaster, model: PrinterModel, rotate180 = false): PrintPage {
  const { top, count: band } = printBand(r.height, model)
  const rowBytes = (band + 7) >> 3
  const rows: Uint8Array[] = []
  for (let y = 0; y < r.width; y++) {
    const row = new Uint8Array(rowBytes)
    for (let c = 0; c < band; c++) {
      // 90° clockwise: printed (c, y) <- design (x = y, y = top + band-1-c)
      const sx = rotate180 ? r.width - 1 - y : y
      const sy = rotate180 ? top + c : top + band - 1 - c
      if (r.black[sy * r.width + sx]) row[c >> 3] |= 0x80 >> (c & 7)
    }
    rows.push(row)
  }
  return { width: band, height: r.width, rows }
}

/** The raster as a canvas: black dots on white. */
export function rasterToCanvas(r: MonoRaster): OffscreenCanvas {
  const c = new OffscreenCanvas(r.width, r.height)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(r.width, r.height)
  for (let i = 0; i < r.black.length; i++) {
    const v = r.black[i] ? 0 : 255
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v
    img.data[i * 4 + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  return c
}

export function rasterToPng(r: MonoRaster): Promise<Blob> {
  return rasterToCanvas(r).convertToBlob({ type: 'image/png' })
}

/** Small PNG data URL (for thumbnails). */
export function rasterToDataUrl(r: MonoRaster): string {
  const src = rasterToCanvas(r)
  const c = document.createElement('canvas')
  c.width = r.width
  c.height = r.height
  c.getContext('2d')!.drawImage(src, 0, 0)
  return c.toDataURL('image/png')
}

export const blackDots =(r: MonoRaster): number => r.black.reduce((n, b) => n + b, 0)

/** Paints the raster the way it will print: dots dark, unprintable strips shaded. */
export function paintPreview(canvas: HTMLCanvasElement, r: MonoRaster, model: PrinterModel): void {
  canvas.width = r.width
  canvas.height = r.height
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(r.width, r.height)
  const { top, count } = printBand(r.height, model)
  for (let y = 0; y < r.height; y++) {
    const inBand = y >= top && y < top + count
    for (let x = 0; x < r.width; x++) {
      const i = y * r.width + x
      const o = i * 4
      if (r.black[i]) {
        img.data[o] = img.data[o + 1] = img.data[o + 2] = inBand ? 24 : 150
      } else if (inBand) {
        img.data[o] = img.data[o + 1] = img.data[o + 2] = 255
      } else {
        // hatched strip the head can't reach
        const stripe = (x + y) % 6 < 3
        img.data[o] = stripe ? 226 : 236
        img.data[o + 1] = stripe ? 228 : 238
        img.data[o + 2] = stripe ? 234 : 242
      }
      img.data[o + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
}
