// Turning the document into print jobs: batch rows, {counter}, copies.
import { computed, ref, watch } from 'vue'
import { usePrinter, type PrintJob } from '../composables/usePrinter'
import { confirmDialog } from '../composables/useDialog'
import { notify } from '../composables/useToast'
import { prepareDocument, renderDocument } from '../render/document'
import { toPrintPage } from '../render/raster'
import { VariableContext, parseBatch, usesCounter } from '../render/variables'
import type { LabelElement } from '../model/types'
import { doc, model } from './store'
import { settings } from './settings'

// ---------------- batch ----------------

export const batchText = ref('')
export const batchHasHeader = ref(true)
export const batchEnabled = ref(true)
export const batchName = ref<string | null>(null)
export const batch = computed(() => parseBatch(batchText.value, batchHasHeader.value))
export const batchActive = computed(() => batchEnabled.value && batch.value.rows.length > 0)
/** Row shown in the editor while a batch is loaded. */
export const batchIndex = ref(0)
watch(batch, (b) => {
  if (batchIndex.value >= b.rows.length) batchIndex.value = Math.max(0, b.rows.length - 1)
})

export function clearBatch() {
  batchText.value = ''
  batchName.value = null
  batchIndex.value = 0
}

// ---------------- variables shown in the editor ----------------

const now = ref(new Date())
setInterval(() => (now.value = new Date()), 30_000)

const elementTexts = (e: LabelElement) => (e.type === 'text' ? [e.text] : e.type === 'barcode' || e.type === 'matrix' ? [e.content] : [])

export const docUsesCounter = computed(() => doc.value.elements.some((e) => elementTexts(e).some(usesCounter)))

export const editorVars = computed(
  () =>
    new VariableContext({
      now: now.value,
      counter: settings.counterStart,
      row: batchActive.value ? (batch.value.rows[batchIndex.value] ?? null) : null,
    }),
)

/** Labels the next print will produce. */
export const plannedLabels = computed(() => {
  const rows = batchActive.value ? batch.value.rows.length : 1
  return rows * Math.max(1, settings.copies)
})

// ---------------- printing ----------------

export async function printDocument(): Promise<void> {
  const pr = usePrinter()
  if (!pr.connected.value || pr.printing.value) return
  const d = doc.value
  if (d.elements.length === 0) return notify('warning', 'The label is empty', 'Add some text, a code or an image first.')

  await prepareDocument(d)

  const copies = Math.max(1, Math.min(999, Math.round(settings.copies) || 1))
  const rows = batchActive.value ? batch.value.rows : [null]
  const counterUsed = docUsesCounter.value
  let counter = settings.counterStart
  const now = new Date()

  // Render everything first, so a bad row stops the job before any label is wasted.
  const jobs: PrintJob[] = []
  for (let r = 0; r < rows.length; r++) {
    const perCopy = counterUsed ? copies : 1
    for (let c = 0; c < perCopy; c++) {
      const vars = new VariableContext({ now, counter: counter++, row: rows[r] })
      let out = renderDocument(d, model.value, vars)
      if (out.pending) {
        await prepareDocument(d)
        out = renderDocument(d, model.value, vars)
      }
      if (out.errors.length) {
        const where = rows.length > 1 ? ` (row ${r + 1})` : ''
        return notify('error', `Can’t print${where}`, out.errors.join(' · '))
      }
      if (!out.raster.black.some((b) => b === 1)) {
        const where = rows.length > 1 ? ` in row ${r + 1}` : ''
        return notify('warning', 'Nothing to print', `The printable area is blank${where}.`)
      }
      jobs.push({ page: toPrintPage(out.raster, model.value, settings.rotate180), copies: counterUsed ? 1 : copies })
    }
  }
  const total = jobs.reduce((n, j) => n + j.copies, 0)

  const roll = pr.roll.value
  if (roll && roll.remaining < total) {
    const ok = await confirmDialog(
      'The roll may run out',
      `This prints ${total} labels but the roll reports ${roll.remaining} left. Print anyway?`,
      'Print anyway',
    )
    if (!ok) return
  }

  if (roll?.barcode) settings.rollSizes[roll.barcode] = { w: d.widthMm, h: d.heightMm }

  const done = await pr.printJobs(jobs, settings.density)
  if (counterUsed && done > 0) settings.counterStart += done
}
