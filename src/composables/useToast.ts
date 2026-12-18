import { ref } from 'vue'

export type ToastKind = 'info' | 'success' | 'warning' | 'error'
export interface Toast {
  id: number
  kind: ToastKind
  title: string
  text?: string
  action?: { label: string; run: () => void }
}

export const toasts = ref<Toast[]>([])
let nextId = 1

export function notify(kind: ToastKind, title: string, text?: string, action?: Toast['action']): void {
  const t: Toast = { id: nextId++, kind, title, text, action }
  // one message at a time per title keeps repeated errors from stacking up
  toasts.value = [...toasts.value.filter((x) => x.title !== title), t].slice(-3)
  if (kind === 'success' || kind === 'info') setTimeout(() => dismiss(t.id), 4000)
}

export function dismiss(id: number): void {
  toasts.value = toasts.value.filter((t) => t.id !== id)
}

export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e))
