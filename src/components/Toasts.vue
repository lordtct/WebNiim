<script setup lang="ts">
import { mdiClose } from '@mdi/js'
import Icon from './Icon.vue'
import { dismiss, toasts } from '../composables/useToast'
</script>

<template>
  <div class="toasts" aria-live="polite">
    <TransitionGroup name="toast">
      <div v-for="t in toasts" :key="t.id" class="toast" :class="t.kind" role="status">
        <div class="body">
          <b>{{ t.title }}</b>
          <div v-if="t.text" class="text">{{ t.text }}</div>
        </div>
        <button v-if="t.action" class="act" @click="t.action.run(); dismiss(t.id)">{{ t.action.label }}</button>
        <button class="x" aria-label="Dismiss" @click="dismiss(t.id)"><Icon :path="mdiClose" :size="18" /></button>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toasts {
  position: fixed;
  z-index: 50;
  top: 64px;
  left: 50%;
  transform: translateX(-50%);
  display: grid;
  gap: 8px;
  width: min(520px, calc(100vw - 24px));
  pointer-events: none;
}
.toast {
  pointer-events: auto;
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 10px 10px 10px 14px;
  border-radius: 10px;
  background: var(--card);
  border: 1px solid var(--line);
  border-left: 4px solid var(--accent);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
  font-size: 14px;
}
.toast.success { border-left-color: var(--ok); }
.toast.warning { border-left-color: var(--warn); }
.toast.error { border-left-color: var(--err); }
.body { flex: 1; min-width: 0; }
.text { color: var(--muted); margin-top: 2px; overflow-wrap: anywhere; }
.x, .act {
  border: 0;
  background: none;
  color: var(--muted);
  cursor: pointer;
  padding: 2px;
  border-radius: 6px;
}
.act { color: var(--accent); font-weight: 600; padding: 2px 6px; }
.x:hover, .act:hover { background: var(--hover); }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translateY(-8px); }
.toast-enter-active, .toast-leave-active { transition: all 0.18s ease; }
</style>
