// User-level commands shared by the toolbar, menus and keyboard shortcuts.
import { ref } from 'vue'
import {
  createBarcode,
  createImage,
  createMatrix,
  createShape,
  createText,
  elementFromJson,
  LabelFileError,
  parseDoc,
  serializeDoc,
  serializeElements,
  cloneElement,
} from '../model/document'
import type { LabelElement, ShapeKind } from '../model/types'
import { notify, errorText } from '../composables/useToast'
import { promptDialog, showDialog } from '../composables/useDialog'
import { renderDocument } from '../render/document'
import { imageSize, normalizeForStorage } from '../render/images'
import { rasterToPng, rasterToDataUrl } from '../render/raster'
import { VariableContext } from '../render/variables'
import {
  addElement,
  addElements,
  bandMm,
  deleteSelected,
  dirty,
  doc,
  docName,
  fileHandle,
  libraryId,
  loadDocument,
  markSaved,
  model,
  newDocument,
  placeNew,
  quantize,
  selected,
  selectedId,
  step,
} from './store'
import { PickerCancelled, download, openLabelFile, pickWithInput, safeFileName, saveLabelFileAs, writeToHandle } from './files'
import { existsInLibrary, loadFromLibrary, saveToLibrary } from './library'
import { editorVars } from './printing'

/** Shown by the app shell; set to true to open the "Open label" dialog. */
export const openDialogVisible = ref(false)

// ---------------- adding ----------------

const overlaps = (a: LabelElement, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/**
 * Adds an element and, where it lands on text, shrinks that text out of the way
 * (text + QR side by side, text over a barcode…). One undo step.
 */
function addMakingRoom(n: LabelElement) {
  step(() => {
    for (const e of doc.value.elements) {
      if (e.type !== 'text' || e.locked || !overlaps(e, n)) continue
      if (n.x >= e.x + e.width * 0.25 && n.x - 0.5 - e.x >= 4) {
        e.width = quantize(n.x - 0.5 - e.x) // new item on the right
      } else if (n.x + n.width <= e.x + e.width * 0.75 && e.x + e.width - (n.x + n.width + 0.5) >= 4) {
        const left = quantize(n.x + n.width + 0.5) // new item on the left
        e.width = quantize(e.x + e.width - left)
        e.x = left
      } else if (n.y >= e.y + e.height * 0.25 && n.y - 0.3 - e.y >= 2) {
        e.height = quantize(n.y - 0.3 - e.y) // new item below
      }
    }
    doc.value.elements.push(n)
    selectedId.value = n.id
  })
}

export function addText(text = 'Text') {
  const band = bandMm()
  const g = placeNew(Math.min(doc.value.widthMm - 2, 24), Math.min(band.height - 1, 6))
  addElement(createText({ ...g, text }))
}

export function addBarcode() {
  const band = bandMm()
  const W = doc.value.widthMm
  const hasText = doc.value.elements.some((e) => e.type === 'text' && !e.locked)
  // under existing text, or filling the printable area
  const h = hasText ? Math.max(5, band.height * 0.6) : band.height - 1
  const y = hasText ? band.top + band.height - h : band.top + 0.5
  addMakingRoom(createBarcode({ x: 1, y: quantize(y), width: quantize(W - 2), height: quantize(h - (hasText ? 0.25 : 0)) }))
}

export function addMatrix() {
  const band = bandMm()
  const W = doc.value.widthMm
  const s = quantize(Math.min(band.height - 0.5, W - 1))
  // at the right-hand end, like most text + QR labels
  addMakingRoom(createMatrix({ x: quantize(W - s - 0.5), y: quantize(band.top + (band.height - s) / 2), width: s, height: s }))
}

export function addShape(shape: ShapeKind = 'Rectangle') {
  const band = bandMm()
  const W = doc.value.widthMm
  const g =
    shape === 'HorizontalLine'
      ? placeNew(W - 2, 1)
      : shape === 'VerticalLine'
        ? placeNew(1, band.height - 1)
        : placeNew(Math.min(W - 2, 12), band.height - 2)
  addElement(createShape({ ...g, shape }))
}

/** Adds an image from a file/blob, sized to fit the printable band. */
export async function addImageFromBlob(blob: Blob, name: string | null, replace?: LabelElement) {
  let data: string
  try {
    data = await normalizeForStorage(blob)
  } catch {
    return notify('error', 'Can’t read this image', 'Use a PNG, JPEG, GIF, WebP or BMP file.')
  }
  // wait for the size so the element gets the right shape
  let size = imageSize(data)
  for (let i = 0; i < 50 && !size; i++) {
    await new Promise((r) => setTimeout(r, 20))
    size = imageSize(data)
  }
  if (replace && replace.type === 'image') {
    step(() => {
      replace.data = data
      replace.sourceName = name
    })
    return
  }
  const band = bandMm()
  const W = doc.value.widthMm
  const aspect = size ? size.width / size.height : 1
  let h = band.height - 0.5
  let w = h * aspect
  if (w > W - 1) {
    w = W - 1
    h = w / aspect
  }
  // a logo goes at the left end when the label has text; otherwise centred
  const hasText = doc.value.elements.some((e) => e.type === 'text' && !e.locked)
  const g = placeNew(w, h)
  if (hasText && w < W * 0.6) g.x = 0.5
  addMakingRoom(createImage({ ...g, data, sourceName: name }))
}

export async function pickImage(replace?: LabelElement) {
  const [file] = await pickWithInput('image/*')
  if (file) await addImageFromBlob(file, file.name, replace)
}

// ---------------- documents ----------------

/** Asks what to do with unsaved changes. Returns false if the user cancelled. */
export async function confirmDiscard(): Promise<boolean> {
  if (!dirty.value) return true
  const r = await showDialog({
    title: 'Save changes?',
    text: `“${docName.value ?? 'Untitled'}” has changes that haven’t been saved.`,
    cancelValue: 'cancel',
    buttons: [
      { label: 'Cancel', value: 'cancel' },
      { label: 'Don’t save', value: 'discard', kind: 'danger' },
      { label: 'Save', value: 'save', kind: 'primary' },
    ],
  })
  if (r.value === 'cancel') return false
  if (r.value === 'save') return await save()
  return true
}

export async function newLabel() {
  if (!(await confirmDiscard())) return
  newDocument()
}

export async function openFromFile() {
  if (!(await confirmDiscard())) return
  try {
    const f = await openLabelFile()
    const d = parseDoc(f.text)
    loadDocument(d, { name: f.name.replace(/\.(nlbl|json)$/i, ''), handle: f.handle })
    openDialogVisible.value = false
  } catch (e) {
    if (e instanceof PickerCancelled) return
    notify('error', 'Can’t open this file', e instanceof LabelFileError ? e.message : errorText(e))
  }
}

export async function openFromLibrary(id: string, name: string) {
  if (!(await confirmDiscard())) return
  const json = await loadFromLibrary(id)
  if (!json) return notify('error', 'This label no longer exists')
  try {
    loadDocument(parseDoc(json), { name, libraryId: id })
    openDialogVisible.value = false
  } catch (e) {
    notify('error', 'Can’t open this label', errorText(e))
  }
}

function thumbnail(): string {
  try {
    const out = renderDocument(doc.value, model.value, editorVars.value)
    return rasterToDataUrl(out.raster)
  } catch {
    return ''
  }
}

async function saveLibraryCopy(id: string | null, name: string): Promise<string> {
  return saveToLibrary(id, { name, widthMm: doc.value.widthMm, heightMm: doc.value.heightMm, thumb: thumbnail() }, serializeDoc(doc.value))
}

/** Save: to the file it came from (desktop), otherwise to My labels. Returns false if cancelled. */
export async function save(): Promise<boolean> {
  try {
    if (fileHandle.value) {
      const ok = await writeToHandle(fileHandle.value, serializeDoc(doc.value))
      if (!ok) return saveAs()
      markSaved()
      notify('success', `Saved ${fileHandle.value.name}`)
      return true
    }
    if (libraryId.value && (await existsInLibrary(libraryId.value))) {
      await saveLibraryCopy(libraryId.value, docName.value ?? 'Untitled')
      markSaved()
      notify('success', 'Saved to My labels')
      return true
    }
    return await saveToMyLabels()
  } catch (e) {
    notify('error', 'Saving failed', errorText(e))
    return false
  }
}

/** Saves a (new) copy in My labels under a name. */
export async function saveToMyLabels(): Promise<boolean> {
  const name = await promptDialog('Save to My labels', docName.value ?? suggestName(), 'Save', 'Name')
  if (!name) return false
  libraryId.value = await saveLibraryCopy(null, name)
  docName.value = name
  fileHandle.value = null
  markSaved()
  notify('success', `Saved “${name}” to My labels`)
  return true
}

/** Save as a .nlbl file (file picker on desktop, download elsewhere). */
export async function saveAs(): Promise<boolean> {
  try {
    const handle = await saveLabelFileAs(safeFileName(docName.value ?? suggestName()), serializeDoc(doc.value))
    if (handle) {
      fileHandle.value = handle
      libraryId.value = null
      docName.value = handle.name.replace(/\.nlbl$/i, '')
      markSaved()
      notify('success', `Saved ${handle.name}`)
    } else {
      notify('success', 'Label file downloaded')
    }
    return true
  } catch (e) {
    if (e instanceof PickerCancelled) return false
    notify('error', 'Saving failed', errorText(e))
    return false
  }
}

function suggestName(): string {
  const t = doc.value.elements.find((e) => e.type === 'text' && e.text.trim())
  return t && t.type === 'text' ? new VariableContext().apply(t.text).replace(/\s+/g, ' ').trim().slice(0, 40) : 'Label'
}

export async function exportPng() {
  const out = renderDocument(doc.value, model.value, editorVars.value)
  if (out.errors.length) notify('warning', 'Exported with problems', out.errors.join(' · '))
  download(await rasterToPng(out.raster), `${safeFileName(docName.value ?? suggestName())}.png`)
}

// ---------------- clipboard ----------------

const MARKER = 'webniim-elements:'
let internalClipboard: string | null = null

export function copySelection(ev?: ClipboardEvent): boolean {
  const e = selected.value
  if (!e) return false
  const json = serializeElements([e])
  internalClipboard = json
  if (ev?.clipboardData) {
    ev.clipboardData.setData('text/plain', MARKER + json)
    ev.preventDefault()
  } else {
    navigator.clipboard?.writeText(MARKER + json).catch(() => {})
  }
  return true
}

export function cutSelection(ev?: ClipboardEvent) {
  if (copySelection(ev)) deleteSelected()
}

function pasteElementsJson(json: string): boolean {
  let arr: unknown
  try {
    arr = JSON.parse(json)
  } catch {
    return false
  }
  if (!Array.isArray(arr)) return false
  const els = arr.map(elementFromJson).filter((e): e is LabelElement => e !== null).map(cloneElement)
  if (!els.length) return false
  for (const e of els) {
    e.x = quantize(Math.min(e.x + 1, Math.max(0, doc.value.widthMm - e.width)))
    e.y = quantize(Math.min(e.y + 1, Math.max(0, doc.value.heightMm - e.height)))
  }
  addElements(els)
  return true
}

/** Handles a paste: our own elements, an image, or text (becomes a text element). */
export async function pasteFromEvent(ev: ClipboardEvent) {
  const dt = ev.clipboardData
  if (!dt) return
  const img = Array.from(dt.files).find((f) => f.type.startsWith('image/'))
  if (img) {
    ev.preventDefault()
    await addImageFromBlob(img, img.name && img.name !== 'image.png' ? img.name : 'Pasted image')
    return
  }
  const text = dt.getData('text/plain')
  if (text.startsWith(MARKER) && pasteElementsJson(text.slice(MARKER.length))) {
    ev.preventDefault()
    return
  }
  if (text.trim()) {
    ev.preventDefault()
    addText(text.trim())
  } else if (internalClipboard) {
    ev.preventDefault()
    pasteElementsJson(internalClipboard)
  }
}

export function toggleLock() {
  const e = selected.value
  if (!e) return
  step(() => {
    e.locked = !e.locked
  })
}
