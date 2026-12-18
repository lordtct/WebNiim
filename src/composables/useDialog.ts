import { shallowRef } from 'vue'

export interface DialogButton<T> {
  label: string
  value: T
  kind?: 'primary' | 'danger' | 'plain'
}

export interface DialogSpec<T> {
  title: string
  text?: string
  buttons: DialogButton<T>[]
  /** value returned when the dialog is dismissed (Esc / backdrop) */
  cancelValue: T
  input?: { value: string; placeholder?: string; label?: string }
}

interface Active {
  spec: DialogSpec<unknown>
  resolve: (v: { value: unknown; input: string }) => void
}

export const activeDialog = shallowRef<Active | null>(null)

/** Shows an in-page dialog (never a browser alert/confirm). */
export function showDialog<T>(spec: DialogSpec<T>): Promise<{ value: T; input: string }> {
  return new Promise((resolve) => {
    activeDialog.value?.resolve({ value: activeDialog.value.spec.cancelValue, input: '' })
    activeDialog.value = {
      spec: spec as DialogSpec<unknown>,
      resolve: (r) => {
        activeDialog.value = null
        resolve(r as { value: T; input: string })
      },
    }
  })
}

export async function confirmDialog(title: string, text: string, ok = 'OK', danger = false): Promise<boolean> {
  const r = await showDialog({
    title,
    text,
    cancelValue: false,
    buttons: [
      { label: 'Cancel', value: false },
      { label: ok, value: true, kind: danger ? 'danger' : 'primary' },
    ],
  })
  return r.value
}

export async function promptDialog(title: string, value: string, ok = 'OK', label?: string): Promise<string | null> {
  const r = await showDialog({
    title,
    input: { value, label },
    cancelValue: false,
    buttons: [
      { label: 'Cancel', value: false },
      { label: ok, value: true, kind: 'primary' },
    ],
  })
  return r.value ? r.input.trim() : null
}
