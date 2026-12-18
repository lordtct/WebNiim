import type {
  BarcodeElement,
  ElementType,
  ImageElement,
  LabelDoc,
  LabelElement,
  MatrixElement,
  ShapeElement,
  TextElement,
} from './types'
import { BARCODE_KINDS } from './types'

export const FORMAT_VERSION = 1
export const MIN_LABEL = { w: 5, h: 5 }
export const MAX_LABEL = { w: 300, h: 100 }
export const DEFAULT_FONT = 'Roboto'

let nextId = 1
export const newId = (): number => nextId++

export function newDoc(widthMm = 30, heightMm = 15): LabelDoc {
  return { version: FORMAT_VERSION, widthMm, heightMm, printerModel: 'd110', elements: [] }
}

const base = (x = 0, y = 0, width = 10, height = 5) => ({ id: newId(), x, y, width, height, locked: false })

export function createText(init: Partial<TextElement> = {}): TextElement {
  return {
    ...base(),
    type: 'text',
    text: 'Text',
    fontFamily: DEFAULT_FONT,
    fontSize: 12,
    autoFit: true,
    bold: true,
    italic: false,
    underline: false,
    invert: false,
    hAlign: 'Center',
    vAlign: 'Center',
    ...init,
  }
}

export function createBarcode(init: Partial<BarcodeElement> = {}): BarcodeElement {
  return { ...base(), type: 'barcode', content: '12345678', format: 'Code128', showText: true, ...init }
}

export function createMatrix(init: Partial<MatrixElement> = {}): MatrixElement {
  return { ...base(), type: 'matrix', content: 'https://example.com', format: 'QrCode', errorCorrection: 'M', ...init }
}

export function createImage(init: Partial<ImageElement> = {}): ImageElement {
  return {
    ...base(),
    type: 'image',
    data: '',
    threshold: 128,
    dither: 'Atkinson',
    invert: false,
    keepAspect: true,
    sourceName: null,
    ...init,
  }
}

export function createShape(init: Partial<ShapeElement> = {}): ShapeElement {
  return { ...base(), type: 'shape', shape: 'Rectangle', stroke: 0.4, filled: false, cornerRadius: 0, ...init }
}

export const minSize = (e: LabelElement): number => (e.type === 'shape' ? 0.25 : 1)

export function kindName(e: LabelElement): string {
  switch (e.type) {
    case 'text':
      return 'Text'
    case 'barcode':
      return 'Barcode'
    case 'matrix':
      return e.format === 'QrCode' ? 'QR code' : 'DataMatrix'
    case 'image':
      return 'Image'
    case 'shape':
      return 'Shape'
  }
}

export function summary(e: LabelElement): string {
  switch (e.type) {
    case 'text':
      return e.text.trim() ? e.text.replace(/\s*\r?\n\s*/g, ' ') : 'Text'
    case 'barcode':
      return `${BARCODE_KINDS.find((k) => k.value === e.format)?.label ?? e.format}: ${e.content}`
    case 'matrix':
      return e.content
    case 'image':
      return e.sourceName || 'Image'
    case 'shape':
      return { Rectangle: 'Rectangle', Ellipse: 'Ellipse', HorizontalLine: 'Horizontal line', VerticalLine: 'Vertical line' }[e.shape]
  }
}

// ---------------- serialisation ----------------

/** Plain JSON object for a file: `type` first (the desktop app requires it), no runtime ids. */
function elementToJson(e: LabelElement): Record<string, unknown> {
  const { id: _id, type, ...rest } = e
  void _id
  return { type, ...rest }
}

export function serializeDoc(doc: LabelDoc, indent = 2): string {
  return JSON.stringify(
    {
      version: FORMAT_VERSION,
      widthMm: doc.widthMm,
      heightMm: doc.heightMm,
      printerModel: doc.printerModel,
      elements: doc.elements.map(elementToJson),
    },
    null,
    indent,
  )
}

export function serializeElements(els: LabelElement[]): string {
  return JSON.stringify(els.map(elementToJson))
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)
const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d)
function oneOf<T extends string>(v: unknown, allowed: readonly T[], d: T): T {
  if (typeof v !== 'string') return d
  const hit = allowed.find((a) => a.toLowerCase() === v.toLowerCase())
  return hit ?? d
}

/** Builds a valid element from untrusted JSON (a file, the clipboard). Unknown types return null. */
export function elementFromJson(o: unknown): LabelElement | null {
  if (!o || typeof o !== 'object') return null
  const j = o as Record<string, unknown>
  const geo = {
    x: num(j.x, 0),
    y: num(j.y, 0),
    width: Math.max(0.25, num(j.width, 10)),
    height: Math.max(0.25, num(j.height, 5)),
    locked: bool(j.locked, false),
  }
  switch (str(j.type, '').toLowerCase()) {
    case 'text': {
      const d = createText()
      return {
        ...d,
        ...geo,
        text: str(j.text, d.text),
        fontFamily: str(j.fontFamily, d.fontFamily) || DEFAULT_FONT,
        fontSize: Math.max(2, num(j.fontSize, d.fontSize)),
        autoFit: bool(j.autoFit, d.autoFit),
        bold: bool(j.bold, d.bold),
        italic: bool(j.italic, d.italic),
        underline: bool(j.underline, d.underline),
        invert: bool(j.invert, d.invert),
        hAlign: oneOf(j.hAlign, ['Left', 'Center', 'Right'] as const, d.hAlign),
        vAlign: oneOf(j.vAlign, ['Top', 'Center', 'Bottom'] as const, d.vAlign),
      }
    }
    case 'barcode': {
      const d = createBarcode()
      return {
        ...d,
        ...geo,
        content: str(j.content, d.content),
        format: oneOf(j.format, ['Code128', 'Code39', 'Ean13', 'Ean8', 'UpcA', 'Itf'] as const, d.format),
        showText: bool(j.showText, d.showText),
      }
    }
    case 'matrix': {
      const d = createMatrix()
      return {
        ...d,
        ...geo,
        content: str(j.content, d.content),
        format: oneOf(j.format, ['QrCode', 'DataMatrix'] as const, d.format),
        errorCorrection: oneOf(j.errorCorrection, ['L', 'M', 'Q', 'H'] as const, d.errorCorrection),
      }
    }
    case 'image': {
      const d = createImage()
      return {
        ...d,
        ...geo,
        data: str(j.data, ''),
        threshold: Math.min(255, Math.max(0, num(j.threshold, d.threshold))),
        dither: oneOf(j.dither, ['Threshold', 'FloydSteinberg', 'Atkinson'] as const, d.dither),
        invert: bool(j.invert, d.invert),
        keepAspect: bool(j.keepAspect, d.keepAspect),
        sourceName: typeof j.sourceName === 'string' ? j.sourceName : null,
      }
    }
    case 'shape': {
      const d = createShape()
      return {
        ...d,
        ...geo,
        shape: oneOf(j.shape, ['Rectangle', 'Ellipse', 'HorizontalLine', 'VerticalLine'] as const, d.shape),
        stroke: Math.max(0.125, num(j.stroke, d.stroke)),
        filled: bool(j.filled, d.filled),
        cornerRadius: Math.max(0, num(j.cornerRadius, d.cornerRadius)),
      }
    }
    default:
      return null
  }
}

export class LabelFileError extends Error {}

export function parseDoc(json: string): LabelDoc {
  let o: unknown
  try {
    o = JSON.parse(json)
  } catch {
    throw new LabelFileError('This file is not a label (it is not valid JSON).')
  }
  if (!o || typeof o !== 'object' || !Array.isArray((o as { elements?: unknown }).elements))
    throw new LabelFileError('This file is not a label.')
  const j = o as Record<string, unknown>
  return {
    version: FORMAT_VERSION,
    widthMm: clampLabel(num(j.widthMm, 30), 'w'),
    heightMm: clampLabel(num(j.heightMm, 15), 'h'),
    printerModel: typeof j.printerModel === 'string' ? j.printerModel : null,
    elements: (j.elements as unknown[]).map(elementFromJson).filter((e): e is LabelElement => e !== null),
  }
}

export function clampLabel(v: number, axis: 'w' | 'h'): number {
  const lo = axis === 'w' ? MIN_LABEL.w : MIN_LABEL.h
  const hi = axis === 'w' ? MAX_LABEL.w : MAX_LABEL.h
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo
}

/** Deep copy with fresh ids. */
export function cloneElement<T extends LabelElement>(e: T): T {
  return { ...structuredClone(e), id: newId() }
}

export const ELEMENT_TYPES: ElementType[] = ['text', 'barcode', 'matrix', 'image', 'shape']
