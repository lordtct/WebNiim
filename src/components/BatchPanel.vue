<script setup lang="ts">
import { computed } from 'vue'
import { mdiChevronLeft, mdiChevronRight, mdiClose, mdiUpload } from '@mdi/js'
import Icon from './Icon.vue'
import { batch, batchEnabled, batchHasHeader, batchIndex, batchName, batchText, clearBatch } from '../editor/printing'
import { pickWithInput } from '../editor/files'

async function loadFile() {
  const [f] = await pickWithInput('.csv,.tsv,.txt,text/csv,text/plain')
  if (!f) return
  batchText.value = await f.text()
  batchName.value = f.name
  batchIndex.value = 0
}
const columns = computed(() => batch.value.columns)
const row = computed(() => batch.value.rows[batchIndex.value])
</script>

<template>
  <section class="panel">
    <header class="panel-head">
      <h2>Batch</h2>
      <button v-if="batchText" class="icon-btn" title="Clear batch" aria-label="Clear batch" @click="clearBatch">
        <Icon :path="mdiClose" :size="18" />
      </button>
    </header>

    <p class="muted small">
      Print one label per row. Paste a list or load a CSV, then use the column names in text and codes, e.g.
      <code>{Name}</code> or <code>{1}</code>.
    </p>

    <textarea
      v-model="batchText"
      class="batch-text"
      rows="4"
      spellcheck="false"
      placeholder="Name,Code&#10;Lucius,1001&#10;Marcus,1002"
      aria-label="Batch rows"
    />
    <div class="row">
      <button class="btn small" @click="loadFile"><Icon :path="mdiUpload" :size="16" /> Load CSV…</button>
      <label class="check"><input v-model="batchHasHeader" type="checkbox" /> First row is headers</label>
    </div>

    <template v-if="batch.rows.length">
      <label class="check"><input v-model="batchEnabled" type="checkbox" /> Print all {{ batch.rows.length }} rows</label>
      <div class="cols">
        <span class="muted small">Columns:</span>
        <code v-for="c in columns" :key="c">{{ '{' + c + '}' }}</code>
      </div>
      <div class="preview-row">
        <button class="icon-btn" :disabled="batchIndex <= 0" aria-label="Previous row" @click="batchIndex--">
          <Icon :path="mdiChevronLeft" />
        </button>
        <span class="small">Previewing row {{ batchIndex + 1 }} of {{ batch.rows.length }}</span>
        <button class="icon-btn" :disabled="batchIndex >= batch.rows.length - 1" aria-label="Next row" @click="batchIndex++">
          <Icon :path="mdiChevronRight" />
        </button>
      </div>
      <div v-if="row" class="muted small row-values">
        {{ columns.map((c) => row[c]).join(' · ') }}
      </div>
    </template>
    <p v-if="batchName" class="muted small">From {{ batchName }}</p>
  </section>
</template>

<style scoped>
.batch-text { width: 100%; font-family: Consolas, 'Roboto Mono', monospace; font-size: 13px; background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 8px; resize: vertical; }
.check { display: flex; gap: 6px; align-items: center; font-size: 13px; cursor: pointer; margin-top: 8px; }
.row { align-items: center; }
.cols { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; margin-top: 8px; }
code { font-size: 12px; background: var(--bg); border: 1px solid var(--line); border-radius: 4px; padding: 1px 4px; }
.preview-row { display: flex; align-items: center; justify-content: space-between; margin-top: 8px; }
.row-values { overflow-wrap: anywhere; }
</style>
