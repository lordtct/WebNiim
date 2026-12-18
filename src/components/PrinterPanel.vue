<script setup lang="ts">
import { computed, ref } from 'vue'
import { mdiBluetooth, mdiRefresh, mdiUsb } from '@mdi/js'
import Icon from './Icon.vue'
import { usePrinter } from '../composables/usePrinter'

const pr = usePrinter()
const rollPct = computed(() => {
  const r = pr.roll.value
  return r && r.total > 0 ? Math.round((100 * r.remaining) / r.total) : 0
})
const showLog = ref(false)
</script>

<template>
  <section class="panel">
    <header class="panel-head">
      <h2>Printer</h2>
      <button v-if="pr.connected.value" class="icon-btn" title="Refresh status" aria-label="Refresh printer status" :disabled="pr.printing.value" @click="pr.refresh">
        <Icon :path="mdiRefresh" :size="18" />
      </button>
    </header>

    <template v-if="!pr.connected.value">
      <p class="muted small">Connect your Niimbot by USB cable or Bluetooth.</p>
      <div class="stack">
        <button class="btn primary" :disabled="!pr.canUsb || pr.state.value === 'connecting'" @click="pr.connectUsb">
          <Icon :path="mdiUsb" :size="18" /> Connect USB
        </button>
        <button class="btn" :disabled="!pr.canBluetooth || pr.state.value === 'connecting'" @click="pr.connectBluetooth">
          <Icon :path="mdiBluetooth" :size="18" /> Connect Bluetooth
        </button>
      </div>
      <p v-if="pr.state.value === 'connecting'" class="muted small">Connecting…</p>
      <p v-if="!pr.canUsb && !pr.canBluetooth" class="warn small">
        This browser can’t talk to printers. Open WebNiim in Chrome or Edge.
      </p>
      <p v-else-if="!pr.canUsb" class="muted small">USB needs Chrome or Edge on a computer; use Bluetooth here.</p>
    </template>

    <template v-else>
      <dl class="facts">
        <dt>Model</dt>
        <dd>{{ pr.model.value?.name ?? `Unknown (type ${pr.info.value?.deviceType ?? '?'})` }}</dd>
        <dt>Link</dt>
        <dd>{{ pr.transportKind.value === 'ble' ? `Bluetooth · ${pr.printerName.value}` : 'USB' }}</dd>
        <dt>Battery</dt>
        <dd>
          <span v-if="pr.battery.value != null" class="battery" :title="`${pr.battery.value} of 4`">
            <i v-for="n in 4" :key="n" :class="{ on: n <= (pr.battery.value ?? 0) }" />
          </span>
          <span v-else>—</span>
        </dd>
        <dt>Firmware</dt>
        <dd>{{ pr.info.value?.firmware ?? '—' }} <span class="muted">· hw {{ pr.info.value?.hardware ?? '—' }}</span></dd>
        <dt>Serial</dt>
        <dd class="mono">{{ pr.info.value?.serial ?? '—' }}</dd>
      </dl>

      <div v-if="pr.roll.value" class="roll">
        <div class="roll-head">
          <span class="muted">Roll</span>
          <span><b>{{ pr.roll.value.remaining }}</b> <span class="muted">of {{ pr.roll.value.total }} left</span></span>
        </div>
        <div class="bar"><div :style="{ width: rollPct + '%' }" :class="{ low: rollPct < 10 }" /></div>
      </div>
      <p v-else class="muted small">No roll detected (lid open, or a roll without an RFID tag).</p>

      <div class="row">
        <button class="btn small" :disabled="pr.printing.value" @click="pr.disconnect">Disconnect</button>
        <button class="btn small ghost" @click="showLog = !showLog">{{ showLog ? 'Hide log' : 'Protocol log' }}</button>
      </div>
    </template>

    <div v-if="showLog" class="log">
      <div class="row tight">
        <span class="muted small">{{ pr.log.value.length }} lines</span>
        <button class="btn small ghost" @click="pr.clearLog">Clear</button>
      </div>
      <pre>{{ pr.log.value.join('\n') }}</pre>
    </div>
  </section>
</template>

<style scoped>
.facts { display: grid; grid-template-columns: auto 1fr; gap: 5px 12px; margin: 0 0 12px; font-size: 14px; }
.facts dt { color: var(--muted); }
.facts dd { margin: 0; overflow-wrap: anywhere; }
.battery { display: inline-flex; gap: 2px; vertical-align: middle; }
.battery i { width: 7px; height: 12px; border-radius: 2px; background: var(--line); }
.battery i.on { background: var(--ok); }
.roll { border-top: 1px solid var(--line); padding-top: 10px; }
.roll-head { display: flex; justify-content: space-between; font-size: 14px; margin-bottom: 6px; }
.bar { height: 8px; background: var(--line); border-radius: 4px; overflow: hidden; }
.bar > div { height: 100%; background: var(--ok); transition: width 0.3s; }
.bar > div.low { background: var(--err); }
.log pre { max-height: 220px; overflow: auto; font-size: 11px; margin: 6px 0 0; background: var(--bg); padding: 8px; border-radius: 6px; }
.row.tight { margin-top: 10px; justify-content: space-between; align-items: center; }
</style>
