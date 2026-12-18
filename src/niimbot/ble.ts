import type { Bytes } from './packet'
import { TransportError, type Transport } from './transport'

export const BLE_SERVICE = 'e7810a71-73ae-499d-8c15-faa9aef0c3f2'
export const BLE_CHARACTERISTIC = 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f'

export const bluetoothSupported = (): boolean => typeof navigator !== 'undefined' && 'bluetooth' in navigator

/** Shows the browser's Bluetooth chooser. Throws NotFoundError if the user cancels. */
export function requestBleDevice(): Promise<BluetoothDevice> {
  return navigator.bluetooth.requestDevice({
    filters: [
      { services: [BLE_SERVICE] },
      { namePrefix: 'D11' },
      { namePrefix: 'D101' },
      { namePrefix: 'B1' },
      { namePrefix: 'B21' },
      { namePrefix: 'B3' },
    ],
    optionalServices: [BLE_SERVICE],
  })
}

/** Bluetooth LE GATT link (the transport Niimbot's phone app uses). */
export class BleTransport implements Transport {
  readonly kind = 'ble' as const
  onData: ((bytes: Uint8Array) => void) | null = null
  onClose: ((err?: unknown) => void) | null = null

  private ch: BluetoothRemoteGATTCharacteristic | null = null
  private closing = false
  private dropped = false
  private writes: Promise<unknown> = Promise.resolve()

  constructor(readonly device: BluetoothDevice) {}

  get name(): string {
    return this.device.name || 'Bluetooth printer'
  }

  private readonly onValue = (ev: Event) => {
    const v = (ev.target as BluetoothRemoteGATTCharacteristic).value
    if (v) this.onData?.(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))
  }

  private readonly onGone = () => {
    if (this.closing || this.dropped) return
    this.dropped = true
    this.onClose?.(new TransportError('The Bluetooth link dropped.'))
  }

  async open(): Promise<void> {
    const gatt = this.device.gatt
    if (!gatt) throw new TransportError('This device has no Bluetooth LE services.')
    try {
      const server = await gatt.connect()
      const svc = await server.getPrimaryService(BLE_SERVICE)
      const ch = await svc.getCharacteristic(BLE_CHARACTERISTIC)
      ch.addEventListener('characteristicvaluechanged', this.onValue)
      await ch.startNotifications()
      this.device.addEventListener('gattserverdisconnected', this.onGone)
      this.ch = ch
    } catch (e) {
      try {
        gatt.disconnect()
      } catch {
        /* ignore */
      }
      throw new TransportError(`Could not connect to ${this.name} over Bluetooth. Is it on and nearby?`, { cause: e })
    }
  }

  write(bytes: Bytes): Promise<void> {
    // GATT allows one operation at a time, so writes are queued.
    const run = this.writes.then(async () => {
      const ch = this.ch
      if (!ch) throw new TransportError('Not connected.')
      try {
        if (ch.properties.writeWithoutResponse) await ch.writeValueWithoutResponse(bytes)
        else await ch.writeValueWithResponse(bytes)
      } catch (e) {
        if (!this.device.gatt?.connected) this.onGone()
        throw new TransportError('Bluetooth write failed.', { cause: e })
      }
    })
    this.writes = run.catch(() => {})
    return run
  }

  async close(): Promise<void> {
    this.closing = true
    const ch = this.ch
    this.ch = null
    if (ch) {
      ch.removeEventListener('characteristicvaluechanged', this.onValue)
      try {
        await ch.stopNotifications()
      } catch {
        /* ignore */
      }
    }
    this.device.removeEventListener('gattserverdisconnected', this.onGone)
    try {
      this.device.gatt?.disconnect()
    } catch {
      /* ignore */
    }
  }
}
