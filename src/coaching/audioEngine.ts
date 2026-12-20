import type { Language } from '../i18n/types'
import {
  ALL_PRECOMPUTED_AUDIO_IDS,
  CuePriority,
  EarconKind,
  type CoachingCueId,
} from './phraseCatalog'

export type VoiceAvailability = 'muted' | 'voice_ready' | 'tones_only'

export interface SpeakCueOptions {
  priority?: CuePriority
  cooldownMs?: number
  enqueue?: boolean
  fallbackEarcon?: EarconKind
  nowMs?: number
}

interface ActivePlayback {
  reqId: number
  cueId: CoachingCueId
  lang: Language
  priority: CuePriority
}

interface QueuedCue {
  cueId: CoachingCueId
  text: string
  lang: Language
  options: SpeakCueOptions
  priority: CuePriority
}

const precomputedSet = new Set<string>(ALL_PRECOMPUTED_AUDIO_IDS)

/**
 * Zero-network offline-safe coaching audio engine.
 * Playback priority:
 *   1. Bundled local MP3 clip (/audio/{lang}/{cueId}.mp3) listed in /audio/manifest.json.
 *   2. Guarded browser speechSynthesis — strictly requires a matching OS voice
 *      (e.g. voice.lang startsWith('ta')) so non-Tamil voices never garble Tamil.
 *   3. Crisp Web Audio API earcons (always available offline).
 * Live pose inference and rep validation NEVER await or depend on this engine.
 */
export class AudioEngine {
  private muted: boolean
  private audioCtx: AudioContext | null
  private availabilityCache: Map<string, boolean>
  private currentAudio: HTMLAudioElement | null
  private speechRequestId: number
  private manifestClips: Record<Language, Set<string>> | null
  private manifestPromise: Promise<Record<Language, Set<string>> | null> | null
  private manifestFallbackMode: boolean
  private activePlayback: ActivePlayback | null
  private queuedCue: QueuedCue | null
  private lastSpokenAtMs: Map<string, number>
  private prewarmScheduled: boolean
  private prewarmTimerId: ReturnType<typeof setTimeout> | null

  constructor(initialMuted = false) {
    this.muted = initialMuted
    this.audioCtx = null
    this.availabilityCache = new Map()
    this.currentAudio = null
    this.speechRequestId = 0
    this.manifestClips = null
    this.manifestPromise = null
    this.manifestFallbackMode = false
    this.activePlayback = null
    this.queuedCue = null
    this.lastSpokenAtMs = new Map()
    this.prewarmScheduled = false
    this.prewarmTimerId = null
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (muted) {
      this.stopSpeech()
    }
  }

  isMuted(): boolean {
    return this.muted
  }

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null
    if (!this.audioCtx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return null
      try {
        this.audioCtx = new Ctor()
      } catch {
        return null
      }
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {})
    }
    return this.audioCtx
  }

  playEarcon(kind: EarconKind): void {
    if (this.muted) return
    const ctx = this.getAudioContext()
    if (!ctx) return

    const now = ctx.currentTime
    const playTone = (
      freq: number,
      start: number,
      dur: number,
      gainPeak: number,
      type: OscillatorType = 'sine',
    ) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(freq, start)
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + dur + 0.015)
    }

    switch (kind) {
      case EarconKind.VALID_REP:
        playTone(587.33, now, 0.11, 0.09)
        playTone(880, now + 0.08, 0.14, 0.11)
        break
      case EarconKind.BELOW_PARALLEL:
        playTone(659.25, now, 0.1, 0.09)
        playTone(987.77, now + 0.08, 0.16, 0.12)
        break
      case EarconKind.REJECTED_REP:
        playTone(240, now, 0.13, 0.09, 'triangle')
        playTone(190, now + 0.11, 0.18, 0.08, 'triangle')
        break
      case EarconKind.TRACKING_PAUSE:
        playTone(349.23, now, 0.14, 0.05)
        break
      case EarconKind.CALIBRATED:
        playTone(523.25, now, 0.1, 0.08)
        playTone(659.25, now + 0.07, 0.1, 0.08)
        playTone(783.99, now + 0.14, 0.18, 0.1)
        break
      case EarconKind.COUNTDOWN_TICK:
        playTone(740, now, 0.09, 0.08)
        break
      case EarconKind.SESSION_DONE:
        playTone(523.25, now, 0.12, 0.08)
        playTone(659.25, now + 0.1, 0.12, 0.09)
        playTone(1046.5, now + 0.2, 0.28, 0.11)
        break
    }
  }

  private scheduleOfflinePrewarm(taIds: string[]): void {
    if (this.prewarmScheduled || taIds.length === 0) return
    if (typeof window === 'undefined' || typeof caches === 'undefined') return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    this.prewarmScheduled = true
    this.prewarmTimerId = setTimeout(() => {
      this.prewarmTimerId = null
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      void (async () => {
        for (const id of taIds) {
          if (typeof navigator !== 'undefined' && navigator.onLine === false) break
          try {
            await fetch(`/audio/ta/${id}.mp3`)
          } catch {
            // Best-effort cache warm; never throw or interrupt assessments.
            break
          }
        }
      })()
    }, 1800)
  }

  private async loadManifest(): Promise<Record<Language, Set<string>> | null> {
    if (this.manifestClips !== null) return this.manifestClips
    if (this.manifestFallbackMode) return null
    if (!this.manifestPromise) {
      this.manifestPromise = (async () => {
        try {
          const res = await fetch('/audio/manifest.json')
          const contentType = (res.headers.get('content-type') ?? '').toLowerCase()
          if (!res.ok || !contentType.includes('application/json')) {
            this.manifestFallbackMode = true
            return null
          }
          const data = (await res.json()) as {
            clips?: { en?: unknown; ta?: unknown }
          }
          if (!Array.isArray(data?.clips?.en) || !Array.isArray(data?.clips?.ta)) {
            this.manifestFallbackMode = true
            return null
          }
          const taList = data.clips.ta.filter((x): x is string => typeof x === 'string')
          const clips: Record<Language, Set<string>> = {
            en: new Set(data.clips.en.filter((x): x is string => typeof x === 'string')),
            ta: new Set(taList),
          }
          this.manifestClips = clips
          if (taList.length > 0) {
            this.scheduleOfflinePrewarm(taList)
          }
          return clips
        } catch {
          this.manifestFallbackMode = true
          return null
        } finally {
          this.manifestPromise = null
        }
      })()
    }
    return this.manifestPromise
  }

  private async hasClip(lang: Language, cueId: string): Promise<boolean> {
    const url = `/audio/${lang}/${cueId}.mp3`
    if (this.manifestClips !== null) {
      return this.manifestClips[lang].has(cueId)
    }
    const cached = this.availabilityCache.get(url)
    if (cached !== undefined) return cached
    if (!this.manifestFallbackMode) {
      const clips = await this.loadManifest()
      if (clips !== null) {
        return clips[lang].has(cueId)
      }
      this.availabilityCache.set(url, false)
      return false
    }
    try {
      const res = await fetch(url, { method: 'HEAD' })
      const ok = res.ok && !(res.headers.get('content-type') ?? '').includes('text/html')
      this.availabilityCache.set(url, ok)
      return ok
    } catch {
      this.availabilityCache.set(url, false)
      return false
    }
  }

  private speakWithBrowserFallback(
    text: string,
    lang: Language,
    onDone: () => void,
  ): boolean {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false
    const synth = window.speechSynthesis
    const voices = synth.getVoices()
    const targetPrefix = lang === 'ta' ? 'ta' : 'en'
    const matchedVoice = voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix))

    // Strict guard: never feed Tamil script to a non-Tamil OS voice.
    if (lang === 'ta' && !matchedVoice) return false

    try {
      synth.cancel()
      const utter = new SpeechSynthesisUtterance(text)
      if (matchedVoice) {
        utter.voice = matchedVoice
        utter.lang = matchedVoice.lang
      } else {
        utter.lang = lang === 'ta' ? 'ta-IN' : 'en-IN'
      }
      utter.rate = 1.05
      utter.volume = 0.9
      utter.onend = onDone
      utter.onerror = onDone
      synth.speak(utter)
      return true
    } catch {
      // Ignore synthesis runtime errors — captions remain visible.
      return false
    }
  }

  async probeVoiceAvailability(lang: Language): Promise<VoiceAvailability> {
    if (this.muted) return 'muted'
    if (typeof window === 'undefined') return 'tones_only'

    const hasPrecomputed = await this.hasClip(lang, 'calib_done')
    if (hasPrecomputed) return 'voice_ready'

    if ('speechSynthesis' in window) {
      const targetPrefix = lang === 'ta' ? 'ta' : 'en'
      const voices = window.speechSynthesis.getVoices()
      if (voices.some((v) => v.lang.toLowerCase().startsWith(targetPrefix))) {
        return 'voice_ready'
      }
    }
    return 'tones_only'
  }

  private cancelActivePlayback(): void {
    this.activePlayback = null
    if (this.currentAudio) {
      try {
        this.currentAudio.onended = null
        this.currentAudio.onerror = null
        this.currentAudio.pause()
        this.currentAudio.currentTime = 0
      } catch {
        // Ignore.
      }
      this.currentAudio = null
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
      } catch {
        // Ignore.
      }
    }
  }

  private finishActiveAndAdvance(reqId: number): void {
    if (reqId !== this.speechRequestId) return
    this.activePlayback = null
    this.currentAudio = null
    if (this.muted || !this.queuedCue) return
    const next = this.queuedCue
    this.queuedCue = null
    this.startPlayback(next.cueId, next.text, next.lang, next.options)
  }

  stopSpeech(): void {
    this.speechRequestId += 1
    this.queuedCue = null
    this.cancelActivePlayback()
  }

  private runFallback(
    reqId: number,
    text: string,
    lang: Language,
    fallbackEarcon?: EarconKind,
  ): void {
    const spoke = this.speakWithBrowserFallback(text, lang, () => {
      this.finishActiveAndAdvance(reqId)
    })
    if (!spoke) {
      if (fallbackEarcon) {
        this.playEarcon(fallbackEarcon)
      }
      this.finishActiveAndAdvance(reqId)
    }
  }

  private startPlayback(
    cueId: CoachingCueId,
    text: string,
    lang: Language,
    options: SpeakCueOptions,
  ): void {
    const priority = options.priority ?? CuePriority.FORM_CORRECTION
    const nowMs = options.nowMs ?? Date.now()
    const reqId = ++this.speechRequestId
    this.cancelActivePlayback()
    this.activePlayback = { reqId, cueId, lang, priority }
    this.lastSpokenAtMs.set(`${lang}:${cueId}`, nowMs)

    if (!precomputedSet.has(cueId)) {
      this.runFallback(reqId, text, lang, options.fallbackEarcon)
      return
    }

    const url = `/audio/${lang}/${cueId}.mp3`
    void (async () => {
      const exists = await this.hasClip(lang, cueId)
      if (this.muted || reqId !== this.speechRequestId) return
      if (exists) {
        const audio = new Audio(url)
        this.currentAudio = audio
        audio.volume = 0.95
        let handledFailure = false
        const handleFailure = () => {
          if (handledFailure || this.muted || reqId !== this.speechRequestId) return
          handledFailure = true
          audio.onended = null
          audio.onerror = null
          // Remove broken clip from in-memory manifest so repeated failures never occur.
          if (this.manifestClips) {
            this.manifestClips[lang].delete(cueId)
          }
          this.availabilityCache.set(url, false)
          this.currentAudio = null
          this.runFallback(reqId, text, lang, options.fallbackEarcon)
        }
        audio.onended = () => {
          this.finishActiveAndAdvance(reqId)
        }
        audio.onerror = handleFailure
        try {
          await audio.play()
        } catch {
          handleFailure()
        }
      } else {
        this.runFallback(reqId, text, lang, options.fallbackEarcon)
      }
    })()
  }

  speakCue(
    cueId: CoachingCueId,
    text: string,
    lang: Language,
    options: SpeakCueOptions = {},
  ): void {
    if (this.muted || typeof window === 'undefined') return
    const priority = options.priority ?? CuePriority.FORM_CORRECTION
    const cooldownMs = options.cooldownMs ?? 0
    const enqueue = options.enqueue ?? false
    const nowMs = options.nowMs ?? Date.now()

    // Duplicate suppression for the currently active cue (except countdown ticks).
    if (
      this.activePlayback &&
      priority < CuePriority.COUNTDOWN &&
      this.activePlayback.cueId === cueId &&
      this.activePlayback.lang === lang
    ) {
      return
    }

    // Cooldown suppression for repeated identical cues (bypassed for countdowns).
    if (cooldownMs > 0 && priority < CuePriority.COUNTDOWN) {
      const prev = this.lastSpokenAtMs.get(`${lang}:${cueId}`)
      if (prev !== undefined && nowMs - prev < cooldownMs) {
        return
      }
    }

    // Priority preemption and single-slot queue arbitration.
    if (this.activePlayback) {
      if (enqueue && priority <= this.activePlayback.priority) {
        if (!this.queuedCue || priority >= this.queuedCue.priority) {
          this.queuedCue = { cueId, text, lang, options, priority }
        }
        return
      }
      if (!enqueue && priority < this.activePlayback.priority) {
        return
      }
      if (this.queuedCue && this.queuedCue.priority < priority) {
        this.queuedCue = null
      }
    }

    this.startPlayback(cueId, text, lang, { ...options, priority, nowMs })
  }

  dispose(): void {
    if (this.prewarmTimerId !== null) {
      clearTimeout(this.prewarmTimerId)
      this.prewarmTimerId = null
    }
    this.stopSpeech()
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {})
      this.audioCtx = null
    }
  }
}
