// "My labels": documents saved in this browser (IndexedDB), with thumbnails.
import { del, get, set } from 'idb-keyval'

export interface LibraryEntry {
  id: string
  name: string
  updated: number
  widthMm: number
  heightMm: number
  /** PNG data URL of the 1-bit print image */
  thumb: string
}

const INDEX = 'lib:index'
const itemKey = (id: string) => `lib:${id}`

export async function listLibrary(): Promise<LibraryEntry[]> {
  const list = ((await get(INDEX)) as LibraryEntry[] | undefined) ?? []
  return list.sort((a, b) => b.updated - a.updated)
}

export async function saveToLibrary(
  id: string | null,
  meta: Omit<LibraryEntry, 'id' | 'updated'>,
  json: string,
): Promise<string> {
  const realId = id ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
  await set(itemKey(realId), json)
  const list = ((await get(INDEX)) as LibraryEntry[] | undefined) ?? []
  const entry: LibraryEntry = { ...meta, id: realId, updated: Date.now() }
  const i = list.findIndex((e) => e.id === realId)
  if (i >= 0) list[i] = entry
  else list.push(entry)
  await set(INDEX, list)
  return realId
}

export async function loadFromLibrary(id: string): Promise<string | null> {
  return ((await get(itemKey(id))) as string | undefined) ?? null
}

export async function existsInLibrary(id: string): Promise<boolean> {
  return (await loadFromLibrary(id)) !== null
}

export async function deleteFromLibrary(id: string): Promise<void> {
  await del(itemKey(id))
  const list = ((await get(INDEX)) as LibraryEntry[] | undefined) ?? []
  await set(
    INDEX,
    list.filter((e) => e.id !== id),
  )
}

export async function renameInLibrary(id: string, name: string): Promise<void> {
  const list = ((await get(INDEX)) as LibraryEntry[] | undefined) ?? []
  const e = list.find((x) => x.id === id)
  if (!e) return
  e.name = name
  await set(INDEX, list)
}
