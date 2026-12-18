import { Cmd, InfoKey, PacketParser, encodePacket, type Packet } from './packet'
import type { Transport } from './transport'

export interface DeviceInfo {
  deviceType: number
  firmware: string
  hardware: string
  serial: string
  battery: number | null
  density: number | null
  autoShutdown: number | null
  labelType: number | null
}

export interface RollInfo {
  uuid: string
  barcode: string
  serial: string
  total: number
  used: number
  type: number
  remaining: number
}

export interface Heartbeat {
  raw: Uint8Array
  closingState: number | null
  powerLevel: number | null
  paperState: number | null
  rfidState: number | null
}

/** A label ready to send: one entry per printed row, 1 bit per dot, MSB first, 1 = black. */
export interface PrintPage {
  /** dots across the head */
  width: number
  /** number of rows (along the feed) */
  height: number
  rows: Uint8Array[]
}

export interface PrintProgress {
  page: number
  pages: number
  progress1: number
  progress2: number
  stage: 'Preparing' | 'Sending image' | 'Waiting for printer' | 'Printing' | 'Done'
}

export interface PrintOptions {
  copies?: number
  density: number
  labelType?: number
  onProgress?: (p: PrintProgress) => void
  signal?: AbortSignal
}

export class PrinterError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'PrinterError'
  }
}

/** The printer talks but its print engine doesn't start (it auto-powered-off while on USB power). */
export class PrinterAsleepError extends PrinterError {
  constructor() {
    super(
      'The printer accepted the label but its print mechanism didn’t start. It has most likely powered itself off ' +
        '(it keeps talking over USB while charging). Press the printer’s power button to wake it, then print again.',
    )
    this.name = 'PrinterAsleepError'
  }
}

export class UnsupportedCommandError extends PrinterError {
  constructor(cmd: number) {
    super(`Command 0x${cmd.toString(16).toUpperCase()} is not supported by this printer.`)
    this.name = 'UnsupportedCommandError'
  }
}

export type PacketLog = (dir: '>>' | '<<', p: Packet) => void

const ROW_INTERVAL_MS = 10 // pacing verified on the D110 over USB

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

function asInt(d: Uint8Array | null): number | null {
  if (!d || d.length === 0 || d.length > 4) return null
  let v = 0
  for (const b of d) v = v * 256 + b
  return v
}

const version = (d: Uint8Array | null) => {
  const v = asInt(d)
  return v === null ? '—' : (v / 100).toFixed(2)
}

const ascii = (d: Uint8Array, start = 0, len = d.length - start) =>
  String.fromCharCode(...d.subarray(start, start + len))

const be16 = (d: Uint8Array, i: number) => (d[i] << 8) | d[i + 1]

export class NiimbotPrinter {
  private parser = new PacketParser()
  private inbox: Packet[] = []
  private wakeUp: (() => void) | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private pending = 0
  private closed = false

  /** Every packet sent and received (image rows are sampled). */
  log: PacketLog | null = null
  /** Called once when the link drops on its own. */
  onDisconnect: ((err?: unknown) => void) | null = null

  private constructor(readonly transport: Transport) {
    transport.onData = (bytes) => {
      for (const p of this.parser.feed(bytes)) {
        this.log?.('<<', p)
        this.inbox.push(p)
      }
      this.wake()
    }
    transport.onClose = (err) => {
      if (this.closed) return
      this.closed = true
      this.wake()
      this.onDisconnect?.(err)
    }
  }

  /** Opens the transport and checks that a Niimbot printer answers. */
  static async connect(t: Transport): Promise<NiimbotPrinter> {
    await t.open()
    const p = new NiimbotPrinter(t)
    try {
      await p.heartbeat()
    } catch (e) {
      await p.close()
      throw new PrinterError(`No Niimbot printer answered on ${t.name}. Is it switched on?`, { cause: e })
    }
    return p
  }

  get name(): string {
    return this.transport.name
  }
  get isBusy(): boolean {
    return this.pending > 0
  }
  get isClosed(): boolean {
    return this.closed
  }

  async close(): Promise<void> {
    this.closed = true
    this.wake()
    await this.transport.close()
  }

  // ---------------- low level ----------------

  private wake() {
    const w = this.wakeUp
    this.wakeUp = null
    w?.()
  }

  private waitForPacket(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const t = setTimeout(() => {
        this.wakeUp = null
        resolve()
      }, ms)
      this.wakeUp = () => {
        clearTimeout(t)
        resolve()
      }
    })
  }

  private async send(cmd: number, data: ArrayLike<number>): Promise<void> {
    if (this.closed) throw new PrinterError('The printer is not connected.')
    const bytes = encodePacket(cmd, data)
    if (cmd !== Cmd.ImageRow || be16(bytes, 4) % 40 === 0) this.log?.('>>', { cmd, data: bytes.slice(4, -3) })
    await this.transport.write(bytes)
  }

  private async transact(
    cmd: number,
    data: ArrayLike<number>,
    opts: { timeout?: number; expect?: number[]; signal?: AbortSignal } = {},
  ): Promise<Uint8Array> {
    this.inbox.length = 0 // drop stale / unsolicited packets
    opts.signal?.throwIfAborted()
    await this.send(cmd, data)
    const deadline = performance.now() + (opts.timeout ?? 2000)
    for (;;) {
      while (this.inbox.length) {
        const p = this.inbox.shift()!
        const match = opts.expect ? opts.expect.includes(p.cmd) : p.cmd === ((cmd + 1) & 0xff) || p.cmd === ((cmd + 0x10) & 0xff)
        if (match) return p.data
        if (p.cmd === 0x00) throw new UnsupportedCommandError(cmd)
        // anything else (e.g. 0xD3 rows-received) is unsolicited; ignore
      }
      if (this.closed) throw new PrinterError('Lost connection to the printer.')
      opts.signal?.throwIfAborted()
      const left = deadline - performance.now()
      if (left <= 0) throw new PrinterError(`The printer did not answer command 0x${cmd.toString(16).toUpperCase()}.`)
      await this.waitForPacket(left)
    }
  }

  private async ack(cmd: number, data: ArrayLike<number>, signal?: AbortSignal): Promise<boolean> {
    const d = await this.transact(cmd, data, { signal })
    return d.length > 0 && d[0] !== 0
  }

  /** Runs f with exclusive use of the link. */
  private exclusive<T>(f: () => Promise<T>): Promise<T> {
    this.pending++
    const run = this.queue.then(f)
    this.queue = run.catch(() => {})
    return run.finally(() => {
      this.pending--
    })
  }

  // ---------------- queries ----------------

  private async infoRaw(key: InfoKey): Promise<Uint8Array | null> {
    try {
      return await this.transact(Cmd.GetInfo, [key], { expect: [0x40 + key] })
    } catch (e) {
      if (e instanceof UnsupportedCommandError) return null
      throw e
    }
  }

  private async readInfo(): Promise<DeviceInfo> {
    const deviceType = asInt(await this.infoRaw(InfoKey.DeviceType)) ?? 0
    const firmware = version(await this.infoRaw(InfoKey.SoftwareVersion))
    const hardware = version(await this.infoRaw(InfoKey.HardwareVersion))
    const s = await this.infoRaw(InfoKey.DeviceSerial)
    const serial = !s ? '—' : s.every((b) => b >= 0x20 && b < 0x7f) ? ascii(s) : Array.from(s, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()
    const battery = asInt(await this.infoRaw(InfoKey.Battery))
    const density = asInt(await this.infoRaw(InfoKey.Density))
    const autoShutdown = asInt(await this.infoRaw(InfoKey.AutoShutdown))
    const labelType = asInt(await this.infoRaw(InfoKey.LabelType))
    return { deviceType, firmware, hardware, serial, battery, density, autoShutdown, labelType }
  }

  private async readRoll(): Promise<RollInfo | null> {
    let d: Uint8Array
    try {
      d = await this.transact(Cmd.GetRfid, [1])
    } catch (e) {
      if (e instanceof UnsupportedCommandError) return null
      throw e
    }
    if (d.length === 0 || d[0] === 0) return null
    try {
      let i = 8
      const uuid = Array.from(d.subarray(0, 8), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()
      const bl = d[i++]
      const barcode = ascii(d, i, bl)
      i += bl
      const sl = d[i++]
      const serial = ascii(d, i, sl)
      i += sl
      if (i + 5 > d.length) return null
      const total = be16(d, i)
      const used = be16(d, i + 2)
      const type = d[i + 4]
      return { uuid, barcode, serial, total, used, type, remaining: Math.max(0, total - used) }
    } catch {
      return null
    }
  }

  private async readHeartbeat(): Promise<Heartbeat> {
    const d = await this.transact(Cmd.Heartbeat, [1], { expect: [0xdd, 0xde, 0xdf, 0xd9] })
    const at = (i: number) => (i < d.length ? d[i] : null)
    switch (d.length) {
      case 20:
        return { raw: d, closingState: null, powerLevel: null, paperState: at(18), rfidState: at(19) }
      case 19:
        return { raw: d, closingState: at(15), powerLevel: at(16), paperState: at(17), rfidState: at(18) }
      case 13:
        return { raw: d, closingState: at(9), powerLevel: at(10), paperState: at(11), rfidState: at(12) }
      case 10:
        return { raw: d, closingState: at(8), powerLevel: at(9), paperState: null, rfidState: at(8) }
      case 9:
        return { raw: d, closingState: at(8), powerLevel: null, paperState: null, rfidState: null }
      default:
        return { raw: d, closingState: null, powerLevel: null, paperState: null, rfidState: null }
    }
  }

  heartbeat = () => this.exclusive(() => this.readHeartbeat())
  info = () => this.exclusive(() => this.readInfo())
  roll = () => this.exclusive(() => this.readRoll())

  /**
   * Background status poll. Does nothing (returns undefined) while anything else is using the printer,
   * so it never delays a print.
   */
  pollIfIdle(includeRoll: boolean): Promise<{ battery: number | null; roll?: RollInfo | null } | undefined> {
    if (this.pending > 0 || this.closed) return Promise.resolve(undefined)
    return this.exclusive(async () => {
      const battery = asInt(await this.infoRaw(InfoKey.Battery))
      return includeRoll ? { battery, roll: await this.readRoll() } : { battery }
    })
  }

  // ---------------- printing ----------------

  /** Prints one bitmap `copies` times as a single job. */
  print(page: PrintPage, opts: PrintOptions): Promise<void> {
    const copies = Math.max(1, opts.copies ?? 1)
    const { signal } = opts
    const report = (p: Omit<PrintProgress, 'pages'>) => opts.onProgress?.({ ...p, pages: copies })

    const require = async (cmd: number, data: number[], what: string) => {
      if (!(await this.ack(cmd, data, signal)))
        throw new PrinterError(`The printer refused “${what}”. Check that the lid is closed and a roll is loaded.`)
    }

    return this.exclusive(async () => {
      let started = false
      try {
        report({ page: 0, progress1: 0, progress2: 0, stage: 'Preparing' })
        await require(Cmd.SetLabelDensity, [opts.density], 'set density')
        await require(Cmd.SetLabelType, [opts.labelType ?? 1], 'set label type')
        await require(Cmd.StartPrint, [1], 'start print')
        started = true
        await require(Cmd.StartPagePrint, [1], 'start page')
        await require(
          Cmd.SetDimension,
          [page.height >> 8, page.height & 0xff, page.width >> 8, page.width & 0xff],
          'set dimensions',
        )
        await require(Cmd.SetQuantity, [copies >> 8, copies & 0xff], 'set quantity')

        report({ page: 0, progress1: 0, progress2: 0, stage: 'Sending image' })
        await this.sendRows(page, signal)

        let pageEnded = false
        for (let i = 0; i < 100 && !pageEnded; i++) {
          pageEnded = await this.ack(Cmd.EndPagePrint, [1], signal)
          if (!pageEnded) await sleep(50)
        }
        if (!pageEnded) throw new PrinterError('The printer did not accept the end of the page.')

        const deadline = Date.now() + (30 + 10 * copies) * 1000
        // A printer whose print engine is asleep still answers, but reports the previous job's
        // "100 % done, page 0" forever. A real job starts below 100.
        let sawProgress = false
        const frozenSince = Date.now()
        for (;;) {
          const s = await this.transact(Cmd.GetPrintStatus, [1], { signal })
          const pageNo = s.length >= 2 ? be16(s, 0) : 0
          const p1 = s.length >= 3 ? s[2] : 0
          const p2 = s.length >= 4 ? s[3] : 0
          if (pageNo > 0 || p1 < 100 || p2 < 100) sawProgress = true
          if (!sawProgress && Date.now() - frozenSince > 3000) throw new PrinterAsleepError()
          report({ page: pageNo, progress1: p1, progress2: p2, stage: sawProgress ? 'Printing' : 'Waiting for printer' })
          if (pageNo >= copies) break
          if (Date.now() > deadline)
            throw new PrinterError('Printing did not finish in time. Check the roll and lid, or power-cycle the printer.')
          await sleep(150)
        }

        await this.ack(Cmd.EndPrint, [1])
        started = false
        report({ page: copies, progress1: 100, progress2: 100, stage: 'Done' })
      } finally {
        if (started && !this.closed) {
          try {
            await this.ack(Cmd.EndPrint, [1])
          } catch {
            /* best effort */
          }
        }
      }
    })
  }

  private async sendRows(page: PrintPage, signal?: AbortSignal): Promise<void> {
    const start = performance.now()
    for (let y = 0; y < page.rows.length; y++) {
      signal?.throwIfAborted()
      const row = page.rows[y]
      const data = new Uint8Array(6 + row.length)
      data[0] = y >> 8
      data[1] = y & 0xff
      // bytes 2..4: black-dot counts (printer ignores zeros); byte 5: repeat count
      data[5] = 1
      data.set(row, 6)
      await this.send(Cmd.ImageRow, data)
      const wait = start + (y + 1) * ROW_INTERVAL_MS - performance.now()
      if (wait > 0) await sleep(wait)
    }
  }
}
