// The open document, selection, undo history and autosave. One editor per page.
import { computed, ref, shallowRef, watch } from 'vue'
import { get as idbGet, set as idbSet } from 'idb-keyval'
import type { LabelDoc, LabelElement } from '../model/types'
import { clampLabel, cloneElement, createText, newDoc, parseDoc, serializeDoc, minSize } from '../model/document'
import { D110, type PrinterModel } from '../niimbot/models'
import { printBand } from '../render/raster'
import { settings } from './settings'

export const model = shallowRef<PrinterModel>(D110)

export const doc = ref<LabelDoc>(newDoc(settings.widthMm, settings.heightMm))
export const selectedId = ref<number | null>(null)
export const selected = computed<LabelElement | null>(
  () => doc.value.elements.find((e) => e.id === selectedId.value) ?? null,
)

/** Name shown in the title (library entry name or file name). */
export const docName = ref<string | null>(null)
/** Id in "My labels", when the document was saved there. */
export const libraryId = ref<string | null>(null)
/** File it was opened from / saved to (desktop Chrome only). */
export const fileHandle = shallowRef<FileSystemFileHandle | null>(null)
/** A brand-new document nobody has touched yet (it may adopt the roll's remembered size). */
export const untouched = ref(true)

export const previewMode = ref(false)

// ---------------- geometry helpers ----------------

export const dpm = () => model.value.dotsPerMm
export const quantize = (mm: number) => Math.round(mm * dpm()) / dpm()

/** Printable band across the label in mm (the head is narrower than some labels). */
export function bandMm(): { top: number; height: number } {
  const h = Math.round(doc.value.heightMm * dpm())
  const b = printBand(h, model.value)
  return { top: b.top / dpm(), height: b.count / dpm() }
}

// ---------------- history ----------------

const LIMIT = 200
const imagePool = new Map<string, string>()
const poolKeys = new Map<string, string>()
function intern(data: string): string {
  if (!data) return ''
  let k = poolKeys.get(data)
  if (!k) {
    k = `@img${poolKeys.size}`
    poolKeys.set(data, k)
    imagePool.set(k, data)
  }
  return k
}

function snapshot(): string {
  const d = doc.value
  return JSON.stringify({
    w: d.widthMm,
    h: d.heightMm,
    pm: d.printerModel,
    els: d.elements.map((e) => (e.type === 'image' ? { ...e, data: intern(e.data) } : e)),
  })
}

function restore(s: string) {
  const o = JSON.parse(s) as { w: number; h: number; pm: string | null; els: LabelElement[] }
  const d = doc.value
  d.widthMm = o.w
  d.heightMm = o.h
  d.printerModel = o.pm
  d.elements = o.els.map((e) => (e.type === 'image' ? { ...e, data: imagePool.get(e.data) ?? '' } : e))
  if (!d.elements.some((e) => e.id === selectedId.value)) selectedId.value = null
}

let stack: string[] = []
let index = -1
let savedSnap = ''
let commitTimer: ReturnType<typeof setTimeout> | undefined
let gesture = false
const historyVersion = ref(0)

export const canUndo = computed(() => historyVersion.value >= 0 && index > 0)
export const canRedo = computed(() => historyVersion.value >= 0 && index < stack.length - 1)
export const dirty = computed(() => historyVersion.value >= 0 && stack[index] !== savedSnap)

function resetHistory() {
  clearTimeout(commitTimer)
  stack = [snapshot()]
  index = 0
  savedSnap = stack[0]
  historyVersion.value++
}

/** Records the current state as an undo step (if it changed). */
export function commit(): void {
  clearTimeout(commitTimer)
  commitTimer = undefined
  if (gesture) return
  const s = snapshot()
  if (s === stack[index]) return
  stack = stack.slice(0, index + 1)
  stack.push(s)
  if (stack.length > LIMIT) stack.shift()
  index = stack.length - 1
  untouched.value = false
  historyVersion.value++
}

watch(
  doc,
  () => {
    if (gesture) return
    clearTimeout(commitTimer)
    commitTimer = setTimeout(commit, 450)
  },
  { deep: true },
)

/** Runs a structural edit as its own undo step. */
export function step(fn: () => void): void {
  commit()
  fn()
  commit()
}

/** Pointer gestures (drag, resize) become one undo step when they end. */
export function beginGesture() {
  commit()
  gesture = true
}
export function endGesture() {
  gesture = false
  commit()
}

export function undo() {
  commit()
  if (index <= 0) return
  index--
  restore(stack[index])
  historyVersion.value++
}

export function redo() {
  commit()
  if (index >= stack.length - 1) return
  index++
  restore(stack[index])
  historyVersion.value++
}

export function markSaved() {
  commit()
  savedSnap = stack[index]
  historyVersion.value++
}

// ---------------- documents ----------------

function defaultTextFor(d: LabelDoc) {
  const band = bandMm()
  return createText({ text: 'Label', x: 1, y: band.top + 0.5, width: d.widthMm - 2, height: band.height - 1 })
}

export function newDocument(widthMm = settings.widthMm, heightMm = settings.heightMm) {
  const d = newDoc(widthMm, heightMm)
  doc.value = d
  d.elements.push(defaultTextFor(d))
  selectedId.value = null
  docName.value = null
  libraryId.value = null
  fileHandle.value = null
  untouched.value = true
  resetHistory()
}

export function loadDocument(
  d: LabelDoc,
  meta: { name?: string | null; libraryId?: string | null; handle?: FileSystemFileHandle | null } = {},
) {
  doc.value = d
  selectedId.value = null
  docName.value = meta.name ?? null
  libraryId.value = meta.libraryId ?? null
  fileHandle.value = meta.handle ?? null
  untouched.value = false
  resetHistory()
}

export function setLabelSize(w: number, h: number) {
  step(() => {
    doc.value.widthMm = clampLabel(w, 'w')
    doc.value.heightMm = clampLabel(h, 'h')
  })
  settings.widthMm = doc.value.widthMm
  settings.heightMm = doc.value.heightMm
}

// ---------------- element operations ----------------

export function addElement(e: LabelElement) {
  step(() => {
    doc.value.elements.push(e)
    selectedId.value = e.id
  })
}

export function addElements(els: LabelElement[]) {
  if (!els.length) return
  step(() => {
    doc.value.elements.push(...els)
    selectedId.value = els[els.length - 1].id
  })
}

export function deleteSelected() {
  const e = selected.value
  if (!e) return
  step(() => {
    doc.value.elements = doc.value.elements.filter((x) => x.id !== e.id)
    selectedId.value = null
  })
}

export function duplicateSelected() {
  const e = selected.value
  if (!e) return
  const c = cloneElement(e)
  c.locked = false
  const off = 1
  c.x = quantize(Math.min(c.x + off, Math.max(0, doc.value.widthMm - c.width)))
  c.y = quantize(Math.min(c.y + off, Math.max(0, doc.value.heightMm - c.height)))
  if (c.x === e.x && c.y === e.y) {
    c.x = quantize(Math.max(0, c.x - off))
    c.y = quantize(Math.max(0, c.y - off))
  }
  addElement(c)
}

export type Reorder = 'up' | 'down' | 'top' | 'bottom'
export function reorder(id: number, how: Reorder) {
  const els = doc.value.elements
  const i = els.findIndex((e) => e.id === id)
  if (i < 0) return
  const j = how === 'up' ? i + 1 : how === 'down' ? i - 1 : how === 'top' ? els.length - 1 : 0
  if (j < 0 || j >= els.length || j === i) return
  step(() => {
    const [e] = els.splice(i, 1)
    els.splice(j, 0, e)
  })
}

export type Align = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom' | 'center' | 'fill'
/** Aligns the selection to the label (vertically to the printable band). */
export function alignSelected(how: Align) {
  const e = selected.value
  if (!e || e.locked) return
  const W = doc.value.widthMm
  const band = bandMm()
  step(() => {
    switch (how) {
      case 'left': e.x = 0; break
      case 'right': e.x = W - e.width; break
      case 'hcenter': e.x = (W - e.width) / 2; break
      case 'top': e.y = band.top; break
      case 'bottom': e.y = band.top + band.height - e.height; break
      case 'vcenter': e.y = band.top + (band.height - e.height) / 2; break
      case 'center':
        e.x = (W - e.width) / 2
        e.y = band.top + (band.height - e.height) / 2
        break
      case 'fill':
        if (e.type === 'matrix') {
          const s = Math.min(W, band.height)
          e.width = e.height = s
          e.x = (W - s) / 2
          e.y = band.top + (band.height - s) / 2
        } else {
          e.x = 0
          e.y = band.top
          e.width = W
          e.height = band.height
        }
        break
    }
    e.x = quantize(e.x)
    e.y = quantize(e.y)
  })
}

export function nudgeSelected(dx: number, dy: number) {
  const e = selected.value
  if (!e || e.locked) return
  e.x = quantize(e.x + dx)
  e.y = quantize(e.y + dy)
}

export function setGeometry(e: LabelElement, g: Partial<Pick<LabelElement, 'x' | 'y' | 'width' | 'height'>>) {
  if (g.x !== undefined) e.x = g.x
  if (g.y !== undefined) e.y = g.y
  if (g.width !== undefined) e.width = Math.max(minSize(e), g.width)
  if (g.height !== undefined) e.height = Math.max(minSize(e), g.height)
}

/** A sensible spot for a new element of the given size: centred in the printable band. */
export function placeNew(width: number, height: number): Pick<LabelElement, 'x' | 'y' | 'width' | 'height'> {
  const W = doc.value.widthMm
  const band = bandMm()
  const w = Math.min(width, W)
  const h = Math.min(height, band.height)
  return { x: quantize((W - w) / 2), y: quantize(band.top + (band.height - h) / 2), width: quantize(w), height: quantize(h) }
}

// ---------------- autosave ----------------

const AUTOSAVE = 'webniim:current'
interface Autosave {
  json: string
  name: string | null
  libraryId: string | null
  handle: FileSystemFileHandle | null
  dirty: boolean
}
let autosaveTimer: ReturnType<typeof setTimeout> | undefined

watch(historyVersion, () => {
  clearTimeout(autosaveTimer)
  autosaveTimer = setTimeout(() => {
    const data: Autosave = {
      json: serializeDoc(doc.value, 0),
      name: docName.value,
      libraryId: libraryId.value,
      handle: fileHandle.value,
      dirty: dirty.value,
    }
    idbSet(AUTOSAVE, data).catch(() => {
      /* storage full or unavailable: nothing to do */
    })
  }, 600)
})

/** Restores the last session's document; returns false if there was none. */
export async function restoreAutosave(): Promise<boolean> {
  try {
    const a = (await idbGet(AUTOSAVE)) as Autosave | undefined
    if (!a?.json) return false
    const d = parseDoc(a.json)
    loadDocument(d, { name: a.name, libraryId: a.libraryId, handle: a.handle })
    if (a.dirty) {
      // keep the "unsaved" state across reloads
      savedSnap = ''
      historyVersion.value++
    }
    return true
  } catch {
    return false
  }
}

// start with a fresh document until the autosave (if any) is restored
newDocument()
