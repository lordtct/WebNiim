import { computed, ref, shallowRef } from 'vue'
import {
  BleTransport,
  NiimbotPrinter,
  PrinterAsleepError,
  SerialTransport,
  bluetoothSupported,
  describePacket,
  isChooserCancelled,
  knownSerialPorts,
  modelByDeviceType,
  requestBleDevice,
  requestSerialPort,
  serialSupported,
  type DeviceInfo,
  type PrintPage,
  type RollInfo,
  type Transport,
} from '../niimbot'
import { errorText, notify } from './useToast'

export type ConnState = 'idle' | 'connecting' | 'connected'

export interface PrintJob {
  page: PrintPage
  copies: number
}

export interface JobProgress {
  /** labels finished so far, over all jobs */
  done: number
  total: number
  stage: string
}

const POLL_MS = 4000
const MAX_LOG = 400

// One printer per page, shared by every component.
const printer = shallowRef<NiimbotPrinter | null>(null)
const state = ref<ConnState>('idle')
const info = ref<DeviceInfo | null>(null)
const roll = ref<RollInfo | null>(null)
const battery = ref<number | null>(null)
const printing = ref(false)
const progress = ref<JobProgress | null>(null)
const log = ref<string[]>([])
let abort: AbortController | null = null

let pollTimer: ReturnType<typeof setInterval> | undefined
let pollTick = 0
let pollFailures = 0
let started = false
const t0 = performance.now()

function addLog(line: string) {
  const ms = (performance.now() - t0).toFixed(0).padStart(7)
  log.value.push(`${ms} ${line}`)
  if (log.value.length > MAX_LOG) log.value.splice(0, log.value.length - MAX_LOG)
}

function reset() {
  clearInterval(pollTimer)
  pollTimer = undefined
  printer.value = null
  state.value = 'idle'
  info.value = null
  roll.value = null
  battery.value = null
}

async function attach(t: Transport): Promise<void> {
  state.value = 'connecting'
  addLog(`connecting via ${t.name}`)
  let p: NiimbotPrinter
  try {
    p = await NiimbotPrinter.connect(t)
  } catch (e) {
    state.value = 'idle'
    throw e
  }
  p.log = (dir, pkt) => addLog(`${dir} ${describePacket(pkt)}`)
  p.onDisconnect = (err) => {
    addLog(`link dropped${err ? `: ${errorText(err)}` : ''}`)
    reset()
    notify('warning', 'Printer disconnected', 'Plug it back in or reconnect.')
  }
  printer.value = p
  state.value = 'connected'
  try {
    info.value = await p.info()
    battery.value = info.value.battery
    roll.value = await p.roll()
  } catch (e) {
    addLog(`status read failed: ${errorText(e)}`)
  }
  pollTick = 0
  pollFailures = 0
  pollTimer = setInterval(poll, POLL_MS)
}

async function poll() {
  const p = printer.value
  if (!p || printing.value) return
  try {
    const r = await p.pollIfIdle(++pollTick % 4 === 0)
    if (!r) return
    pollFailures = 0
    battery.value = r.battery
    if (r.roll !== undefined) roll.value = r.roll
  } catch (e) {
    if (++pollFailures >= 3 && printer.value === p) {
      addLog(`printer stopped answering: ${errorText(e)}`)
      await p.close().catch(() => {})
      reset()
      notify('warning', 'Printer stopped answering', 'Check that it is switched on, then reconnect.')
    }
  }
}

async function connectUsb(): Promise<void> {
  if (!serialSupported()) return notify('error', 'USB is not available', 'Use Chrome or Edge on a computer.')
  try {
    const port = await requestSerialPort()
    await attach(new SerialTransport(port))
    notify('success', 'Connected over USB')
  } catch (e) {
    if (!isChooserCancelled(e)) notify('error', 'Could not connect', errorText(e))
  }
}

async function connectBluetooth(): Promise<void> {
  if (!bluetoothSupported())
    return notify('error', 'Bluetooth is not available', 'Use Chrome or Edge, and make sure Bluetooth is on.')
  try {
    const dev = await requestBleDevice()
    await attach(new BleTransport(dev))
    notify('success', `Connected to ${dev.name ?? 'printer'}`)
  } catch (e) {
    if (!isChooserCancelled(e)) notify('error', 'Could not connect', errorText(e))
  }
}

/** Connects to a USB printer this site was allowed before, without asking. */
async function autoConnect(): Promise<void> {
  if (state.value !== 'idle') return
  for (const port of await knownSerialPorts()) {
    try {
      await attach(new SerialTransport(port))
      return
    } catch (e) {
      addLog(`auto-connect failed: ${errorText(e)}`)
    }
  }
}

async function disconnect(): Promise<void> {
  const p = printer.value
  reset()
  await p?.close().catch(() => {})
  addLog('disconnected')
}

async function refresh(): Promise<void> {
  const p = printer.value
  if (!p) return
  try {
    info.value = await p.info()
    battery.value = info.value.battery
    roll.value = await p.roll()
  } catch (e) {
    notify('error', 'Could not read the printer', errorText(e))
  }
}

/**
 * Prints jobs one after another. Returns the number of labels printed.
 * Errors are reported as toasts.
 */
async function printJobs(jobs: PrintJob[], density: number): Promise<number> {
  const p = printer.value
  if (!p || printing.value || jobs.length === 0) return 0
  printing.value = true
  abort = new AbortController()
  const total = jobs.reduce((n, j) => n + j.copies, 0)
  let done = 0
  progress.value = { done: 0, total, stage: 'Preparing' }
  try {
    for (const job of jobs) {
      await p.print(job.page, {
        copies: job.copies,
        density,
        labelType: roll.value?.type && roll.value.type > 0 ? roll.value.type : 1,
        signal: abort.signal,
        onProgress: (x) =>
          (progress.value = { done: done + Math.min(x.page, job.copies), total, stage: x.stage }),
      })
      done += job.copies
    }
    notify('success', total === 1 ? 'Printed 1 label' : `Printed ${total} labels`)
  } catch (e) {
    if (abort.signal.aborted) notify('info', 'Printing stopped', done ? `${done} of ${total} labels were printed.` : undefined)
    else if (e instanceof PrinterAsleepError) notify('warning', 'Wake the printer', e.message)
    else notify('error', 'Printing failed', errorText(e) + (done ? ` (${done} of ${total} labels printed)` : ''))
  } finally {
    printing.value = false
    progress.value = null
    abort = null
    if (printer.value === p) {
      try {
        roll.value = await p.roll()
      } catch {
        /* polled again later */
      }
    }
  }
  return done
}

function cancelPrint() {
  abort?.abort()
}

/** Starts auto-connect (once per page). */
function start() {
  if (started) return
  started = true
  if (serialSupported()) {
    navigator.serial.addEventListener('connect', () => {
      addLog('USB device plugged in')
      setTimeout(() => void autoConnect(), 600)
    })
    void autoConnect()
  }
}

export function usePrinter() {
  start()
  return {
    state,
    info,
    roll,
    battery,
    printing,
    progress,
    log,
    connected: computed(() => state.value === 'connected'),
    model: computed(() => (info.value ? modelByDeviceType(info.value.deviceType) : undefined)),
    transportKind: computed(() => printer.value?.transport.kind),
    printerName: computed(() => printer.value?.name),
    canUsb: serialSupported(),
    canBluetooth: bluetoothSupported(),
    connectUsb,
    connectBluetooth,
    disconnect,
    refresh,
    printJobs,
    cancelPrint,
    clearLog: () => (log.value = []),
  }
}
