export const OLIR_THEME_COLOR = '#0d1014'
export const OLIR_BACKGROUND_COLOR = '#0d1014'

export const MEDIAPIPE_CACHE_PREFIX = 'olir-mediapipe-'
export const MEDIAPIPE_CACHE_NAME = `${MEDIAPIPE_CACHE_PREFIX}v1.5.0`
export const AUDIO_CACHE_PREFIX = 'olir-audio-'
export const AUDIO_CACHE_NAME = `${AUDIO_CACHE_PREFIX}v1`

export const MEDIAPIPE_RUNTIME_ASSETS = [
  '/mediapipe/wasm/vision_wasm_internal.js',
  '/mediapipe/wasm/vision_wasm_internal.wasm',
  '/mediapipe/pose_landmarker_lite.task',
] as const

export const VITE_HASHED_ASSET_PATTERN = /^assets\/.+-[A-Za-z0-9_-]{8}\.(?:js|css|woff2)$/

export const NAVIGATE_FALLBACK_DENYLIST = [/^\/mediapipe\//, /^\/audio\//] as const

export const PRECACHE_GLOB_PATTERNS = [
  '**/*.{js,css,html,svg,png,woff2,webmanifest}',
  'audio/manifest.json',
] as const

export const SW_UPDATE_CHECK_COOLDOWN_MS = 60_000
export const SW_PERIODIC_UPDATE_INTERVAL_MS = 15 * 60_000

export const NO_CACHE_ENTRY_PATHS = [
  '/',
  '/index.html',
  '/sw.js',
  '/sw-lifecycle.js',
  '/manifest.webmanifest',
  '/audio/manifest.json',
] as const

export function resolveHttpCacheControlHeader(pathname: string): string | null {
  const cleanPath = (pathname.split('?')[0] || '/').replace(/\/{2,}/g, '/')
  const normalized = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`
  if (
    (NO_CACHE_ENTRY_PATHS as readonly string[]).includes(normalized) ||
    normalized.endsWith('.html')
  ) {
    return 'no-cache'
  }
  if (VITE_HASHED_ASSET_PATTERN.test(normalized.replace(/^\/+/, ''))) {
    return 'public, max-age=31536000, immutable'
  }
  return null
}

export const PRECACHE_GLOB_IGNORES = ['**/mediapipe/**'] as const

export const PWA_INCLUDE_ASSETS = [
  'favicon.svg',
  'apple-touch-icon-180x180.png',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'pwa-maskable-512x512.png',
] as const

export const OLIR_PWA_MANIFEST = {
  id: '/',
  name: 'ஒளிர் (OLIR)',
  short_name: 'OLIR',
  description:
    'ஒளிர் (OLIR) — On-device AI sports talent assessment with live squat validation, Tamil and English coaching, and privacy-first analytics.',
  start_url: '/',
  scope: '/',
  display: 'standalone' as const,
  orientation: 'any' as const,
  theme_color: OLIR_THEME_COLOR,
  background_color: OLIR_BACKGROUND_COLOR,
  lang: 'en',
  dir: 'ltr' as const,
  categories: ['fitness', 'sports', 'health'],
  icons: [
    {
      src: '/favicon.svg',
      sizes: 'any',
      type: 'image/svg+xml',
      purpose: 'any',
    },
    {
      src: '/pwa-192x192.png',
      sizes: '192x192',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: '/pwa-512x512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: '/pwa-maskable-512x512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
}
