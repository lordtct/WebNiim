import { reactive, watch } from 'vue'

export interface Settings {
  density: number
  copies: number
  rotate180: boolean
  snap: boolean
  /** label size for new documents */
  widthMm: number
  heightMm: number
  /** roll RFID barcode → label size last used with it */
  rollSizes: Record<string, { w: number; h: number }>
  counterStart: number
}

const KEY = 'webniim.settings'
const defaults: Settings = {
  density: 3,
  copies: 1,
  rotate180: false,
  snap: true,
  widthMm: 30,
  heightMm: 15,
  rollSizes: {},
  counterStart: 1,
}

function load(): Settings {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return { ...defaults }
  }
}

export const settings = reactive<Settings>(load())
watch(settings, (v) => localStorage.setItem(KEY, JSON.stringify(v)), { deep: true })
