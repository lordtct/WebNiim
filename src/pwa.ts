import { shallowRef } from 'vue'

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** Set when the browser offers to install the app. */
export const installPrompt = shallowRef<InstallPromptEvent | null>(null)

export function installPwa() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    installPrompt.value = e as InstallPromptEvent
  })
  window.addEventListener('appinstalled', () => (installPrompt.value = null))
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .then(() => navigator.serviceWorker.ready)
      .then(() => setTimeout(cacheLoadedAssets, 4000))
      .catch(() => {
        /* offline support is optional */
      })
  }
}

/**
 * On the first visit the service worker starts after the app has loaded, so it never saw those files.
 * Put everything this page has loaded (scripts, styles, fonts, the barcode engine) in its cache,
 * so the app also opens offline from the very first visit.
 */
async function cacheLoadedAssets() {
  try {
    const urls = performance
      .getEntriesByType('resource')
      .map((e) => e.name)
      .filter((u) => new URL(u).origin === location.origin && /\.(js|css|woff2?|png|webmanifest)(\?|$)/.test(u))
    const cache = await caches.open('webniim-v1')
    await Promise.all(
      urls.map(async (u) => {
        if (!(await cache.match(u))) await cache.add(u).catch(() => {})
      }),
    )
  } catch {
    /* ignore */
  }
}

export async function installApp() {
  const p = installPrompt.value
  if (!p) return
  await p.prompt()
  await p.userChoice
  installPrompt.value = null
}
