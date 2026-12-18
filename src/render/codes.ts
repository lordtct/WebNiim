// Barcode / 2D code encoding via bwip-js, returning bare module grids (no quiet zone) so the
// renderer can size every module to a whole number of printer dots.
import type { BarcodeKind, MatrixKind, QrEcc } from '../model/types'

type Bwip = typeof import('bwip-js/browser')
let bwip: Bwip | null = null
let loading: Promise<Bwip> | null = null
const listeners = new Set<() => void>()

/** Loads the (large) encoder on demand. */
export function loadCodes(): Promise<Bwip> {
  if (bwip) return Promise.resolve(bwip)
  loading ??= import('bwip-js/browser').then((m) => {
    bwip = (m.default ?? m) as Bwip
    listeners.forEach((f) => f())
    return bwip
  })
  return loading
}
export const codesReady = (): boolean => bwip !== null
export const onCodesReady = (f: () => void) => listeners.add(f)

export class CodeError extends Error {}
export class CodesLoading extends Error {
  constructor() {
    super('Loading barcode engine…')
  }
}

export interface LinearCode {
  bars: boolean[]
  /** human-readable text (with check digit where the symbology has one) */
  text: string
}
export interface MatrixCode {
  cols: number
  rows: number
  cells: Uint8Array // row-major, 1 = dark
}

const cache = new Map<string, LinearCode | MatrixCode | CodeError>()
function cached<T extends LinearCode | MatrixCode>(key: string, make: () => T): T {
  const hit = cache.get(key)
  if (hit instanceof CodeError) throw hit
  if (hit) return hit as T
  if (cache.size > 300) cache.clear()
  try {
    const v = make()
    cache.set(key, v)
    return v
  } catch (e) {
    if (e instanceof CodesLoading) throw e
    const err = e instanceof CodeError ? e : new CodeError(cleanMessage(e))
    cache.set(key, err)
    throw err
  }
}

function cleanMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e)
  return m.replace(/^bwipp\.\w+#\d+:\s*/, '')
}

/** GS1 mod-10 check digit for EAN/UPC data digits. */
export function gtinCheckDigit(digits: string): number {
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    const d = digits.charCodeAt(digits.length - 1 - i) - 48
    sum += i % 2 === 0 ? d * 3 : d
  }
  return (10 - (sum % 10)) % 10
}

function gtin(content: string, name: string, dataLen: number): string {
  if (!/^\d+$/.test(content) || (content.length !== dataLen && content.length !== dataLen + 1))
    throw new CodeError(`${name} needs ${dataLen} digits (or ${dataLen + 1} with a valid check digit).`)
  const check = gtinCheckDigit(content.slice(0, dataLen))
  if (content.length === dataLen + 1 && Number(content[dataLen]) !== check)
    throw new CodeError(`${name}: wrong check digit. The last digit should be ${check}.`)
  return content.slice(0, dataLen) + check
}

function sbsToBars(sbs: number[]): boolean[] {
  const bars: boolean[] = []
  sbs.forEach((w, i) => {
    for (let k = 0; k < Math.round(w); k++) bars.push(i % 2 === 0)
  })
  // trim any quiet zone
  const a = bars.indexOf(true)
  const b = bars.lastIndexOf(true)
  return a < 0 ? bars : bars.slice(a, b + 1)
}

export function linear(content: string, kind: BarcodeKind): LinearCode {
  if (!content) throw new CodeError('Barcode is empty.')
  return cached(`L|${kind}|${content}`, () => {
    if (!bwip) throw new CodesLoading()
    let bcid: string
    let text = content
    let data = content
    switch (kind) {
      case 'Ean13':
        bcid = 'ean13'
        data = text = gtin(content, 'EAN-13', 12)
        break
      case 'Ean8':
        bcid = 'ean8'
        data = text = gtin(content, 'EAN-8', 7)
        break
      case 'UpcA':
        bcid = 'upca'
        data = text = gtin(content, 'UPC-A', 11)
        break
      case 'Itf':
        if (!/^\d+$/.test(content) || content.length % 2 !== 0) throw new CodeError('ITF needs an even number of digits.')
        bcid = 'interleaved2of5'
        break
      case 'Code39':
        if (!/^[0-9A-Z\-. $/+%]+$/.test(content))
          throw new CodeError('Code 39 allows A–Z, 0–9, space and - . $ / + %.')
        bcid = 'code39'
        break
      default:
        if (/[^\x20-\x7e]/.test(content)) throw new CodeError('Code 128 here supports plain ASCII characters only.')
        bcid = 'code128'
    }
    const raw = bwip.raw({ bcid, text: data }) as { sbs?: number[] }[]
    const sbs = raw[0]?.sbs
    if (!sbs) throw new CodeError('Encoder returned nothing.')
    return { bars: sbsToBars(sbs), text }
  })
}

/** UTF-8 bytes as a binary string (what the encoder expects). */
function utf8Binary(s: string): string {
  return Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join('')
}

export function matrix(content: string, kind: MatrixKind, ecc: QrEcc): MatrixCode {
  if (!content) throw new CodeError('Code is empty.')
  return cached(`M|${kind}|${ecc}|${content}`, () => {
    if (!bwip) throw new CodesLoading()
    const ascii = !/[^\x00-\x7f]/.test(content)
    // Non-ASCII text is sent as UTF-8 with an ECI marker so scanners decode it correctly.
    const text = ascii ? content : '^ECI000026' + utf8Binary(content).replace(/\^/g, '^094')
    const opts: Record<string, unknown> = ascii ? {} : { parse: true }
    if (kind === 'QrCode') opts.eclevel = ecc
    let raw: { pixs?: number[]; pixx?: number; pixy?: number }[]
    try {
      raw = bwip.raw({ bcid: kind === 'QrCode' ? 'qrcode' : 'datamatrix', text, ...opts }) as typeof raw
    } catch (e) {
      const m = cleanMessage(e)
      throw new CodeError(/too long|exceed|capacity|fit/i.test(m) ? 'Too much data for this code.' : `Can’t encode: ${m}`)
    }
    const r = raw[0]
    if (!r?.pixs || !r.pixx || !r.pixy) throw new CodeError('Encoder returned nothing.')
    // crop to the bounding box of dark modules (removes any quiet zone)
    let minX = r.pixx, minY = r.pixy, maxX = -1, maxY = -1
    for (let y = 0; y < r.pixy; y++)
      for (let x = 0; x < r.pixx; x++)
        if (r.pixs[y * r.pixx + x]) {
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
    if (maxX < 0) throw new CodeError('Encoder produced an empty code.')
    const cols = maxX - minX + 1
    const rows = maxY - minY + 1
    const cells = new Uint8Array(cols * rows)
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) cells[y * cols + x] = r.pixs[(y + minY) * r.pixx + x + minX] ? 1 : 0
    return { cols, rows, cells }
  })
}
