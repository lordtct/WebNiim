<script setup lang="ts">
import { computed } from 'vue'
import {
  mdiArrowDown,
  mdiArrowUp,
  mdiBarcode,
  mdiFormatText,
  mdiImageOutline,
  mdiLockOutline,
  mdiQrcode,
  mdiShapeOutline,
} from '@mdi/js'
import Icon from './Icon.vue'
import { doc, reorder, selectedId } from '../editor/store'
import { kindName, summary } from '../model/document'
import type { LabelElement } from '../model/types'

const ICONS: Record<LabelElement['type'], string> = {
  text: mdiFormatText,
  barcode: mdiBarcode,
  matrix: mdiQrcode,
  image: mdiImageOutline,
  shape: mdiShapeOutline,
}
// top-most first, like most design tools
const items = computed(() => [...doc.value.elements].reverse())
</script>

<template>
  <section class="panel">
    <header class="panel-head"><h2>Layers</h2></header>
    <p v-if="!items.length" class="muted small">The label is empty.</p>
    <ul class="layers" role="listbox" aria-label="Layers">
      <li
        v-for="(e, i) in items"
        :key="e.id"
        role="option"
        :aria-selected="e.id === selectedId"
        :class="{ sel: e.id === selectedId }"
        tabindex="0"
        @click="selectedId = e.id"
        @keydown.enter="selectedId = e.id"
      >
        <Icon :path="ICONS[e.type]" :size="18" class="kind" />
        <span class="name" :title="`${kindName(e)}: ${summary(e)}`">{{ summary(e) }}</span>
        <Icon v-if="e.locked" :path="mdiLockOutline" :size="15" class="muted" />
        <button class="icon-btn mini" :disabled="i === 0" title="Bring forward" aria-label="Bring forward" @click.stop="reorder(e.id, 'up')">
          <Icon :path="mdiArrowUp" :size="16" />
        </button>
        <button class="icon-btn mini" :disabled="i === items.length - 1" title="Send backward" aria-label="Send backward" @click.stop="reorder(e.id, 'down')">
          <Icon :path="mdiArrowDown" :size="16" />
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.layers { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.layers li { display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 8px; border-radius: 8px; cursor: pointer; font-size: 14px; }
.layers li:hover { background: var(--hover); }
.layers li.sel { background: color-mix(in srgb, var(--accent) 16%, transparent); }
.layers li:focus-visible { outline: 2px solid var(--accent); }
.kind { color: var(--muted); }
.name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mini { padding: 3px; }
</style>
