// Fonts bundled with the app render identically on every device (phone and PC);
// system fonts are offered too but look different where they are missing.
import '@fontsource/roboto/400.css'
import '@fontsource/roboto/700.css'
import '@fontsource/roboto/400-italic.css'
import '@fontsource/roboto/700-italic.css'
import '@fontsource/roboto-condensed/400.css'
import '@fontsource/roboto-condensed/700.css'
import '@fontsource/oswald/400.css'
import '@fontsource/oswald/700.css'
import '@fontsource/roboto-slab/400.css'
import '@fontsource/roboto-slab/700.css'
import '@fontsource/roboto-mono/400.css'
import '@fontsource/roboto-mono/700.css'
import '@fontsource/bebas-neue/400.css'

export const BUNDLED_FONTS = ['Roboto', 'Roboto Condensed', 'Oswald', 'Roboto Slab', 'Roboto Mono', 'Bebas Neue']
export const SYSTEM_FONTS = ['Arial', 'Arial Black', 'Verdana', 'Tahoma', 'Segoe UI', 'Georgia', 'Times New Roman', 'Courier New', 'Consolas', 'Impact']

const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui'])

export function cssFont(family: string, px: number, bold: boolean, italic: boolean): string {
  const fam = family.trim() || 'Roboto'
  const quoted = GENERIC.has(fam.toLowerCase()) ? fam : `"${fam.replace(/"/g, '')}"`
  return `${italic ? 'italic ' : ''}${bold ? 700 : 400} ${px}px ${quoted}, Roboto, sans-serif`
}

const listeners = new Set<() => void>()
export const onFontLoaded = (f: () => void) => listeners.add(f)
const pending = new Set<string>()

/** True if the font can be drawn now; otherwise starts loading it and notifies listeners later. */
export function fontReady(family: string, bold: boolean, italic: boolean): boolean {
  const spec = cssFont(family, 16, bold, italic)
  if (document.fonts.check(spec)) return true
  if (!pending.has(spec)) {
    pending.add(spec)
    document.fonts.load(spec).finally(() => {
      pending.delete(spec)
      listeners.forEach((f) => f())
    })
  }
  return false
}

export async function ensureFont(family: string, bold: boolean, italic: boolean): Promise<void> {
  try {
    await document.fonts.load(cssFont(family, 16, bold, italic))
  } catch {
    /* fall back silently */
  }
}

/** Installed fonts, where the browser allows listing them (desktop Chrome, after a permission prompt). */
export async function queryInstalledFonts(): Promise<string[] | null> {
  const q = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string }[]> }).queryLocalFonts
  if (!q) return null
  try {
    const fonts = await q()
    return [...new Set(fonts.map((f) => f.family))].sort((a, b) => a.localeCompare(b))
  } catch {
    return null
  }
}
