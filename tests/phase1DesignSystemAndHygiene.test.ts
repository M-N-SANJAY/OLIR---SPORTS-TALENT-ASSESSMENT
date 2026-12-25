import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AudioEngine } from '../src/coaching/audioEngine'
import { en } from '../src/i18n/en'
import { ta } from '../src/i18n/ta'

const ROOT_DIR = path.resolve(__dirname, '..')

describe('Phase 1 — Design system tokens, audio manifest, bilingual SVGs & repo hygiene', () => {
  const origWindow = globalThis.window
  const origFetch = globalThis.fetch

  afterEach(() => {
    globalThis.window = origWindow
    globalThis.fetch = origFetch
    vi.restoreAllMocks()
  })

  it('skips .mp3 fetches when /audio/manifest.json reports generated: false and marks listed clips voice_ready', async () => {
    globalThis.window = {
      speechSynthesis: {
        getVoices: () => [{ lang: 'en-US' }],
        speak: vi.fn(),
        cancel: vi.fn(),
      },
    } as unknown as Window & typeof globalThis

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ version: 1, generated: false, clips: { en: [], ta: [] } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const emptyEngine = new AudioEngine(false)
    expect(await emptyEngine.probeVoiceAvailability('ta')).toBe('tones_only')
    emptyEngine.speakCue('cue_go_deeper', en.cues.cue_go_deeper, 'ta')
    await new Promise((r) => setTimeout(r, 10))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('/audio/manifest.json')
    emptyEngine.dispose()

    const populatedFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ version: 1, generated: true, clips: { en: ['calib_done'], ta: ['calib_done'] } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )
    globalThis.fetch = populatedFetch as unknown as typeof fetch

    const readyEngine = new AudioEngine(false)
    expect(await readyEngine.probeVoiceAvailability('ta')).toBe('voice_ready')
    expect(populatedFetch).toHaveBeenCalledTimes(1)
    readyEngine.dispose()
  })

  it('defines Stitch Color System V2 tokens, valid-only series tokens, and 48px coarse touch targets', () => {
    const css = readFileSync(path.join(ROOT_DIR, 'src/index.css'), 'utf8')
    expect(css).toContain('--status-reject-fill: #ef8e7b;')
    expect(css).toContain('--status-reject-fill: #a64e45;')
    expect(css).toContain('--status-valid-fill: #a8ca76;')
    expect(css).toContain('--status-valid-fill: #4f7947;')
    expect(css).toContain('--series-squat-valid: #a8ca76;')
    expect(css).toContain('--series-situp-valid: #72c7ba;')
    expect(css).toContain('--bg-canvas: #000000;')
    expect(css).toContain('--bg-canvas: #f4f6f0;')

    const coarseIdx = css.indexOf('@media (pointer: coarse)')
    expect(coarseIdx).toBeGreaterThan(-1)
    const coarseBlock = css.slice(coarseIdx, css.indexOf('@media (prefers-reduced-motion: reduce)'))
    expect(coarseBlock).toContain('min-height: 48px;')
    expect(coarseBlock).toContain('min-width: 48px;')
    expect(coarseBlock).not.toContain('min-height: 46px;')
    expect(coarseBlock).toContain('.btn-primary')
    expect(coarseBlock).toContain('.btn-secondary')
    expect(coarseBlock).toContain('.btn-danger')
  })

  it('keeps demoSvg bilingual parity, removes dead Vite starter files, and maintains valid audio manifest', () => {
    const enKeys = Object.keys(en.demoSvg).sort()
    const taKeys = Object.keys(ta.demoSvg).sort()
    expect(taKeys).toEqual(enKeys)
    for (const key of enKeys as Array<keyof typeof en.demoSvg>) {
      expect(en.demoSvg[key].trim().length).toBeGreaterThan(0)
      expect(ta.demoSvg[key].trim().length).toBeGreaterThan(0)
    }

    expect(en.historyTitle).not.toContain('IndexedDB')
    expect(ta.historyTitle).not.toContain('IndexedDB')

    for (const rel of [
      'src/App.css',
      'src/assets/hero.png',
      'src/assets/react.svg',
      'src/assets/vite.svg',
    ]) {
      expect(existsSync(path.join(ROOT_DIR, rel))).toBe(false)
    }

    const manifest = JSON.parse(
      readFileSync(path.join(ROOT_DIR, 'public/audio/manifest.json'), 'utf8'),
    ) as { version: number; generated: boolean; clips: { en: string[]; ta: string[] } }
    expect(manifest.version).toBe(1)
    if (!manifest.generated) {
      expect(manifest.clips.en).toEqual([])
      expect(manifest.clips.ta).toEqual([])
    } else {
      expect(manifest.clips.ta.length).toBeGreaterThanOrEqual(27)
      for (const id of manifest.clips.ta) {
        const clipPath = path.join(ROOT_DIR, 'public/audio/ta', `${id}.mp3`)
        expect(existsSync(clipPath)).toBe(true)
        expect(statSync(clipPath).size).toBeGreaterThan(256)
      }
      for (const id of manifest.clips.en) {
        const clipPath = path.join(ROOT_DIR, 'public/audio/en', `${id}.mp3`)
        expect(existsSync(clipPath)).toBe(true)
        expect(statSync(clipPath).size).toBeGreaterThan(256)
      }
    }
  })
})
