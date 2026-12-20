import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AudioEngine } from '../src/coaching/audioEngine'
import {
  ALL_PRECOMPUTED_AUDIO_IDS,
  CuePriority,
  EarconKind,
  EXTENDED_PRECOMPUTED_AUDIO_IDS,
  PRECOMPUTED_AUDIO_IDS,
} from '../src/coaching/phraseCatalog'
import { en } from '../src/i18n/en'
import { ta } from '../src/i18n/ta'
import {
  buildSarvamRequestBody,
  DEFAULT_MODEL,
  ENGLISH_VOICE_PHRASES,
  resolveDefaultSpeaker,
  TAMIL_VOICE_PHRASES,
  validateMp3Buffer,
} from '../scripts/generate-sarvam-audio.mjs'

const ROOT_DIR = path.resolve(__dirname, '..')

function collectSourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) {
      out.push(...collectSourceFiles(full))
    } else if (/\.(ts|tsx|js|jsx|mjs|css|html)$/.test(entry)) {
      out.push(full)
    }
  }
  return out
}

interface MockAudioInstance {
  src: string
  volume: number
  currentTime: number
  onended: (() => void) | null
  onerror: (() => void) | null
  play: ReturnType<typeof vi.fn>
  pause: ReturnType<typeof vi.fn>
}

function createAudioMock(behavior?: (src: string, instance: MockAudioInstance) => Promise<void>) {
  const instances: MockAudioInstance[] = []
  const MockAudio = class {
    src: string
    volume = 1
    currentTime = 0
    onended: (() => void) | null = null
    onerror: (() => void) | null = null
    pause = vi.fn()
    play: ReturnType<typeof vi.fn>

    constructor(src: string) {
      this.src = src
      this.play = vi.fn(() => {
        if (behavior) return behavior(src, this as unknown as MockAudioInstance)
        return Promise.resolve()
      })
      instances.push(this as unknown as MockAudioInstance)
    }
  }
  return { MockAudio, instances }
}

function flushAsync(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 15))
}

describe('Sarvam AI Tamil voice integration — catalog, generator helpers, engine & security', () => {
  const origWindow = globalThis.window
  const origFetch = globalThis.fetch
  const origAudio = globalThis.Audio
  const origUtterance = globalThis.SpeechSynthesisUtterance

  afterEach(() => {
    globalThis.window = origWindow
    globalThis.fetch = origFetch
    globalThis.Audio = origAudio
    globalThis.SpeechSynthesisUtterance = origUtterance
    vi.restoreAllMocks()
  })

  it('maintains 41-cue parity across phrase catalog, i18n dictionaries, and generator scripts', () => {
    expect(PRECOMPUTED_AUDIO_IDS.length).toBe(27)
    expect(EXTENDED_PRECOMPUTED_AUDIO_IDS.length).toBe(14)
    expect(ALL_PRECOMPUTED_AUDIO_IDS.length).toBe(41)

    const uniqueIds = new Set(ALL_PRECOMPUTED_AUDIO_IDS)
    expect(uniqueIds.size).toBe(41)
    expect(Object.keys(TAMIL_VOICE_PHRASES).sort()).toEqual([...ALL_PRECOMPUTED_AUDIO_IDS].sort())
    expect(Object.keys(ENGLISH_VOICE_PHRASES).sort()).toEqual([...ALL_PRECOMPUTED_AUDIO_IDS].sort())

    for (const cueId of ALL_PRECOMPUTED_AUDIO_IDS) {
      expect(en.cues[cueId].trim().length).toBeGreaterThan(0)
      expect(ta.cues[cueId].trim().length).toBeGreaterThan(0)
      expect(TAMIL_VOICE_PHRASES[cueId as keyof typeof TAMIL_VOICE_PHRASES].trim().length).toBeGreaterThan(0)
      expect(ENGLISH_VOICE_PHRASES[cueId as keyof typeof ENGLISH_VOICE_PHRASES].trim().length).toBeGreaterThan(0)
    }

    // Countdown clips must use spoken Tamil words so TTS pronounces them clearly.
    expect(TAMIL_VOICE_PHRASES.countdown_5).toBe('ஐந்து')
    expect(TAMIL_VOICE_PHRASES.countdown_1).toBe('ஒன்று')
  })

  it('validates MP3 buffers safely and builds valid Sarvam REST request payloads', () => {
    expect(validateMp3Buffer(Buffer.alloc(0)).ok).toBe(false)
    expect(validateMp3Buffer(Buffer.alloc(100, 0x49)).ok).toBe(false)

    const wavBuf = Buffer.alloc(512, 0)
    wavBuf.write('RIFF', 0, 'ascii')
    expect(validateMp3Buffer(wavBuf).ok).toBe(false)

    const id3Buf = Buffer.alloc(512, 0)
    id3Buf[0] = 0x49
    id3Buf[1] = 0x44
    id3Buf[2] = 0x33
    expect(validateMp3Buffer(id3Buf).ok).toBe(true)

    const mpegBuf = Buffer.alloc(512, 0)
    mpegBuf[0] = 0xff
    mpegBuf[1] = 0xfb
    expect(validateMp3Buffer(mpegBuf).ok).toBe(true)

    const randomBuf = Buffer.alloc(512, 0x12)
    expect(validateMp3Buffer(randomBuf).ok).toBe(false)

    expect(resolveDefaultSpeaker('bulbul:v3')).toBe('ritu')
    expect(resolveDefaultSpeaker('bulbul:v4-flash')).toBe('gokul_ta_narration')

    const body = buildSarvamRequestBody({
      text: 'வணக்கம்',
      languageCode: 'ta-IN',
      model: DEFAULT_MODEL,
    })
    expect(body).toMatchObject({
      text: 'வணக்கம்',
      target_language_code: 'ta-IN',
      model: 'bulbul:v3',
      speaker: 'ritu',
      output_audio_codec: 'mp3',
      speech_sample_rate: 22050,
    })
    expect('enable_preprocessing' in body).toBe(false)
    expect(JSON.stringify(body)).not.toContain('api-subscription-key')

    const altBody = buildSarvamRequestBody({
      text: 'வணக்கம்',
      languageCode: 'ta-IN',
      useLanguageCodeField: true,
    })
    expect(altBody.language_code).toBe('ta-IN')
    expect('target_language_code' in altBody).toBe(false)
  })

  it('plays bundled Tamil MP3, falls back to English TTS, supports queuing/priority/cooldown, and stops cleanly', async () => {
    const speakMock = vi.fn()
    const cancelMock = vi.fn()
    const { MockAudio, instances } = createAudioMock()

    globalThis.Audio = MockAudio as unknown as typeof Audio
    globalThis.SpeechSynthesisUtterance = class MockUtterance {
      text: string
      voice: unknown = null
      lang = ''
      rate = 1
      volume = 1
      onend: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor(text: string) {
        this.text = text
      }
    } as unknown as typeof SpeechSynthesisUtterance

    globalThis.window = {
      speechSynthesis: {
        getVoices: () => [{ lang: 'en-US' }],
        speak: speakMock,
        cancel: cancelMock,
      },
    } as unknown as Window & typeof globalThis

    globalThis.fetch = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            version: 1,
            generated: true,
            clips: {
              en: [],
              ta: ['onboard_welcome', 'onboard_camera_guide', 'setup_lighting', 'countdown_3'],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    ) as unknown as typeof fetch

    const engine = new AudioEngine(false)

    // 1. Tamil MP3 playback + non-overlapping queued follow-up.
    engine.speakCue('onboard_welcome', ta.cues.onboard_welcome, 'ta', {
      priority: CuePriority.IDLE,
      nowMs: 1000,
    })
    engine.speakCue('onboard_camera_guide', ta.cues.onboard_camera_guide, 'ta', {
      priority: CuePriority.IDLE,
      enqueue: true,
      nowMs: 1050,
    })
    await flushAsync()
    expect(instances).toHaveLength(1)
    expect(instances[0].src).toBe('/audio/ta/onboard_welcome.mp3')

    // Finish first clip — queued second clip starts automatically without overlap.
    instances[0].onended?.()
    await flushAsync()
    expect(instances).toHaveLength(2)
    expect(instances[1].src).toBe('/audio/ta/onboard_camera_guide.mp3')

    // 2. Duplicate suppression while clip is active.
    engine.speakCue('onboard_camera_guide', ta.cues.onboard_camera_guide, 'ta', {
      priority: CuePriority.IDLE,
      nowMs: 1200,
    })
    await flushAsync()
    expect(instances).toHaveLength(2)

    // 3. Higher priority preempts lower active clip.
    engine.speakCue('setup_lighting', ta.cues.setup_lighting, 'ta', {
      priority: CuePriority.SAFETY_FRAME,
      cooldownMs: 5000,
      nowMs: 1300,
    })
    await flushAsync()
    expect(instances[1].pause).toHaveBeenCalled()
    expect(instances).toHaveLength(3)
    expect(instances[2].src).toBe('/audio/ta/setup_lighting.mp3')

    // 4. Cooldown suppresses repeated identical cue after completion.
    instances[2].onended?.()
    await flushAsync()
    engine.speakCue('setup_lighting', ta.cues.setup_lighting, 'ta', {
      priority: CuePriority.SAFETY_FRAME,
      cooldownMs: 5000,
      nowMs: 2500,
    })
    await flushAsync()
    expect(instances).toHaveLength(3)

    // 5. Countdown bypasses cooldown.
    engine.speakCue('countdown_3', ta.cues.countdown_3, 'ta', {
      priority: CuePriority.COUNTDOWN,
      cooldownMs: 5000,
      nowMs: 3000,
    })
    await flushAsync()
    expect(instances).toHaveLength(4)
    expect(instances[3].src).toBe('/audio/ta/countdown_3.mp3')

    // 6. Switching to English uses existing English browser voice when no EN MP3 is bundled.
    engine.stopSpeech()
    engine.speakCue('setup_lighting', en.cues.setup_lighting, 'en', {
      priority: CuePriority.SAFETY_FRAME,
      nowMs: 3500,
    })
    await flushAsync()
    expect(speakMock).toHaveBeenCalledTimes(1)

    // 7. Muting stops active playback and suppresses further cues.
    engine.setMuted(true)
    engine.speakCue('onboard_welcome', ta.cues.onboard_welcome, 'ta', {
      priority: CuePriority.IDLE,
      nowMs: 10000,
    })
    await flushAsync()
    expect(instances).toHaveLength(4)
    expect(cancelMock).toHaveBeenCalled()

    engine.dispose()
  })

  it('evicts broken MP3 clips and falls back cleanly to local earcons when voice is unavailable', async () => {
    const { MockAudio, instances } = createAudioMock(() =>
      Promise.reject(new Error('decode failed')),
    )

    globalThis.Audio = MockAudio as unknown as typeof Audio
    globalThis.window = {
      speechSynthesis: {
        getVoices: () => [{ lang: 'en-US' }], // No Tamil OS voice
        speak: vi.fn(),
        cancel: vi.fn(),
      },
    } as unknown as Window & typeof globalThis

    globalThis.fetch = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            version: 1,
            generated: true,
            clips: { en: [], ta: ['calib_done'] },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    ) as unknown as typeof fetch

    const engine = new AudioEngine(false)
    const earconSpy = vi.spyOn(engine, 'playEarcon').mockImplementation(() => {})

    engine.speakCue('calib_done', ta.cues.calib_done, 'ta', {
      priority: CuePriority.CALIBRATION,
      fallbackEarcon: EarconKind.CALIBRATED,
    })
    await flushAsync()
    expect(instances).toHaveLength(1)
    expect(earconSpy).toHaveBeenCalledTimes(1)
    expect(earconSpy).toHaveBeenCalledWith(EarconKind.CALIBRATED)

    // Second call skips the broken MP3 and goes directly to earcon fallback.
    engine.speakCue('calib_done', ta.cues.calib_done, 'ta', {
      priority: CuePriority.CALIBRATION,
      fallbackEarcon: EarconKind.CALIBRATED,
    })
    await flushAsync()
    expect(instances).toHaveLength(1)
    expect(earconSpy).toHaveBeenCalledTimes(2)

    engine.dispose()
  })

  it('keeps frontend source completely free of Sarvam credentials, keys, and runtime API calls', () => {
    const srcFiles = collectSourceFiles(path.join(ROOT_DIR, 'src'))
    expect(srcFiles.length).toBeGreaterThan(10)
    const forbidden = [
      'SARVAM_API_KEY',
      'VITE_SARVAM',
      'api-subscription-key',
      'api.sarvam.ai',
    ]
    for (const file of srcFiles) {
      const text = readFileSync(file, 'utf8')
      for (const token of forbidden) {
        expect(text, `Found forbidden token "${token}" in ${file}`).not.toContain(token)
      }
    }
  })
})
