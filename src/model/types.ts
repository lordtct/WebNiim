// Label document model. Property names and enum values match NiimPrintX.WinUI's .nlbl JSON,
// so files can move between the desktop app and WebNiim.

export type HAlign = 'Left' | 'Center' | 'Right'
export type VAlign = 'Top' | 'Center' | 'Bottom'
export type BarcodeKind = 'Code128' | 'Code39' | 'Ean13' | 'Ean8' | 'UpcA' | 'Itf'
export type MatrixKind = 'QrCode' | 'DataMatrix'
export type QrEcc = 'L' | 'M' | 'Q' | 'H'
export type DitherMode = 'Threshold' | 'FloydSteinberg' | 'Atkinson'
export type ShapeKind = 'Rectangle' | 'Ellipse' | 'HorizontalLine' | 'VerticalLine'

export const BARCODE_KINDS: { value: BarcodeKind; label: string }[] = [
  { value: 'Code128', label: 'Code 128' },
  { value: 'Code39', label: 'Code 39' },
  { value: 'Ean13', label: 'EAN-13' },
  { value: 'Ean8', label: 'EAN-8' },
  { value: 'UpcA', label: 'UPC-A' },
  { value: 'Itf', label: 'ITF (2 of 5)' },
]
export const MATRIX_KINDS: { value: MatrixKind; label: string }[] = [
  { value: 'QrCode', label: 'QR code' },
  { value: 'DataMatrix', label: 'DataMatrix' },
]
export const QR_ECC: { value: QrEcc; label: string }[] = [
  { value: 'L', label: 'Low (7 %)' },
  { value: 'M', label: 'Medium (15 %)' },
  { value: 'Q', label: 'Quartile (25 %)' },
  { value: 'H', label: 'High (30 %)' },
]
export const DITHER_MODES: { value: DitherMode; label: string }[] = [
  { value: 'Atkinson', label: 'Atkinson (crisp)' },
  { value: 'FloydSteinberg', label: 'Floyd–Steinberg (smooth)' },
  { value: 'Threshold', label: 'Threshold (no dithering)' },
]
export const SHAPE_KINDS: { value: ShapeKind; label: string }[] = [
  { value: 'Rectangle', label: 'Rectangle' },
  { value: 'Ellipse', label: 'Ellipse' },
  { value: 'HorizontalLine', label: 'Horizontal line' },
  { value: 'VerticalLine', label: 'Vertical line' },
]

interface ElementBase {
  /** Runtime identity only; never written to files. */
  id: number
  /** Geometry in millimetres from the label's top-left corner. */
  x: number
  y: number
  width: number
  height: number
  locked: boolean
}

export interface TextElement extends ElementBase {
  type: 'text'
  text: string
  fontFamily: string
  /** points; used when autoFit is off */
  fontSize: number
  autoFit: boolean
  bold: boolean
  italic: boolean
  underline: boolean
  invert: boolean
  hAlign: HAlign
  vAlign: VAlign
}

export interface BarcodeElement extends ElementBase {
  type: 'barcode'
  content: string
  format: BarcodeKind
  showText: boolean
}

export interface MatrixElement extends ElementBase {
  type: 'matrix'
  content: string
  format: MatrixKind
  errorCorrection: QrEcc
}

export interface ImageElement extends ElementBase {
  type: 'image'
  /** Encoded image (PNG/JPEG…) as base64, like the desktop app's byte[]. */
  data: string
  threshold: number
  dither: DitherMode
  invert: boolean
  keepAspect: boolean
  sourceName: string | null
}

export interface ShapeElement extends ElementBase {
  type: 'shape'
  shape: ShapeKind
  stroke: number
  filled: boolean
  cornerRadius: number
}

export type LabelElement = TextElement | BarcodeElement | MatrixElement | ImageElement | ShapeElement
export type ElementType = LabelElement['type']

export interface LabelDoc {
  version: number
  widthMm: number
  heightMm: number
  printerModel: string | null
  elements: LabelElement[]
}
