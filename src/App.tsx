import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { AudioEngine, type VoiceAvailability } from './coaching/audioEngine'
import { CuePriority, EarconKind, type CoachingCueId } from './coaching/phraseCatalog'
import type { CameraFacingMode } from './cv/cameraLifecycle'
import type { ExerciseAttemptBase, ExerciseId } from './exercises/contract'
import { defaultExerciseRegistry } from './exercises/registry'
import {
  isSitupAttemptRecord,
  isSitupMeasurements,
  SitupPhase,
  SitupReasonCode,
} from './exercises/situp/situpTypes'
import {
  squatExerciseModule,
  toSquatStepResult,
} from './exercises/squat/squatExerciseModule'
import {
  DistanceFeedback,
  ReadinessGateId,
  RepOutcome,
  RepReasonCode,
  SquatPhase,
  WorkoutMode,
  type PoseFrameInput,
  type RepAttemptRecord,
  type RuntimeTelemetry,
} from './exercises/types'
import { en } from './i18n/en'
import { ta } from './i18n/ta'
import type { Language, TranslationDictionary } from './i18n/types'
import type { StoredWorkoutSession } from './analytics/sessionMetrics'
import {
  sanitizeAthleteProfileInput,
  type AthleteProfile,
  type AthleteProfileDraftInput,
} from './profile/athleteProfile'
import { initPwaServiceWorker, type PwaController } from './pwa/registerPwa'
import { ScreenWakeLockManager } from './pwa/wakeLock'
import {
  clearAllLocalData,
  defaultSessionStore,
  listSessions,
  loadProfile,
  loadSettings,
  recoverDraftToSession,
  saveProfile,
  saveSettings,
  type ThemeMode,
} from './storage/sessionStore'
import { AthleteProfileView } from './ui/AthleteProfileView'
import { CameraSetupView } from './ui/CameraSetupView'
import { ConfirmDialog } from './ui/ConfirmDialog'
import { ExerciseDiscoveryView } from './ui/ExerciseDiscoveryView'
import { HomeView } from './ui/HomeView'
import {
  BrandMarkSvg,
  IconActivity,
  IconChart,
  IconHome,
  IconMoon,
  IconSettings,
  IconShield,
  IconSun,
  IconUser,
  IconVolume,
  IconVolumeOff,
} from './ui/Icons'
import {
  LiveAssessmentStudio,
  type LiveCueViewState,
} from './ui/LiveAssessmentStudio'
import type { StageOverlayStep } from './ui/PoseStageCanvas'
import { ProgressView } from './ui/ProgressView'
import {
  getRouteNavDestination,
  isImmersiveRoute,
  resolveLiveSessionStatus,
  useHashRouter,
  type NavDestination,
  type OlirRoute,
} from './ui/router'
import { SessionResultsView } from './ui/SessionResultsView'
import { SettingsView, type AccessibilityPrefs } from './ui/SettingsView'
import type { CameraErrorCode } from './ui/stageTypes'
import {
  buildFailureReport,
  buildUploadedVideoSession,
  createEmptyTelemetry,
  validateUploadedVideoFile,
} from './workout/uploadedVideoAnalyzer'
import {
  EMPTY_TELEMETRY,
  WorkoutSessionController,
  type WorkoutViewState,
} from './workout/workoutSessionController'

function cueForBlockingGate(
  exerciseId: ExerciseId,
  readiness: {
    primaryBlockingGate: ReadinessGateId | null
    lightingLow: boolean
    distanceFeedback: DistanceFeedback
  },
): CoachingCueId | null {
  const gate = readiness.primaryBlockingGate
  if (gate === ReadinessGateId.SINGLE_ATHLETE_FOREGROUND) return 'cue_second_person'
  if (gate === ReadinessGateId.CONFIDENCE_AND_LIGHTING_OK) {
    return readiness.lightingLow ? 'setup_lighting' : 'cue_tracking_paused'
  }
  if (gate === ReadinessGateId.DISTANCE_OK) {
    return readiness.distanceFeedback === DistanceFeedback.TOO_CLOSE
      ? 'setup_move_back'
      : 'setup_move_closer'
  }
  if (gate === ReadinessGateId.VIEWPOINT_SUITABLE && exerciseId === 'situp') {
    return 'situp_setup_side_view'
  }
  if (gate === ReadinessGateId.FULL_BODY_FRAMED || gate === ReadinessGateId.PERSON_DETECTED) {
    return 'setup_frame_full'
  }
  return null
}

function cueForSitupRejection(reason: SitupReasonCode): CoachingCueId {
  switch (reason) {
    case SitupReasonCode.MICRO_CRUNCH:
    case SitupReasonCode.PARTIAL_SITUP:
      return 'cue_situp_higher'
    case SitupReasonCode.GLUTE_BRIDGE:
      return 'cue_situp_no_bridge'
    case SitupReasonCode.EXCESSIVE_FOOT_LIFT:
      return 'cue_situp_keep_feet_down'
    case SitupReasonCode.KIPPING_MOMENTUM:
      return 'cue_situp_control_momentum'
    case SitupReasonCode.INCOMPLETE_RETURN:
      return 'cue_situp_return_supine'
    default:
      return 'cue_tracking_paused'
  }
}

function cueForRejection(reason: RepReasonCode): CoachingCueId {
  switch (reason) {
    case RepReasonCode.INSUFFICIENT_DEPTH_HALF:
    case RepReasonCode.INSUFFICIENT_DEPTH_QUARTER:
      return 'cue_go_deeper'
    case RepReasonCode.INCOMPLETE_ASCENT:
      return 'cue_incomplete_ascent'
    case RepReasonCode.TOO_FAST_OSCILLATION:
      return 'cue_slow_down'
    case RepReasonCode.POSTURE_COLLAPSE:
      return 'cue_stand_tall'
    default:
      return 'cue_tracking_paused'
  }
}

function pickResultsReviewCue(
  session: StoredWorkoutSession<ExerciseAttemptBase>,
): CoachingCueId {
  const valid = session.metrics.validReps
  const invalid = session.metrics.invalidReps
  if (valid > 0 && invalid === 0) return 'results_review_clean'
  if (valid > 0 && invalid > 0) return 'results_review_mixed'
  return 'results_review_retry'
}

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark'
  try {
    return window.localStorage.getItem('olir-theme') === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

function getInitialA11y(): AccessibilityPrefs {
  if (typeof window === 'undefined') {
    return { largeText: false, reducedMotion: false, highContrast: false }
  }
  try {
    return {
      largeText: window.localStorage.getItem('olir-a11y-text') === '1',
      reducedMotion: window.localStorage.getItem('olir-a11y-motion') === '1',
      highContrast: window.localStorage.getItem('olir-a11y-contrast') === '1',
    }
  } catch {
    return { largeText: false, reducedMotion: false, highContrast: false }
  }
}

function routeForNav(dest: NavDestination): OlirRoute {
  switch (dest) {
    case 'home':
      return { name: 'home' }
    case 'exercises':
      return { name: 'exercises' }
    case 'progress':
      return { name: 'progress', tab: 'analytics' }
    case 'profile':
      return { name: 'profile', editing: false }
    case 'settings':
      return { name: 'settings' }
  }
}

function getNavLabel(
  dest: NavDestination,
  dict: TranslationDictionary,
  mobile = false,
): string {
  switch (dest) {
    case 'home':
      return dict.nav.home
    case 'exercises':
      return mobile ? dict.nav.mobileExercises : dict.nav.exercises
    case 'progress':
      return mobile ? dict.nav.mobileProgress : dict.nav.progress
    case 'profile':
      return dict.nav.profile
    case 'settings':
      return mobile ? dict.nav.mobileSettings : dict.nav.settings
  }
}

function renderNavIcon(dest: NavDestination, size = 18) {
  switch (dest) {
    case 'home':
      return <IconHome size={size} />
    case 'exercises':
      return <IconActivity size={size} />
    case 'progress':
      return <IconChart size={size} />
    case 'profile':
      return <IconUser size={size} />
    case 'settings':
      return <IconSettings size={size} />
  }
}

const NAV_DESTINATIONS: readonly NavDestination[] = [
  'home',
  'exercises',
  'progress',
  'profile',
  'settings',
]

export default function App() {
  const [controller] = useState(
    () =>
      new WorkoutSessionController<unknown, ExerciseAttemptBase, unknown, string, unknown>(
        defaultSessionStore,
        squatExerciseModule,
      ),
  )
  const [audioEngine] = useState(() => new AudioEngine(false))
  const [wakeLock] = useState(() => new ScreenWakeLockManager())

  const [viewState, setViewState] = useState<
    WorkoutViewState<string, ExerciseAttemptBase, unknown>
  >(() => controller.getState())
  const [loadingExercise, setLoadingExercise] = useState(false)
  const [loadingTargetId, setLoadingTargetId] = useState<ExerciseId | null>(null)
  const [lang, setLang] = useState<Language>('en')
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme)
  const [a11y, setA11y] = useState<AccessibilityPrefs>(getInitialA11y)
  const [muted, setMuted] = useState(false)
  const [voiceAvailability, setVoiceAvailability] = useState<VoiceAvailability>('tones_only')
  const [athleteName, setAthleteName] = useState('')
  const [profile, setProfile] = useState<AthleteProfile | null>(null)
  const [profileLoading, setProfileLoading] = useState(true)
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null)
  const [showLivePip, setShowLivePip] = useState(true)
  const [cameraFacing, setCameraFacing] = useState<CameraFacingMode>('user')
  const [backgroundReleaseToken, setBackgroundReleaseToken] = useState(0)
  const [reacquireToken, setReacquireToken] = useState(0)
  const [stageBootKey, setStageBootKey] = useState(0)
  const [cameraReacquiring, setCameraReacquiring] = useState(false)
  const [videoAspect, setVideoAspect] = useState<'portrait' | 'landscape'>('landscape')
  const [pwaUpdateReady, setPwaUpdateReady] = useState(false)
  const [pwaUpdating, setPwaUpdating] = useState(false)
  const pwaCtrlRef = useRef<PwaController | null>(null)

  const [pendingVideoFile, setPendingVideoFile] = useState<File | null>(null)
  const [ephemeralVideo, setEphemeralVideo] = useState<{
    sessionId: string
    file: File
  } | null>(null)
  const [modelLoading, setModelLoading] = useState(false)
  const [delegate, setDelegate] = useState<'GPU' | 'CPU' | 'NONE'>('NONE')
  const [activeCue, setActiveCue] = useState<LiveCueViewState | null>(null)

  const [sessions, setSessions] = useState<StoredWorkoutSession<ExerciseAttemptBase>[]>([])
  const [selectedSession, setSelectedSession] =
    useState<StoredWorkoutSession<ExerciseAttemptBase> | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  // Accessible in-app confirmation modals (zero native window.confirm!)
  const [pendingLeaveTarget, setPendingLeaveTarget] = useState<OlirRoute | null>(null)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)

  const pendingVideoRef = useRef<File | null>(null)
  const preserveSpeechOnNavRef = useRef(false)
  const lastCalibPromptEpochRef = useRef(-1)
  useEffect(() => {
    pendingVideoRef.current = pendingVideoFile
  }, [pendingVideoFile])

  const shouldBlockLeave = useCallback(
    (current: OlirRoute, next: OlirRoute): boolean => {
      if (!isImmersiveRoute(current) || isImmersiveRoute(next)) return false
      const state = controller.getState()
      const hasLive = state.source !== null || pendingVideoRef.current !== null
      return hasLive
    },
    [controller],
  )

  const { route, navigate } = useHashRouter({
    shouldBlockLeave,
    onBlockedLeave: (next) => {
      setPendingLeaveTarget(next)
    },
  })

  const prevRouteNameRef = useRef<OlirRoute['name']>(route.name)
  useEffect(() => {
    const prev = prevRouteNameRef.current
    prevRouteNameRef.current = route.name
    if (prev === route.name) return
    if (preserveSpeechOnNavRef.current) {
      preserveSpeechOnNavRef.current = false
      return
    }
    audioEngine.stopSpeech()
  }, [route.name, audioEngine])

  const dict = lang === 'ta' ? ta : en

  // Subscribe UI cleanly to the authoritative WorkoutSessionController state.
  useEffect(() => {
    return controller.subscribe(setViewState)
  }, [controller])

  // Sync <html lang="..."> so Anek Tamil / Anek Latin apply automatically.
  useEffect(() => {
    document.documentElement.lang = lang
    document.title = `${dict.brandName} — ${dict.brandSubtitle}`
  }, [lang, dict.brandName, dict.brandSubtitle])

  // Sync dual theme token attribute, localStorage & dynamic theme-color meta.
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      window.localStorage.setItem('olir-theme', theme)
    } catch {
      // Ignore restricted browsing storage errors.
    }
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) {
      meta.setAttribute('content', theme === 'light' ? '#f4f6f0' : '#000000')
    }
  }, [theme])

  // Sync accessibility prefs cleanly onto <html> data attributes & localStorage.
  useEffect(() => {
    const ds = document.documentElement.dataset
    ds.largeText = a11y.largeText ? '1' : '0'
    ds.reducedMotion = a11y.reducedMotion ? '1' : '0'
    ds.highContrast = a11y.highContrast ? '1' : '0'
    try {
      window.localStorage.setItem('olir-a11y-text', a11y.largeText ? '1' : '0')
      window.localStorage.setItem('olir-a11y-motion', a11y.reducedMotion ? '1' : '0')
      window.localStorage.setItem('olir-a11y-contrast', a11y.highContrast ? '1' : '0')
    } catch {
      // Ignore restricted storage errors.
    }
  }, [a11y])

  useEffect(() => {
    audioEngine.setMuted(muted)
  }, [audioEngine, muted])

  // Probe whether spoken voice (pre-generated MP3 or matching OS TTS voice) is available.
  useEffect(() => {
    let active = true
    const runProbe = async () => {
      const status = await audioEngine.probeVoiceAvailability(lang)
      if (active) setVoiceAvailability(status)
    }
    void runProbe()
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const handleVoices = () => void runProbe()
      window.speechSynthesis.addEventListener?.('voiceschanged', handleVoices)
      return () => {
        active = false
        window.speechSynthesis.removeEventListener?.('voiceschanged', handleVoices)
      }
    }
    return () => {
      active = false
    }
  }, [audioEngine, lang, muted])

  // Register production-only PWA service worker (no-op in dev mode).
  useEffect(() => {
    const pwaCtrl = initPwaServiceWorker({
      isProd: import.meta.env.PROD,
      onUpdateReady: () => {
        setPwaUpdateReady(true)
      },
    })
    pwaCtrlRef.current = pwaCtrl
    return () => {
      pwaCtrl.dispose()
      pwaCtrlRef.current = null
    }
  }, [])

  // Bind Screen Wake Lock page-hide/visibility release and dispose on unmount.
  useEffect(() => {
    const unbind = wakeLock.bindVisibilityListeners()
    return () => {
      unbind()
      void wakeLock.dispose()
    }
  }, [wakeLock])

  // Load persisted settings, athlete profile, session history, and any interrupted draft (idempotent).
  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const [settings, savedSessions, loadedProfile] = await Promise.all([
          loadSettings(),
          listSessions(),
          loadProfile(),
        ])
        if (!active) return
        setLang(settings.language)
        setMuted(settings.muted)
        if (settings.theme === 'light' || settings.theme === 'dark') {
          setTheme(settings.theme)
        }
        setProfile(loadedProfile)
        setAthleteName(loadedProfile?.displayName ?? settings.athleteName)
        setSessions(savedSessions)
        if (savedSessions.length > 0) setSelectedSession(savedSessions[0])
        setProfileLoading(false)

        const recovered = await recoverDraftToSession({
          athleteName: loadedProfile?.displayName ?? settings.athleteName,
          language: settings.language,
          exerciseId: squatExerciseModule.id,
          protocolVersion: squatExerciseModule.protocolVersion,
          fallbackTelemetry: EMPTY_TELEMETRY,
        })
        if (!active || !recovered) return
        const refreshed = await listSessions()
        if (!active) return
        setSessions(refreshed)
        setSelectedSession(recovered)
        setToast(settings.language === 'ta' ? ta.draftRecoveredNotice : en.draftRecoveredNotice)
      } finally {
        if (active) setProfileLoading(false)
      }
    })()

    return () => {
      active = false
    }
  }, [])

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev))
    }, 4000)
  }, [])

  const persistSettings = useCallback(
    (nextLang: Language, nextMuted: boolean, nextName: string, nextTheme: ThemeMode = theme) => {
      void saveSettings({
        language: nextLang,
        muted: nextMuted,
        athleteName: nextName,
        theme: nextTheme,
      })
    },
    [theme],
  )

  const handleToggleLang = () => {
    audioEngine.stopSpeech()
    const next: Language = lang === 'en' ? 'ta' : 'en'
    setLang(next)
    persistSettings(next, muted, athleteName, theme)
  }

  const handleToggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    persistSettings(lang, muted, athleteName, next)
  }

  const handleToggleMute = () => {
    const next = !muted
    setMuted(next)
    persistSettings(lang, next, athleteName, theme)
  }

  const handleChangeAthleteName = (name: string) => {
    setAthleteName(name)
    persistSettings(lang, muted, name)
    const trimmed = name.trim()
    if (profile !== null && trimmed.length > 0) {
      const nextProfile: AthleteProfile = {
        ...profile,
        displayName: trimmed,
        updatedAtIso: new Date().toISOString(),
      }
      setProfile(nextProfile)
      void saveProfile(nextProfile)
    }
  }

  const handleSaveProfile = useCallback(
    async (input: AthleteProfileDraftInput): Promise<boolean> => {
      const sanitized = sanitizeAthleteProfileInput(input, profile)
      if (!sanitized.ok) {
        setProfileSaveError(dict.profile.nameRequiredError)
        return false
      }
      try {
        await saveProfile(sanitized.profile)
        setProfile(sanitized.profile)
        setAthleteName(sanitized.profile.displayName)
        setProfileSaveError(null)
        showToast(dict.profile.savedToast)
        return true
      } catch {
        setProfileSaveError(dict.profile.saveFailedError)
        return false
      }
    },
    [
      dict.profile.nameRequiredError,
      dict.profile.saveFailedError,
      dict.profile.savedToast,
      profile,
      showToast,
    ],
  )

  const handleSelectExercise = useCallback(
    async (targetId: ExerciseId) => {
      const state = controller.getState()
      if (state.source !== null || pendingVideoRef.current !== null || state.exerciseId === targetId) {
        return
      }
      if (targetId === 'squat') {
        controller.setExerciseModule(squatExerciseModule)
        setActiveCue({
          primaryText: dict.cues.waiting_camera,
          secondaryReason: null,
          tone: 'default',
        })
        return
      }
      if (!defaultExerciseRegistry.isAvailable(targetId)) return
      setLoadingExercise(true)
      setLoadingTargetId(targetId)
      try {
        const mod = await defaultExerciseRegistry.load(targetId)
        controller.setExerciseModule(mod)
        if (!mod.supportedModes.includes(controller.getState().mode)) {
          controller.setMode(mod.supportedModes[0] ?? WorkoutMode.UNLIMITED)
        }
        setActiveCue({
          primaryText: targetId === 'situp' ? dict.cues.situp_calib_ready : dict.cues.setup_ready,
          secondaryReason: null,
          tone: 'default',
        })
      } catch {
        showToast(dict.cameraErrors.UNKNOWN)
      } finally {
        setLoadingExercise(false)
        setLoadingTargetId(null)
      }
    },
    [
      controller,
      dict.cameraErrors.UNKNOWN,
      dict.cues.setup_ready,
      dict.cues.situp_calib_ready,
      dict.cues.waiting_camera,
      showToast,
    ],
  )

  // Keep controller exercise module aligned when navigating directly to #/setup/situp or #/setup/squat.
  useEffect(() => {
    if (route.name !== 'setup' || viewState.source !== null || pendingVideoFile !== null) return
    if (viewState.exerciseId === route.exerciseId) return
    const targetId = route.exerciseId
    if (targetId === 'squat') {
      controller.setExerciseModule(squatExerciseModule)
      return
    }
    if (!defaultExerciseRegistry.isAvailable(targetId)) return
    let active = true
    void defaultExerciseRegistry
      .load(targetId)
      .then((mod) => {
        if (!active) return
        const st = controller.getState()
        if (st.source !== null || pendingVideoRef.current !== null) return
        controller.setExerciseModule(mod)
        if (!mod.supportedModes.includes(st.mode)) {
          controller.setMode(mod.supportedModes[0] ?? WorkoutMode.UNLIMITED)
        }
      })
      .catch(() => {
        if (active) showToast(dict.cameraErrors.UNKNOWN)
      })
    return () => {
      active = false
    }
  }, [
    route,
    viewState.source,
    viewState.exerciseId,
    pendingVideoFile,
    controller,
    dict.cameraErrors.UNKNOWN,
    showToast,
  ])

  // If user directly loads #/live/:id or #/upload/:id with no active stream, return cleanly to #/setup/:id.
  useEffect(() => {
    if (
      (route.name === 'live' && viewState.source === null) ||
      (route.name === 'upload' && pendingVideoFile === null)
    ) {
      navigate({ name: 'setup', exerciseId: route.exerciseId }, { replace: true, bypassGuard: true })
    }
  }, [route, viewState.source, pendingVideoFile, navigate])

  const finishAndSave = useCallback(async () => {
    void wakeLock.release()
    const saved = await controller.finishSession({
      athleteName,
      language: lang,
      nowWallMs: Date.now(),
      nowPerfMs: performance.now(),
    })
    if (!saved) return

    const updated = await listSessions()
    setSessions(updated)
    setSelectedSession(saved)

    audioEngine.playEarcon(EarconKind.SESSION_DONE)
    audioEngine.speakCue('session_complete', dict.cues.session_complete, lang, {
      priority: CuePriority.COMPLETION,
    })
    const reviewCue = pickResultsReviewCue(saved)
    audioEngine.speakCue(reviewCue, dict.cues[reviewCue], lang, {
      priority: CuePriority.IDLE,
      enqueue: true,
    })

    setPendingVideoFile(null)
    setCameraReacquiring(false)
    setActiveCue(null)
    setPendingLeaveTarget(null)
    preserveSpeechOnNavRef.current = true
    navigate({ name: 'results', sessionId: saved.sessionId }, { bypassGuard: true })
  }, [athleteName, audioEngine, controller, dict.cues, lang, navigate, wakeLock])

  // Hold Screen Wake Lock only while an active visible webcam workout is running.
  const wakeLockWanted =
    viewState.source === 'webcam' &&
    !viewState.manualPaused &&
    !viewState.visibilityPaused &&
    !viewState.cameraStreamReleased &&
    viewState.cameraError === null

  useEffect(() => {
    if (wakeLockWanted) {
      void wakeLock.acquire()
    } else {
      void wakeLock.release()
    }
  }, [wakeLockWanted, wakeLock])

  // Release camera tracks & wake lock on background/pagehide cleanly (REQ-040).
  useEffect(() => {
    const suspendCameraForBackground = () => {
      const state = controller.getState()
      if (state.source !== 'webcam') return
      void wakeLock.release()
      if (state.cameraStreamReleased) return
      controller.suspendForBackground(Date.now(), performance.now())
      setCameraReacquiring(false)
      setBackgroundReleaseToken((prev) => prev + 1)
    }
    const onVisibility = () => {
      if (document.hidden) suspendCameraForBackground()
    }
    const onPageHide = () => {
      suspendCameraForBackground()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [controller, wakeLock])

  // Protect active workout against accidental refresh/close (REQ-021).
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const state = controller.getState()
      if (state.source && (state.attempts.length > 0 || state.elapsedActiveMs >= 1000)) {
        e.preventDefault()
        e.returnValue = dict.confirmLeaveWorkout
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [controller, dict.confirmLeaveWorkout])

  useEffect(() => {
    return () => {
      audioEngine.dispose()
    }
  }, [audioEngine])

  // Authoritative active timer interval scoped strictly to attemptGeneration.
  const activeAttemptGen = viewState.attemptGeneration
  const timerRunning =
    viewState.source !== null &&
    !viewState.manualPaused &&
    viewState.cameraError === null &&
    viewState.isCalibrated

  useEffect(() => {
    if (!timerRunning) return
    const id = window.setInterval(() => {
      const res = controller.tickTimer(Date.now(), performance.now(), activeAttemptGen)
      if (res.countdownSec !== null) {
        const cueKey = `countdown_${res.countdownSec}` as CoachingCueId
        audioEngine.playEarcon(EarconKind.COUNTDOWN_TICK)
        audioEngine.speakCue(cueKey, dict.cues[cueKey], lang, {
          priority: CuePriority.COUNTDOWN,
        })
        setActiveCue({
          primaryText: dict.cues[cueKey],
          secondaryReason: null,
          tone: 'caution',
        })
      }
      if (res.shouldAutoFinish) {
        window.clearInterval(id)
        void finishAndSave()
      }
    }, 200)
    return () => window.clearInterval(id)
  }, [timerRunning, activeAttemptGen, audioEngine, controller, dict.cues, lang, finishAndSave])

  const handleModelStatus = useCallback((loading: boolean, activeDel: 'GPU' | 'CPU' | 'NONE') => {
    setModelLoading(loading)
    setDelegate(activeDel)
  }, [])

  const handleCameraError = useCallback(
    (code: CameraErrorCode | null) => {
      if (code !== null) void wakeLock.release()
      controller.handleCameraError(code, Date.now(), performance.now())
    },
    [controller, wakeLock],
  )

  const handleCameraStreamReady = useCallback(() => {
    setCameraReacquiring(false)
    controller.notifyCameraReacquiredAndResume(performance.now())
  }, [controller])

  const handleVideoAspectChange = useCallback((aspect: 'portrait' | 'landscape') => {
    setVideoAspect(aspect)
  }, [])

  const handleCameraReacquiringChange = useCallback((reacquiring: boolean) => {
    setCameraReacquiring(reacquiring)
  }, [])

  const handlePoseFrame = useCallback(
    (
      frame: PoseFrameInput,
      frameEpoch: number,
      telemetry: RuntimeTelemetry,
    ): StageOverlayStep | null => {
      const nowWall = Date.now()
      const nowPerf = performance.now()
      const res = controller.processPoseFrame(frame, frameEpoch, nowWall, nowPerf, telemetry)
      if (!res.accepted || !res.step) return null

      const arbiter = controller.getArbiter()
      const activeExercise = res.step.exerciseId

      if (activeExercise === 'situp') {
        const situpMeas = isSitupMeasurements(res.step.measurements)
          ? res.step.measurements
          : null
        const overlayStep: StageOverlayStep = {
          phase: res.step.phase,
          romProgress: res.step.cycleProgress,
          activeLeg: situpMeas?.activeLeg ?? 'NONE',
          readiness: { primaryPoseIndex: res.step.readiness.primaryPoseIndex },
        }

        if (res.newlyCalibrated) {
          audioEngine.playEarcon(EarconKind.CALIBRATED)
          audioEngine.speakCue('situp_calib_done', dict.cues.situp_calib_done, lang, {
            priority: CuePriority.CALIBRATION,
          })
          setActiveCue({
            primaryText: dict.cues.situp_calib_done,
            secondaryReason: null,
            tone: 'valid',
          })
          return overlayStep
        }

        if (res.repEvent && isSitupAttemptRecord(res.repEvent)) {
          const ev = res.repEvent
          if (ev.outcome === RepOutcome.ACCEPTED_REP) {
            audioEngine.playEarcon(
              ev.reasonCode === SitupReasonCode.VALID_FULL_SITUP
                ? EarconKind.BELOW_PARALLEL
                : EarconKind.VALID_REP,
            )
            if (ev.tempoNote === 'FAST_TEMPO') {
              const arb = arbiter.evaluate(
                {
                  cueId: 'cue_situp_control_momentum',
                  priority: CuePriority.FORM_CORRECTION,
                  timestampMs: nowPerf,
                  isFormCorrection: true,
                },
                { trackingConfident: res.step.confidence >= 0.5 },
              )
              setActiveCue({
                primaryText: dict.repFastTempoNote,
                secondaryReason: dict.situpReasons[ev.reasonCode],
                tone: 'info',
              })
              if (arb) {
                audioEngine.speakCue(
                  'cue_situp_control_momentum',
                  dict.cues.cue_situp_control_momentum,
                  lang,
                  { priority: CuePriority.FORM_CORRECTION, cooldownMs: 3500 },
                )
              }
            } else {
              const validCountNow = controller.getState().validReps
              const positiveCue: CoachingCueId =
                validCountNow > 0 && validCountNow % 3 === 0
                  ? 'situp_encourage_steady'
                  : 'situp_valid_rep'
              audioEngine.speakCue(positiveCue, dict.cues[positiveCue], lang, {
                priority: CuePriority.POSITIVE,
                cooldownMs: 1200,
              })
              setActiveCue({
                primaryText: dict.situpReasons[ev.reasonCode],
                secondaryReason: null,
                tone: 'valid',
              })
            }
          } else if (ev.outcome === RepOutcome.REJECTED_REP) {
            audioEngine.playEarcon(EarconKind.REJECTED_REP)
            const cueId = cueForSitupRejection(ev.reasonCode)
            const arb = arbiter.evaluate(
              {
                cueId,
                priority: CuePriority.FORM_CORRECTION,
                timestampMs: nowPerf,
                isFormCorrection: true,
                forceSpeak: true,
              },
              { trackingConfident: res.step.confidence >= 0.5 },
            )
            setActiveCue({
              primaryText: dict.cues[cueId],
              secondaryReason: `${dict.cueRejectedPrefix}: ${dict.situpReasons[ev.reasonCode]}`,
              tone: 'rejected',
            })
            if (arb) {
              audioEngine.speakCue(cueId, dict.cues[cueId], lang, {
                priority: CuePriority.FORM_CORRECTION,
                cooldownMs: 2500,
              })
            }
          } else {
            audioEngine.playEarcon(EarconKind.TRACKING_PAUSE)
            setActiveCue({
              primaryText: dict.situpReasons.TRACKING_LOSS_ABORT,
              secondaryReason: null,
              tone: 'info',
            })
          }
          return overlayStep
        }

        if (res.step.phase === SitupPhase.WAITING_READINESS) {
          const cueId = cueForBlockingGate('situp', res.step.readiness)
          if (cueId) {
            const arb = arbiter.evaluate(
              { cueId, priority: CuePriority.SAFETY_FRAME, timestampMs: nowPerf },
              { trackingConfident: true },
            )
            setActiveCue({
              primaryText: dict.cues[cueId],
              secondaryReason: null,
              tone: 'caution',
            })
            if (arb) {
              audioEngine.speakCue(cueId, dict.cues[cueId], lang, {
                priority: CuePriority.SAFETY_FRAME,
                cooldownMs: 4500,
              })
            }
          }
        } else if (res.step.phase === SitupPhase.SUPINE_CALIBRATING) {
          const reason = situpMeas?.calibrationBlockReason ?? null
          if (reason === 'KNEES_NOT_BENT' || reason === 'FEET_NOT_GROUNDED') {
            const arb = arbiter.evaluate(
              { cueId: 'situp_calib_knees', priority: CuePriority.CALIBRATION, timestampMs: nowPerf },
              { trackingConfident: true },
            )
            if (arb) {
              audioEngine.speakCue('situp_calib_knees', dict.cues.situp_calib_knees, lang, {
                priority: CuePriority.CALIBRATION,
                cooldownMs: 5000,
                fallbackEarcon: EarconKind.TRACKING_PAUSE,
              })
            }
          } else if (!reason && lastCalibPromptEpochRef.current !== frameEpoch) {
            lastCalibPromptEpochRef.current = frameEpoch
            audioEngine.speakCue('setup_all_gates_ready', dict.cues.setup_all_gates_ready, lang, {
              priority: CuePriority.CALIBRATION,
              cooldownMs: 4000,
            })
            audioEngine.speakCue('situp_calib_ready', dict.cues.situp_calib_ready, lang, {
              priority: CuePriority.IDLE,
              enqueue: true,
            })
          }
          setActiveCue({
            primaryText: reason
              ? dict.situpCalibrationBlockReasons[reason]
              : dict.cues.situp_calib_ready,
            secondaryReason: null,
            tone: reason ? 'caution' : 'info',
          })
        } else if (res.step.phase === SitupPhase.PAUSED_UNCERTAIN) {
          const cueId: CoachingCueId =
            res.step.trackingPausedReason === 'SECOND_PERSON'
              ? 'cue_second_person'
              : res.step.trackingPausedReason === 'LOW_LIGHT'
                ? 'setup_lighting'
                : 'cue_tracking_paused'
          const arb = arbiter.evaluate(
            { cueId, priority: CuePriority.TRACKING, timestampMs: nowPerf },
            { trackingConfident: false },
          )
          setActiveCue({
            primaryText: dict.cues[cueId],
            secondaryReason: null,
            tone: 'info',
          })
          if (arb) {
            audioEngine.speakCue(cueId, dict.cues[cueId], lang, {
              priority: CuePriority.TRACKING,
              cooldownMs: 4500,
            })
          }
        }

        return overlayStep
      }

      const step = toSquatStepResult(res.step as Parameters<typeof toSquatStepResult>[0])

      if (res.newlyCalibrated) {
        audioEngine.playEarcon(EarconKind.CALIBRATED)
        audioEngine.speakCue('calib_done', dict.cues.calib_done, lang, {
          priority: CuePriority.CALIBRATION,
        })
        setActiveCue({
          primaryText: dict.cues.calib_done,
          secondaryReason: null,
          tone: 'valid',
        })
        return step
      }

      if (res.repEvent) {
        const ev = res.repEvent as RepAttemptRecord
        if (ev.outcome === RepOutcome.ACCEPTED_REP) {
          audioEngine.playEarcon(
            ev.reasonCode === RepReasonCode.VALID_BELOW_PARALLEL
              ? EarconKind.BELOW_PARALLEL
              : EarconKind.VALID_REP,
          )
          if (ev.tempoNote === 'FAST_TEMPO') {
            const arb = arbiter.evaluate(
              {
                cueId: 'cue_slow_down',
                priority: CuePriority.FORM_CORRECTION,
                timestampMs: nowPerf,
                isFormCorrection: true,
              },
              { trackingConfident: step.confidence >= 0.5 },
            )
            setActiveCue({
              primaryText: dict.cues.cue_slow_down,
              secondaryReason: dict.repFastTempoNote,
              tone: 'info',
            })
            if (arb) {
              audioEngine.speakCue('cue_slow_down', dict.cues.cue_slow_down, lang, {
                priority: CuePriority.FORM_CORRECTION,
                cooldownMs: 3500,
              })
            }
          } else {
            const validCountNow = controller.getState().validReps
            const positiveCue: CoachingCueId =
              validCountNow > 0 && validCountNow % 3 === 0
                ? 'squat_encourage_steady'
                : ev.reasonCode === RepReasonCode.VALID_BELOW_PARALLEL
                  ? 'valid_below_parallel'
                  : 'valid_parallel'
            audioEngine.speakCue(positiveCue, dict.cues[positiveCue], lang, {
              priority: CuePriority.POSITIVE,
              cooldownMs: 1200,
            })
            setActiveCue({
              primaryText: dict.reasons[ev.reasonCode],
              secondaryReason: null,
              tone: 'valid',
            })
          }
        } else if (ev.outcome === RepOutcome.REJECTED_REP) {
          audioEngine.playEarcon(EarconKind.REJECTED_REP)
          const cueId = cueForRejection(ev.reasonCode)
          const arb = arbiter.evaluate(
            {
              cueId,
              priority: CuePriority.FORM_CORRECTION,
              timestampMs: nowPerf,
              isFormCorrection: true,
              forceSpeak: true,
            },
            { trackingConfident: step.confidence >= 0.5 },
          )
          setActiveCue({
            primaryText: dict.cues[cueId],
            secondaryReason: `${dict.cueRejectedPrefix}: ${dict.reasons[ev.reasonCode]}`,
            tone: 'rejected',
          })
          if (arb) {
            audioEngine.speakCue(cueId, dict.cues[cueId], lang, {
              priority: CuePriority.FORM_CORRECTION,
              cooldownMs: 2500,
            })
          }
        } else {
          audioEngine.playEarcon(EarconKind.TRACKING_PAUSE)
          setActiveCue({
            primaryText: dict.reasons.TRACKING_LOSS_ABORT,
            secondaryReason: null,
            tone: 'info',
          })
        }
        return step
      }

      if (step.phase === SquatPhase.UNREADY) {
        const cueId = cueForBlockingGate('squat', step.readiness)
        if (cueId) {
          const arb = arbiter.evaluate(
            { cueId, priority: CuePriority.SAFETY_FRAME, timestampMs: nowPerf },
            { trackingConfident: true },
          )
          setActiveCue({
            primaryText: dict.cues[cueId],
            secondaryReason: null,
            tone: 'caution',
          })
          if (arb) {
            audioEngine.speakCue(cueId, dict.cues[cueId], lang, {
              priority: CuePriority.SAFETY_FRAME,
              cooldownMs: 4500,
            })
          }
        }
      } else if (step.phase === SquatPhase.CALIBRATING) {
        if (lastCalibPromptEpochRef.current !== frameEpoch) {
          lastCalibPromptEpochRef.current = frameEpoch
          audioEngine.speakCue('setup_all_gates_ready', dict.cues.setup_all_gates_ready, lang, {
            priority: CuePriority.CALIBRATION,
            cooldownMs: 4000,
          })
          audioEngine.speakCue('setup_ready', dict.cues.setup_ready, lang, {
            priority: CuePriority.IDLE,
            enqueue: true,
          })
        }
        setActiveCue({
          primaryText: dict.cues.setup_ready,
          secondaryReason: null,
          tone: 'info',
        })
      } else if (step.phase === SquatPhase.PAUSED_UNCERTAIN) {
        const cueId: CoachingCueId =
          step.trackingPausedReason === 'SECOND_PERSON'
            ? 'cue_second_person'
            : step.trackingPausedReason === 'LOW_LIGHT'
              ? 'setup_lighting'
              : 'cue_tracking_paused'
        const arb = arbiter.evaluate(
          { cueId, priority: CuePriority.TRACKING, timestampMs: nowPerf },
          { trackingConfident: false },
        )
        setActiveCue({
          primaryText: dict.cues[cueId],
          secondaryReason: null,
          tone: 'info',
        })
        if (arb) {
          audioEngine.speakCue(cueId, dict.cues[cueId], lang, {
            priority: CuePriority.TRACKING,
            cooldownMs: 4500,
          })
        }
      }

      return step
    },
    [
      audioEngine,
      controller,
      dict.cueRejectedPrefix,
      dict.cues,
      dict.reasons,
      dict.repFastTempoNote,
      dict.situpCalibrationBlockReasons,
      dict.situpReasons,
      lang,
    ],
  )

  const handleStartWebcam = () => {
    lastCalibPromptEpochRef.current = -1
    setPendingVideoFile(null)
    setEphemeralVideo(null)
    setCameraReacquiring(false)
    setVideoAspect('landscape')
    const exId = controller.getExerciseId()
    controller.startSession('webcam', viewState.mode, Date.now(), performance.now())
    setActiveCue({
      primaryText: exId === 'situp' ? dict.cues.situp_calib_ready : dict.cues.setup_ready,
      secondaryReason: null,
      tone: 'default',
    })
    navigate({ name: 'live', exerciseId: exId }, { bypassGuard: true })
  }

  const handleRetryCamera = () => {
    const state = controller.getState()
    if (state.source === 'webcam' && delegate !== 'NONE') {
      setCameraReacquiring(true)
      setReacquireToken((prev) => prev + 1)
      return
    }
    if (state.source === 'webcam') {
      setStageBootKey((prev) => prev + 1)
      return
    }
    handleStartWebcam()
  }

  const handleSwitchCameraFacing = () => {
    setCameraFacing((prev) => (prev === 'user' ? 'environment' : 'user'))
  }

  const handleSelectLocalVideo = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    controller.stopWithoutSave(performance.now())
    const validation = validateUploadedVideoFile(file)
    if (!validation.ok && validation.status && validation.reason) {
      const report = buildFailureReport({
        fileName: file.name,
        status: validation.status,
        reason: validation.reason,
        videoDurationMs: 0,
      })
      const activeModule = controller.getExerciseModule()
      const failedSession = buildUploadedVideoSession({
        sessionId: crypto.randomUUID(),
        athleteName,
        language: lang,
        mode: viewState.mode,
        exerciseId: activeModule.id,
        protocolVersion: activeModule.protocolVersion,
        analysis: { report, attempts: [], baseline: null },
        telemetry: createEmptyTelemetry(),
      })
      setPendingVideoFile(null)
      setEphemeralVideo(null)
      setSelectedSession(failedSession)
      setActiveCue(null)
      navigate({ name: 'results', sessionId: failedSession.sessionId }, { bypassGuard: true })
      return
    }

    const exId = controller.getExerciseId()
    setEphemeralVideo(null)
    setPendingVideoFile(file)
    setActiveCue({
      primaryText: dict.uploadAnalyzingTitle,
      secondaryReason: null,
      tone: 'info',
    })
    navigate({ name: 'upload', exerciseId: exId }, { bypassGuard: true })
  }

  const handleUploadedVideoComplete = useCallback(
    async (session: StoredWorkoutSession<ExerciseAttemptBase>, sourceFile: File) => {
      setPendingVideoFile(null)
      setSelectedSession(session)
      setEphemeralVideo(
        session.videoAnalysis?.analysisStatus === 'COMPLETED'
          ? { sessionId: session.sessionId, file: sourceFile }
          : null,
      )
      setActiveCue(null)
      setPendingLeaveTarget(null)

      if (session.videoAnalysis?.analysisStatus === 'COMPLETED') {
        await defaultSessionStore.saveSession(session)
        const updated = await listSessions()
        setSessions(updated)
      }
      navigate({ name: 'results', sessionId: session.sessionId }, { bypassGuard: true })
    },
    [navigate],
  )

  const handleUploadedVideoCancel = useCallback(() => {
    audioEngine.stopSpeech()
    const exId = controller.getExerciseId()
    setPendingVideoFile(null)
    setActiveCue(null)
    setPendingLeaveTarget(null)
    showToast(dict.uploadCancelledToast)
    navigate({ name: 'setup', exerciseId: exId }, { bypassGuard: true })
  }, [audioEngine, controller, dict.uploadCancelledToast, navigate, showToast])

  const performDiscardAndNavigate = (target: OlirRoute) => {
    audioEngine.stopSpeech()
    void wakeLock.release()
    controller.stopWithoutSave(performance.now())
    setPendingVideoFile(null)
    setCameraReacquiring(false)
    setActiveCue(null)
    setPendingLeaveTarget(null)
    navigate(target, { bypassGuard: true })
  }

  const handleTogglePause = () => {
    if (viewState.manualPaused) {
      if (viewState.cameraStreamReleased && viewState.source === 'webcam') {
        setCameraReacquiring(true)
        setReacquireToken((prev) => prev + 1)
      } else {
        controller.resumeSession(performance.now())
      }
    } else {
      void wakeLock.release()
      controller.pauseSession('manual', Date.now(), performance.now())
    }
  }

  const handleRecalibrate = () => {
    lastCalibPromptEpochRef.current = -1
    controller.recalibrate(performance.now())
    const exId = controller.getExerciseId()
    setActiveCue({
      primaryText: exId === 'situp' ? dict.cues.situp_calib_ready : dict.cues.setup_ready,
      secondaryReason: null,
      tone: 'info',
    })
  }

  const handleRestartCount = () => {
    lastCalibPromptEpochRef.current = -1
    audioEngine.stopSpeech()
    void wakeLock.release()
    controller.restartCount(Date.now(), performance.now())
    if (viewState.source === 'webcam' && viewState.cameraStreamReleased) {
      setCameraReacquiring(true)
      setReacquireToken((prev) => prev + 1)
    }
    const exId = controller.getExerciseId()
    setActiveCue({
      primaryText: exId === 'situp' ? dict.cues.situp_calib_ready : dict.cues.setup_ready,
      secondaryReason: null,
      tone: 'default',
    })
  }

  const handleExportJson = (session: StoredWorkoutSession<ExerciseAttemptBase>) => {
    const blob = new Blob([JSON.stringify(session, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `olir-${session.exerciseId}-${session.sessionId.slice(0, 8)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleExportLocalBackup = () => {
    const payload = {
      format: 'olir-local-backup',
      version: 1,
      exportedAtIso: new Date().toISOString(),
      note: 'Device-local backup only (no raw video files).',
      profile,
      sessions,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `olir-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    showToast(dict.settingsPage.backupExportedToast)
  }

  const handleApplyPwaUpdate = useCallback(() => {
    const st = controller.getState()
    if (st.source !== null || pendingVideoRef.current !== null || pwaUpdating) return
    setPwaUpdating(true)
    audioEngine.stopSpeech()
    void pwaCtrlRef.current?.applyUpdate()
  }, [audioEngine, controller, pwaUpdating])

  const handleConfirmDeleteAll = async () => {
    audioEngine.stopSpeech()
    setDeleteDialogOpen(false)
    const nextGen = controller.getState().attemptGeneration + 1
    await clearAllLocalData(nextGen)
    setSessions([])
    setSelectedSession(null)
    setEphemeralVideo(null)
    setAthleteName('')
    setProfile(null)
    setProfileSaveError(null)
    showToast(dict.deletedToast)
  }

  const handleOpenSetupWithVoice = (exId: ExerciseId) => {
    const prepCue: CoachingCueId = exId === 'situp' ? 'prep_situp_intro' : 'prep_squat_intro'
    preserveSpeechOnNavRef.current = true
    navigate({ name: 'setup', exerciseId: exId })
    audioEngine.speakCue(prepCue, dict.cues[prepCue], lang, {
      priority: CuePriority.IDLE,
      cooldownMs: 6000,
    })
  }

  const handlePlayHomeVoiceGuide = () => {
    if (muted) return
    audioEngine.speakCue('onboard_welcome', dict.cues.onboard_welcome, lang, {
      priority: CuePriority.IDLE,
      cooldownMs: 1000,
    })
    audioEngine.speakCue('onboard_camera_guide', dict.cues.onboard_camera_guide, lang, {
      priority: CuePriority.IDLE,
      enqueue: true,
    })
  }

  const handlePlaySetupVoiceGuide = () => {
    if (muted) return
    const prepCue: CoachingCueId =
      controller.getExerciseId() === 'situp' ? 'prep_situp_intro' : 'prep_squat_intro'
    audioEngine.speakCue('setup_permission_guide', dict.cues.setup_permission_guide, lang, {
      priority: CuePriority.IDLE,
      cooldownMs: 1000,
    })
    audioEngine.speakCue(prepCue, dict.cues[prepCue], lang, {
      priority: CuePriority.IDLE,
      enqueue: true,
    })
  }

  const handlePlayResultsSummary = (session: StoredWorkoutSession<ExerciseAttemptBase>) => {
    if (muted) return
    const reviewCue = pickResultsReviewCue(session)
    audioEngine.speakCue(reviewCue, dict.cues[reviewCue], lang, {
      priority: CuePriority.IDLE,
      cooldownMs: 1000,
    })
  }

  const {
    exerciseId,
    source,
    mode,
    manualPaused,
    visibilityPaused,
    cameraError,
    cameraStreamReleased,
    frameEpoch,
    phase,
    isCalibrated,
    calibrationProgress,
    readiness,
    validReps,
    invalidReps,
    unscoredCount,
    elapsedActiveMs,
    remainingMs,
    romProgress,
    kneeAngleDeg,
    descentRatio,
    activeLeg,
    viewpoint,
    measurements,
    telemetry,
    attempts,
  } = viewState

  const isSitup = exerciseId === 'situp'
  const availableExercises = defaultExerciseRegistry.listExercises().filter((entry) => entry.available)
  const supportedModes = controller.getExerciseModule().supportedModes
  const isWorkoutLive = source !== null || pendingVideoFile !== null
  const inImmersiveView = isImmersiveRoute(route) && isWorkoutLive
  const activeNav = getRouteNavDestination(route)

  const phaseLabel = manualPaused
    ? dict.sessionPausedBadge
    : isSitup
      ? (dict.situpPhases[phase as SitupPhase] ?? phase)
      : (dict.phases[phase as SquatPhase] ?? phase)

  const liveStatus = resolveLiveSessionStatus({
    cameraError,
    modelLoading,
    cameraReacquiring,
    cameraStreamReleased,
    manualPaused,
    visibilityPaused,
    isCalibrated,
    phase,
    phaseLabel,
    dict,
  })

  const effectiveCue: LiveCueViewState = activeCue ?? {
    primaryText: isSitup ? dict.cues.situp_calib_ready : dict.cues.waiting_camera,
    secondaryReason: null,
    tone: 'default',
  }

  const resolvedResultsSession =
    route.name === 'results' && route.sessionId
      ? (sessions.find((s) => s.sessionId === route.sessionId) ??
        (selectedSession?.sessionId === route.sessionId ? selectedSession : null))
      : selectedSession

  return (
    <div className={`app-shell ${inImmersiveView ? 'is-immersive' : ''}`}>
      {/* Global Desktop Header + Slim Mobile Topbar — COMPLETELY HIDDEN inside live/upload studio */}
      {!inImmersiveView && (
        <div className="topbar-wrap">
          <header className="topbar">
            <button
              type="button"
              className="brand-group brand-home-btn"
              onClick={() => navigate({ name: 'home' })}
              aria-label={dict.nav.home}
            >
              <BrandMarkSvg size={36} />
              <div className="brand-text">
                <span className="brand-title">{dict.brandName}</span>
                <span className="brand-sub">{dict.brandSubtitle}</span>
              </div>
            </button>

            <nav className="primary-nav" aria-label="Primary">
              <div className="tab-group" role="tablist">
                {NAV_DESTINATIONS.map((dest) => (
                  <button
                    key={dest}
                    type="button"
                    role="tab"
                    aria-selected={activeNav === dest}
                    className={`tab-btn ${activeNav === dest ? 'active' : ''}`}
                    onClick={() => navigate(routeForNav(dest))}
                  >
                    {dest === 'exercises' && isWorkoutLive && (
                      <span className="live-nav-dot" aria-hidden="true" />
                    )}
                    <span>{getNavLabel(dest, dict, false)}</span>
                  </button>
                ))}
              </div>
            </nav>

            <div className="topbar-actions">
              <button
                type="button"
                className="chip-btn topbar-shield-btn"
                onClick={() => navigate({ name: 'settings' })}
                title={dict.privacyBadge}
                aria-label={dict.home.viewPrivacyLink}
              >
                <IconShield size={14} />
                <span className="topbar-shield-text">{dict.home.localOnlyShort}</span>
              </button>
              <button
                type="button"
                className={`chip-btn audio-toggle-btn ${!muted ? 'active' : ''}`}
                onClick={handleToggleMute}
                aria-pressed={!muted}
                aria-label={muted ? dict.audioMuted : dict.audioOn}
              >
                {!muted && <span className="utility-dot" aria-hidden="true" />}
                {muted ? <IconVolumeOff size={15} /> : <IconVolume size={15} />}
                <span className="topbar-audio-label">
                  {muted
                    ? dict.audioMuted
                    : voiceAvailability === 'voice_ready'
                      ? dict.audioOn
                      : dict.audioTonesOnly}
                </span>
              </button>
              <button
                type="button"
                className="chip-btn topbar-theme-btn"
                onClick={handleToggleTheme}
                aria-label={
                  theme === 'dark' ? dict.themeSwitchToLightAria : dict.themeSwitchToDarkAria
                }
              >
                {theme === 'dark' ? <IconSun size={15} /> : <IconMoon size={15} />}
              </button>
              <button type="button" className="chip-btn lang-btn" onClick={handleToggleLang}>
                {dict.langSwitchLabel}
              </button>
            </div>
          </header>
        </div>
      )}

      {/* Non-immersive application routes */}
      {!inImmersiveView && (
        <main className="app-content">
          {pwaUpdateReady && !isWorkoutLive && (
            <div className="notice-banner pwa-update-banner" role="status" aria-live="polite">
              <span>{dict.pwaUpdateReady}</span>
              <button
                type="button"
                className="btn-primary pwa-update-btn"
                disabled={pwaUpdating}
                onClick={handleApplyPwaUpdate}
              >
                {dict.pwaUpdateBtn}
              </button>
            </div>
          )}
          {toast && (
            <div className="notice-banner" role="status">
              {toast}
            </div>
          )}

          {route.name === 'home' && (
            <HomeView
              profile={profile}
              sessions={sessions}
              isWorkoutLive={isWorkoutLive}
              muted={muted}
              lang={lang}
              dict={dict}
              onStartSetup={handleOpenSetupWithVoice}
              onOpenExercises={() => navigate({ name: 'exercises' })}
              onOpenResults={(s) => {
                setSelectedSession(s)
                navigate({ name: 'results', sessionId: s.sessionId })
              }}
              onOpenAnalytics={() => navigate({ name: 'progress', tab: 'analytics' })}
              onOpenSettings={() => navigate({ name: 'settings' })}
              onReturnToLive={() =>
                navigate({
                  name: pendingVideoFile ? 'upload' : 'live',
                  exerciseId,
                })
              }
              onPlayVoiceGuide={handlePlayHomeVoiceGuide}
            />
          )}

          {route.name === 'exercises' && (
            <ExerciseDiscoveryView
              dict={dict}
              onConfigureExercise={handleOpenSetupWithVoice}
            />
          )}

          {route.name === 'setup' && (
            <CameraSetupView
              exerciseId={exerciseId}
              availableExercises={availableExercises}
              supportedModes={supportedModes}
              mode={mode}
              cameraFacing={cameraFacing}
              loadingExercise={loadingExercise}
              loadingTargetId={loadingTargetId}
              muted={muted}
              voiceAvailability={voiceAvailability}
              dict={dict}
              onBack={() => navigate({ name: 'exercises' })}
              onSelectExercise={(exId) => {
                navigate({ name: 'setup', exerciseId: exId }, { replace: true })
                void handleSelectExercise(exId)
              }}
              onSelectMode={(nextMode) => controller.setMode(nextMode)}
              onSelectCameraFacing={setCameraFacing}
              onStartWebcam={handleStartWebcam}
              onSelectLocalVideo={handleSelectLocalVideo}
              onPlaySetupGuide={handlePlaySetupVoiceGuide}
            />
          )}

          {route.name === 'results' && (
            <SessionResultsView
              session={resolvedResultsSession}
              history={sessions}
              athleteName={athleteName}
              lang={lang}
              dict={dict}
              sourceVideoFile={
                resolvedResultsSession &&
                ephemeralVideo?.sessionId === resolvedResultsSession.sessionId
                  ? ephemeralVideo.file
                  : null
              }
              onChangeAthleteName={handleChangeAthleteName}
              onExportJson={handleExportJson}
              onNewWorkout={() => {
                setEphemeralVideo(null)
                navigate({
                  name: 'setup',
                  exerciseId: resolvedResultsSession?.exerciseId ?? exerciseId,
                })
              }}
              onOpenHistory={() => navigate({ name: 'progress', tab: 'history' })}
              onOpenAnalytics={() => navigate({ name: 'progress', tab: 'analytics' })}
              onNotify={showToast}
              muted={muted}
              onPlaySummary={handlePlayResultsSummary}
            />
          )}

          {route.name === 'progress' && (
            <ProgressView
              tab={route.tab}
              sessions={sessions}
              selectedSessionId={selectedSession?.sessionId ?? null}
              lang={lang}
              dict={dict}
              onChangeTab={(nextTab) => navigate({ name: 'progress', tab: nextTab })}
              onSelectSession={(nextSession) => {
                setSelectedSession(nextSession)
                setEphemeralVideo((prev) =>
                  prev && prev.sessionId === nextSession.sessionId ? prev : null,
                )
              }}
              onOpenScorecard={(nextSession) => {
                setSelectedSession(nextSession)
                setEphemeralVideo((prev) =>
                  prev && prev.sessionId === nextSession.sessionId ? prev : null,
                )
                navigate({ name: 'results', sessionId: nextSession.sessionId })
              }}
              onChooseExercise={() => navigate({ name: 'exercises' })}
            />
          )}

          {route.name === 'profile' && (
            <AthleteProfileView
              profile={profile}
              profileLoading={profileLoading}
              profileSaveError={profileSaveError}
              editing={route.editing}
              sessions={sessions}
              isWorkoutActive={isWorkoutLive}
              lang={lang}
              dict={dict}
              onSaveProfile={handleSaveProfile}
              onOpenEdit={() => navigate({ name: 'profile', editing: true })}
              onCancelEdit={() => navigate({ name: 'profile', editing: false })}
              onOpenSession={(nextSession) => {
                setSelectedSession(nextSession)
                setEphemeralVideo((prev) =>
                  prev && prev.sessionId === nextSession.sessionId ? prev : null,
                )
                navigate({ name: 'results', sessionId: nextSession.sessionId })
              }}
              onOpenAnalytics={() => navigate({ name: 'progress', tab: 'analytics' })}
              onOpenHistory={() => navigate({ name: 'progress', tab: 'history' })}
              onGoToWorkout={() =>
                navigate(
                  isWorkoutLive
                    ? { name: pendingVideoFile ? 'upload' : 'live', exerciseId }
                    : { name: 'exercises' },
                )
              }
            />
          )}

          {route.name === 'settings' && (
            <SettingsView
              lang={lang}
              theme={theme}
              muted={muted}
              voiceAvailability={voiceAvailability}
              a11y={a11y}
              sessionCount={sessions.length}
              pwaUpdateReady={pwaUpdateReady}
              pwaUpdating={isWorkoutLive || pwaUpdating}
              dict={dict}
              onToggleLang={handleToggleLang}
              onToggleTheme={handleToggleTheme}
              onToggleMute={handleToggleMute}
              onUpdateA11y={setA11y}
              onExportBackup={handleExportLocalBackup}
              onRequestDeleteAll={() => setDeleteDialogOpen(true)}
              onApplyPwaUpdate={handleApplyPwaUpdate}
            />
          )}
        </main>
      )}

      {/* Keep live assessment mounted continuously whenever a session or video analysis is active */}
      {isWorkoutLive && (
        <LiveAssessmentStudio
          visible={inImmersiveView}
          exerciseId={exerciseId}
          exerciseModule={controller.getExerciseModule()}
          source={source}
          mode={mode}
          pendingVideoFile={pendingVideoFile}
          stageBootKey={stageBootKey}
          manualPaused={manualPaused}
          visibilityPaused={visibilityPaused}
          cameraStreamReleased={cameraStreamReleased}
          cameraReacquiring={cameraReacquiring}
          cameraError={cameraError}
          cameraFacing={cameraFacing}
          videoAspect={videoAspect}
          frameEpoch={frameEpoch}
          backgroundReleaseToken={backgroundReleaseToken}
          reacquireToken={reacquireToken}
          modelLoading={modelLoading}
          isCalibrated={isCalibrated}
          calibrationProgress={calibrationProgress}
          readiness={readiness}
          validReps={validReps}
          invalidReps={invalidReps}
          unscoredCount={unscoredCount}
          elapsedActiveMs={elapsedActiveMs}
          remainingMs={remainingMs}
          romProgress={romProgress}
          kneeAngleDeg={kneeAngleDeg}
          descentRatio={descentRatio}
          activeLeg={activeLeg}
          viewpoint={viewpoint}
          measurements={measurements}
          telemetry={telemetry}
          attemptsCount={attempts.length}
          showLivePip={showLivePip}
          muted={muted}
          athleteName={athleteName}
          lang={lang}
          dict={dict}
          liveStatus={liveStatus}
          effectiveCue={effectiveCue}
          onRequestExit={() => setPendingLeaveTarget({ name: 'setup', exerciseId })}
          onRequestDiscard={() => setPendingLeaveTarget({ name: 'setup', exerciseId })}
          onTogglePip={() => setShowLivePip((prev) => !prev)}
          onToggleMute={handleToggleMute}
          onSwitchCameraFacing={handleSwitchCameraFacing}
          onTogglePause={handleTogglePause}
          onFinishAndSave={() => void finishAndSave()}
          onRecalibrate={handleRecalibrate}
          onRestartCount={handleRestartCount}
          onRetryCamera={handleRetryCamera}
          onModelStatus={handleModelStatus}
          onCameraError={handleCameraError}
          onPoseFrame={handlePoseFrame}
          onVideoAspectChange={handleVideoAspectChange}
          onCameraStreamReady={handleCameraStreamReady}
          onCameraReacquiringChange={handleCameraReacquiringChange}
          onUploadedVideoComplete={(saved, sourceFile) =>
            void handleUploadedVideoComplete(saved, sourceFile)
          }
          onUploadedVideoCancel={handleUploadedVideoCancel}
        />
      )}

      {/* Fixed 5-item Mobile Bottom Navigation (hidden on desktop & immersive live/upload studio) */}
      {!inImmersiveView && (
        <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
          {NAV_DESTINATIONS.map((dest) => {
            const active = activeNav === dest
            return (
              <button
                key={dest}
                type="button"
                className={`mobile-nav-item ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => navigate(routeForNav(dest))}
              >
                <span className="mobile-nav-icon" aria-hidden="true">
                  {renderNavIcon(dest, 20)}
                  {dest === 'exercises' && isWorkoutLive && (
                    <span className="mobile-live-dot" aria-hidden="true" />
                  )}
                </span>
                <span className="mobile-nav-label">{getNavLabel(dest, dict, true)}</span>
              </button>
            )
          })}
        </nav>
      )}

      {/* Confirmation dialog protecting live assessment sessions from accidental discard */}
      <ConfirmDialog
        open={pendingLeaveTarget !== null}
        title={dict.liveHud.discardDialogTitle}
        description={
          attempts.length > 0
            ? `${dict.liveHud.discardDialogWithRepsPrefix}${attempts.length}${dict.liveHud.discardDialogWithRepsSuffix}`
            : dict.liveHud.discardDialogEmptyDesc
        }
        cancelLabel={dict.liveHud.discardKeepBtn}
        confirmLabel={dict.liveHud.discardConfirmBtn}
        tone="danger"
        secondaryAction={
          attempts.length > 0 && pendingVideoFile === null
            ? {
                label: dict.liveHud.saveAndExitBtn,
                onClick: () => void finishAndSave(),
              }
            : undefined
        }
        onCancel={() => setPendingLeaveTarget(null)}
        onConfirm={() => {
          performDiscardAndNavigate(pendingLeaveTarget ?? { name: 'setup', exerciseId })
        }}
      />

      {/* Confirmation dialog protecting Delete All Local Data */}
      <ConfirmDialog
        open={deleteDialogOpen}
        title={dict.settingsPage.deleteDialogTitle}
        description={dict.settingsPage.deleteDialogDesc}
        cancelLabel={dict.profile.cancelEditBtn}
        confirmLabel={dict.settingsPage.deleteDialogConfirm}
        tone="danger"
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={() => void handleConfirmDeleteAll()}
      />
    </div>
  )
}
