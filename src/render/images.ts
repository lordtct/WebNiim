import type { DitherMode } from '../model/types'

/** 8-bit grayscale image, transparency flattened onto white. */
export interface GrayImage {
  width: number
  height: number
  pixels: Uint8Array
}

const MAX_SIDE = 2000
const decoded = new Map<string, GrayImage | Promise<GrayImage> | Error>()
const listeners = new Set<() => void>()
export const onImageDecoded = (f: () => void) => listeners.add(f)

export function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export function bytesToBase64(bytes: Uint8Array): string {
  let s = ''
  const CH = 0x8000
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode(...bytes.subarray(i, i + CH))
  return btoa(s)
}

async function decode(data: string): Promise<GrayImage> {
  const blob = new Blob([base64ToBytes(data)])
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' })
  try {
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
    const w = Math.max(1, Math.round(bmp.width * k))
    const h = Math.max(1, Math.round(bmp.height * k))
    const c = new OffscreenCanvas(w, h)
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bmp, 0, 0, w, h)
    const px = ctx.getImageData(0, 0, w, h).data
    const gray = new Uint8Array(w * h)
    for (let i = 0; i < gray.length; i++) gray[i] = Math.round(0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2])
    return { width: w, height: h, pixels: gray }
  } finally {
    bmp.close()
  }
}

/** Decoded pixels if ready; otherwise starts decoding (listeners fire when done) and returns null. */
export function grayImage(data: string): GrayImage | Error | null {
  const hit = decoded.get(data)
  if (hit instanceof Promise) return null
  if (hit) return hit
  const p = decode(data).then(
    (g) => {
      decoded.set(data, g)
      listeners.forEach((f) => f())
      return g
    },
    (e) => {
      decoded.set(data, new Error('Can’t read this image.'))
      listeners.forEach((f) => f())
      throw e
    },
  )
  p.catch(() => {})
  decoded.set(data, p)
  return null
}

/** Waits until an image is decoded (for printing). */
export async function ensureImage(data: string): Promise<void> {
  if (!data) return
  grayImage(data)
  const v = decoded.get(data)
  if (v instanceof Promise) await v.catch(() => {})
}

/** Reads an imported file and re-encodes it as a PNG of at most maxSide pixels, so label files stay small. */
export async function normalizeForStorage(file: Blob, maxSide = 1200): Promise<string> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
    if (k === 1 && file.type === 'image/png') return bytesToBase64(new Uint8Array(await file.arrayBuffer()))
    const w = Math.max(1, Math.round(bmp.width * k))
    const h = Math.max(1, Math.round(bmp.height * k))
    const c = new OffscreenCanvas(w, h)
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bmp, 0, 0, w, h)
    const png = await c.convertToBlob({ type: 'image/png' })
    return bytesToBase64(new Uint8Array(await png.arrayBuffer()))
  } finally {
    bmp.close()
  }
}

/** Natural size of a decoded image, or null while it decodes. */
export function imageSize(data: string): { width: number; height: number } | null {
  const g = grayImage(data)
  return g && !(g instanceof Error) ? { width: g.width, height: g.height } : null
}

/** Scales a grayscale image to w×h dots and converts it to 1 bit. 1 = black. */
export function toMono(src: GrayImage, w: number, h: number, threshold: number, mode: DitherMode, invert: boolean): Uint8Array {
  const lum = new Float32Array(w * h)
  const sx = src.width / w
  const sy = src.height / h
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * sy)
    const y1 = Math.min(src.height, Math.max(y0 + 1, Math.floor((y + 1) * sy)))
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * sx)
      const x1 = Math.min(src.width, Math.max(x0 + 1, Math.floor((x + 1) * sx)))
      let sum = 0
      let n = 0
      for (let yy = y0; yy < y1; yy++) {
        const row = yy * src.width
        for (let xx = x0; xx < x1; xx++) {
          sum += src.pixels[row + xx]
          n++
        }
      }
      const v = n > 0 ? sum / n : 255
      lum[y * w + x] = invert ? 255 - v : v
    }
  }

  const black = new Uint8Array(w * h)
  const t = threshold
  const spread = (x: number, y: number, e: number) => {
    if (x < 0 || x >= w || y >= h) return
    lum[y * w + x] += e
  }
  if (mode === 'Threshold') {
    for (let i = 0; i < lum.length; i++) black[i] = lum[i] < t ? 1 : 0
  } else if (mode === 'FloydSteinberg') {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        const old = lum[i]
        const b = old < t
        black[i] = b ? 1 : 0
        const err = old - (b ? 0 : 255)
        spread(x + 1, y, (err * 7) / 16)
        spread(x - 1, y + 1, (err * 3) / 16)
        spread(x, y + 1, (err * 5) / 16)
        spread(x + 1, y + 1, err / 16)
      }
  } else {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        const old = lum[i]
        const b = old < t
        black[i] = b ? 1 : 0
        const e = (old - (b ? 0 : 255)) / 8
        spread(x + 1, y, e)
        spread(x + 2, y, e)
        spread(x - 1, y + 1, e)
        spread(x, y + 1, e)
        spread(x + 1, y + 1, e)
        spread(x, y + 2, e)
      }
  }
  return black
}

const monoCache = new Map<string, HTMLCanvasElement | OffscreenCanvas>()

/** 1-bit version of an image at w×h dots, as a canvas (black on transparent), cached. */
export function monoBitmap(
  data: string,
  src: GrayImage,
  w: number,
  h: number,
  threshold: number,
  mode: DitherMode,
  invert: boolean,
): OffscreenCanvas | HTMLCanvasElement {
  const key = `${data.length}|${data.slice(0, 64)}|${data.slice(-64)}|${w}|${h}|${threshold}|${mode}|${invert}`
  const hit = monoCache.get(key)
  if (hit) return hit
  if (monoCache.size > 60) monoCache.clear()
  const mono = toMono(src, w, h, threshold, mode, invert)
  const c = new OffscreenCanvas(w, h)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(w, h)
  for (let i = 0; i < mono.length; i++) if (mono[i]) img.data[i * 4 + 3] = 255
  ctx.putImageData(img, 0, 0)
  monoCache.set(key, c)
  return c
}
