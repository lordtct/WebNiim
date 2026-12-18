// {placeholders} in text and codes: {date[:fmt]}, {time[:fmt]}, {datetime[:fmt]}, {counter[:fmt]}, {Column}.
// Formats follow .NET custom date/number formats so labels behave the same as in NiimPrintX.WinUI.

const PLACEHOLDER = /\{([^{}:]+)(?::([^{}]*))?\}/g

export class VariableContext {
  readonly now: Date
  readonly counter: number
  readonly row: Record<string, string> | null

  constructor(init: { now?: Date; counter?: number; row?: Record<string, string> | null } = {}) {
    this.now = init.now ?? new Date()
    this.counter = init.counter ?? 1
    this.row = init.row ?? null
  }

  apply(s: string | null | undefined): string {
    if (!s || !s.includes('{')) return s ?? ''
    return s.replace(PLACEHOLDER, (m, rawName: string, fmt: string | undefined) => {
      const name = rawName.trim()
      switch (name.toLowerCase()) {
        case 'date':
          return formatDate(this.now, fmt ?? 'yyyy-MM-dd')
        case 'time':
          return formatDate(this.now, fmt ?? 'HH:mm')
        case 'datetime':
          return formatDate(this.now, fmt ?? 'yyyy-MM-dd HH:mm')
        case 'counter':
          return formatNumber(this.counter, fmt ?? '0')
      }
      if (this.row) {
        const key = Object.keys(this.row).find((k) => k.toLowerCase() === name.toLowerCase())
        if (key !== undefined) return this.row[key]
      }
      return m
    })
  }
}

export const usesVariables = (s: string | null | undefined): boolean => !!s && new RegExp(PLACEHOLDER.source).test(s)
export const usesCounter = (s: string | null | undefined): boolean => !!s && /\{\s*counter\s*(:[^{}]*)?\}/i.test(s)

const pad = (n: number, w: number) => String(n).padStart(w, '0')

export function formatDate(d: Date, fmt: string): string {
  // single-letter standard formats
  if (fmt === 'd') return d.toLocaleDateString()
  if (fmt === 'D') return d.toLocaleDateString(undefined, { dateStyle: 'long' })
  if (fmt === 't') return d.toLocaleTimeString(undefined, { timeStyle: 'short' })
  if (fmt === 'T') return d.toLocaleTimeString()
  const month = (style: 'short' | 'long') => d.toLocaleDateString(undefined, { month: style })
  const weekday = (style: 'short' | 'long') => d.toLocaleDateString(undefined, { weekday: style })
  return fmt.replace(/'[^']*'|"[^"]*"|yyyy|yy|MMMM|MMM|MM|M|dddd|ddd|dd|d|HH|H|hh|h|mm|m|ss|s|tt|\\./g, (t) => {
    switch (t) {
      case 'yyyy': return String(d.getFullYear())
      case 'yy': return pad(d.getFullYear() % 100, 2)
      case 'MMMM': return month('long')
      case 'MMM': return month('short')
      case 'MM': return pad(d.getMonth() + 1, 2)
      case 'M': return String(d.getMonth() + 1)
      case 'dddd': return weekday('long')
      case 'ddd': return weekday('short')
      case 'dd': return pad(d.getDate(), 2)
      case 'd': return String(d.getDate())
      case 'HH': return pad(d.getHours(), 2)
      case 'H': return String(d.getHours())
      case 'hh': return pad(d.getHours() % 12 || 12, 2)
      case 'h': return String(d.getHours() % 12 || 12)
      case 'mm': return pad(d.getMinutes(), 2)
      case 'm': return String(d.getMinutes())
      case 'ss': return pad(d.getSeconds(), 2)
      case 's': return String(d.getSeconds())
      case 'tt': return d.getHours() < 12 ? 'AM' : 'PM'
    }
    if (t.startsWith('\\')) return t.slice(1)
    return t.slice(1, -1) // quoted literal
  })
}

export function formatNumber(n: number, fmt: string): string {
  const std = /^[dD](\d+)$/.exec(fmt)
  if (std) return String(Math.trunc(n)).padStart(Number(std[1]), '0')
  const m = /^([^0#]*)([0#]+)(.*)$/.exec(fmt)
  if (!m) return String(n)
  const zeros = (m[2].match(/0/g) ?? []).length
  const sign = n < 0 ? '-' : ''
  return m[1] + sign + String(Math.abs(Math.trunc(n))).padStart(zeros, '0') + m[3]
}

/** Rows for batch printing, parsed from pasted CSV / TSV / plain lines. */
export interface BatchData {
  columns: string[]
  rows: Record<string, string>[]
}

export const EMPTY_BATCH: BatchData = { columns: [], rows: [] }

export function parseBatch(text: string | null | undefined, hasHeader: boolean): BatchData {
  if (!text || !text.trim()) return EMPTY_BATCH
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim().length > 0)
  if (lines.length === 0) return EMPTY_BATCH
  const sep = detectSeparator(lines[0])
  const table = lines.map((l) => splitCsv(l, sep))
  const width = Math.max(...table.map((r) => r.length))

  let cols: string[]
  if (hasHeader) {
    cols = table[0].map((c, i) => (c.trim() ? c.trim() : String(i + 1)))
    while (cols.length < width) cols.push(String(cols.length + 1))
    table.shift()
  } else {
    cols = width === 1 ? ['value'] : Array.from({ length: width }, (_, i) => String(i + 1))
  }

  const rows = table.map((r) => {
    const d: Record<string, string> = {}
    cols.forEach((c, i) => {
      const v = r[i] ?? ''
      d[c] = v
      d[String(i + 1)] = v // {1}, {2}… always work
    })
    if (cols.length === 1) d.value = d[cols[0]]
    return d
  })
  return { columns: cols, rows }
}

function detectSeparator(line: string): string {
  if (line.includes('\t')) return '\t'
  const commas = line.split(',').length - 1
  const semis = line.split(';').length - 1
  return semis > commas ? ';' : ','
}

function splitCsv(line: string, sep: string): string[] {
  const res: string[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (c === '"') q = false
      else cur += c
    } else if (c === '"' && cur.length === 0) q = true
    else if (c === sep) {
      res.push(cur)
      cur = ''
    } else cur += c
  }
  res.push(cur)
  return res
}
