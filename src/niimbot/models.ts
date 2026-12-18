export interface LabelSize {
  width: number // mm, along the feed direction
  height: number // mm, across the print head
}

export interface PrinterModel {
  id: string
  name: string
  /** GET_INFO(DeviceType); 0 = unknown */
  deviceType: number
  dotsPerMm: number
  /** Print head width in dots (across the label). */
  headDots: number
  maxDensity: number
  presets: LabelSize[]
  verified: boolean
}

const dPresets: LabelSize[] = [
  { width: 30, height: 15 },
  { width: 40, height: 12 },
  { width: 50, height: 14 },
  { width: 22, height: 14 },
  { width: 26, height: 15 },
  { width: 30, height: 12 },
  { width: 40, height: 14 },
  { width: 50, height: 15 },
  { width: 75, height: 12 },
  { width: 109, height: 12.5 },
]

export const D110: PrinterModel = {
  id: 'd110',
  name: 'Niimbot D110',
  deviceType: 2304,
  dotsPerMm: 8,
  headDots: 96,
  maxDensity: 3,
  presets: dPresets,
  verified: true,
}

export const D11: PrinterModel = { ...D110, id: 'd11', name: 'Niimbot D11', deviceType: 0, verified: false }

export const MODELS: PrinterModel[] = [D110, D11]

export const modelByDeviceType = (type: number): PrinterModel | undefined =>
  MODELS.find((m) => m.deviceType !== 0 && m.deviceType === type)

export const formatSize = (s: LabelSize): string => `${s.width} × ${s.height} mm`
