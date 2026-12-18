<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'

defineProps<{ label: string; align?: 'left' | 'right' }>()
const open = ref(false)
const root = ref<HTMLDivElement>()

function onDoc(ev: PointerEvent) {
  if (root.value && !root.value.contains(ev.target as Node)) open.value = false
}
watch(open, (v) => {
  if (v) document.addEventListener('pointerdown', onDoc, true)
  else document.removeEventListener('pointerdown', onDoc, true)
})
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDoc, true))
const close = () => (open.value = false)
</script>

<template>
  <div ref="root" class="dropmenu" @keydown.esc="close">
    <button class="icon-btn" :class="{ on: open }" :aria-label="label" :title="label" aria-haspopup="menu" :aria-expanded="open" @click="open = !open">
      <slot name="button" />
    </button>
    <div v-if="open" class="menu" :class="align ?? 'left'" role="menu" @click="close">
      <slot :close="close" />
    </div>
  </div>
</template>

<style scoped>
.dropmenu { position: relative; display: inline-flex; }
.menu {
  position: absolute;
  top: calc(100% + 6px);
  z-index: 40;
  min-width: 210px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 6px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.22);
  display: grid;
}
.menu.left { left: 0; }
.menu.right { right: 0; }
.menu :deep(button) {
  display: flex;
  align-items: center;
  gap: 10px;
  border: 0;
  background: none;
  padding: 9px 10px;
  border-radius: 7px;
  text-align: left;
  cursor: pointer;
  font-size: 14px;
  color: var(--text);
}
.menu :deep(button:hover:not(:disabled)) { background: var(--hover); }
.menu :deep(button:disabled) { opacity: 0.45; cursor: default; }
.menu :deep(hr) { border: 0; border-top: 1px solid var(--line); margin: 4px 2px; width: auto; }
.menu :deep(.kbd) { margin-left: auto; color: var(--muted); font-size: 12px; }
</style>
