<script setup lang="ts">
import { computed } from 'vue'
import { mdiPrinter, mdiStop } from '@mdi/js'
import Icon from './Icon.vue'
import { usePrinter } from '../composables/usePrinter'
import { settings } from '../editor/settings'
import { model } from '../editor/store'
import { batchActive, batch, docUsesCounter, plannedLabels, printDocument } from '../editor/printing'

const pr = usePrinter()
const progressPct = computed(() => {
  const p = pr.progress.value
  return p && p.total ? Math.round((100 * p.done) / p.total) : 0
})
const buttonText = computed(() => {
  if (pr.printing.value) {
    const p = pr.progress.value
    return p && p.total > 1 ? `Printing ${Math.min(p.done + 1, p.total)} of ${p.total}…` : `${p?.stage ?? 'Printing'}…`
  }
  if (!pr.connected.value) return 'Connect a printer to print'
  return plannedLabels.value === 1 ? 'Print' : `Print ${plannedLabels.value} labels`
})
</script>

<template>
  <section class="panel">
    <header class="panel-head"><h2>Print</h2></header>

    <div class="grid2">
      <label class="field">
        <span>Copies{{ batchActive ? ' per row' : '' }}</span>
        <input v-model.number="settings.copies" type="number" min="1" max="999" inputmode="numeric" />
      </label>
      <div class="field">
        <span>Darkness</span>
        <div class="seg">
          <button
            v-for="d in model.maxDensity"
            :key="d"
            :class="{ on: settings.density === d }"
            :aria-pressed="settings.density === d"
            :title="['Light', 'Normal', 'Dark', 'Darker', 'Darkest'][d - 1]"
            @click="settings.density = d"
          >
            {{ d }}
          </button>
        </div>
      </div>
    </div>

    <label v-if="docUsesCounter" class="field">
      <span>Counter starts at</span>
      <input v-model.number="settings.counterStart" type="number" inputmode="numeric" />
    </label>
    <p v-if="docUsesCounter" class="muted small">Each label gets the next number; it carries on from here next time.</p>

    <p v-if="batchActive" class="muted small">Batch: {{ batch.rows.length }} rows → {{ plannedLabels }} labels.</p>

    <label class="check">
      <input v-model="settings.rotate180" type="checkbox" />
      <span>Print upside down</span>
    </label>

    <div v-if="pr.printing.value" class="progress" role="progressbar" :aria-valuenow="progressPct" aria-valuemin="0" aria-valuemax="100">
      <div :style="{ width: progressPct + '%' }" />
    </div>

    <div class="print-row">
      <button class="btn primary big" :disabled="!pr.connected.value || pr.printing.value" @click="printDocument">
        <Icon :path="mdiPrinter" /> {{ buttonText }}
      </button>
      <button v-if="pr.printing.value" class="btn big stop" title="Stop printing" aria-label="Stop printing" @click="pr.cancelPrint">
        <Icon :path="mdiStop" />
      </button>
    </div>
  </section>
</template>

<style scoped>
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10px; }
.check { display: flex; gap: 8px; align-items: center; margin-top: 12px; font-size: 14px; cursor: pointer; }
.progress { height: 6px; background: var(--line); border-radius: 3px; overflow: hidden; margin-top: 12px; }
.progress > div { height: 100%; background: var(--accent); transition: width 0.2s; }
.print-row { display: flex; gap: 8px; margin-top: 14px; }
.print-row .btn.big { margin: 0; }
.print-row .primary { flex: 1; }
.stop { flex: none; width: 52px; }
</style>
