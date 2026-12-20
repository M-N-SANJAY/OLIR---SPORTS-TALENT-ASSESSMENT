import { useCallback, useEffect, useRef, useState } from 'react'
import type { ExerciseId } from '../exercises/contract'
import type { TranslationDictionary } from '../i18n/types'

export type NavDestination = 'home' | 'exercises' | 'progress' | 'profile' | 'settings'

export type OlirRoute =
  | { name: 'home' }
  | { name: 'exercises' }
  | { name: 'setup'; exerciseId: ExerciseId }
  | { name: 'live'; exerciseId: ExerciseId }
  | { name: 'upload'; exerciseId: ExerciseId }
  | { name: 'results'; sessionId: string | null }
  | { name: 'progress'; tab: 'analytics' | 'history' }
  | { name: 'profile'; editing: boolean }
  | { name: 'settings' }

export interface LiveStatusInput {
  cameraError: string | null
  modelLoading: boolean
  cameraReacquiring: boolean
  cameraStreamReleased: boolean
  manualPaused: boolean
  visibilityPaused: boolean
  isCalibrated: boolean
  phase: string
  phaseLabel: string
  dict: TranslationDictionary
}

export interface LiveStatusResult {
  label: string
  tone: 'rejected' | 'info' | 'caution' | 'valid'
}

function sanitizeExerciseId(raw: string | undefined): ExerciseId {
  return raw === 'situp' ? 'situp' : 'squat'
}

export function parseHashRoute(hash: string): OlirRoute {
  const cleaned = hash.replace(/^#/, '').split('?')[0] ?? ''
  const parts = cleaned
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean)

  if (parts.length === 0) return { name: 'home' }

  const head = parts[0].toLowerCase()
  switch (head) {
    case 'home':
      return { name: 'home' }
    case 'exercises':
      return { name: 'exercises' }
    case 'setup':
      return { name: 'setup', exerciseId: sanitizeExerciseId(parts[1]?.toLowerCase()) }
    case 'live':
      return { name: 'live', exerciseId: sanitizeExerciseId(parts[1]?.toLowerCase()) }
    case 'upload':
      return { name: 'upload', exerciseId: sanitizeExerciseId(parts[1]?.toLowerCase()) }
    case 'results': {
      const id = parts[1] ? decodeURIComponent(parts[1]) : null
      return { name: 'results', sessionId: id }
    }
    case 'history':
      return { name: 'progress', tab: 'history' }
    case 'analytics':
    case 'progress':
      return { name: 'progress', tab: parts[1]?.toLowerCase() === 'history' ? 'history' : 'analytics' }
    case 'profile':
      return { name: 'profile', editing: parts[1]?.toLowerCase() === 'edit' }
    case 'settings':
      return { name: 'settings' }
    default:
      return { name: 'home' }
  }
}

export function formatHashRoute(route: OlirRoute): string {
  switch (route.name) {
    case 'home':
      return '#/'
    case 'exercises':
      return '#/exercises'
    case 'setup':
      return `#/setup/${route.exerciseId}`
    case 'live':
      return `#/live/${route.exerciseId}`
    case 'upload':
      return `#/upload/${route.exerciseId}`
    case 'results':
      return route.sessionId ? `#/results/${encodeURIComponent(route.sessionId)}` : '#/results'
    case 'progress':
      return route.tab === 'history' ? '#/history' : '#/analytics'
    case 'profile':
      return route.editing ? '#/profile/edit' : '#/profile'
    case 'settings':
      return '#/settings'
  }
}

export function isImmersiveRoute(route: OlirRoute): boolean {
  return route.name === 'live' || route.name === 'upload'
}

export function getRouteNavDestination(route: OlirRoute): NavDestination {
  switch (route.name) {
    case 'home':
      return 'home'
    case 'exercises':
    case 'setup':
    case 'live':
    case 'upload':
      return 'exercises'
    case 'progress':
    case 'results':
      return 'progress'
    case 'profile':
      return 'profile'
    case 'settings':
      return 'settings'
  }
}

export function routesEqual(a: OlirRoute, b: OlirRoute): boolean {
  return formatHashRoute(a) === formatHashRoute(b)
}

/**
 * Single authoritative live assessment lifecycle status.
 * Guarantees that contradictory labels like "Active" and "Setup Required"
 * can never appear simultaneously while calibration is incomplete.
 */
export function resolveLiveSessionStatus(input: LiveStatusInput): LiveStatusResult {
  if (input.cameraError !== null) {
    return { label: input.dict.cameraFacingLabel, tone: 'rejected' }
  }
  if (input.modelLoading) {
    return { label: input.dict.loadingModel, tone: 'info' }
  }
  if (input.cameraReacquiring || input.cameraStreamReleased) {
    return { label: input.dict.cameraReacquiring, tone: 'info' }
  }
  if (input.manualPaused || input.visibilityPaused) {
    return { label: input.dict.sessionPausedBadge, tone: 'caution' }
  }
  if (!input.isCalibrated) {
    return {
      label: input.phaseLabel,
      tone:
        input.phase === 'CALIBRATING' || input.phase === 'SUPINE_CALIBRATING'
          ? 'info'
          : 'caution',
    }
  }
  if (input.phase === 'PAUSED_UNCERTAIN') {
    return { label: input.phaseLabel, tone: 'info' }
  }
  return { label: input.phaseLabel, tone: 'valid' }
}

interface UseHashRouterOptions {
  shouldBlockLeave?: (current: OlirRoute, next: OlirRoute) => boolean
  onBlockedLeave?: (next: OlirRoute) => void
}

export interface NavigateOptions {
  replace?: boolean
  bypassGuard?: boolean
}

export function useHashRouter(options: UseHashRouterOptions = {}) {
  const [route, setRoute] = useState<OlirRoute>(() =>
    typeof window === 'undefined' ? { name: 'home' } : parseHashRoute(window.location.hash),
  )

  const routeRef = useRef<OlirRoute>(route)
  const optionsRef = useRef(options)
  const ignoringHashChangeRef = useRef(false)

  useEffect(() => {
    routeRef.current = route
  }, [route])

  useEffect(() => {
    optionsRef.current = options
  }, [options])

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!window.location.hash) {
      window.history.replaceState(null, '', '#/')
    }

    const onHashChange = () => {
      if (ignoringHashChangeRef.current) {
        ignoringHashChangeRef.current = false
        return
      }
      const next = parseHashRoute(window.location.hash)
      const current = routeRef.current
      if (routesEqual(current, next)) return

      const guard = optionsRef.current.shouldBlockLeave
      if (guard && guard(current, next)) {
        ignoringHashChangeRef.current = true
        window.location.hash = formatHashRoute(current)
        optionsRef.current.onBlockedLeave?.(next)
        return
      }

      routeRef.current = next
      setRoute(next)
    }

    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const navigate = useCallback((next: OlirRoute, opts: NavigateOptions = {}) => {
    const current = routeRef.current
    const targetHash = formatHashRoute(next)

    if (!opts.bypassGuard && !routesEqual(current, next)) {
      const guard = optionsRef.current.shouldBlockLeave
      if (guard && guard(current, next)) {
        optionsRef.current.onBlockedLeave?.(next)
        return
      }
    }

    routeRef.current = next
    setRoute(next)

    if (typeof window !== 'undefined' && window.location.hash !== targetHash) {
      if (opts.replace) {
        window.history.replaceState(null, '', targetHash)
      } else {
        ignoringHashChangeRef.current = true
        window.location.hash = targetHash
        // Fallback reset in case hashchange does not fire synchronously.
        window.setTimeout(() => {
          ignoringHashChangeRef.current = false
        }, 0)
      }
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' })
    }
  }, [])

  return { route, navigate }
}
