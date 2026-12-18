<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { doc, model, setLabelSize, untouched, bandMm } from '../editor/store'
import { settings } from '../editor/settings'
import { usePrinter } from '../composables/usePrinter'

const pr = usePrinter()
const presetKey = (w: number, h: number) => `${w}x${h}`
const current = computed(() => presetKey(doc.value.widthMm, doc.value.heightMm))
const isPreset = computed(() => model.value.presets.some((p) => presetKey(p.width, p.height) === current.value))

const customW = ref(doc.value.widthMm)
const customH = ref(doc.value.heightMm)
watch(
  () => [doc.value.widthMm, doc.value.heightMm],
  ([w, h]) => {
    customW.value = w
    customH.value = h
  },
)

function choosePreset(ev: Event) {
  const v = (ev.target as HTMLSelectElement).value
  if (v === 'custom') return
  const [w, h] = v.split('x').map(Number)
  setLabelSize(w, h)
}
function applyCustom() {
  if (customW.value > 0 && customH.value > 0) setLabelSize(customW.value, customH.value)
}

/** Size this roll was used with last time, if it differs from the document's. */
const rollHint = computed(() => {
  const r = pr.roll.value
  if (!r?.barcode) return null
  const s = settings.rollSizes[r.barcode]
  if (!s || (s.w === doc.value.widthMm && s.h === doc.value.heightMm)) return null
  return s
})
// a brand-new label simply takes the roll's size
watch(rollHint, (s) => {
  if (s && untouched.value) setLabelSize(s.w, s.h)
})

const band = computed(() => bandMm())
</script>

<template>
  <section class="panel">
    <header class="panel-head"><h2>Label</h2></header>

    <label class="field">
      <span>Size</span>
      <select :value="isPreset ? current : 'custom'" @change="choosePreset">
        <option v-for="p in model.presets" :key="presetKey(p.width, p.height)" :value="presetKey(p.width, p.height)">
          {{ p.width }} × {{ p.height }} mm
        </option>
        <option value="custom">Custom…</option>
      </select>
    </label>

    <div class="grid2">
      <label class="field">
        <span>Width (mm)</span>
        <input v-model.number="customW" type="number" min="5" max="300" step="0.5" inputmode="decimal" @change="applyCustom" />
      </label>
      <label class="field">
        <span>Height (mm)</span>
        <input v-model.number="customH" type="number" min="5" max="100" step="0.5" inputmode="decimal" @change="applyCustom" />
      </label>
    </div>

    <p class="muted small">
      Printable height {{ band.height.toFixed(1) }} mm<template v-if="band.top > 0"> — the hatched strips can’t print</template>.
    </p>

    <div v-if="rollHint" class="hint">
      This roll was last used with {{ rollHint.w }} × {{ rollHint.h }} mm labels.
      <button class="btn small" @click="setLabelSize(rollHint.w, rollHint.h)">Use that size</button>
    </div>
  </section>
</template>

<style scoped>
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10px; }
.hint { margin-top: 10px; font-size: 13px; padding: 10px; border-radius: 8px; background: color-mix(in srgb, var(--accent) 10%, var(--card)); display: grid; gap: 8px; justify-items: start; }
</style>
