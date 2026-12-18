/** Bytes backed by a plain ArrayBuffer (what Web Serial / Web Bluetooth writes accept). */
export type Bytes = Uint8Array<ArrayBuffer>

/** One Niimbot frame: 55 55 CMD LEN DATA... XOR AA AA. */
export interface Packet {
  cmd: number
  data: Bytes
}

export const Cmd = {
  GetInfo: 0x40,
  GetRfid: 0x1a,
  Heartbeat: 0xdc,
  SetLabelType: 0x23,
  SetLabelDensity: 0x21,
  StartPrint: 0x01,
  EndPrint: 0xf3,
  StartPagePrint: 0x03,
  EndPagePrint: 0xe3,
  SetDimension: 0x13,
  SetQuantity: 0x15,
  GetPrintStatus: 0xa3,
  ImageRow: 0x85,
} as const

export const InfoKey = {
  Density: 1,
  PrintSpeed: 2,
  LabelType: 3,
  Language: 6,
  AutoShutdown: 7,
  DeviceType: 8,
  SoftwareVersion: 9,
  Battery: 10,
  DeviceSerial: 11,
  HardwareVersion: 12,
} as const
export type InfoKey = (typeof InfoKey)[keyof typeof InfoKey]

export function encodePacket(cmd: number, data: ArrayLike<number>): Bytes {
  const n = data.length
  const buf = new Uint8Array(n + 7)
  buf[0] = 0x55
  buf[1] = 0x55
  buf[2] = cmd
  buf[3] = n
  let chk = cmd ^ n
  for (let i = 0; i < n; i++) {
    buf[4 + i] = data[i]
    chk ^= data[i]
  }
  buf[4 + n] = chk & 0xff
  buf[5 + n] = 0xaa
  buf[6 + n] = 0xaa
  return buf
}

export function hex(bytes: ArrayLike<number>): string {
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0')
  return s.toUpperCase()
}

export function describePacket(p: Packet): string {
  return `0x${p.cmd.toString(16).padStart(2, '0').toUpperCase()} [${hex(p.data)}]`
}

/** Reassembles frames from an arbitrary byte stream, skipping noise and bad checksums. */
export class PacketParser {
  private buf: number[] = []

  feed(bytes: ArrayLike<number>): Packet[] {
    for (let i = 0; i < bytes.length; i++) this.buf.push(bytes[i])
    const out: Packet[] = []
    const b = this.buf
    for (;;) {
      let start = -1
      for (let i = 0; i + 1 < b.length; i++) {
        if (b[i] === 0x55 && b[i + 1] === 0x55) {
          start = i
          break
        }
      }
      if (start < 0) {
        // keep a trailing 0x55 in case the next chunk starts with the second one
        if (b.length > 0 && b[b.length - 1] === 0x55) b.splice(0, b.length - 1)
        else b.length = 0
        break
      }
      if (start > 0) b.splice(0, start)
      if (b.length < 4) break
      const len = b[3]
      const total = len + 7
      if (b.length < total) break

      const cmd = b[2]
      let chk = cmd ^ len
      const data = new Uint8Array(len)
      for (let i = 0; i < len; i++) {
        data[i] = b[4 + i]
        chk ^= data[i]
      }
      if (b[4 + len] === chk && b[5 + len] === 0xaa && b[6 + len] === 0xaa) {
        out.push({ cmd, data })
        b.splice(0, total)
      } else {
        b.splice(0, 1) // resync
      }
    }
    return out
  }
}
