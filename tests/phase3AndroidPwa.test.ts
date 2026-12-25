import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { FilesetResolver } from '@mediapipe/tasks-vision'
import { describe, expect, it, vi } from 'vitest'
import {
  CameraLifecycleController,
  mapMediaError,
  shouldMirrorPreview,
  type CameraMediaStreamLike,
  type CameraMediaTrackLike,
} from '../src/cv/cameraLifecycle'
import {
  VerificationStatus,
  WorkoutMode,
  type PoseFrameInput,
} from '../src/exercises/types'
import {
  AUDIO_CACHE_NAME,
  MEDIAPIPE_CACHE_NAME,
  MEDIAPIPE_RUNTIME_ASSETS,
  NAVIGATE_FALLBACK_DENYLIST,
  OLIR_BACKGROUND_COLOR,
  OLIR_PWA_MANIFEST,
  OLIR_THEME_COLOR,
  PRECACHE_GLOB_IGNORES,
  PRECACHE_GLOB_PATTERNS,
  resolveHttpCacheControlHeader,
  VITE_HASHED_ASSET_PATTERN,
} from '../src/pwa/pwaConfig'
import {
  initPwaServiceWorker,
  pruneOutdatedRuntimeCaches,
  warmMediaPipeRuntimeCache,
  type CacheLike,
  type CacheStorageLike,
} from '../src/pwa/registerPwa'
import {
  ScreenWakeLockManager,
  type WakeLockDocumentLike,
  type WakeLockSentinelLike,
  type WakeLockWindowLike,
} from '../src/pwa/wakeLock'
import {
  createMemoryStorageAdapter,
  createSessionStore,
} from '../src/storage/sessionStore'
import {
  EMPTY_TELEMETRY,
  WorkoutSessionController,
} from '../src/workout/workoutSessionController'
import { MODEL_FILENAME, REQUIRED_WASM_FILES } from '../scripts/setup-mediapipe.mjs'
import { SyntheticTimeline } from './synthetic/squatGenerator'

const ROOT_DIR = path.resolve(__dirname, '..')

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = readFileSync(filePath)
  const pngSig = [137, 80, 78, 71, 13, 10, 26, 10]
  for (let i = 0; i < pngSig.length; i += 1) {
    expect(buf[i]).toBe(pngSig[i])
  }
  expect(buf.subarray(12, 16).toString('ascii')).toBe('IHDR')
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  }
}

function createFakeCacheStorage(initial: Record<string, string[]> = {}): {
  storage: CacheStorageLike
  store: Map<string, Map<string, Response>>
} {
  const store = new Map<string, Map<string, Response>>()
  for (const [name, urls] of Object.entries(initial)) {
    const entries = new Map<string, Response>()
    for (const url of urls) {
      entries.set(url, new Response('cached', { status: 200 }))
    }
    store.set(name, entries)
  }

  const storage: CacheStorageLike = {
    async keys() {
      return Array.from(store.keys())
    },
    async delete(cacheName) {
      return store.delete(cacheName)
    },
    async open(cacheName): Promise<CacheLike> {
      let bucket = store.get(cacheName)
      if (!bucket) {
        bucket = new Map<string, Response>()
        store.set(cacheName, bucket)
      }
      return {
        async match(req) {
          return bucket!.get(typeof req === 'string' ? req : req.toString())
        },
        async put(req, response) {
          bucket!.set(typeof req === 'string' ? req : req.toString(), response)
        },
      }
    },
  }
  return { storage, store }
}

function createMockStream(
  facingMode?: string,
  opts: { emitEndedOnStop?: boolean } = {},
): {
  stream: CameraMediaStreamLike
  track: CameraMediaTrackLike
  stopCalls: () => number
  triggerEnded: () => void
} {
  let stops = 0
  const track: CameraMediaTrackLike = {
    onended: null,
    stop() {
      stops += 1
      if (opts.emitEndedOnStop && this.onended) {
        this.onended.call(track as unknown as MediaStreamTrack, new Event('ended'))
      }
    },
    getSettings() {
      return facingMode ? { facingMode } : {}
    },
  }
  return {
    stream: {
      getTracks: () => [track],
      getVideoTracks: () => [track],
    },
    track,
    stopCalls: () => stops,
    triggerEnded: () => {
      if (track.onended) {
        track.onended.call(track as unknown as MediaStreamTrack, new Event('ended'))
      }
    },
  }
}

function feedTimeline(
  controller: WorkoutSessionController,
  timeline: SyntheticTimeline,
  clock: { wallMs: number; perfMs: number },
): void {
  const epoch = controller.getState().frameEpoch
  let prevFrameTs: number | null = null
  for (const frame of timeline.frames) {
    const dt = prevFrameTs === null ? 0 : Math.max(0, frame.timestampMs - prevFrameTs)
    prevFrameTs = frame.timestampMs
    clock.wallMs += dt
    clock.perfMs += dt
    const shifted: PoseFrameInput = {
      ...frame,
      timestampMs: Math.round(clock.perfMs),
    }
    controller.processPoseFrame(shifted, epoch, clock.wallMs, clock.perfMs, EMPTY_TELEMETRY)
    controller.tickTimer(clock.wallMs, clock.perfMs, controller.getState().attemptGeneration)
  }
}

describe('Phase 3 — Manifest, branding icons & viewport configuration', () => {
  it('defines exact OLIR manifest identity, display mode, orientation, colors and icon purposes', () => {
    expect(OLIR_PWA_MANIFEST.name).toBe('ஒளிர் (OLIR)')
    expect(OLIR_PWA_MANIFEST.short_name).toBe('OLIR')
    expect(OLIR_PWA_MANIFEST.display).toBe('standalone')
    expect(OLIR_PWA_MANIFEST.orientation).toBe('any')
    expect(OLIR_PWA_MANIFEST.theme_color).toBe(OLIR_THEME_COLOR)
    expect(OLIR_PWA_MANIFEST.background_color).toBe(OLIR_BACKGROUND_COLOR)
    expect(OLIR_PWA_MANIFEST.start_url).toBe('/')
    expect(OLIR_PWA_MANIFEST.scope).toBe('/')

    expect(
      OLIR_PWA_MANIFEST.icons.find((i) => i.src === '/pwa-192x192.png' && i.purpose === 'any'),
    ).toBeDefined()
    expect(
      OLIR_PWA_MANIFEST.icons.find((i) => i.src === '/pwa-512x512.png' && i.purpose === 'any'),
    ).toBeDefined()
    expect(
      OLIR_PWA_MANIFEST.icons.find(
        (i) => i.src === '/pwa-maskable-512x512.png' && i.purpose === 'maskable',
      ),
    ).toBeDefined()
    expect(
      OLIR_PWA_MANIFEST.icons.find((i) => i.src === '/favicon.svg' && i.type === 'image/svg+xml'),
    ).toBeDefined()
  })

  it('ships valid branded PNG icons, SVG favicon, viewport-fit=cover, and removes unused icons.svg', () => {
    expect(readPngDimensions(path.join(ROOT_DIR, 'public/pwa-192x192.png'))).toEqual({
      width: 192,
      height: 192,
    })
    expect(readPngDimensions(path.join(ROOT_DIR, 'public/pwa-512x512.png'))).toEqual({
      width: 512,
      height: 512,
    })
    expect(readPngDimensions(path.join(ROOT_DIR, 'public/pwa-maskable-512x512.png'))).toEqual({
      width: 512,
      height: 512,
    })
    expect(readPngDimensions(path.join(ROOT_DIR, 'public/apple-touch-icon-180x180.png'))).toEqual({
      width: 180,
      height: 180,
    })

    const faviconSvg = readFileSync(path.join(ROOT_DIR, 'public/favicon.svg'), 'utf8')
    expect(faviconSvg).toContain('#4f7947')
    expect(faviconSvg).toContain('#ffffff')
    expect(faviconSvg).toContain('aria-label="OLIR"')
    expect(faviconSvg).not.toContain('863bff') // Old Vite starter icon gone

    expect(existsSync(path.join(ROOT_DIR, 'public/icons.svg'))).toBe(false)

    const html = readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8')
    expect(html).toContain('viewport-fit=cover')
    expect(html).not.toContain('user-scalable=no')
    expect(html).toContain('apple-touch-icon-180x180.png')
    expect(html).toContain('theme-color" content="#000000"')
  })
})

describe('Phase 3 — Cache configuration, SW safety & MediaPipe pruning', () => {
  it('prunes MediaPipe assets to exact FilesetResolver.forVisionTasks outputs', async () => {
    const resolved = await FilesetResolver.forVisionTasks('/mediapipe/wasm')
    const expectedWasmNames = [
      path.posix.basename(resolved.wasmLoaderPath),
      path.posix.basename(resolved.wasmBinaryPath),
    ]
    expect([...REQUIRED_WASM_FILES].sort()).toEqual(expectedWasmNames.sort())
    expect(MODEL_FILENAME).toBe('pose_landmarker_lite.task')

    const wasmDir = path.join(ROOT_DIR, 'public/mediapipe/wasm')
    if (existsSync(wasmDir)) {
      const actualFiles = readdirSync(wasmDir).sort()
      expect(actualFiles).toEqual([...REQUIRED_WASM_FILES].sort())
    }
    expect(MEDIAPIPE_RUNTIME_ASSETS).toEqual([
      '/mediapipe/wasm/vision_wasm_internal.js',
      '/mediapipe/wasm/vision_wasm_internal.wasm',
      '/mediapipe/pose_landmarker_lite.task',
    ])
  })

  it('separates precache shell from versioned MediaPipe/audio runtime caches and hashed assets', () => {
    expect(PRECACHE_GLOB_IGNORES).toContain('**/mediapipe/**')
    expect(MEDIAPIPE_CACHE_NAME).toBe('olir-mediapipe-v1.5.0')
    expect(AUDIO_CACHE_NAME).toBe('olir-audio-v1')

    expect(VITE_HASHED_ASSET_PATTERN.test('assets/index-CjL1Lbme.js')).toBe(true)
    expect(VITE_HASHED_ASSET_PATTERN.test('assets/index-8sx29Qyg.css')).toBe(true)
    expect(VITE_HASHED_ASSET_PATTERN.test('assets/anek-tamil-tamil-wght-normal-DiCu5Pqm.woff2')).toBe(
      true,
    )
    expect(VITE_HASHED_ASSET_PATTERN.test('mediapipe/wasm/vision_wasm_internal.wasm')).toBe(false)

    expect(NAVIGATE_FALLBACK_DENYLIST.some((r) => r.test('/mediapipe/pose_landmarker_lite.task'))).toBe(
      true,
    )
    expect(NAVIGATE_FALLBACK_DENYLIST.some((r) => r.test('/audio/ta/calib_done.mp3'))).toBe(true)
    expect(NAVIGATE_FALLBACK_DENYLIST.some((r) => r.test('/results'))).toBe(false)
  })

  it('never registers SW in dev mode and applies updates only when requested in prod', async () => {
    const registerMock = vi.fn(() => vi.fn(async () => {}))
    const devCtrl = initPwaServiceWorker({
      isProd: false,
      navigatorLike: { serviceWorker: { ready: Promise.resolve() } },
      registerImpl: registerMock,
    })
    expect(devCtrl.registered).toBe(false)
    expect(registerMock).not.toHaveBeenCalled()

    const applySpy = vi.fn(async () => {})
    let triggerNeedRefresh: (() => void) | undefined
    const onUpdateReady = vi.fn()
    const { storage } = createFakeCacheStorage({
      'olir-mediapipe-v1.4.0': ['/mediapipe/old.wasm'],
      'olir-audio-v0': ['/audio/old.mp3'],
      [MEDIAPIPE_CACHE_NAME]: ['/mediapipe/wasm/vision_wasm_internal.js'],
      'unrelated-cache': ['/keep'],
    })

    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      return new Response(`body:${String(input)}`, { status: 200 })
    })

    const prodCtrl = initPwaServiceWorker({
      isProd: true,
      navigatorLike: {
        serviceWorker: { ready: Promise.resolve() },
        onLine: true,
      },
      cacheStorage: storage,
      fetchImpl: fetchImpl as typeof fetch,
      scheduleIdle: (task) => {
        task()
        return () => {}
      },
      registerImpl: (opts) => {
        triggerNeedRefresh = opts?.onNeedRefresh
        opts?.onRegisteredSW?.('/sw.js', undefined)
        return applySpy
      },
      onUpdateReady,
    })

    expect(prodCtrl.registered).toBe(true)
    triggerNeedRefresh?.()
    expect(onUpdateReady).toHaveBeenCalledTimes(1)
    expect(applySpy).not.toHaveBeenCalled()

    await prodCtrl.applyUpdate()
    expect(applySpy).toHaveBeenCalledWith(true)

    await new Promise((r) => setTimeout(r, 20))
    const remainingKeys = await storage.keys()
    expect(remainingKeys).toContain(MEDIAPIPE_CACHE_NAME)
    expect(remainingKeys).toContain('unrelated-cache')
    expect(remainingKeys).not.toContain('olir-mediapipe-v1.4.0')
    expect(remainingKeys).not.toContain('olir-audio-v0')
    // Only missing MediaPipe assets fetched (vision_wasm_internal.js was already cached).
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    prodCtrl.dispose()
  })

  it('prunes stale caches and skips warm fetch when offline or saveData is enabled', async () => {
    const { storage } = createFakeCacheStorage({
      'olir-mediapipe-v1.0.0': ['/old'],
      [MEDIAPIPE_CACHE_NAME]: [],
    })
    const deleted = await pruneOutdatedRuntimeCaches(storage)
    expect(deleted).toEqual(['olir-mediapipe-v1.0.0'])

    const fetchSpy = vi.fn(async () => new Response('ok', { status: 200 }))
    expect(
      await warmMediaPipeRuntimeCache({
        cacheStorage: storage,
        fetchImpl: fetchSpy as typeof fetch,
        isOnline: false,
      }),
    ).toEqual({ cached: [], skipped: true })
    expect(
      await warmMediaPipeRuntimeCache({
        cacheStorage: storage,
        fetchImpl: fetchSpy as typeof fetch,
        isOnline: true,
        saveData: true,
      }),
    ).toEqual({ cached: [], skipped: true })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('handles user-confirmed SKIP_WAITING and evicts legacy audio manifest without auto-reloading clients', async () => {
    const lifecyclePath = path.join(ROOT_DIR, 'public/sw-lifecycle.js')
    expect(existsSync(lifecyclePath)).toBe(true)
    const source = readFileSync(lifecyclePath, 'utf8')

    let messageHandler: ((event: { data?: { type?: string } }) => void) | null = null
    let activateHandler: ((event: { waitUntil: (p: Promise<unknown>) => void }) => void) | null =
      null
    let pending: Promise<unknown> | null = null
    const skipWaiting = vi.fn()
    const navigate = vi.fn(async () => {})
    const deletedUrls: string[] = []

    const buckets = new Map<string, string[]>([
      [
        'olir-audio-v1',
        [
          'https://olir.example/audio/manifest.json',
          'https://olir.example/audio/ta/calib_done.mp3',
        ],
      ],
      ['olir-mediapipe-v1.5.0', ['https://olir.example/mediapipe/pose_landmarker_lite.task']],
    ])

    const fakeSelf = {
      skipWaiting,
      addEventListener(type: string, handler: unknown) {
        if (type === 'message') messageHandler = handler as typeof messageHandler
        if (type === 'activate') activateHandler = handler as typeof activateHandler
      },
      caches: {
        keys: async () => Array.from(buckets.keys()),
        open: async (name: string) => ({
          keys: async () => (buckets.get(name) ?? []).map((url) => ({ url })),
          delete: async (req: { url: string } | string) => {
            const url = typeof req === 'string' ? req : req.url
            deletedUrls.push(`${name}:${url}`)
            return true
          },
        }),
      },
      clients: {
        matchAll: async () => [{ url: 'https://olir.example/', navigate }],
      },
    }

    const fn = new Function('self', source) as (s: typeof fakeSelf) => void
    fn(fakeSelf)

    expect(messageHandler).not.toBeNull()
    messageHandler!({ data: { type: 'OTHER' } })
    expect(skipWaiting).not.toHaveBeenCalled()
    messageHandler!({ data: { type: 'SKIP_WAITING' } })
    expect(skipWaiting).toHaveBeenCalledTimes(1)

    expect(activateHandler).not.toBeNull()
    activateHandler!({
      waitUntil(p) {
        pending = p
      },
    })
    await pending

    expect(deletedUrls).toEqual(['olir-audio-v1:https://olir.example/audio/manifest.json'])
    expect(navigate).not.toHaveBeenCalled()
  })

  it('precaches audio/manifest.json and sets no-cache vs immutable HTTP Cache-Control headers', () => {
    expect(PRECACHE_GLOB_PATTERNS).toContain('audio/manifest.json')
    expect(resolveHttpCacheControlHeader('/')).toBe('no-cache')
    expect(resolveHttpCacheControlHeader('/index.html')).toBe('no-cache')
    expect(resolveHttpCacheControlHeader('/sw.js')).toBe('no-cache')
    expect(resolveHttpCacheControlHeader('/sw-lifecycle.js')).toBe('no-cache')
    expect(resolveHttpCacheControlHeader('/manifest.webmanifest')).toBe('no-cache')
    expect(resolveHttpCacheControlHeader('/audio/manifest.json')).toBe('no-cache')
    expect(resolveHttpCacheControlHeader('/assets/index-2iOgYqZc.js')).toBe(
      'public, max-age=31536000, immutable',
    )
    expect(resolveHttpCacheControlHeader('/assets/index-Bq98SIs-.css')).toBe(
      'public, max-age=31536000, immutable',
    )
    expect(resolveHttpCacheControlHeader('/audio/ta/calib_done.mp3')).toBeNull()
  })

  it('checks SW updates on visibilitychange, online, and periodic timer with cooldown and single-fire reload', async () => {
    let clockMs = 1_000_000
    const docListeners = new Map<string, Set<() => void>>()
    const winListeners = new Map<string, Set<() => void>>()
    const swListeners = new Map<string, Set<() => void>>()
    const regListeners = new Map<string, Set<() => void>>()
    const intervals: Array<() => void> = []
    let visibilityState: DocumentVisibilityState = 'visible'

    const waitingWorker = {
      state: 'installed',
      postMessage: vi.fn(),
    }
    const updateMock = vi.fn(async () => {})
    const registration = {
      waiting: null as typeof waitingWorker | null,
      installing: null,
      update: updateMock,
      addEventListener(type: string, cb: () => void) {
        if (!regListeners.has(type)) regListeners.set(type, new Set())
        regListeners.get(type)!.add(cb)
      },
      removeEventListener(type: string, cb: () => void) {
        regListeners.get(type)?.delete(cb)
      },
    }

    const onUpdateReady = vi.fn()
    const reloadPage = vi.fn()
    let capturedOnNeedReload: (() => void) | undefined

    const audioDeletes: string[] = []
    const cacheStorage: CacheStorageLike = {
      async keys() {
        return [AUDIO_CACHE_NAME]
      },
      async delete() {
        return false
      },
      async open() {
        return {
          async match() {
            return undefined
          },
          async put() {},
          async delete(req) {
            audioDeletes.push(typeof req === 'string' ? req : req.toString())
            return true
          },
        }
      },
    }

    const ctrl = initPwaServiceWorker({
      isProd: true,
      now: () => clockMs,
      updateCheckCooldownMs: 60_000,
      periodicUpdateIntervalMs: 300_000,
      reloadPage,
      cacheStorage,
      fetchImpl: vi.fn(async () => new Response('ok', { status: 200 })) as typeof fetch,
      navigatorLike: {
        onLine: true,
        serviceWorker: {
          controller: {},
          ready: Promise.resolve(),
          addEventListener(type, cb) {
            if (!swListeners.has(type)) swListeners.set(type, new Set())
            swListeners.get(type)!.add(cb)
          },
          removeEventListener(type, cb) {
            swListeners.get(type)?.delete(cb)
          },
        },
      },
      documentLike: {
        get visibilityState() {
          return visibilityState
        },
        addEventListener(type, cb) {
          if (!docListeners.has(type)) docListeners.set(type, new Set())
          docListeners.get(type)!.add(cb)
        },
        removeEventListener(type, cb) {
          docListeners.get(type)?.delete(cb)
        },
      },
      windowLike: {
        addEventListener(type, cb) {
          if (!winListeners.has(type)) winListeners.set(type, new Set())
          winListeners.get(type)!.add(cb)
        },
        removeEventListener(type, cb) {
          winListeners.get(type)?.delete(cb)
        },
        setInterval(fn) {
          intervals.push(fn as () => void)
          return intervals.length as unknown as ReturnType<typeof setInterval>
        },
        clearInterval() {},
      },
      registerImpl: (opts) => {
        capturedOnNeedReload = opts?.onNeedReload
        opts?.onRegisteredSW?.('/sw.js', registration)
        return vi.fn(async () => {})
      },
      onUpdateReady,
    })

    await new Promise((r) => setTimeout(r, 15))
    expect(audioDeletes).toContain('/audio/manifest.json')

    // Foreground visibilitychange triggers an update check once cooldown allows.
    visibilityState = 'hidden'
    for (const cb of docListeners.get('visibilitychange') ?? []) cb()
    expect(updateMock).not.toHaveBeenCalled()

    visibilityState = 'visible'
    for (const cb of docListeners.get('visibilitychange') ?? []) cb()
    await Promise.resolve()
    expect(updateMock).toHaveBeenCalledTimes(1)

    // Immediate online event inside 60s cooldown is throttled.
    for (const cb of winListeners.get('online') ?? []) cb()
    expect(updateMock).toHaveBeenCalledTimes(1)

    // After cooldown expires, online event checks again and discovers waiting worker.
    clockMs += 65_000
    registration.waiting = waitingWorker
    for (const cb of winListeners.get('online') ?? []) cb()
    await new Promise((r) => setTimeout(r, 10))
    expect(updateMock).toHaveBeenCalledTimes(2)
    expect(onUpdateReady).toHaveBeenCalledTimes(1)

    // Reload MUST NOT happen before user clicks Update OLIR.
    capturedOnNeedReload?.()
    for (const cb of swListeners.get('controllerchange') ?? []) cb()
    expect(reloadPage).not.toHaveBeenCalled()

    // Periodic timer also triggers once cooldown expires.
    clockMs += 305_000
    intervals[0]?.()
    await Promise.resolve()
    expect(updateMock).toHaveBeenCalledTimes(3)

    // User accepts update -> SKIP_WAITING posted, then both callbacks fire -> reload runs strictly once.
    await ctrl.applyUpdate()
    expect(waitingWorker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    capturedOnNeedReload?.()
    for (const cb of swListeners.get('controllerchange') ?? []) cb()
    expect(reloadPage).toHaveBeenCalledTimes(1)

    ctrl.dispose()
  })
})

describe('Phase 3 — Screen Wake Lock lifecycle', () => {
  function createHarness(visibilityState: DocumentVisibilityState = 'visible') {
    let currentVisibility: DocumentVisibilityState = visibilityState
    const docListeners = new Map<string, Set<() => void>>()
    const winListeners = new Map<string, Set<() => void>>()
    const sentinels: Array<{ release: ReturnType<typeof vi.fn>; triggerRelease: () => void }> = []

    const makeSentinel = (): WakeLockSentinelLike => {
      let released = false
      const releaseListeners = new Set<() => void>()
      const release = vi.fn(async () => {
        if (!released) {
          released = true
          for (const cb of releaseListeners) cb()
        }
      })
      sentinels.push({
        release,
        triggerRelease: () => {
          released = true
          for (const cb of releaseListeners) cb()
        },
      })
      return {
        get released() {
          return released
        },
        release,
        addEventListener(_type, listener) {
          releaseListeners.add(listener)
        },
        removeEventListener(_type, listener) {
          releaseListeners.delete(listener)
        },
      }
    }

    const request = vi.fn(async () => makeSentinel())
    const documentLike: WakeLockDocumentLike = {
      get visibilityState() {
        return currentVisibility
      },
      addEventListener(type, listener) {
        if (!docListeners.has(type)) docListeners.set(type, new Set())
        docListeners.get(type)!.add(listener)
      },
      removeEventListener(type, listener) {
        docListeners.get(type)?.delete(listener)
      },
    }
    const windowLike: WakeLockWindowLike = {
      addEventListener(type, listener) {
        if (!winListeners.has(type)) winListeners.set(type, new Set())
        winListeners.get(type)!.add(listener)
      },
      removeEventListener(type, listener) {
        winListeners.get(type)?.delete(listener)
      },
    }

    return {
      request,
      sentinels,
      documentLike,
      windowLike,
      setVisibility(next: DocumentVisibilityState) {
        currentVisibility = next
        for (const cb of docListeners.get('visibilitychange') ?? []) cb()
      },
      emitPageHide() {
        for (const cb of winListeners.get('pagehide') ?? []) cb()
      },
    }
  }

  it('acquires when visible and releases on pause/release, visibility hidden, pagehide, and dispose', async () => {
    const h = createHarness('visible')
    const manager = new ScreenWakeLockManager({
      navigatorLike: { wakeLock: { request: h.request } },
      documentLike: h.documentLike,
      windowLike: h.windowLike,
    })
    manager.bindVisibilityListeners()

    expect(await manager.acquire()).toBe(true)
    expect(manager.isActive()).toBe(true)
    expect(h.request).toHaveBeenCalledTimes(1)

    // Duplicate acquire reuses active sentinel.
    expect(await manager.acquire()).toBe(true)
    expect(h.request).toHaveBeenCalledTimes(1)

    // Explicit release (Pause / Finish / Reset).
    await manager.release()
    expect(manager.isActive()).toBe(false)
    expect(h.sentinels[0].release).toHaveBeenCalledTimes(1)

    // Re-acquire and verify visibilitychange -> hidden releases it.
    expect(await manager.acquire()).toBe(true)
    h.setVisibility('hidden')
    await Promise.resolve()
    expect(manager.isActive()).toBe(false)
    expect(h.sentinels[1].release).toHaveBeenCalledTimes(1)

    // Visible again -> re-acquire and verify pagehide releases it.
    h.setVisibility('visible')
    expect(await manager.acquire()).toBe(true)
    h.emitPageHide()
    await Promise.resolve()
    expect(manager.isActive()).toBe(false)
    expect(h.sentinels[2].release).toHaveBeenCalledTimes(1)

    // Dispose releases active sentinel and blocks future acquires.
    expect(await manager.acquire()).toBe(true)
    await manager.dispose()
    expect(manager.isActive()).toBe(false)
    expect(await manager.acquire()).toBe(false)
  })

  it('immediately releases a late-resolving sentinel if released while request() is pending', async () => {
    let resolvePending!: (s: WakeLockSentinelLike) => void
    const lateRelease = vi.fn(async () => {})
    const lateSentinel: WakeLockSentinelLike = {
      released: false,
      release: lateRelease,
      addEventListener() {},
      removeEventListener() {},
    }

    const h = createHarness('visible')
    const manager = new ScreenWakeLockManager({
      navigatorLike: {
        wakeLock: {
          request: () =>
            new Promise<WakeLockSentinelLike>((resolve) => {
              resolvePending = resolve
            }),
        },
      },
      documentLike: h.documentLike,
      windowLike: h.windowLike,
    })

    const acquirePromise = manager.acquire()
    await manager.release()
    resolvePending(lateSentinel)

    expect(await acquirePromise).toBe(false)
    expect(lateRelease).toHaveBeenCalledTimes(1)
    expect(manager.isActive()).toBe(false)
  })

  it('handles unsupported browsers and rejected wakeLock requests gracefully', async () => {
    const h = createHarness('visible')
    const unsupported = new ScreenWakeLockManager({
      navigatorLike: {},
      documentLike: h.documentLike,
      windowLike: h.windowLike,
    })
    expect(unsupported.isSupported()).toBe(false)
    expect(await unsupported.acquire()).toBe(false)

    const denied = new ScreenWakeLockManager({
      navigatorLike: {
        wakeLock: {
          request: async () => {
            throw Object.assign(new Error('Denied'), { name: 'NotAllowedError' })
          },
        },
      },
      documentLike: h.documentLike,
      windowLike: h.windowLike,
    })
    expect(denied.isSupported()).toBe(true)
    expect(await denied.acquire()).toBe(false)
    expect(denied.isActive()).toBe(false)
  })
})

describe('Phase 3 — Camera lifecycle, facing, mirroring & session continuity', () => {
  it('computes accurate preview mirroring for front, rear, fallback, and uploaded clips', () => {
    expect(shouldMirrorPreview('webcam', 'user', 'user')).toBe(true)
    expect(shouldMirrorPreview('webcam', 'user', undefined)).toBe(true)
    expect(shouldMirrorPreview('webcam', 'environment', 'environment')).toBe(false)
    expect(shouldMirrorPreview('webcam', 'environment', undefined)).toBe(false)
    // Track settings override requested hint if browser picked opposite lens.
    expect(shouldMirrorPreview('webcam', 'environment', 'user')).toBe(true)
    expect(shouldMirrorPreview('webcam', 'user', 'environment')).toBe(false)
    // Uploaded clips are never mirrored.
    expect(shouldMirrorPreview('local_video', 'user', 'user')).toBe(false)
    expect(shouldMirrorPreview(null, 'user', 'user')).toBe(false)
  })

  it('releases tracks on background without false CAMERA_DISCONNECTED and reacquires on user resume', async () => {
    const disconnects: string[] = []
    const stream1 = createMockStream('user', { emitEndedOnStop: true })
    const stream2 = createMockStream('user', { emitEndedOnStop: false })
    const getUserMedia = vi
      .fn<() => Promise<CameraMediaStreamLike>>()
      .mockResolvedValueOnce(stream1.stream)
      .mockResolvedValueOnce(stream2.stream)

    const ctrl = new CameraLifecycleController({
      initialFacing: 'user',
      getUserMedia,
      isSecureContext: () => true,
      onUnexpectedDisconnect: (code) => disconnects.push(code),
    })

    const first = await ctrl.acquire()
    expect(first.ok).toBe(true)
    expect(first.mirrored).toBe(true)
    expect(ctrl.getState()).toBe('streaming')

    // Intentional background release must stop track and emit ZERO disconnect error.
    ctrl.releaseForBackground()
    expect(stream1.stopCalls()).toBe(1)
    expect(ctrl.getState()).toBe('released_background')
    expect(disconnects).toEqual([])

    // User-initiated resume reacquires cleanly.
    const resumed = await ctrl.reacquireFromUserResume()
    expect(resumed.ok).toBe(true)
    expect(ctrl.getState()).toBe('streaming')
    expect(getUserMedia).toHaveBeenCalledTimes(2)

    // Genuine hardware loss while streaming MUST still report CAMERA_DISCONNECTED.
    stream2.triggerEnded()
    expect(disconnects).toEqual(['CAMERA_DISCONNECTED'])
    expect(ctrl.getState()).toBe('error')
  })

  it('stops previous sensor before switching front <-> rear and does not reopen when released', async () => {
    const events: string[] = []
    const front = createMockStream('user')
    const rear = createMockStream('environment')
    const origFrontStop = front.track.stop.bind(front.track)
    front.track.stop = () => {
      events.push('stop-front')
      origFrontStop()
    }

    const getUserMedia = vi.fn(async (constraints: MediaStreamConstraints) => {
      const video = constraints.video as MediaTrackConstraints
      const facing =
        typeof video.facingMode === 'object' ? video.facingMode.ideal : video.facingMode
      events.push(`acquire-${String(facing)}`)
      return facing === 'environment' ? rear.stream : front.stream
    })

    const ctrl = new CameraLifecycleController({
      initialFacing: 'user',
      getUserMedia,
      isSecureContext: () => true,
    })

    await ctrl.acquire()
    expect(ctrl.isMirrored()).toBe(true)

    const switched = await ctrl.switchFacing('environment')
    expect(switched?.ok).toBe(true)
    expect(switched?.mirrored).toBe(false)
    expect(events).toEqual(['acquire-user', 'stop-front', 'acquire-environment'])

    // Switching facing preference while background-released must NOT reopen the camera.
    ctrl.releaseForBackground()
    const whileReleased = await ctrl.switchFacing('user')
    expect(whileReleased).toBeNull()
    expect(ctrl.getRequestedFacing()).toBe('user')
    expect(getUserMedia).toHaveBeenCalledTimes(2)
  })

  it('maps permission/busy/missing errors and falls back on OverconstrainedError', async () => {
    expect(mapMediaError(Object.assign(new Error('denied'), { name: 'NotAllowedError' }))).toBe(
      'PERMISSION_DENIED',
    )
    expect(mapMediaError(Object.assign(new Error('busy'), { name: 'NotReadableError' }))).toBe(
      'CAMERA_IN_USE',
    )
    expect(mapMediaError(Object.assign(new Error('none'), { name: 'NotFoundError' }))).toBe(
      'NO_CAMERA_FOUND',
    )

    const fallbackStream = createMockStream('environment')
    const getUserMedia = vi
      .fn<() => Promise<CameraMediaStreamLike>>()
      .mockRejectedValueOnce(Object.assign(new Error('bad size'), { name: 'OverconstrainedError' }))
      .mockResolvedValueOnce(fallbackStream.stream)

    const ctrl = new CameraLifecycleController({
      initialFacing: 'environment',
      getUserMedia,
      isSecureContext: () => true,
    })
    const res = await ctrl.acquire()
    expect(res.ok).toBe(true)
    expect(getUserMedia).toHaveBeenCalledTimes(2)

    // Mid-getUserMedia background release stops the late stream immediately.
    let resolveLate!: (s: CameraMediaStreamLike) => void
    const late = createMockStream('user')
    const raceCtrl = new CameraLifecycleController({
      getUserMedia: () =>
        new Promise<CameraMediaStreamLike>((resolve) => {
          resolveLate = resolve
        }),
      isSecureContext: () => true,
    })
    const pending = raceCtrl.acquire()
    raceCtrl.releaseForBackground()
    resolveLate(late.stream)
    const lateRes = await pending
    expect(lateRes.cancelled).toBe(true)
    expect(late.stopCalls()).toBe(1)
  })

  it('preserves session counts, elapsed active time, and draft across background release and resume', async () => {
    const store = createSessionStore(createMemoryStorageAdapter())
    const controller = new WorkoutSessionController(store)
    const clock = { wallMs: 1_700_000_000_000, perfMs: 1_000 }

    controller.startSession('webcam', WorkoutMode.TIMED_60, clock.wallMs, clock.perfMs)
    feedTimeline(
      controller,
      new SyntheticTimeline(30)
        .stand(1000)
        .squat(1.05, 1900)
        .stand(350)
        .squat(0.5, 1400) // rejected half squat
        .stand(350)
        .squat(1.05, 1900)
        .segment(0, 0.8, 500), // mid-squat when backgrounded
      clock,
    )

    const elapsedBeforeBg = controller.getState().elapsedActiveMs
    const remainingBeforeBg = controller.getState().remainingMs!
    expect(controller.getState().validReps).toBe(2)
    expect(controller.getState().invalidReps).toBe(1)

    // Simulate Android backgrounding: track released cleanly, zero cameraError.
    controller.suspendForBackground(clock.wallMs, clock.perfMs)
    const duringBg = controller.getState()
    expect(duringBg.cameraStreamReleased).toBe(true)
    expect(duringBg.cameraError).toBeNull()
    expect(duringBg.manualPaused).toBe(true)
    expect(duringBg.visibilityPaused).toBe(true)
    expect(duringBg.validReps).toBe(2)
    expect(duringBg.invalidReps).toBe(1)
    expect(await store.loadDraft()).not.toBeNull()

    // 45 seconds pass while app is backgrounded.
    clock.wallMs += 45_000
    clock.perfMs += 45_000
    controller.tickTimer(clock.wallMs, clock.perfMs, duringBg.attemptGeneration)
    expect(controller.getState().elapsedActiveMs).toBe(elapsedBeforeBg)
    expect(controller.getState().remainingMs).toBe(remainingBeforeBg)

    // User taps Resume -> camera reacquired -> session resumes seamlessly.
    controller.notifyCameraReacquiredAndResume(clock.perfMs)
    const afterResume = controller.getState()
    expect(afterResume.cameraStreamReleased).toBe(false)
    expect(afterResume.manualPaused).toBe(false)
    expect(afterResume.lifecycle).toBe('active')
    expect(afterResume.validReps).toBe(2)
    expect(afterResume.invalidReps).toBe(1)
    expect(afterResume.elapsedActiveMs).toBe(elapsedBeforeBg)

    // Complete standing + 1 more valid squat.
    feedTimeline(
      controller,
      new SyntheticTimeline(30).stand(400).squat(1.05, 1900).stand(400),
      clock,
    )

    const saved = await controller.finishSession({
      athleteName: 'Ananya',
      language: 'ta',
      nowWallMs: clock.wallMs,
      nowPerfMs: clock.perfMs,
    })
    expect(saved).not.toBeNull()
    expect(saved!.metrics.validReps).toBe(3)
    expect(saved!.metrics.invalidReps).toBe(1)
    expect(saved!.verificationStatus).toBe(VerificationStatus.LIVE_VERIFIED)
    // 45s background wait excluded from active workout duration.
    expect(saved!.workoutDurationMs).toBeLessThan(15_000)
  })
})
