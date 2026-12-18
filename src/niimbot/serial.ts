import type { Bytes } from './packet'
import { TransportError, type Transport } from './transport'

/** Niimbot D-series USB CDC (STM32 virtual COM port). */
export const USB_FILTERS: SerialPortFilter[] = [{ usbVendorId: 0x0483, usbProductId: 0x5743 }]

export const serialSupported = (): boolean => typeof navigator !== 'undefined' && 'serial' in navigator

/** Shows the browser's port chooser. Throws NotFoundError if the user cancels. */
export function requestSerialPort(): Promise<SerialPort> {
  return navigator.serial.requestPort({ filters: USB_FILTERS })
}

/** Ports this site was already allowed to use (no chooser needed). */
export async function knownSerialPorts(): Promise<SerialPort[]> {
  if (!serialSupported()) return []
  const ports = await navigator.serial.getPorts()
  return ports.filter((p) => {
    const i = p.getInfo()
    return USB_FILTERS.some((f) => i.usbVendorId === f.usbVendorId && i.usbProductId === f.usbProductId)
  })
}

export class SerialTransport implements Transport {
  readonly kind = 'usb' as const
  readonly name = 'USB'
  onData: ((bytes: Uint8Array) => void) | null = null
  onClose: ((err?: unknown) => void) | null = null

  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null
  private readLoop: Promise<void> | null = null
  private closing = false
  private dropped = false

  constructor(readonly port: SerialPort) {}

  async open(): Promise<void> {
    try {
      await this.port.open({ baudRate: 115200, bufferSize: 4096 })
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'InvalidStateError')) {
        throw new TransportError(
          'Could not open the printer’s USB port. Close any other program that uses it (NiimPrintX, Niimbot’s app, serial tools) and try again.',
          { cause: e },
        )
      }
      // InvalidStateError: already open in this page; reuse it
    }
    // pyserial asserts DTR/RTS by default and the printer was verified that way
    await this.port.setSignals({ dataTerminalReady: true, requestToSend: true }).catch(() => {})
    if (!this.port.readable || !this.port.writable) throw new TransportError('The USB port is not readable/writable.')
    this.writer = this.port.writable.getWriter()
    this.readLoop = this.runReadLoop(this.port.readable.getReader())
  }

  private async runReadLoop(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<void> {
    this.reader = reader
    let error: unknown
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        if (value && value.length) this.onData?.(value)
      }
    } catch (e) {
      error = e
    } finally {
      reader.releaseLock()
    }
    this.drop(error)
  }

  private drop(err?: unknown) {
    if (this.closing || this.dropped) return
    this.dropped = true
    this.onClose?.(err)
  }

  async write(bytes: Bytes): Promise<void> {
    if (!this.writer) throw new TransportError('Not connected.')
    try {
      await this.writer.write(bytes)
    } catch (e) {
      this.drop(e)
      throw new TransportError('Lost connection to the printer.', { cause: e })
    }
  }

  async close(): Promise<void> {
    this.closing = true
    try {
      await this.reader?.cancel()
    } catch {
      /* already gone */
    }
    try {
      await this.readLoop
    } catch {
      /* ignore */
    }
    try {
      this.writer?.releaseLock()
    } catch {
      /* ignore */
    }
    try {
      await this.port.close()
    } catch {
      /* unplugged */
    }
    this.reader = null
    this.writer = null
  }
}
