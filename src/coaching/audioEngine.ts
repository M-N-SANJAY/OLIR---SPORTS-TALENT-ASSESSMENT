import type { Language } from '../i18n/types'
import { EarconKind, PRECOMPUTED_AUDIO_IDS, type CoachingCueId } from './phraseCatalog'

export type VoiceAvailability = 'muted' | 'voice_ready' | 'tones_only'

const precomputedSet = new Set<string>(PRECOMPUTED_AUDIO_IDS)

/**
 * Zero-network offline-safe coaching audio engine.
 * Order of preference:
 *   1. Pre-generated local Sarvam Bulbul v4 Flash clip (/audio/{lang}/{cueId}.mp3) if present.
 *   2. Guarded browser speechSynthesis — strictly requires a matching OS voice
 *      (e.g. voice.lang startsWith('ta')) so Windows en-US David/Zira never garbles Tamil.
 *   3. Crisp Web Audio API telemetry earcons (always available offline).
 * Live rep validation NEVER awaits or depends on this engine.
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

  constructor(initialMuted = false) {
    this.muted = initialMuted
    this.audioCtx = null
    this.availabilityCache = new Map()
    this.currentAudio = null
    this.speechRequestId = 0
    this.manifestClips = null
    this.manifestPromise = null
    this.manifestFallbackMode = false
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
    const playTone = (freq: number, start: number, dur: number, gainPeak: number, type: OscillatorType = 'sine') => {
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
          const clips: Record<Language, Set<string>> = {
            en: new Set(data.clips.en.filter((x): x is string => typeof x === 'string')),
            ta: new Set(data.clips.ta.filter((x): x is string => typeof x === 'string')),
          }
          this.manifestClips = clips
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

  private speakWithBrowserFallback(text: string, lang: Language): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const synth = window.speechSynthesis
    const voices = synth.getVoices()
    const targetPrefix = lang === 'ta' ? 'ta' : 'en'
    const matchedVoice = voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix))

    // Strict guard: never feed Tamil script to an en-US Windows David/Zira voice.
    if (lang === 'ta' && !matchedVoice) return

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
      synth.speak(utter)
    } catch {
      // Ignore synthesis runtime errors — captions remain visible.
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
    if (this.currentAudio) {
      try {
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

  stopSpeech(): void {
    this.speechRequestId += 1
    this.cancelActivePlayback()
  }

  speakCue(cueId: CoachingCueId, text: string, lang: Language): void {
    if (this.muted || typeof window === 'undefined') return
    const reqId = ++this.speechRequestId
    this.cancelActivePlayback()

    if (!precomputedSet.has(cueId)) {
      this.speakWithBrowserFallback(text, lang)
      return
    }

    const url = `/audio/${lang}/${cueId}.mp3`
    void (async () => {
      const exists = await this.hasClip(lang, cueId)
      if (this.muted || reqId !== this.speechRequestId) return
      if (exists) {
        this.cancelActivePlayback()
        const audio = new Audio(url)
        this.currentAudio = audio
        audio.volume = 0.95
        try {
          await audio.play()
        } catch {
          if (this.muted || reqId !== this.speechRequestId) return
          this.speakWithBrowserFallback(text, lang)
        }
      } else {
        this.speakWithBrowserFallback(text, lang)
      }
    })()
  }

  dispose(): void {
    this.stopSpeech()
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {})
      this.audioCtx = null
    }
  }
}
