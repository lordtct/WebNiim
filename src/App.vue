<script setup lang="ts">
import { computed, ref, watch, watchEffect, useTemplateRef } from 'vue'
import { usePrinter } from './composables/usePrinter'
import { D110, formatSize } from './niimbot'
import { renderTextLabel } from './render/textLabel'
import { blackDots, paintPreview, printBand, rasterize, toPrintPage } from './render/raster'

const pr = usePrinter()

// ---------- label settings (remembered in this browser) ----------
const FONTS = [
  { label: 'Sans', value: 'system-ui, "Segoe UI", Roboto, Arial, sans-serif' },
  { label: 'Serif', value: 'Georgia, "Times New Roman", serif' },
  { label: 'Mono', value: 'Consolas, "Roboto Mono", monospace' },
]
interface Settings {
  text: string
  sizeIndex: number
  font: number
  bold: boolean
  italic: boolean
  density: number
  copies: number
}
const KEY = 'webniim.quick'
const defaults: Settings = { text: 'Lucius', sizeIndex: 0, font: 0, bold: true, italic: false, density: 3, copies: 1 }
const loaded = (() => {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } as Settings
  } catch {
    return defaults
  }
})()
const s = ref<Settings>(loaded)
watch(s, (v) => localStorage.setItem(KEY, JSON.stringify(v)), { deep: true })

const model = computed(() => pr.model.value ?? D110)
const size = computed(() => model.value.presets[s.value.sizeIndex] ?? model.value.presets[0])

// ---------- rendering ----------
const raster = computed(() =>
  rasterize(
    renderTextLabel(
      {
        text: s.value.text,
        widthMm: size.value.width,
        heightMm: size.value.height,
        fontFamily: FONTS[s.value.font]?.value ?? FONTS[0].value,
        bold: s.value.bold,
        italic: s.value.italic,
        paddingMm: 0.5,
      },
      model.value,
    ),
  ),
)
const preview = useTemplateRef<HTMLCanvasElement>('preview')
watchEffect(() => {
  if (preview.value) paintPreview(preview.value, raster.value, model.value)
}, { flush: 'post' })

const printableMm = computed(() => {
  const b = printBand(raster.value.height, model.value)
  return b.count / model.value.dotsPerMm
})
const empty = computed(() => blackDots(raster.value) === 0)

// ---------- printing ----------
const canPrint = computed(() => pr.connected.value && !pr.printing.value && !empty.value)
async function print() {
  if (!canPrint.value) return
  const page = toPrintPage(raster.value, model.value)
  await pr.print(page, Math.max(1, Math.min(99, s.value.copies)), s.value.density)
}
const progressText = computed(() => {
  const p = pr.progress.value
  if (!p) return 'Starting…'
  if (p.pages > 1 && p.stage === 'Printing') return `Printing ${Math.min(p.page + 1, p.pages)} of ${p.pages}…`
  return `${p.stage}…`
})
function onKey(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
    e.preventDefault()
    void print()
  }
}

// ---------- printer panel ----------
const rollPct = computed(() => {
  const r = pr.roll.value
  return r && r.total > 0 ? Math.round((100 * r.remaining) / r.total) : 0
})
const batteryText = computed(() => (pr.battery.value == null ? '—' : `${pr.battery.value} / 4`))
const statusText = computed(() =>
  pr.state.value === 'connected'
    ? pr.printing.value
      ? 'Printing'
      : 'Ready'
    : pr.state.value === 'connecting'
      ? 'Connecting…'
      : 'Not connected',
)
const logOpen = ref(false)
</script>

<template>
  <div class="app" @keydown="onKey" tabindex="-1">
    <header class="topbar">
      <div class="brand">
        <img src="/icon.png" alt="" width="28" height="28" />
        <span>WebNiim</span>
      </div>
      <div class="pill" :class="pr.state.value">
        <span class="dot" />
        {{ statusText }}
        <span v-if="pr.connected.value" class="muted">· {{ pr.transportKind.value === 'ble' ? pr.printerName.value : 'USB' }}</span>
      </div>
    </header>

    <main class="layout">
      <!-- Printer -->
      <section class="card printer">
        <h2>Printer</h2>

        <template v-if="pr.state.value !== 'connected'">
          <p class="muted">Connect your Niimbot D110 by USB cable or Bluetooth.</p>
          <div class="stack">
            <button class="btn primary" :disabled="!pr.canUsb || pr.state.value === 'connecting'" @click="pr.connectUsb">
              Connect USB
            </button>
            <button class="btn" :disabled="!pr.canBluetooth || pr.state.value === 'connecting'" @click="pr.connectBluetooth">
              Connect Bluetooth
            </button>
          </div>
          <p v-if="!pr.canUsb && !pr.canBluetooth" class="warn">
            This browser can’t talk to printers. Open WebNiim in Chrome or Edge.
          </p>
          <p v-else-if="!pr.canUsb" class="muted small">USB printing needs Chrome or Edge on a computer.</p>
        </template>

        <template v-else>
          <dl class="facts">
            <dt>Model</dt>
            <dd>{{ pr.model.value?.name ?? `Unknown (type ${pr.info.value?.deviceType ?? '?'})` }}</dd>
            <dt>Firmware</dt>
            <dd>{{ pr.info.value?.firmware ?? '—' }} <span class="muted">/ hw {{ pr.info.value?.hardware ?? '—' }}</span></dd>
            <dt>Serial</dt>
            <dd class="mono">{{ pr.info.value?.serial ?? '—' }}</dd>
            <dt>Battery</dt>
            <dd>{{ batteryText }}</dd>
          </dl>

          <div class="roll" v-if="pr.roll.value">
            <div class="roll-head">
              <span>Roll</span>
              <span><b>{{ pr.roll.value.remaining }}</b> <span class="muted">of {{ pr.roll.value.total }} left</span></span>
            </div>
            <div class="bar"><div :style="{ width: rollPct + '%' }" :class="{ low: rollPct < 10 }" /></div>
            <div class="muted small mono">{{ pr.roll.value.barcode }}</div>
          </div>
          <p v-else class="muted small">No roll detected (lid open or a roll without an RFID tag).</p>

          <div class="row">
            <button class="btn" :disabled="pr.printing.value" @click="pr.refresh">Refresh</button>
            <button class="btn" :disabled="pr.printing.value" @click="pr.disconnect">Disconnect</button>
          </div>
        </template>
      </section>

      <!-- Label -->
      <section class="card label">
        <div v-if="pr.message.value" class="toast" :class="pr.message.value.kind" role="status">
          <div>
            <b>{{ pr.message.value.title }}</b>
            <div v-if="pr.message.value.text">{{ pr.message.value.text }}</div>
          </div>
          <button class="x" aria-label="Dismiss" @click="pr.dismissMessage">×</button>
        </div>

        <h2>Label</h2>

        <div class="preview-wrap">
          <canvas
            ref="preview"
            class="preview"
            :style="{ aspectRatio: `${raster.width} / ${raster.height}` }"
            :aria-label="`Print preview of ${s.text}`"
          />
        </div>
        <p class="muted small center">
          {{ formatSize(size) }} · printable height {{ printableMm.toFixed(1) }} mm (the hatched strips can’t print)
        </p>

        <label class="field">
          <span>Text</span>
          <textarea v-model="s.text" rows="2" placeholder="Type the label text" spellcheck="false" />
        </label>

        <div class="grid">
          <label class="field">
            <span>Label size</span>
            <select v-model.number="s.sizeIndex">
              <option v-for="(p, i) in model.presets" :key="i" :value="i">{{ formatSize(p) }}</option>
            </select>
          </label>
          <label class="field">
            <span>Font</span>
            <select v-model.number="s.font">
              <option v-for="(f, i) in FONTS" :key="f.label" :value="i">{{ f.label }}</option>
            </select>
          </label>
          <div class="field">
            <span>Style</span>
            <div class="seg">
              <button :class="{ on: s.bold }" :aria-pressed="s.bold" @click="s.bold = !s.bold"><b>B</b></button>
              <button :class="{ on: s.italic }" :aria-pressed="s.italic" @click="s.italic = !s.italic"><i>I</i></button>
            </div>
          </div>
          <div class="field">
            <span>Darkness</span>
            <div class="seg">
              <button
                v-for="d in model.maxDensity"
                :key="d"
                :class="{ on: s.density === d }"
                :aria-pressed="s.density === d"
                @click="s.density = d"
              >
                {{ d }}
              </button>
            </div>
          </div>
          <label class="field">
            <span>Copies</span>
            <input v-model.number="s.copies" type="number" min="1" max="99" />
          </label>
        </div>

        <button class="btn primary big" :disabled="!canPrint" @click="print">
          <template v-if="pr.printing.value">{{ progressText }}</template>
          <template v-else-if="!pr.connected.value">Connect a printer to print</template>
          <template v-else>Print {{ s.copies > 1 ? `${s.copies} labels` : '' }}</template>
        </button>
      </section>
    </main>

    <details class="log" :open="logOpen" @toggle="logOpen = ($event.target as HTMLDetailsElement).open">
      <summary>Protocol log <span class="muted">({{ pr.log.value.length }})</span></summary>
      <div class="row"><button class="btn small" @click="pr.clearLog">Clear</button></div>
      <pre>{{ logOpen ? pr.log.value.join('\n') : '' }}</pre>
    </details>
  </div>
</template>
