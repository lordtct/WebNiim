<script setup lang="ts">
import { computed } from 'vue'
import {
  mdiBarcode,
  mdiContentSave,
  mdiDotsVertical,
  mdiDownload,
  mdiEllipseOutline,
  mdiFileImageOutline,
  mdiFilePlusOutline,
  mdiFolderOpenOutline,
  mdiFormatText,
  mdiImageOutline,
  mdiInformationOutline,
  mdiMinus,
  mdiQrcode,
  mdiRectangleOutline,
  mdiRedo,
  mdiShapeOutline,
  mdiUndo,
  mdiBookOpenVariantOutline,
  mdiCellphoneArrowDown,
} from '@mdi/js'
import { installApp, installPrompt } from '../pwa'
import Icon from './Icon.vue'
import DropMenu from './DropMenu.vue'
import { canRedo, canUndo, dirty, docName, redo, undo } from '../editor/store'
import {
  addBarcode,
  addMatrix,
  addShape,
  addText,
  exportPng,
  newLabel,
  openDialogVisible,
  pickImage,
  save,
  saveAs,
  saveToMyLabels,
} from '../editor/actions'
import { canSaveInPlace } from '../editor/files'
import { usePrinter } from '../composables/usePrinter'

defineProps<{ compact?: boolean }>()
const emit = defineEmits<{ about: [] }>()
const pr = usePrinter()
const title = computed(() => docName.value ?? 'Untitled')
const status = computed(() =>
  pr.printing.value ? 'Printing' : pr.connected.value ? 'Ready' : pr.state.value === 'connecting' ? 'Connecting' : 'Offline',
)
const mod = navigator.platform.toLowerCase().includes('mac') ? '⌘' : 'Ctrl+'
const iconUrl = `${import.meta.env.BASE_URL}icon.png`
</script>

<template>
  <header class="topbar" :class="{ compact }">
    <div class="brand">
      <img :src="iconUrl" alt="" width="26" height="26" />
      <div class="titles">
        <span class="app">WebNiim</span>
        <span class="doc" :title="title">{{ title }}<span v-if="dirty" class="dirty" title="Unsaved changes"> •</span></span>
      </div>
    </div>

    <nav class="tools" aria-label="Toolbar">
      <div v-if="compact" class="group">
        <button class="icon-btn" :disabled="!canUndo" aria-label="Undo" @click="undo"><Icon :path="mdiUndo" /></button>
        <button class="icon-btn" :disabled="!canRedo" aria-label="Redo" @click="redo"><Icon :path="mdiRedo" /></button>
      </div>
      <div class="group">
        <button v-if="!compact" class="icon-btn" title="New label" aria-label="New label" @click="newLabel"><Icon :path="mdiFilePlusOutline" /></button>
        <button class="icon-btn" :title="`Open (${mod}O)`" aria-label="Open" @click="openDialogVisible = true"><Icon :path="mdiFolderOpenOutline" /></button>
        <button class="icon-btn" :title="`Save (${mod}S)`" aria-label="Save" @click="save"><Icon :path="mdiContentSave" /></button>
        <DropMenu label="More" :align="compact ? 'right' : 'left'">
          <template #button><Icon :path="mdiDotsVertical" /></template>
          <button v-if="compact" role="menuitem" @click="newLabel"><Icon :path="mdiFilePlusOutline" :size="18" /> New label</button>
          <button role="menuitem" @click="saveToMyLabels"><Icon :path="mdiBookOpenVariantOutline" :size="18" /> Save a copy to My labels</button>
          <button role="menuitem" @click="saveAs">
            <Icon :path="mdiDownload" :size="18" /> {{ canSaveInPlace() ? 'Save as file…' : 'Download label file' }}
          </button>
          <button role="menuitem" @click="exportPng"><Icon :path="mdiFileImageOutline" :size="18" /> Export PNG</button>
          <hr />
          <button v-if="installPrompt" role="menuitem" @click="installApp"><Icon :path="mdiCellphoneArrowDown" :size="18" /> Install as an app</button>
          <button role="menuitem" @click="emit('about')"><Icon :path="mdiInformationOutline" :size="18" /> About WebNiim</button>
        </DropMenu>
      </div>

      <div v-if="!compact" class="group">
        <button class="icon-btn" :disabled="!canUndo" :title="`Undo (${mod}Z)`" aria-label="Undo" @click="undo"><Icon :path="mdiUndo" /></button>
        <button class="icon-btn" :disabled="!canRedo" :title="`Redo (${mod}Y)`" aria-label="Redo" @click="redo"><Icon :path="mdiRedo" /></button>
      </div>

      <div v-if="!compact" class="group add">
        <button class="tool" title="Add text" @click="addText()"><Icon :path="mdiFormatText" /><span>Text</span></button>
        <button class="tool" title="Add barcode" @click="addBarcode"><Icon :path="mdiBarcode" /><span>Barcode</span></button>
        <button class="tool" title="Add QR code" @click="addMatrix"><Icon :path="mdiQrcode" /><span>QR</span></button>
        <button class="tool" title="Add image" @click="pickImage()"><Icon :path="mdiImageOutline" /><span>Image</span></button>
        <DropMenu label="Add shape" align="right">
          <template #button><Icon :path="mdiShapeOutline" /><span class="tool-label">Shape</span></template>
          <button role="menuitem" @click="addShape('Rectangle')"><Icon :path="mdiRectangleOutline" :size="18" /> Rectangle</button>
          <button role="menuitem" @click="addShape('Ellipse')"><Icon :path="mdiEllipseOutline" :size="18" /> Ellipse</button>
          <button role="menuitem" @click="addShape('HorizontalLine')"><Icon :path="mdiMinus" :size="18" /> Horizontal line</button>
          <button role="menuitem" @click="addShape('VerticalLine')"><Icon :path="mdiMinus" :size="18" style="transform: rotate(90deg)" /> Vertical line</button>
        </DropMenu>
      </div>
    </nav>

    <div v-if="!compact" class="status" :class="pr.state.value" :title="status">
      <span class="dot" /> <span class="status-text">{{ status }}</span>
    </div>
  </header>
</template>

<style scoped>
.topbar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 14px;
  background: var(--card);
  border-bottom: 1px solid var(--line);
  min-height: 56px;
}
.brand { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 0 1 220px; }
.brand img { border-radius: 6px; flex: none; }
.titles { display: grid; min-width: 0; line-height: 1.15; }
.app { font-weight: 700; font-size: 15px; }
.doc { font-size: 12.5px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dirty { color: var(--accent); font-weight: 700; }
.tools { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; justify-content: center; }
.group { display: flex; align-items: center; gap: 2px; padding: 0 6px; border-right: 1px solid var(--line); }
.group:last-child { border-right: 0; }
.tool { display: inline-flex; align-items: center; gap: 6px; border: 0; background: none; padding: 7px 10px; border-radius: 8px; cursor: pointer; color: var(--text); font-size: 14px; }
.tool:hover { background: var(--hover); }
.add :deep(.icon-btn) { gap: 6px; padding: 7px 10px; font-size: 14px; }
.status { display: inline-flex; align-items: center; gap: 7px; font-size: 13px; padding: 5px 11px; border: 1px solid var(--line); border-radius: 999px; white-space: nowrap; }
.status .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--muted); }
.status.connected .dot { background: var(--ok); }
.status.connecting .dot { background: var(--warn); }

@media (max-width: 1180px) {
  .tool span, .tool-label { display: none; }
}
.topbar.compact { padding: 4px 4px 4px 10px; min-height: 52px; gap: 4px; padding-top: max(4px, env(safe-area-inset-top)); }
.topbar.compact .brand { flex: 1 1 auto; }
.topbar.compact .tools { flex: none; justify-content: flex-end; gap: 0; }
.topbar.compact .group { padding: 0 2px; }
.topbar.compact .group:first-child { border-right: 1px solid var(--line); }
</style>
