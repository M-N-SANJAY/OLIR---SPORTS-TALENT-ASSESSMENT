export interface WakeLockSentinelLike {
  readonly released: boolean
  release(): Promise<void>
  addEventListener(type: 'release', listener: () => void): void
  removeEventListener(type: 'release', listener: () => void): void
}

export interface WakeLockNavigatorLike {
  wakeLock?: {
    request(type: 'screen'): Promise<WakeLockSentinelLike>
  }
}

export interface WakeLockDocumentLike {
  readonly visibilityState: DocumentVisibilityState
  addEventListener(type: 'visibilitychange', listener: () => void): void
  removeEventListener(type: 'visibilitychange', listener: () => void): void
}

export interface WakeLockWindowLike {
  addEventListener(type: 'pagehide', listener: () => void): void
  removeEventListener(type: 'pagehide', listener: () => void): void
}

export interface ScreenWakeLockOptions {
  navigatorLike?: WakeLockNavigatorLike
  documentLike?: WakeLockDocumentLike
  windowLike?: WakeLockWindowLike
}

/**
 * Manages the Screen Wake Lock API safely for active camera workouts.
 * Releases deterministically on pause, finish, reset, pagehide, tab hidden,
 * and unmount — and handles unsupported browsers or rejected requests gracefully.
 */
export class ScreenWakeLockManager {
  private readonly nav: WakeLockNavigatorLike | undefined
  private readonly doc: WakeLockDocumentLike | undefined
  private readonly win: WakeLockWindowLike | undefined

  private sentinel: WakeLockSentinelLike | null
  private sentinelReleaseHandler: (() => void) | null
  private requestGeneration: number
  private disposed: boolean
  private unbindListeners: (() => void) | null

  constructor(options: ScreenWakeLockOptions = {}) {
    this.nav =
      options.navigatorLike ??
      (typeof navigator !== 'undefined' ? (navigator as WakeLockNavigatorLike) : undefined)
    this.doc =
      options.documentLike ?? (typeof document !== 'undefined' ? document : undefined)
    this.win =
      options.windowLike ?? (typeof window !== 'undefined' ? window : undefined)

    this.sentinel = null
    this.sentinelReleaseHandler = null
    this.requestGeneration = 0
    this.disposed = false
    this.unbindListeners = null
  }

  isSupported(): boolean {
    return Boolean(this.nav?.wakeLock && typeof this.nav.wakeLock.request === 'function')
  }

  isActive(): boolean {
    return Boolean(this.sentinel && !this.sentinel.released)
  }

  async acquire(): Promise<boolean> {
    if (this.disposed || !this.isSupported()) {
      return false
    }
    if (this.doc && this.doc.visibilityState !== 'visible') {
      return false
    }
    if (this.isActive()) {
      return true
    }

    const gen = ++this.requestGeneration
    let acquired: WakeLockSentinelLike
    try {
      acquired = await this.nav!.wakeLock!.request('screen')
    } catch {
      return false
    }

    // If paused, hidden, released, or disposed while request('screen') was pending,
    // immediately release the late sentinel so no wake lock leaks.
    if (
      this.disposed ||
      gen !== this.requestGeneration ||
      (this.doc && this.doc.visibilityState !== 'visible')
    ) {
      try {
        await acquired.release()
      } catch {
        // Ignore release errors during late cancellation.
      }
      return false
    }

    this.detachSentinelListener()
    const onRelease = () => {
      if (this.sentinel === acquired) {
        this.sentinel = null
        this.sentinelReleaseHandler = null
      }
    }
    this.sentinel = acquired
    this.sentinelReleaseHandler = onRelease
    acquired.addEventListener('release', onRelease)
    return true
  }

  async release(): Promise<void> {
    this.requestGeneration += 1
    const current = this.sentinel
    this.detachSentinelListener()
    this.sentinel = null

    if (!current) return
    try {
      if (!current.released) {
        await current.release()
      }
    } catch {
      // Ignore release errors on OS-reclaimed sentinels.
    }
  }

  bindVisibilityListeners(): () => void {
    if (this.unbindListeners) {
      return this.unbindListeners
    }

    const onVisibilityChange = () => {
      if (this.doc && this.doc.visibilityState !== 'visible') {
        void this.release()
      }
    }
    const onPageHide = () => {
      void this.release()
    }

    this.doc?.addEventListener('visibilitychange', onVisibilityChange)
    this.win?.addEventListener('pagehide', onPageHide)

    const unbind = () => {
      this.doc?.removeEventListener('visibilitychange', onVisibilityChange)
      this.win?.removeEventListener('pagehide', onPageHide)
      if (this.unbindListeners === unbind) {
        this.unbindListeners = null
      }
    }
    this.unbindListeners = unbind
    return unbind
  }

  async dispose(): Promise<void> {
    this.disposed = true
    this.unbindListeners?.()
    await this.release()
  }

  private detachSentinelListener(): void {
    if (this.sentinel && this.sentinelReleaseHandler) {
      this.sentinel.removeEventListener('release', this.sentinelReleaseHandler)
    }
    this.sentinelReleaseHandler = null
  }
}
