import { afterEach, describe, expect, it, vi } from 'vitest'
import { AudioEngine } from '../src/coaching/audioEngine'
import { PRECOMPUTED_AUDIO_IDS } from '../src/coaching/phraseCatalog'
import { en } from '../src/i18n/en'
import { ta } from '../src/i18n/ta'
import { sanitizeAthleteProfileInput } from '../src/profile/athleteProfile'
import {
  createMemoryStorageAdapter,
  createSessionStore,
} from '../src/storage/sessionStore'

function flatKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const out: string[] = []
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out.push(...flatKeys(v as Record<string, unknown>, full))
    } else {
      out.push(full)
    }
  }
  return out.sort()
}

describe('Phase 9 — Theme persistence, voice alignment & bilingual coverage', () => {
  const origWindow = globalThis.window
  const origFetch = globalThis.fetch
  const origUtterance = globalThis.SpeechSynthesisUtterance

  afterEach(() => {
    globalThis.window = origWindow
    globalThis.fetch = origFetch
    globalThis.SpeechSynthesisUtterance = origUtterance
    vi.restoreAllMocks()
  })

  it('defaults theme to dark, persists light/dark toggles, and preserves theme on profile save', async () => {
    const adapter = createMemoryStorageAdapter()
    const store = createSessionStore(adapter)

    const initial = await store.loadSettings()
    expect(initial.theme).toBe('dark')

    await store.saveSettings({
      language: 'ta',
      muted: false,
      athleteName: 'Arjun',
      theme: 'light',
    })
    expect((await store.loadSettings()).theme).toBe('light')

    const parsed = sanitizeAthleteProfileInput({
      displayName: 'Arjun K.',
      location: 'Madurai',
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    await store.saveProfile(parsed.profile)

    const afterProfileSave = await store.loadSettings()
    expect(afterProfileSave.athleteName).toBe('Arjun K.')
    expect(afterProfileSave.language).toBe('ta')
    expect(afterProfileSave.theme).toBe('light')
  })

  it('covers every Squat and Sit-up precomputed audio cue in both English and Tamil', () => {
    expect(PRECOMPUTED_AUDIO_IDS.length).toBe(27)
    expect(PRECOMPUTED_AUDIO_IDS).toContain('calib_done')
    expect(PRECOMPUTED_AUDIO_IDS).toContain('situp_calib_done')
    expect(PRECOMPUTED_AUDIO_IDS).toContain('cue_situp_higher')

    for (const cueId of PRECOMPUTED_AUDIO_IDS) {
      expect(en.cues[cueId].trim().length).toBeGreaterThan(0)
      expect(ta.cues[cueId].trim().length).toBeGreaterThan(0)
    }
  })

  it('reports voice availability accurately and prevents overlapping async cue playback', async () => {
    const speakMock = vi.fn()
    const cancelMock = vi.fn()
    let mockVoices: Array<{ lang: string }> = [{ lang: 'en-US' }]

    globalThis.SpeechSynthesisUtterance = class MockUtterance {
      text: string
      voice: unknown = null
      lang = ''
      rate = 1
      volume = 1
      constructor(text: string) {
        this.text = text
      }
    } as unknown as typeof SpeechSynthesisUtterance

    globalThis.window = {
      speechSynthesis: {
        getVoices: () => mockVoices,
        speak: speakMock,
        cancel: cancelMock,
      },
    } as unknown as Window & typeof globalThis

    const fetchResolvers: Array<() => void> = []
    globalThis.fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          fetchResolvers.push(() =>
            resolve(new Response('<html>fallback</html>', {
              status: 200,
              headers: { 'content-type': 'text/html' },
            })),
          )
        }),
    ) as unknown as typeof fetch

    const engine = new AudioEngine(true)
    expect(await engine.probeVoiceAvailability('ta')).toBe('muted')

    engine.setMuted(false)
    const taProbePromise = engine.probeVoiceAvailability('ta')
    fetchResolvers.shift()?.()
    expect(await taProbePromise).toBe('tones_only')

    // When a matching Tamil OS voice exists, report voice_ready.
    mockVoices = [{ lang: 'en-US' }, { lang: 'ta-IN' }]
    expect(await engine.probeVoiceAvailability('ta')).toBe('voice_ready')

    // Fire two rapid cues whose HEAD checks resolve out of order; only the newest may speak.
    engine.speakCue('cue_go_deeper', en.cues.cue_go_deeper, 'en')
    const resolveStale = fetchResolvers.shift()
    engine.speakCue('cue_stand_tall', en.cues.cue_stand_tall, 'en')
    const resolveLatest = fetchResolvers.shift()

    resolveLatest?.()
    await new Promise((r) => setTimeout(r, 10))
    resolveStale?.()
    await new Promise((r) => setTimeout(r, 10))

    expect(speakMock).toHaveBeenCalledTimes(1)
    engine.dispose()
  })

  it('maintains 100% EN/TA key parity, exact OLIR / ஒளிர் branding, and populated Phase 9 copy', () => {
    expect(en.brandName).toBe('OLIR')
    expect(ta.brandName).toBe('ஒளிர்')
    expect(ta.scorecardTitle).toContain('ஒளிர்')
    expect(flatKeys(ta as unknown as Record<string, unknown>)).toEqual(
      flatKeys(en as unknown as Record<string, unknown>),
    )

    expect(en.squatMistakes).toHaveLength(3)
    expect(ta.squatMistakes).toHaveLength(3)
    expect(en.situpMistakes).toHaveLength(3)
    expect(ta.situpMistakes).toHaveLength(3)
    expect(en.formInsightsTitle.length).toBeGreaterThan(0)
    expect(ta.formInsightsTitle.length).toBeGreaterThan(0)
  })
})
