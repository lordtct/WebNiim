<script setup lang="ts">
import { ref, watch } from 'vue'
import { mdiClose, mdiDeleteOutline, mdiFolderOpenOutline, mdiPencilOutline } from '@mdi/js'
import Icon from './Icon.vue'
import { openDialogVisible, openFromFile, openFromLibrary } from '../editor/actions'
import { deleteFromLibrary, listLibrary, renameInLibrary, type LibraryEntry } from '../editor/library'
import { confirmDialog, promptDialog } from '../composables/useDialog'
import { docName, libraryId } from '../editor/store'

const entries = ref<LibraryEntry[]>([])
const loading = ref(false)
async function load() {
  loading.value = true
  entries.value = await listLibrary()
  loading.value = false
}
watch(openDialogVisible, (v) => v && load(), { immediate: true })

async function remove(e: LibraryEntry) {
  if (!(await confirmDialog('Delete label?', `“${e.name}” will be removed from My labels. This can’t be undone.`, 'Delete', true))) return
  await deleteFromLibrary(e.id)
  if (libraryId.value === e.id) libraryId.value = null
  await load()
}
async function rename(e: LibraryEntry) {
  const name = await promptDialog('Rename label', e.name, 'Rename', 'Name')
  if (!name) return
  await renameInLibrary(e.id, name)
  if (libraryId.value === e.id) docName.value = name
  await load()
}
const when = (t: number) =>
  new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
</script>

<template>
  <Transition name="fade">
    <div v-if="openDialogVisible" class="backdrop" @mousedown.self="openDialogVisible = false" @keydown.esc="openDialogVisible = false">
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Open a label">
        <header>
          <h3>Open a label</h3>
          <button class="icon-btn" aria-label="Close" @click="openDialogVisible = false"><Icon :path="mdiClose" /></button>
        </header>

        <button class="btn" @click="openFromFile"><Icon :path="mdiFolderOpenOutline" :size="18" /> Open a .nlbl file…</button>

        <h4>My labels</h4>
        <p v-if="!loading && !entries.length" class="muted small">
          Nothing saved yet. Labels you save with “Save” are kept here in this browser.
        </p>
        <ul class="grid">
          <li v-for="e in entries" :key="e.id" class="card" :class="{ current: e.id === libraryId }">
            <button class="open" :aria-label="`Open ${e.name}`" @click="openFromLibrary(e.id, e.name)">
              <img v-if="e.thumb" :src="e.thumb" alt="" :style="{ aspectRatio: `${e.widthMm} / ${e.heightMm}` }" />
              <span class="name">{{ e.name }}</span>
              <span class="muted tiny">{{ e.widthMm }} × {{ e.heightMm }} mm · {{ when(e.updated) }}</span>
            </button>
            <div class="acts">
              <button class="icon-btn mini" title="Rename" :aria-label="`Rename ${e.name}`" @click="rename(e)"><Icon :path="mdiPencilOutline" :size="16" /></button>
              <button class="icon-btn mini danger" title="Delete" :aria-label="`Delete ${e.name}`" @click="remove(e)"><Icon :path="mdiDeleteOutline" :size="16" /></button>
            </div>
          </li>
        </ul>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.backdrop { position: fixed; inset: 0; z-index: 55; background: rgba(0, 0, 0, 0.45); display: grid; place-items: center; padding: 16px; }
.sheet { width: min(760px, 100%); max-height: min(86vh, 900px); overflow: auto; background: var(--card); border-radius: 14px; padding: 18px 20px 22px; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.35); }
header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
h3 { margin: 0; font-size: 18px; }
h4 { margin: 18px 0 8px; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); }
.grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; }
.card { position: relative; border: 1px solid var(--line); border-radius: 10px; overflow: hidden; background: var(--bg); }
.card.current { border-color: var(--accent); }
.open { display: grid; gap: 4px; width: 100%; padding: 10px; border: 0; background: none; text-align: left; cursor: pointer; color: inherit; }
.open:hover { background: var(--hover); }
.open img { width: 100%; image-rendering: pixelated; border-radius: 4px; background: #fff; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2); }
.name { font-weight: 600; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tiny { font-size: 11.5px; }
.acts { position: absolute; top: 4px; right: 4px; display: flex; gap: 2px; background: var(--card); border-radius: 8px; opacity: 0.92; }
.mini { padding: 4px; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.fade-enter-active, .fade-leave-active { transition: opacity 0.15s; }
</style>
