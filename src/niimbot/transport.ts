import type { Bytes } from './packet'

/** A byte pipe to the printer: USB serial or Bluetooth LE. */
export interface Transport {
  readonly kind: 'usb' | 'ble'
  readonly name: string
  /** Bytes as they arrive (frames may be split or merged). */
  onData: ((bytes: Uint8Array) => void) | null
  /** Called once if the link drops on its own (not after close()). */
  onClose: ((err?: unknown) => void) | null
  open(): Promise<void>
  write(bytes: Bytes): Promise<void>
  close(): Promise<void>
}

export class TransportError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'TransportError'
  }
}

/** True when the user dismissed the browser's device chooser. */
export function isChooserCancelled(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'NotFoundError'
}
