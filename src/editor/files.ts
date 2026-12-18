// Opening and saving files. Uses the File System Access API where available (desktop Chrome/Edge),
// otherwise a file input and downloads (Android, other browsers).

type Win = Window & {
  showOpenFilePicker?: (o?: unknown) => Promise<FileSystemFileHandle[]>
  showSaveFilePicker?: (o?: unknown) => Promise<FileSystemFileHandle>
}
const w = window as Win

export const canSaveInPlace = (): boolean => typeof w.showSaveFilePicker === 'function'

const LABEL_TYPES = [{ description: 'Label', accept: { 'application/json': ['.nlbl'] } }]

export class PickerCancelled extends Error {}
const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError'

/** Lets the user choose files with a plain <input type=file>. Resolves [] if they cancel. */
export function pickWithInput(accept: string, multiple = false, capture?: string): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.multiple = multiple
    if (capture) input.setAttribute('capture', capture)
    input.style.display = 'none'
    document.body.appendChild(input)
    let done = false
    const finish = (files: File[]) => {
      if (done) return
      done = true
      input.remove()
      resolve(files)
    }
    input.addEventListener('change', () => finish(Array.from(input.files ?? [])))
    input.addEventListener('cancel', () => finish([]))
    input.click()
  })
}

export interface OpenedFile {
  name: string
  text: string
  handle: FileSystemFileHandle | null
}

export async function openLabelFile(): Promise<OpenedFile> {
  if (w.showOpenFilePicker) {
    try {
      const [handle] = await w.showOpenFilePicker({ types: LABEL_TYPES, excludeAcceptAllOption: false })
      const file = await handle.getFile()
      return { name: file.name, text: await file.text(), handle }
    } catch (e) {
      if (isAbort(e)) throw new PickerCancelled()
      throw e
    }
  }
  const [file] = await pickWithInput('.nlbl,.json,application/json')
  if (!file) throw new PickerCancelled()
  return { name: file.name, text: await file.text(), handle: null }
}

/** Writes to a file the user picked earlier. Returns false if permission was refused. */
export async function writeToHandle(handle: FileSystemFileHandle, text: string): Promise<boolean> {
  const h = handle as FileSystemFileHandle & {
    queryPermission?: (o: unknown) => Promise<PermissionState>
    requestPermission?: (o: unknown) => Promise<PermissionState>
  }
  if (h.queryPermission && (await h.queryPermission({ mode: 'readwrite' })) !== 'granted') {
    if (!h.requestPermission || (await h.requestPermission({ mode: 'readwrite' })) !== 'granted') return false
  }
  const stream = await handle.createWritable()
  await stream.write(text)
  await stream.close()
  return true
}

/** Save As: a real file picker where supported, otherwise a download. Returns the handle when there is one. */
export async function saveLabelFileAs(suggestedName: string, text: string): Promise<FileSystemFileHandle | null> {
  const name = suggestedName.endsWith('.nlbl') ? suggestedName : `${suggestedName}.nlbl`
  if (w.showSaveFilePicker) {
    try {
      const handle = await w.showSaveFilePicker({ suggestedName: name, types: LABEL_TYPES })
      await writeToHandle(handle, text)
      return handle
    } catch (e) {
      if (isAbort(e)) throw new PickerCancelled()
      throw e
    }
  }
  download(new Blob([text], { type: 'application/json' }), name)
  return null
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export const safeFileName = (s: string) => s.replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim().slice(0, 80) || 'label'
