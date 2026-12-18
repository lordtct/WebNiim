<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { activeDialog } from '../composables/useDialog'

const input = ref('')
const inputEl = ref<HTMLInputElement>()
const dlg = ref<HTMLDivElement>()

watch(activeDialog, async (d) => {
  input.value = d?.spec.input?.value ?? ''
  await nextTick()
  if (d?.spec.input) {
    inputEl.value?.focus()
    inputEl.value?.select()
  } else dlg.value?.querySelector<HTMLButtonElement>('.btn.primary, .btn.danger')?.focus()
})

function close(value: unknown) {
  activeDialog.value?.resolve({ value, input: input.value })
}
function cancel() {
  close(activeDialog.value?.spec.cancelValue)
}
function submit() {
  const primary = activeDialog.value?.spec.buttons.find((b) => b.kind === 'primary')
  if (primary) close(primary.value)
}
</script>

<template>
  <Transition name="fade">
    <div v-if="activeDialog" class="backdrop" @mousedown.self="cancel" @keydown.esc.stop="cancel">
      <div ref="dlg" class="dialog" role="dialog" aria-modal="true" :aria-label="activeDialog.spec.title">
        <h3>{{ activeDialog.spec.title }}</h3>
        <p v-if="activeDialog.spec.text">{{ activeDialog.spec.text }}</p>
        <label v-if="activeDialog.spec.input" class="field">
          <span v-if="activeDialog.spec.input.label">{{ activeDialog.spec.input.label }}</span>
          <input
            ref="inputEl"
            v-model="input"
            :placeholder="activeDialog.spec.input.placeholder"
            @keydown.enter.prevent="submit"
          />
        </label>
        <div class="buttons">
          <button
            v-for="b in activeDialog.spec.buttons"
            :key="b.label"
            class="btn"
            :class="b.kind"
            :disabled="b.kind === 'primary' && !!activeDialog.spec.input && !input.trim()"
            @click="close(b.value)"
          >
            {{ b.label }}
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: rgba(0, 0, 0, 0.45);
  display: grid;
  place-items: center;
  padding: 16px;
}
.dialog {
  width: min(440px, 100%);
  background: var(--card);
  color: var(--text);
  border-radius: 14px;
  padding: 20px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.35);
}
h3 { margin: 0 0 8px; font-size: 18px; }
p { margin: 0 0 12px; color: var(--muted); line-height: 1.45; }
.buttons { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; flex-wrap: wrap; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.fade-enter-active, .fade-leave-active { transition: opacity 0.15s; }
</style>
