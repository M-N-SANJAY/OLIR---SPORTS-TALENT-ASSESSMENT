import {
  AUDIO_CACHE_NAME,
  AUDIO_CACHE_PREFIX,
  MEDIAPIPE_CACHE_NAME,
  MEDIAPIPE_CACHE_PREFIX,
  MEDIAPIPE_RUNTIME_ASSETS,
  SW_PERIODIC_UPDATE_INTERVAL_MS,
  SW_UPDATE_CHECK_COOLDOWN_MS,
} from './pwaConfig'

export interface CacheLike {
  match(request: string | URL): Promise<Response | undefined>
  put(request: string | URL, response: Response): Promise<void>
  delete?(request: string | URL): Promise<boolean>
}

export interface CacheStorageLike {
  keys(): Promise<string[]>
  delete(cacheName: string): Promise<boolean>
  open(cacheName: string): Promise<CacheLike>
}

export interface ServiceWorkerLike {
  state?: string
  postMessage?(message: unknown): void
  addEventListener?(type: string, listener: () => void): void
  removeEventListener?(type: string, listener: () => void): void
}

export interface ServiceWorkerRegistrationLike {
  waiting?: ServiceWorkerLike | null
  installing?: ServiceWorkerLike | null
  update?: () => Promise<void>
  addEventListener?: (type: string, listener: () => void) => void
  removeEventListener?: (type: string, listener: () => void) => void
}

export interface RegisterSwOptions {
  immediate?: boolean
  onNeedReload?: () => void
  onNeedRefresh?: () => void
  onOfflineReady?: () => void
  onRegisteredSW?: (
    swUrl: string,
    registration: ServiceWorkerRegistrationLike | undefined,
  ) => void
  onRegisterError?: (error: unknown) => void
}

export type RegisterSwFn = (options?: RegisterSwOptions) => (reloadPage?: boolean) => Promise<void>

export interface PwaController {
  readonly registered: boolean
  applyUpdate(): Promise<void>
  checkForUpdate(): Promise<boolean>
  dispose(): void
}

export interface InitPwaOptions {
  isProd: boolean
  navigatorLike?: {
    serviceWorker?: {
      ready?: Promise<unknown>
      controller?: unknown
      addEventListener?: (type: string, listener: () => void) => void
      removeEventListener?: (type: string, listener: () => void) => void
    }
    onLine?: boolean
    connection?: {
      saveData?: boolean
    }
  }
  documentLike?: {
    visibilityState?: DocumentVisibilityState
    addEventListener?: (type: string, listener: () => void) => void
    removeEventListener?: (type: string, listener: () => void) => void
  }
  windowLike?: {
    addEventListener?: (type: string, listener: () => void) => void
    removeEventListener?: (type: string, listener: () => void) => void
    setInterval?: typeof setInterval
    clearInterval?: typeof clearInterval
  }
  cacheStorage?: CacheStorageLike
  fetchImpl?: typeof fetch
  registerImpl?: RegisterSwFn
  scheduleIdle?: (task: () => void) => () => void
  reloadPage?: () => void
  now?: () => number
  updateCheckCooldownMs?: number
  periodicUpdateIntervalMs?: number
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

  // Evict any legacy /audio/manifest.json entry cached under olir-audio-v1 before precaching took ownership.
  if (keys.includes(AUDIO_CACHE_NAME)) {
    try {
      const audioCache = await cacheStorage.open(AUDIO_CACHE_NAME)
      if (typeof audioCache.delete === 'function') {
        await audioCache.delete('/audio/manifest.json').catch(() => false)
      }
    } catch {
      // Non-fatal: SW activate handler also removes stale manifest entries safely.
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
  const doc = options.documentLike ?? (typeof document !== 'undefined' ? document : undefined)
  const win = options.windowLike ?? (typeof window !== 'undefined' ? window : undefined)
  const hasServiceWorker = Boolean(nav && 'serviceWorker' in nav)

  if (!options.isProd || !hasServiceWorker) {
    return {
      registered: false,
      async applyUpdate() {},
      async checkForUpdate() {
        return false
      },
      dispose() {},
    }
  }

  let disposed = false
  let updateSwFn: ((reloadPage?: boolean) => Promise<void>) | null = null
  let swRegistration: ServiceWorkerRegistrationLike | null = null
  let cancelIdle: (() => void) | null = null
  let updateReadyNotified = false
  let userAcceptedUpdate = false
  let reloadTriggered = false
  let updateCheckInFlight = false
  let lastUpdateCheckAtMs = -Infinity
  let detachInstallingListener: (() => void) | null = null

  const now = options.now ?? (() => Date.now())
  const cooldownMs = options.updateCheckCooldownMs ?? SW_UPDATE_CHECK_COOLDOWN_MS
  const periodicIntervalMs = options.periodicUpdateIntervalMs ?? SW_PERIODIC_UPDATE_INTERVAL_MS
  const scheduleIdle = options.scheduleIdle ?? defaultScheduleIdle
  const cacheStorage: CacheStorageLike | undefined =
    options.cacheStorage ?? (typeof caches !== 'undefined' ? caches : undefined)
  const fetchImpl =
    options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined)
  const reloadPage =
    options.reloadPage ??
    (() => {
      if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
        window.location.reload()
      }
    })

  const notifyUpdateReady = () => {
    if (disposed || updateReadyNotified) return
    updateReadyNotified = true
    options.onUpdateReady?.()
  }

  const triggerSingleReload = () => {
    if (disposed || !userAcceptedUpdate || reloadTriggered) return
    reloadTriggered = true
    reloadPage()
  }

  const inspectWaitingWorker = (reg: ServiceWorkerRegistrationLike | null) => {
    if (disposed || !reg) return
    if (reg.waiting && nav?.serviceWorker?.controller) {
      notifyUpdateReady()
    }
  }

  const handleUpdateFound = () => {
    if (disposed || !swRegistration) return
    if (detachInstallingListener) {
      detachInstallingListener()
      detachInstallingListener = null
    }
    const installing = swRegistration.installing
    if (!installing || typeof installing.addEventListener !== 'function') return
    const onStateChange = () => {
      if (installing.state === 'installed' && Boolean(nav?.serviceWorker?.controller)) {
        notifyUpdateReady()
      }
    }
    installing.addEventListener('statechange', onStateChange)
    detachInstallingListener = () => {
      installing.removeEventListener?.('statechange', onStateChange)
    }
  }

  const checkForUpdate = async (): Promise<boolean> => {
    if (disposed || !swRegistration || typeof swRegistration.update !== 'function') return false
    if (updateCheckInFlight) return false
    if (nav?.onLine === false) return false
    if (doc?.visibilityState === 'hidden') return false
    const ts = now()
    if (ts - lastUpdateCheckAtMs < cooldownMs) return false
    lastUpdateCheckAtMs = ts
    updateCheckInFlight = true
    try {
      await swRegistration.update()
      inspectWaitingWorker(swRegistration)
      return true
    } catch {
      return false
    } finally {
      updateCheckInFlight = false
    }
  }

  const handleVisibilityChange = () => {
    if (doc?.visibilityState === 'visible') {
      void checkForUpdate()
    }
  }

  const handleOnline = () => {
    void checkForUpdate()
  }

  const handleControllerChange = () => {
    triggerSingleReload()
  }

  doc?.addEventListener?.('visibilitychange', handleVisibilityChange)
  win?.addEventListener?.('online', handleOnline)
  nav?.serviceWorker?.addEventListener?.('controllerchange', handleControllerChange)

  const setIntervalImpl = win?.setInterval ?? (typeof setInterval === 'function' ? setInterval : null)
  const clearIntervalImpl =
    win?.clearInterval ?? (typeof clearInterval === 'function' ? clearInterval : null)
  const periodicTimer =
    setIntervalImpl && periodicIntervalMs > 0
      ? setIntervalImpl(() => {
          void checkForUpdate()
        }, periodicIntervalMs)
      : null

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
      onNeedReload: triggerSingleReload,
      onNeedRefresh() {
        notifyUpdateReady()
      },
      onOfflineReady() {
        if (!disposed) options.onOfflineReady?.()
      },
      onRegisteredSW(_swUrl, registration) {
        if (disposed) return
        if (registration) {
          swRegistration = registration
          registration.addEventListener?.('updatefound', handleUpdateFound)
          inspectWaitingWorker(registration)
        }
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
        if (!disposed) startRegistration(mod.registerSW as unknown as RegisterSwFn)
      })
      .catch((err) => {
        if (!disposed) options.onRegisterError?.(err)
      })
  }

  return {
    registered: true,
    async applyUpdate() {
      userAcceptedUpdate = true
      if (updateSwFn) {
        await updateSwFn(true)
      }
      if (swRegistration?.waiting?.postMessage) {
        swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' })
      }
    },
    checkForUpdate,
    dispose() {
      disposed = true
      if (cancelIdle) {
        cancelIdle()
        cancelIdle = null
      }
      if (periodicTimer !== null && clearIntervalImpl) {
        clearIntervalImpl(periodicTimer)
      }
      if (detachInstallingListener) {
        detachInstallingListener()
        detachInstallingListener = null
      }
      swRegistration?.removeEventListener?.('updatefound', handleUpdateFound)
      doc?.removeEventListener?.('visibilitychange', handleVisibilityChange)
      win?.removeEventListener?.('online', handleOnline)
      nav?.serviceWorker?.removeEventListener?.('controllerchange', handleControllerChange)
    },
  }
}
