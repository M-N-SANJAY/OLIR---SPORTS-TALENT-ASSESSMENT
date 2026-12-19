import {
  AUDIO_CACHE_NAME,
  AUDIO_CACHE_PREFIX,
  MEDIAPIPE_CACHE_NAME,
  MEDIAPIPE_CACHE_PREFIX,
  MEDIAPIPE_RUNTIME_ASSETS,
} from './pwaConfig'

export interface CacheLike {
  match(request: string | URL): Promise<Response | undefined>
  put(request: string | URL, response: Response): Promise<void>
}

export interface CacheStorageLike {
  keys(): Promise<string[]>
  delete(cacheName: string): Promise<boolean>
  open(cacheName: string): Promise<CacheLike>
}

export interface RegisterSwOptions {
  immediate?: boolean
  onNeedRefresh?: () => void
  onOfflineReady?: () => void
  onRegisteredSW?: (swUrl: string, registration: ServiceWorkerRegistration | undefined) => void
  onRegisterError?: (error: unknown) => void
}

export type RegisterSwFn = (options?: RegisterSwOptions) => (reloadPage?: boolean) => Promise<void>

export interface PwaController {
  readonly registered: boolean
  applyUpdate(): Promise<void>
  dispose(): void
}

export interface InitPwaOptions {
  isProd: boolean
  navigatorLike?: {
    serviceWorker?: {
      ready?: Promise<unknown>
    }
    onLine?: boolean
    connection?: {
      saveData?: boolean
    }
  }
  cacheStorage?: CacheStorageLike
  fetchImpl?: typeof fetch
  registerImpl?: RegisterSwFn
  scheduleIdle?: (task: () => void) => () => void
  onUpdateReady?: () => void
  onOfflineReady?: () => void
  onRegisterError?: (error: unknown) => void
}

export async function pruneOutdatedRuntimeCaches(cacheStorage: CacheStorageLike): Promise<string[]> {
  const keys = await cacheStorage.keys()
  const deleted: string[] = []
  for (const name of keys) {
    const isStaleMediaPipe =
      name.startsWith(MEDIAPIPE_CACHE_PREFIX) && name !== MEDIAPIPE_CACHE_NAME
    const isStaleAudio = name.startsWith(AUDIO_CACHE_PREFIX) && name !== AUDIO_CACHE_NAME
    if (isStaleMediaPipe || isStaleAudio) {
      const ok = await cacheStorage.delete(name)
      if (ok) deleted.push(name)
    }
  }
  return deleted
}

export interface WarmCacheOptions {
  cacheStorage: CacheStorageLike
  fetchImpl: typeof fetch
  assets?: readonly string[]
  isOnline?: boolean
  saveData?: boolean
}

export interface WarmCacheResult {
  cached: string[]
  skipped: boolean
}

/**
 * Sequentially warms the versioned MediaPipe runtime cache during idle time
 * while online (unless Data Saver is enabled). Missing assets only — existing
 * versioned entries are never re-downloaded.
 */
export async function warmMediaPipeRuntimeCache(
  options: WarmCacheOptions,
): Promise<WarmCacheResult> {
  if (options.isOnline === false || options.saveData === true) {
    return { cached: [], skipped: true }
  }

  const assets = options.assets ?? MEDIAPIPE_RUNTIME_ASSETS
  const cache = await options.cacheStorage.open(MEDIAPIPE_CACHE_NAME)
  const cached: string[] = []

  for (const url of assets) {
    const existing = await cache.match(url)
    if (existing) continue
    try {
      const response = await options.fetchImpl(url, { cache: 'default' })
      if (response.ok) {
        await cache.put(url, response.clone())
        cached.push(url)
      }
    } catch {
      // Non-fatal: runtime CacheFirst handler or retry on next online boot covers this.
    }
  }

  return { cached, skipped: false }
}

function defaultScheduleIdle(task: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const timerId = window.setTimeout(task, 1200)
  return () => {
    window.clearTimeout(timerId)
  }
}

export function initPwaServiceWorker(options: InitPwaOptions): PwaController {
  const nav = options.navigatorLike ?? (typeof navigator !== 'undefined' ? navigator : undefined)
  const hasServiceWorker = Boolean(nav && 'serviceWorker' in nav)

  if (!options.isProd || !hasServiceWorker) {
    return {
      registered: false,
      async applyUpdate() {},
      dispose() {},
    }
  }

  let disposed = false
  let updateSwFn: ((reloadPage?: boolean) => Promise<void>) | null = null
  let cancelIdle: (() => void) | null = null

  const scheduleIdle = options.scheduleIdle ?? defaultScheduleIdle
  const cacheStorage: CacheStorageLike | undefined =
    options.cacheStorage ?? (typeof caches !== 'undefined' ? caches : undefined)
  const fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined)

  const handleReady = () => {
    if (disposed || !cacheStorage) return
    void pruneOutdatedRuntimeCaches(cacheStorage)
      .catch(() => [])
      .then(() => {
        if (disposed || !fetchImpl) return
        cancelIdle = scheduleIdle(() => {
          if (disposed) return
          const connection = (nav as { connection?: { saveData?: boolean } } | undefined)?.connection
          void warmMediaPipeRuntimeCache({
            cacheStorage,
            fetchImpl,
            isOnline: nav?.onLine !== false,
            saveData: connection?.saveData === true,
          }).catch(() => {})
        })
      })
  }

  const startRegistration = (registerSW: RegisterSwFn) => {
    if (disposed) return
    updateSwFn = registerSW({
      immediate: true,
      onNeedRefresh() {
        if (!disposed) options.onUpdateReady?.()
      },
      onOfflineReady() {
        if (!disposed) options.onOfflineReady?.()
      },
      onRegisteredSW() {
        if (disposed) return
        const readyPromise = nav?.serviceWorker?.ready
        if (readyPromise && typeof readyPromise.then === 'function') {
          void readyPromise.then(handleReady, () => {})
        } else {
          handleReady()
        }
      },
      onRegisterError(err) {
        if (!disposed) options.onRegisterError?.(err)
      },
    })
  }

  if (options.registerImpl) {
    startRegistration(options.registerImpl)
  } else {
    void import('virtual:pwa-register')
      .then((mod) => {
        if (!disposed) startRegistration(mod.registerSW)
      })
      .catch((err) => {
        if (!disposed) options.onRegisterError?.(err)
      })
  }

  return {
    registered: true,
    async applyUpdate() {
      if (updateSwFn) {
        await updateSwFn(true)
      }
    },
    dispose() {
      disposed = true
      if (cancelIdle) {
        cancelIdle()
        cancelIdle = null
      }
    },
  }
}
