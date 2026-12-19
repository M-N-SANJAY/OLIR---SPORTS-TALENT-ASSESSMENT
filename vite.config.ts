import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import {
  AUDIO_CACHE_NAME,
  MEDIAPIPE_CACHE_NAME,
  NAVIGATE_FALLBACK_DENYLIST,
  OLIR_PWA_MANIFEST,
  PRECACHE_GLOB_IGNORES,
  PRECACHE_GLOB_PATTERNS,
  VITE_HASHED_ASSET_PATTERN,
} from './src/pwa/pwaConfig.ts'

// https://vite.dev/config/
export default defineConfig({
  server: {
    port: 5173,
    strictPort: true,
  },
  preview: {
    port: 4173,
    strictPort: true,
    headers: {
      'Cache-Control': 'no-cache',
    },
  },
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      manifestFilename: 'manifest.webmanifest',
      includeManifestIcons: false,
      manifest: {
        ...OLIR_PWA_MANIFEST,
        categories: [...OLIR_PWA_MANIFEST.categories],
        icons: OLIR_PWA_MANIFEST.icons.map((icon) => ({ ...icon })),
      },
      workbox: {
        globPatterns: [...PRECACHE_GLOB_PATTERNS],
        globIgnores: [...PRECACHE_GLOB_IGNORES, 'sw-lifecycle.js'],
        importScripts: ['sw-lifecycle.js'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [...NAVIGATE_FALLBACK_DENYLIST],
        dontCacheBustURLsMatching: VITE_HASHED_ASSET_PATTERN,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/mediapipe/'),
            handler: 'CacheFirst',
            options: {
              cacheName: MEDIAPIPE_CACHE_NAME,
              expiration: {
                maxEntries: 8,
                maxAgeSeconds: 60 * 60 * 24 * 90,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/audio/'),
            handler: 'CacheFirst',
            options: {
              cacheName: AUDIO_CACHE_NAME,
              expiration: {
                maxEntries: 64,
                maxAgeSeconds: 60 * 60 * 24 * 90,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
})
