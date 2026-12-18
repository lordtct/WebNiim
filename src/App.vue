<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  mdiEyeOutline,
  mdiFitToScreenOutline,
  mdiMagnet,
  mdiMagnifyMinusOutline,
  mdiMagnifyPlusOutline,
  mdiPencilOutline,
  mdiPrinter,
  mdiPrinterOutline,
  mdiRuler,
} from '@mdi/js'
import Icon from './components/Icon.vue'
import TopBar from './components/TopBar.vue'
import AddBar from './components/AddBar.vue'
import LabelCanvas from './components/LabelCanvas.vue'
import PrinterPanel from './components/PrinterPanel.vue'
import PrintPanel from './components/PrintPanel.vue'
import LabelPanel from './components/LabelPanel.vue'
import BatchPanel from './components/BatchPanel.vue'
import PropertiesPanel from './components/PropertiesPanel.vue'
import LayersPanel from './components/LayersPanel.vue'
import OpenDialog from './components/OpenDialog.vue'
import AppDialog from './components/AppDialog.vue'
import Toasts from './components/Toasts.vue'
import { usePrinter } from './composables/usePrinter'
import { showDialog, activeDialog } from './composables/useDialog'
import { notify, errorText } from './composables/useToast'
import { D110 } from './niimbot/models'
import {
  deleteSelected,
  doc,
  duplicateSelected,
  loadDocument,
  model,
  nudgeSelected,
  previewMode,
  redo,
  restoreAutosave,
  selected,
  selectedId,
  undo,
} from './editor/store'
import { settings } from './editor/settings'
import {
  addImageFromBlob,
  confirmDiscard,
  copySelection,
  cutSelection,
  openDialogVisible,
  pasteFromEvent,
  save,
} from './editor/actions'
import { plannedLabels, printDocument } from './editor/printing'
import { parseDoc } from './model/document'
import { loadCodes } from './render/codes'

const pr = usePrinter()
watch(pr.model, (m) => (model.value = m ?? D110), { immediate: true })

// ---------------- layout ----------------

const narrowQuery = window.matchMedia('(max-width: 999px)')
const narrow = ref(narrowQuery.matches)
const onNarrow = (e: MediaQueryListEvent) => (narrow.value = e.matches)
narrowQuery.addEventListener('change', onNarrow)
type Tab = 'edit' | 'label' | 'print'
const tab = ref<Tab>('edit')

// Phone: the label area is as tall as the label needs (no wasted space), within limits,
// and shrinks while the on-screen keyboard is open so the label stays in view while typing.
const vw = ref(window.innerWidth)
const vh = ref(window.innerHeight)
let tallest = window.innerHeight
function onResize() {
  vw.value = window.innerWidth
  vh.value = window.innerHeight
  if (window.innerWidth === lastW) tallest = Math.max(tallest, window.innerHeight)
  else tallest = window.innerHeight // rotated: start over
  lastW = window.innerWidth
}
let lastW = window.innerWidth
window.addEventListener('resize', onResize)
const isTextField = (a: Element | null) =>
  !!a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['checkbox', 'range', 'radio'].includes((a as HTMLInputElement).type)))
const textFocused = ref(false)
const onFocusChange = () => (textFocused.value = isTextField(document.activeElement))
document.addEventListener('focusin', onFocusChange)
document.addEventListener('focusout', () => setTimeout(onFocusChange, 0))
const keyboardOpen = computed(() => narrow.value && textFocused.value && vh.value < tallest * 0.75)
// keep the whole label in view when the keyboard opens or closes
watch(keyboardOpen, (open) =>
  setTimeout(() => {
    canvasRef.value?.fit()
    // the field being typed in goes just below the (now smaller) label
    if (open) (document.activeElement as HTMLElement | null)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, 200),
)
const phoneCanvasH = computed(() => {
  const aspect = doc.value.heightMm / doc.value.widthMm
  const want = (vw.value - 28) * aspect + 28
  const max = keyboardOpen.value ? vh.value * 0.42 : vh.value * 0.36
  return Math.round(Math.max(keyboardOpen.value ? 120 : 170, Math.min(want, max)))
})

const canvasRef = ref<InstanceType<typeof LabelCanvas>>()
const propsRef = ref<InstanceType<typeof PropertiesPanel>>()
const cursor = ref<{ x: number; y: number } | null>(null)
const cursorText = computed(() => {
  const c = cursor.value
  if (!c) return ''
  return `${c.x.toFixed(1)}, ${c.y.toFixed(1)} mm`
})
const zoomPct = computed(() => canvasRef.value?.zoomPct ?? 100)

function onEditText(id: number) {
  selectedId.value = id
  if (narrow.value) tab.value = 'edit'
  propsRef.value?.focusText()
}

// on phones, selecting something shows its properties
watch(selectedId, (id) => {
  if (id !== null && narrow.value) tab.value = 'edit'
})

// ---------------- keyboard & clipboard ----------------

const editable = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  if (!el) return false
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}

function onKey(ev: KeyboardEvent) {
  if (activeDialog.value || openDialogVisible.value) return
  const mod = ev.ctrlKey || ev.metaKey
  const k = ev.key.toLowerCase()
  if (mod && k === 's') {
    ev.preventDefault()
    void save()
    return
  }
  if (mod && k === 'p') {
    ev.preventDefault()
    void printDocument()
    return
  }
  if (mod && k === 'o') {
    ev.preventDefault()
    openDialogVisible.value = true
    return
  }
  if (editable(ev.target)) return
  if (mod && k === 'z' && !ev.shiftKey) {
    ev.preventDefault()
    undo()
  } else if (mod && (k === 'y' || (k === 'z' && ev.shiftKey))) {
    ev.preventDefault()
    redo()
  } else if (mod && k === 'd') {
    ev.preventDefault()
    duplicateSelected()
  } else if (k === 'delete' || k === 'backspace') {
    if (selected.value) {
      ev.preventDefault()
      deleteSelected()
    }
  } else if (k === 'escape') {
    selectedId.value = null
  } else if (k.startsWith('arrow') && selected.value) {
    ev.preventDefault()
    const step = ev.shiftKey ? 1 : 1 / model.value.dotsPerMm
    const dx = k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0
    const dy = k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0
    nudgeSelected(dx, dy)
  }
}

function onCopy(ev: ClipboardEvent) {
  if (!editable(ev.target) && !window.getSelection()?.toString()) copySelection(ev)
}
function onCut(ev: ClipboardEvent) {
  if (!editable(ev.target) && !window.getSelection()?.toString()) cutSelection(ev)
}
function onPaste(ev: ClipboardEvent) {
  if (!editable(ev.target) && !activeDialog.value) void pasteFromEvent(ev)
}

// ---------------- drag & drop ----------------

const dragging = ref(false)
function onDragOver(ev: DragEvent) {
  if (!ev.dataTransfer?.types.includes('Files')) return
  ev.preventDefault()
  dragging.value = true
}
async function onDrop(ev: DragEvent) {
  dragging.value = false
  const f = ev.dataTransfer?.files?.[0]
  if (!f) return
  ev.preventDefault()
  if (/\.(nlbl|json)$/i.test(f.name)) {
    if (!(await confirmDiscard())) return
    try {
      loadDocument(parseDoc(await f.text()), { name: f.name.replace(/\.(nlbl|json)$/i, '') })
    } catch (e) {
      notify('error', 'Can’t open this file', errorText(e))
    }
  } else if (f.type.startsWith('image/')) {
    await addImageFromBlob(f, f.name)
  } else notify('warning', 'Unsupported file', 'Drop an image or a .nlbl label file.')
}

// ---------------- about ----------------

function about() {
  void showDialog({
    title: 'WebNiim',
    text:
      'Label designer for Niimbot printers, running entirely in your browser. Talks to the printer over USB (Web Serial) or Bluetooth (Web Bluetooth). ' +
      'Labels are saved in this browser (My labels) or as .nlbl files that NiimPrintX for Windows opens too. ' +
      'Shortcuts: Ctrl+S save · Ctrl+O open · Ctrl+P print · Ctrl+Z/Y undo/redo · Ctrl+D duplicate · arrows nudge (Shift = 1 mm) · Alt while dragging = no snapping.',
    cancelValue: null,
    buttons: [{ label: 'Close', value: null, kind: 'primary' }],
  })
}

// ---------------- lifecycle ----------------

onMounted(async () => {
  window.addEventListener('keydown', onKey)
  document.addEventListener('copy', onCopy)
  document.addEventListener('cut', onCut)
  document.addEventListener('paste', onPaste)
  await restoreAutosave()
  // installed app opened with a .nlbl file
  const lq = (window as unknown as { launchQueue?: { setConsumer(f: (p: { files: FileSystemFileHandle[] }) => void): void } }).launchQueue
  lq?.setConsumer(async ({ files }) => {
    const handle = files[0]
    if (!handle || !(await confirmDiscard())) return
    try {
      const file = await handle.getFile()
      loadDocument(parseDoc(await file.text()), { name: file.name.replace(/\.(nlbl|json)$/i, ''), handle })
    } catch (e) {
      notify('error', 'Can’t open this file', errorText(e))
    }
  })
  // the barcode engine is big; fetch it while the user looks at the page
  setTimeout(() => void loadCodes(), 300)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  document.removeEventListener('copy', onCopy)
  document.removeEventListener('cut', onCut)
  document.removeEventListener('paste', onPaste)
  narrowQuery.removeEventListener('change', onNarrow)
  window.removeEventListener('resize', onResize)
})

const printLabel = computed(() => {
  if (pr.printing.value) {
    const p = pr.progress.value
    return p && p.total > 1 ? `Printing ${Math.min(p.done + 1, p.total)} of ${p.total}…` : 'Printing…'
  }
  return plannedLabels.value > 1 ? `Print ${plannedLabels.value}` : 'Print'
})
</script>

<template>
  <div
    class="shell"
    :class="{ narrow, typing: keyboardOpen }"
    :style="narrow ? { '--head-h': `${keyboardOpen ? phoneCanvasH : phoneCanvasH + 150}px` } : undefined"
    @dragover="onDragOver"
    @dragleave.self="dragging = false"
    @drop="onDrop"
  >
    <TopBar :compact="narrow" @about="about" />

    <div class="main">
      <!-- left column (desktop) -->
      <aside v-if="!narrow" class="col left">
        <PrinterPanel />
        <PrintPanel />
        <LabelPanel />
        <BatchPanel />
      </aside>

      <!-- editor -->
      <section class="editor">
        <div class="editor-head">
        <div class="canvas-area" :style="narrow ? { height: `${phoneCanvasH}px` } : undefined">
          <LabelCanvas ref="canvasRef" @edit-text="onEditText" @cursor="cursor = $event" />
          <div v-if="dragging" class="drop-hint">Drop an image or a label file</div>
        </div>
        <div v-show="!keyboardOpen" class="statusbar">
          <button
            class="icon-btn"
            :class="{ on: previewMode }"
            :aria-pressed="previewMode"
            title="Print preview (exact dots)"
            aria-label="Print preview"
            @click="previewMode = !previewMode"
          >
            <Icon :path="mdiEyeOutline" :size="18" /><span class="lbl">Preview</span>
          </button>
          <button
            class="icon-btn"
            :class="{ on: settings.snap }"
            :aria-pressed="settings.snap"
            title="Snap to edges, centre and other items (hold Alt to bypass)"
            aria-label="Snapping"
            @click="settings.snap = !settings.snap"
          >
            <Icon :path="mdiMagnet" :size="18" /><span class="lbl">Snap</span>
          </button>
          <span class="muted small cursor-pos"><Icon v-if="cursorText" :path="mdiRuler" :size="14" /> {{ cursorText }}</span>
          <span class="spacer" />
          <span class="muted small size-text">{{ doc.widthMm }} × {{ doc.heightMm }} mm</span>
          <button class="icon-btn" title="Zoom out" aria-label="Zoom out" @click="canvasRef?.zoomOut()"><Icon :path="mdiMagnifyMinusOutline" :size="18" /></button>
          <span class="zoom small">{{ zoomPct }}%</span>
          <button class="icon-btn" title="Zoom in" aria-label="Zoom in" @click="canvasRef?.zoomIn()"><Icon :path="mdiMagnifyPlusOutline" :size="18" /></button>
          <button class="icon-btn" title="Fit to window" aria-label="Fit to window" @click="canvasRef?.fit()"><Icon :path="mdiFitToScreenOutline" :size="18" /></button>
        </div>

        <template v-if="narrow && !keyboardOpen">
          <AddBar />
          <div class="tabs" role="tablist">
            <button role="tab" :aria-selected="tab === 'edit'" :class="{ on: tab === 'edit' }" @click="tab = 'edit'">
              <Icon :path="mdiPencilOutline" :size="18" /> Edit
            </button>
            <button role="tab" :aria-selected="tab === 'label'" :class="{ on: tab === 'label' }" @click="tab = 'label'">
              <Icon :path="mdiRuler" :size="18" /> Label
            </button>
            <button role="tab" :aria-selected="tab === 'print'" :class="{ on: tab === 'print' }" @click="tab = 'print'">
              <Icon :path="mdiPrinterOutline" :size="18" /> Printer
              <span class="conn-dot" :class="pr.state.value" />
            </button>
          </div>
        </template>
        </div>

        <!-- phone / tablet panels -->
        <div v-if="narrow" class="mobile">
          <div class="tab-body">
            <template v-if="tab === 'edit'">
              <PropertiesPanel ref="propsRef" />
              <LayersPanel />
            </template>
            <template v-else-if="tab === 'label'">
              <LabelPanel />
              <BatchPanel />
            </template>
            <template v-else>
              <PrinterPanel />
              <PrintPanel />
            </template>
          </div>
        </div>
      </section>

      <!-- right column (desktop) -->
      <aside v-if="!narrow" class="col right">
        <PropertiesPanel ref="propsRef" />
        <LayersPanel />
      </aside>
    </div>

    <!-- phone: always-reachable print button -->
    <div v-if="narrow && tab !== 'print' && !keyboardOpen" class="print-fab">
      <button
        class="btn primary"
        :disabled="pr.printing.value || !pr.connected.value"
        @click="printDocument"
      >
        <Icon :path="mdiPrinter" /> {{ pr.connected.value ? printLabel : 'Not connected' }}
      </button>
      <button v-if="!pr.connected.value" class="btn" @click="tab = 'print'">Connect</button>
    </div>

    <OpenDialog />
    <AppDialog />
    <Toasts />
  </div>
</template>
