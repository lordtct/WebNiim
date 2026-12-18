<script setup lang="ts">
import { ref, watch } from 'vue'

const props = defineProps<{
  modelValue: number
  label: string
  min?: number
  max?: number
  step?: number
  decimals?: number
  disabled?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [v: number] }>()

const fmt = (v: number) => String(Number(v.toFixed(props.decimals ?? 3)))
const text = ref(fmt(props.modelValue))
const focused = ref(false)
watch(
  () => props.modelValue,
  (v) => {
    if (!focused.value || Number(text.value) !== v) text.value = fmt(v)
  },
)

function clamp(v: number) {
  if (props.min !== undefined) v = Math.max(props.min, v)
  if (props.max !== undefined) v = Math.min(props.max, v)
  return v
}
function onInput() {
  const v = Number(text.value.replace(',', '.'))
  if (text.value.trim() !== '' && Number.isFinite(v)) emit('update:modelValue', clamp(v))
}
function onBlur() {
  focused.value = false
  text.value = fmt(props.modelValue)
}
function bump(dir: number, ev: KeyboardEvent) {
  ev.preventDefault()
  const s = (props.step ?? 1) * (ev.shiftKey ? 10 : 1)
  const v = clamp(Math.round((props.modelValue + dir * s) * 1000) / 1000)
  emit('update:modelValue', v)
  text.value = fmt(v)
}
</script>

<template>
  <label class="field num">
    <span>{{ label }}</span>
    <input
      v-model="text"
      type="text"
      inputmode="decimal"
      :disabled="disabled"
      @focus="focused = true"
      @input="onInput"
      @blur="onBlur"
      @keydown.up="bump(1, $event)"
      @keydown.down="bump(-1, $event)"
      @keydown.enter="($event.target as HTMLInputElement).blur()"
    />
  </label>
</template>
