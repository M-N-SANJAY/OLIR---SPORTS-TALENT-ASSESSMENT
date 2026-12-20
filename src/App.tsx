import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { formatClock, type StoredWorkoutSession } from './analytics/sessionMetrics'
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
import {
  BrandMarkSvg,
  IconCamera,
  IconCheck,
  IconChevronDown,
  IconMoon,
  IconPause,
  IconPauseCircle,
  IconPlay,
  IconRefresh,
  IconRejectDiamond,
  IconShield,
  IconSun,
  IconSwitchCamera,
  IconTarget,
  IconUpload,
  IconVolume,
  IconVolumeOff,
} from './ui/Icons'
import { PoseStageCanvas, type StageOverlayStep } from './ui/PoseStageCanvas'
import { ReadinessChecklist } from './ui/ReadinessChecklist'
import { SessionResultsView } from './ui/SessionResultsView'
import { SetupGuideSvg } from './ui/SetupGuideSvg'
import { UploadedVideoStage } from './ui/UploadedVideoStage'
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
  readiness: { primaryBlockingGate: ReadinessGateId | null; lightingLow: boolean; distanceFeedback: DistanceFeedback },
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

function getExerciseLabel(id: ExerciseId, dict: TranslationDictionary): string {
  if (id === 'situp') return dict.exerciseSitup
  if (id === 'squat') return dict.exerciseSquat
  return id
}

type CueTone = 'default' | 'valid' | 'rejected' | 'caution' | 'info'

interface ActiveCueState {
  primaryText: string
  secondaryReason: string | null
  tone: CueTone
}

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark'
  try {
    return window.localStorage.getItem('olir-theme') === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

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
  const [muted, setMuted] = useState(false)
  const [voiceAvailability, setVoiceAvailability] = useState<VoiceAvailability>('tones_only')
  const [athleteName, setAthleteName] = useState('')
  const [profile, setProfile] = useState<AthleteProfile | null>(null)
  const [profileLoading, setProfileLoading] = useState(true)
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'workout' | 'results' | 'profile'>('workout')
  const [showLivePip, setShowLivePip] = useState(true)
  const [cameraFacing, setCameraFacing] = useState<CameraFacingMode>('user')
  const [backgroundReleaseToken, setBackgroundReleaseToken] = useState(0)
  const [reacquireToken, setReacquireToken] = useState(0)
  const [stageBootKey, setStageBootKey] = useState(0)
  const [cameraReacquiring, setCameraReacquiring] = useState(false)
  const [videoAspect, setVideoAspect] = useState<'portrait' | 'landscape'>('landscape')
  const [pwaUpdateReady, setPwaUpdateReady] = useState(false)
  const pwaCtrlRef = useRef<PwaController | null>(null)

  const [pendingVideoFile, setPendingVideoFile] = useState<File | null>(null)
  const [ephemeralVideo, setEphemeralVideo] = useState<{
    sessionId: string
    file: File
  } | null>(null)
  const [modelLoading, setModelLoading] = useState(false)
  const [delegate, setDelegate] = useState<'GPU' | 'CPU' | 'NONE'>('NONE')

  const [activeCue, setActiveCue] = useState<ActiveCueState | null>(null)

  const [sessions, setSessions] = useState<StoredWorkoutSession<ExerciseAttemptBase>[]>([])
  const [selectedSession, setSelectedSession] = useState<StoredWorkoutSession<ExerciseAttemptBase> | null>(null)
  const [toast, setToast] = useState<string | null>(null)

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

  // Sync intentional dual theme token attribute, localStorage & dynamic theme-color meta.
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      window.localStorage.setItem('olir-theme', theme)
    } catch {
      // Ignore storage failures in restricted browsing modes.
    }
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) {
      meta.setAttribute('content', theme === 'light' ? '#f1efea' : '#0d1017')
    }
  }, [theme])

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

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev))
    }, 4000)
  }, [])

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
    [dict.profile.nameRequiredError, dict.profile.saveFailedError, dict.profile.savedToast, profile, showToast],
  )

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
    audioEngine.speakCue('session_complete', dict.cues.session_complete, lang)

    setPendingVideoFile(null)
    setCameraReacquiring(false)
    setActiveCue(null)
    setActiveTab('results')
  }, [athleteName, audioEngine, controller, dict.cues.session_complete, lang, wakeLock])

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

  // Release camera tracks & wake lock on background/pagehide without emitting
  // false CAMERA_DISCONNECTED errors (non-accusatory continuity, REQ-040).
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
      if (document.hidden) {
        suspendCameraForBackground()
      }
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

  // Cleanup audio on unmount.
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
        audioEngine.speakCue(cueKey, dict.cues[cueKey], lang)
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
      if (code !== null) {
        void wakeLock.release()
      }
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
          audioEngine.speakCue('situp_calib_done', dict.cues.situp_calib_done, lang)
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
              setActiveCue({
                primaryText: dict.repFastTempoNote,
                secondaryReason: dict.situpReasons[ev.reasonCode],
                tone: 'info',
              })
            } else {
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
              audioEngine.speakCue(cueId, dict.cues[cueId], lang)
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
            if (arb) audioEngine.speakCue(cueId, dict.cues[cueId], lang)
          }
        } else if (res.step.phase === SitupPhase.SUPINE_CALIBRATING) {
          const reason = situpMeas?.calibrationBlockReason ?? null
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
          if (arb) audioEngine.speakCue(cueId, dict.cues[cueId], lang)
        }

        return overlayStep
      }

      const step = toSquatStepResult(
        res.step as Parameters<typeof toSquatStepResult>[0],
      )

      if (res.newlyCalibrated) {
        audioEngine.playEarcon(EarconKind.CALIBRATED)
        audioEngine.speakCue('calib_done', dict.cues.calib_done, lang)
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
              audioEngine.speakCue('cue_slow_down', dict.cues.cue_slow_down, lang)
            }
          } else {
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
            audioEngine.speakCue(cueId, dict.cues[cueId], lang)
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
          if (arb) audioEngine.speakCue(cueId, dict.cues[cueId], lang)
        }
      } else if (step.phase === SquatPhase.CALIBRATING) {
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
        if (arb) audioEngine.speakCue(cueId, dict.cues[cueId], lang)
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

  const handleSelectExercise = async (targetId: ExerciseId) => {
    const state = controller.getState()
    if (state.source !== null || pendingVideoFile !== null || state.exerciseId === targetId) return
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
  }

  const handleStartWebcam = () => {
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
    setActiveTab('workout')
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
      setActiveTab('results')
      return
    }

    setEphemeralVideo(null)
    setPendingVideoFile(file)
    setActiveCue({
      primaryText: dict.uploadAnalyzingTitle,
      secondaryReason: null,
      tone: 'info',
    })
    setActiveTab('workout')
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
      setActiveTab('results')

      if (session.videoAnalysis?.analysisStatus === 'COMPLETED') {
        await defaultSessionStore.saveSession(session)
        const updated = await listSessions()
        setSessions(updated)
      }
    },
    [],
  )

  const handleUploadedVideoCancel = useCallback(() => {
    setPendingVideoFile(null)
    setActiveCue(null)
    showToast(dict.uploadCancelledToast)
  }, [dict.uploadCancelledToast, showToast])

  const handleStopWithoutSave = () => {
    void wakeLock.release()
    controller.stopWithoutSave(performance.now())
    setPendingVideoFile(null)
    setCameraReacquiring(false)
    setActiveCue(null)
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
    controller.recalibrate(performance.now())
    const exId = controller.getExerciseId()
    setActiveCue({
      primaryText: exId === 'situp' ? dict.cues.situp_calib_ready : dict.cues.setup_ready,
      secondaryReason: null,
      tone: 'info',
    })
  }

  const handleRestartCount = () => {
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

  const handleDeleteAll = async () => {
    if (!window.confirm(dict.deleteConfirm)) return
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
  const situpMeas = isSitupMeasurements(measurements) ? measurements : null
  const romPct = Math.min(100, Math.round(romProgress * 100))
  const isWorkoutLive = source !== null || pendingVideoFile !== null
  const showCountdownPill =
    source !== null && remainingMs !== null && remainingMs <= 5000 && remainingMs > 0
  const countdownDisplaySec = showCountdownPill ? Math.ceil(remainingMs / 1000) : null
  const phaseLabel = manualPaused
    ? dict.sessionPausedBadge
    : isSitup
      ? (dict.situpPhases[phase as SitupPhase] ?? phase)
      : (dict.phases[phase as SquatPhase] ?? phase)
  const phaseBadgeTone = manualPaused
    ? 'caution'
    : isSitup
      ? phase === SitupPhase.TOP_VALIDATED
        ? 'valid'
        : phase === SitupPhase.READY_SUPINE
          ? 'gold'
          : phase === SitupPhase.PAUSED_UNCERTAIN
            ? 'info'
            : phase === SitupPhase.WAITING_READINESS || phase === SitupPhase.SUPINE_CALIBRATING
              ? 'caution'
              : ''
      : phase === SquatPhase.BOTTOM_VALIDATED
        ? 'valid'
        : phase === SquatPhase.READY_STANDING
          ? 'gold'
          : phase === SquatPhase.PAUSED_UNCERTAIN
            ? 'info'
            : phase === SquatPhase.UNREADY || phase === SquatPhase.CALIBRATING
              ? 'caution'
              : ''

  const effectiveCue: ActiveCueState = activeCue ?? {
    primaryText: isSitup ? dict.cues.situp_calib_ready : dict.cues.waiting_camera,
    secondaryReason: null,
    tone: 'default',
  }

  const audioButtonLabel = muted
    ? dict.audioMuted
    : voiceAvailability === 'tones_only'
      ? dict.audioTonesOnly
      : dict.audioOn

  const repRingCircumference = 2 * Math.PI * 34
  const repRingOffset = repRingCircumference * (1 - Math.max(0, Math.min(1, romProgress)))
  const repRingStroke =
    romPct >= 96 ? '#38C988' : romPct >= 45 ? '#F07859' : '#E9A36F'

  return (
    <div className="app-shell">
      <div className="topbar-wrap">
        <header className="topbar">
          <div className="brand-group">
            <BrandMarkSvg size={32} />
            <div className="brand-text">
              <span className="brand-title">{dict.brandName}</span>
              <span className="brand-sub">{dict.brandSubtitle}</span>
            </div>
          </div>

          <nav className="primary-nav" aria-label="Primary">
            <div className="tab-group" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'workout'}
                className={`tab-btn ${activeTab === 'workout' ? 'active' : ''}`}
                onClick={() => setActiveTab('workout')}
              >
                {isWorkoutLive && <span className="live-nav-dot" aria-hidden="true" />}
                <span>{dict.navWorkout}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'results'}
                className={`tab-btn ${activeTab === 'results' ? 'active' : ''}`}
                onClick={() => setActiveTab('results')}
              >
                {dict.navResults}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'profile'}
                className={`tab-btn ${activeTab === 'profile' ? 'active' : ''}`}
                onClick={() => setActiveTab('profile')}
              >
                {dict.navProfile}
              </button>
            </div>
          </nav>

          <div className="topbar-actions">
            <span className="privacy-indicator">
              <IconShield size={13} />
              <span>{dict.privacyBadge}</span>
            </span>
            <button
              type="button"
              className={`chip-btn audio-toggle-btn ${!muted ? 'active' : ''}`}
              onClick={handleToggleMute}
              aria-pressed={!muted}
              aria-label={audioButtonLabel}
              title={
                !muted && voiceAvailability === 'tones_only'
                  ? dict.audioUnavailableHint
                  : audioButtonLabel
              }
            >
              {!muted && <span className="utility-dot" aria-hidden="true" />}
              {muted ? <IconVolumeOff size={14} /> : <IconVolume size={14} />}
              <span className="audio-toggle-text">{audioButtonLabel}</span>
            </button>
            <button
              type="button"
              className="chip-btn"
              onClick={handleToggleTheme}
              aria-label={
                theme === 'dark' ? dict.themeSwitchToLightAria : dict.themeSwitchToDarkAria
              }
            >
              {theme === 'dark' ? <IconSun size={14} /> : <IconMoon size={14} />}
              <span>{theme === 'dark' ? dict.themeLightLabel : dict.themeDarkLabel}</span>
            </button>
            <button type="button" className="chip-btn" onClick={handleToggleLang}>
              {dict.langSwitchLabel}
            </button>
          </div>
        </header>
      </div>

      <div className="app-content">
        {pwaUpdateReady && source === null && pendingVideoFile === null && (
          <div className="notice-banner pwa-update-banner" role="status">
            <span>{dict.pwaUpdateReady}</span>
            <button
              type="button"
              className="chip-btn active"
              onClick={() => void pwaCtrlRef.current?.applyUpdate()}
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
        {cameraStreamReleased && source === 'webcam' && !cameraError && (
          <div className="notice-banner cyan" role="status">
            {dict.cameraReleasedBackgroundNotice}
          </div>
        )}
        {visibilityPaused && !cameraStreamReleased && source === 'webcam' && (
          <div className="notice-banner cyan" role="status">
            {dict.cameraPausedVisibility}
          </div>
        )}
        {(source === 'local_video' || pendingVideoFile !== null) && (
          <div className="notice-banner amber" role="status">
            {dict.uploadBanner}
          </div>
        )}

        {activeTab === 'results' && (
          <SessionResultsView
            session={selectedSession}
            history={sessions}
            athleteName={athleteName}
            lang={lang}
            dict={dict}
            sourceVideoFile={
              selectedSession && ephemeralVideo?.sessionId === selectedSession.sessionId
                ? ephemeralVideo.file
                : null
            }
            onSelectSession={(nextSession) => {
              setSelectedSession(nextSession)
              setEphemeralVideo((prev) =>
                prev && prev.sessionId === nextSession.sessionId ? prev : null,
              )
            }}
            onChangeAthleteName={handleChangeAthleteName}
            onExportJson={handleExportJson}
            onDeleteAll={() => void handleDeleteAll()}
            onNewWorkout={() => {
              setEphemeralVideo(null)
              setActiveTab('workout')
            }}
            onOpenProfile={() => setActiveTab('profile')}
          />
        )}

        {activeTab === 'profile' && (
          <AthleteProfileView
            profile={profile}
            profileLoading={profileLoading}
            profileSaveError={profileSaveError}
            sessions={sessions}
            selectedSessionId={selectedSession?.sessionId ?? null}
            hasEphemeralVideoForSelected={Boolean(
              selectedSession && ephemeralVideo?.sessionId === selectedSession.sessionId,
            )}
            isWorkoutActive={isWorkoutLive}
            lang={lang}
            dict={dict}
            onSaveProfile={handleSaveProfile}
            onSelectSession={(nextSession) => {
              setSelectedSession(nextSession)
              setEphemeralVideo((prev) =>
                prev && prev.sessionId === nextSession.sessionId ? prev : null,
              )
            }}
            onOpenVideoEvidence={(nextSession) => {
              setSelectedSession(nextSession)
              setActiveTab('results')
            }}
            onExportJson={handleExportJson}
            onDeleteAll={() => void handleDeleteAll()}
            onGoToWorkout={() => setActiveTab('workout')}
          />
        )}

        {(activeTab === 'workout' || isWorkoutLive) && (
          <div
            className="workout-view"
            style={activeTab === 'workout' ? undefined : { display: 'none' }}
          >
            <div className="session-toolbar" role="region" aria-label={dict.exerciseLabel}>
              <div className="config-group" aria-label={dict.exerciseLabel}>
                <span className="config-label">{dict.exerciseLabel}</span>
                <div className="seg-pill-group">
                  {availableExercises.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      className={`seg-pill ${exerciseId === entry.id ? 'active' : ''}`}
                      disabled={source !== null || pendingVideoFile !== null || loadingExercise}
                      aria-pressed={exerciseId === entry.id}
                      onClick={() => void handleSelectExercise(entry.id)}
                    >
                      {exerciseId === entry.id && (
                        <span className="seg-coral-dot" aria-hidden="true" />
                      )}
                      <span>
                        {loadingExercise && loadingTargetId === entry.id
                          ? dict.loadingExercise
                          : getExerciseLabel(entry.id, dict)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="config-group" aria-label={dict.modeLabel}>
                <span className="config-label">{dict.modeLabel}</span>
                <div className="seg-pill-group">
                  {(
                    [
                      [WorkoutMode.UNLIMITED, dict.modeUnlimited],
                      [WorkoutMode.TIMED_30, dict.modeTimed30],
                      [WorkoutMode.TIMED_60, dict.modeTimed60],
                    ] as const
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      className={`seg-pill ${mode === m ? 'active' : ''}`}
                      disabled={
                        source !== null ||
                        pendingVideoFile !== null ||
                        !supportedModes.includes(m)
                      }
                      aria-pressed={mode === m}
                      onClick={() => controller.setMode(m)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="config-group" aria-label={dict.cameraFacingLabel}>
                <span className="config-label">{dict.cameraFacingLabel}</span>
                <div className="seg-pill-group">
                  <button
                    type="button"
                    className={`seg-pill ${cameraFacing === 'user' ? 'active' : ''}`}
                    disabled={pendingVideoFile !== null || cameraReacquiring}
                    aria-pressed={cameraFacing === 'user'}
                    onClick={() => setCameraFacing('user')}
                  >
                    {dict.cameraFront}
                  </button>
                  <button
                    type="button"
                    className={`seg-pill ${cameraFacing === 'environment' ? 'active' : ''}`}
                    disabled={pendingVideoFile !== null || cameraReacquiring}
                    aria-pressed={cameraFacing === 'environment'}
                    onClick={() => setCameraFacing('environment')}
                  >
                    {dict.cameraRear}
                  </button>
                </div>
              </div>
            </div>

            <main className="workout-grid">
              <section
                className="stage-card"
                aria-label={isSitup ? dict.situpHeroTitle : dict.heroTitle}
              >
                <div
                  className={`stage-viewport ${
                    !isWorkoutLive ? 'is-empty' : `is-live aspect-${videoAspect}`
                  }`}
                >
                  {pendingVideoFile && (
                    <UploadedVideoStage
                      file={pendingVideoFile}
                      mode={mode}
                      athleteName={athleteName}
                      lang={lang}
                      dict={dict}
                      exerciseModule={controller.getExerciseModule()}
                      onComplete={(saved, sourceFile) =>
                        void handleUploadedVideoComplete(saved, sourceFile)
                      }
                      onCancel={handleUploadedVideoCancel}
                    />
                  )}

                  {!pendingVideoFile && source === 'webcam' && (
                    <PoseStageCanvas
                      key={stageBootKey}
                      source="webcam"
                      videoFileUrl={null}
                      manualPaused={manualPaused}
                      frameEpoch={frameEpoch}
                      cameraFacing={cameraFacing}
                      backgroundReleaseToken={backgroundReleaseToken}
                      reacquireToken={reacquireToken}
                      onModelStatus={handleModelStatus}
                      onCameraError={handleCameraError}
                      onPoseFrame={handlePoseFrame}
                      onVideoAspectChange={handleVideoAspectChange}
                      onCameraStreamReady={handleCameraStreamReady}
                      onCameraReacquiringChange={handleCameraReacquiringChange}
                    />
                  )}

                  {!pendingVideoFile &&
                    source === 'webcam' &&
                    !cameraError &&
                    !cameraStreamReleased && (
                      <>
                        <div className="stage-top-badges">
                          <div className="stage-left-cluster">
                            <span className={`phase-badge ${phaseBadgeTone}`}>
                              <span className="phase-dot" aria-hidden="true" />
                              {modelLoading
                                ? dict.loadingModel
                                : cameraReacquiring
                                  ? dict.cameraReacquiring
                                  : phaseLabel}
                            </span>

                            <button
                              type="button"
                              className={`stage-pip-btn ${showLivePip ? '' : 'is-collapsed'}`}
                              onClick={() => setShowLivePip((prev) => !prev)}
                              aria-label={dict.demoStaticBadge}
                              title={dict.demoStaticBadge}
                            >
                              {showLivePip ? (
                                <SetupGuideSvg exerciseId={exerciseId} variant="pip" dict={dict} />
                              ) : (
                                <span>{dict.demoStaticBadge}</span>
                              )}
                            </button>
                          </div>

                          <div className="stage-right-badges">
                            {delegate !== 'NONE' && (
                              <span className="phase-badge tabular">
                                {delegate}
                                {telemetry.measuredFps > 0
                                  ? ` · ${telemetry.measuredFps.toFixed(0)} fps`
                                  : ''}
                              </span>
                            )}
                            {countdownDisplaySec !== null && (
                              <div
                                className="countdown-corner-pill"
                                role="status"
                                aria-live="assertive"
                              >
                                <span>{dict.countdownFinalLabel}</span>
                                <strong className="tabular">{countdownDisplaySec}</strong>
                              </div>
                            )}
                          </div>
                        </div>

                        {activeCue && (
                          <div
                            className={`stage-floating-cue ${effectiveCue.tone}`}
                            aria-live="polite"
                          >
                            {effectiveCue.primaryText}
                          </div>
                        )}

                        <div className="stage-rep-ring" aria-hidden="true">
                          <svg className="stage-rep-ring-svg" viewBox="0 0 82 82">
                            <circle
                              cx="41"
                              cy="41"
                              r="34"
                              fill="rgba(9, 11, 16, 0.56)"
                              stroke="rgba(241, 239, 234, 0.2)"
                              strokeWidth="5"
                            />
                            <circle
                              cx="41"
                              cy="41"
                              r="34"
                              fill="none"
                              stroke={repRingStroke}
                              strokeWidth="5"
                              strokeLinecap="round"
                              strokeDasharray={repRingCircumference}
                              strokeDashoffset={repRingOffset}
                              transform="rotate(-90 41 41)"
                            />
                            <text
                              x="41"
                              y="49"
                              textAnchor="middle"
                              fill="#FAF9F6"
                              fontSize="26"
                              fontWeight="800"
                              className="tabular"
                            >
                              {validReps}
                            </text>
                          </svg>
                          <span className="stage-rep-exercise-label">
                            {getExerciseLabel(exerciseId, dict)}
                          </span>
                        </div>
                      </>
                    )}

                  {!pendingVideoFile &&
                    source === 'webcam' &&
                    !cameraError &&
                    cameraStreamReleased && (
                      <div className="stage-overlay-state" role="status">
                        <span className="status-tag info">{dict.cameraFacingLabel}</span>
                        <p>
                          {cameraReacquiring
                            ? dict.cameraReacquiring
                            : dict.cameraReleasedBackgroundNotice}
                        </p>
                        <div className="stage-cta-row">
                          <button
                            type="button"
                            className="btn-primary"
                            disabled={cameraReacquiring}
                            onClick={handleTogglePause}
                          >
                            <IconPlay size={15} />
                            <span>
                              {cameraReacquiring ? dict.cameraReacquiring : dict.btnResume}
                            </span>
                          </button>
                          {attempts.length > 0 && (
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => void finishAndSave()}
                            >
                              {dict.btnFinish}
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                  {!isWorkoutLive && (
                    <div className="preworkout-studio">
                      <div className="studio-header">
                        <div className="studio-kicker-row">
                          <span className="section-kicker">
                            {getExerciseLabel(exerciseId, dict)}
                          </span>
                          <span className="status-tag valid">{dict.provenanceMeasured}</span>
                        </div>
                        <h1 className="stage-studio-title">
                          {isSitup ? dict.situpHeroTitle : dict.heroTitle}
                        </h1>
                        <p className="stage-studio-lead">
                          {isSitup ? dict.situpHeroLead : dict.heroLead}
                        </p>
                      </div>

                      <SetupGuideSvg exerciseId={exerciseId} variant="blueprint" dict={dict} />

                      <div className="studio-action-row">
                        <button type="button" className="btn-primary" onClick={handleStartWebcam}>
                          <IconCamera size={16} />
                          <span>{dict.startCamera}</span>
                        </button>
                        <label className="btn-secondary file-btn-label">
                          <IconUpload size={16} />
                          <span>{dict.testVideoBtn}</span>
                          <input
                            className="sr-only-input"
                            type="file"
                            accept="video/*"
                            onChange={handleSelectLocalVideo}
                          />
                        </label>
                      </div>

                      <p className="muted-note">{dict.testVideoNote}</p>

                      {!muted && voiceAvailability === 'tones_only' && (
                        <div className="studio-voice-note" role="status">
                          {dict.audioUnavailableHint}
                        </div>
                      )}
                    </div>
                  )}

                  {cameraError && (
                    <div className="stage-overlay-state" role="alert">
                      <span className="status-tag rejected">{dict.cameraFacingLabel}</span>
                      <p>{dict.cameraErrors[cameraError]}</p>
                      <div className="stage-cta-row">
                        {attempts.length > 0 && (
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={() => void finishAndSave()}
                          >
                            {dict.btnFinish}
                          </button>
                        )}
                        <button type="button" className="btn-primary" onClick={handleRetryCamera}>
                          <IconRefresh size={15} />
                          <span>{dict.btnRetryCamera}</span>
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={handleStopWithoutSave}
                        >
                          {dict.stopCamera}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className={`cue-bar ${effectiveCue.tone}`} aria-live="polite">
                  <div className="cue-copy">
                    {effectiveCue.tone !== 'default' && (
                      <span className={`cue-icon ${effectiveCue.tone}`} aria-hidden="true">
                        {effectiveCue.tone === 'valid' ? (
                          <IconCheck size={16} />
                        ) : effectiveCue.tone === 'rejected' ? (
                          <IconRejectDiamond size={13} />
                        ) : effectiveCue.tone === 'info' ? (
                          <IconPauseCircle size={15} />
                        ) : (
                          <IconTarget size={15} />
                        )}
                      </span>
                    )}
                    <div className="cue-text-stack">
                      <span className={`cue-text ${effectiveCue.tone}`}>
                        {effectiveCue.primaryText}
                      </span>
                      {effectiveCue.secondaryReason && (
                        <span className="cue-secondary">{effectiveCue.secondaryReason}</span>
                      )}
                    </div>
                  </div>
                  {!isSitup && kneeAngleDeg !== null && (
                    <span className="status-tag tabular">{Math.round(kneeAngleDeg)}°</span>
                  )}
                  {isSitup &&
                    situpMeas?.trunkElevationDeg !== null &&
                    situpMeas?.trunkElevationDeg !== undefined && (
                      <span className="status-tag tabular">
                        +{Math.round(situpMeas.trunkElevationDeg)}°
                      </span>
                    )}
                </div>
              </section>

              <aside className="rail">
                {!isWorkoutLive ? (
                  <>
                    <section className="coach-sheet" aria-label={dict.coachBriefTitle}>
                      <div className="panel-title-row" style={{ marginBottom: 0 }}>
                        <h2 className="panel-title">{dict.coachBriefTitle}</h2>
                        <span className="status-tag bronze">
                          {getExerciseLabel(exerciseId, dict)}
                        </span>
                      </div>

                      <div className="coach-section">
                        <h3 className="coach-block-title">{dict.coachPositioningTitle}</h3>
                        <ol className="numbered-step-list">
                          {(isSitup
                            ? [dict.situpGuideTip1, dict.situpGuideTip2, dict.situpGuideTip3]
                            : [dict.guideTip1, dict.guideTip2, dict.guideTip3]
                          ).map((tip, idx) => (
                            <li key={tip} className="numbered-step">
                              <span className="step-num tabular">0{idx + 1}</span>
                              <span>{tip}</span>
                            </li>
                          ))}
                        </ol>
                      </div>

                      <div className="coach-section">
                        <h3 className="coach-block-title">{dict.coachAssessingTitle}</h3>
                        <p className="muted-note">
                          {isSitup ? dict.situpAssessingSummary : dict.squatAssessingSummary}
                        </p>
                      </div>

                      <div className="coach-section">
                        <h3 className="coach-block-title">{dict.coachMistakesTitle}</h3>
                        <ul className="mistake-list">
                          {(isSitup ? dict.situpMistakes : dict.squatMistakes).map((item) => (
                            <li key={item} className="mistake-item">
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="coach-section">
                        <details className="drawer-details">
                          <summary>
                            <span>{dict.uploadGuideTitle}</span>
                            <span className="drawer-chevron" aria-hidden="true">
                              <IconChevronDown size={15} />
                            </span>
                          </summary>
                          <div className="upload-guide">
                            <ul className="upload-guide-list">
                              {(isSitup ? dict.situpUploadGuideSteps : dict.uploadGuideSteps).map(
                                (stepText) => (
                                  <li key={stepText}>{stepText}</li>
                                ),
                              )}
                            </ul>
                          </div>
                        </details>
                      </div>

                      <div className="coach-section">
                        <details className="drawer-details">
                          <summary>
                            <span>{dict.telemetryToggle}</span>
                            <span className="drawer-chevron" aria-hidden="true">
                              <IconChevronDown size={15} />
                            </span>
                          </summary>
                          <p className="muted-note" style={{ marginTop: 6 }}>
                            {dict.telemetryNote}
                          </p>
                          <div className="telemetry-grid">
                            <div className="telemetry-cell">
                              <span>{dict.delegateLabel}</span>
                              <strong>{telemetry.activeDelegate}</strong>
                            </div>
                            <div className="telemetry-cell">
                              <span>{dict.fpsLabel}</span>
                              <strong className="tabular">—</strong>
                            </div>
                          </div>
                        </details>
                      </div>
                    </section>
                  </>
                ) : (
                  <>
                    <section className="command-dock" aria-label={dict.validRepsLabel}>
                      <div className="dock-top-row">
                        <div>
                          <div className="timer-label">
                            {remainingMs !== null ? dict.timeLeftLabel : dict.elapsedLabel}
                          </div>
                          <div
                            className={`dock-clock-value tabular ${
                              remainingMs !== null && remainingMs <= 5000 && remainingMs > 0
                                ? 'urgent'
                                : ''
                            }`}
                          >
                            {formatClock(remainingMs ?? elapsedActiveMs)}
                          </div>
                        </div>
                        <span className={`status-tag ${manualPaused ? 'caution' : 'valid'}`}>
                          {manualPaused ? dict.sessionPausedBadge : dict.sessionActiveBadge}
                        </span>
                      </div>

                      <div className="dock-stats-strip">
                        <div className="dock-stat">
                          <span className="dock-stat-label">{dict.validRepsLabel}</span>
                          <span className="dock-stat-val valid tabular">{validReps}</span>
                        </div>
                        <div className="dock-stat">
                          <span className="dock-stat-label">{dict.rejectedLabel}</span>
                          <span className="dock-stat-val rejected tabular">{invalidReps}</span>
                        </div>
                        <div className="dock-stat">
                          <span className="dock-stat-label">{dict.unscoredLabel}</span>
                          <span className="dock-stat-val info tabular">{unscoredCount}</span>
                        </div>
                      </div>

                      <div>
                        <div className="rom-header">
                          <span>{isSitup ? dict.situpRomGaugeLabel : dict.depthGaugeLabel}</span>
                          <span className="tabular">{romPct}%</span>
                        </div>
                        <div className="progress-track">
                          <div
                            className={`progress-fill ${
                              romPct >= 96 ? 'valid' : romPct >= 45 ? '' : 'caution'
                            }`}
                            style={{ width: `${romPct}%` }}
                          />
                        </div>
                      </div>

                      {source && (
                        <>
                          <div className="controls-grid">
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={handleTogglePause}
                            >
                              {manualPaused ? <IconPlay size={15} /> : <IconPause size={15} />}
                              <span>{manualPaused ? dict.btnResume : dict.btnPause}</span>
                            </button>
                            <button
                              type="button"
                              className="btn-primary"
                              onClick={() => void finishAndSave()}
                            >
                              <IconCheck size={16} />
                              <span>{dict.btnFinish}</span>
                            </button>
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={handleRecalibrate}
                            >
                              <IconTarget size={15} />
                              <span>{dict.btnRecalibrate}</span>
                            </button>
                            <button
                              type="button"
                              className="btn-secondary"
                              title={dict.restartCountHint}
                              onClick={handleRestartCount}
                            >
                              <IconRefresh size={15} />
                              <span>{dict.btnReset}</span>
                            </button>
                            {source === 'webcam' && (
                              <button
                                type="button"
                                className="btn-secondary span-2"
                                aria-label={dict.cameraSwitchAria}
                                disabled={cameraReacquiring || modelLoading}
                                onClick={handleSwitchCameraFacing}
                              >
                                <IconSwitchCamera size={15} />
                                <span>
                                  {dict.cameraFacingLabel}:{' '}
                                  {cameraFacing === 'user' ? dict.cameraFront : dict.cameraRear}
                                  {' → '}
                                  {cameraFacing === 'user' ? dict.cameraRear : dict.cameraFront}
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn-danger span-2"
                              onClick={handleStopWithoutSave}
                            >
                              {dict.stopCamera}
                            </button>
                          </div>
                          <p className="muted-note">{dict.restartCountHint}</p>
                        </>
                      )}
                    </section>

                    <ReadinessChecklist
                      readiness={readiness}
                      calibrationProgress={calibrationProgress}
                      isCalibrated={isCalibrated}
                      exerciseId={exerciseId}
                      situpCalibrationBlockReason={situpMeas?.calibrationBlockReason ?? null}
                      dict={dict}
                    />

                    <section className="panel">
                      <details className="drawer-details">
                        <summary>
                          <span>{dict.guideTitle}</span>
                          <span className="drawer-chevron" aria-hidden="true">
                            <IconChevronDown size={15} />
                          </span>
                        </summary>
                        <div className="guide-card">
                          <SetupGuideSvg exerciseId={exerciseId} variant="compact" dict={dict} />
                          <ul className="guide-list">
                            <li>{isSitup ? dict.situpGuideTip1 : dict.guideTip1}</li>
                            <li>{isSitup ? dict.situpGuideTip2 : dict.guideTip2}</li>
                            <li>{isSitup ? dict.situpGuideTip3 : dict.guideTip3}</li>
                          </ul>
                        </div>
                      </details>
                    </section>

                    <section className="panel">
                      <details className="drawer-details">
                        <summary>
                          <span>{dict.telemetryToggle}</span>
                          <span className="drawer-chevron" aria-hidden="true">
                            <IconChevronDown size={15} />
                          </span>
                        </summary>
                        <p className="muted-note" style={{ marginTop: 6 }}>
                          {dict.telemetryNote}
                        </p>
                        <div className="telemetry-grid">
                          <div className="telemetry-cell">
                            <span>{dict.delegateLabel}</span>
                            <strong>{telemetry.activeDelegate}</strong>
                          </div>
                          <div className="telemetry-cell">
                            <span>{dict.fpsLabel}</span>
                            <strong className="tabular">
                              {telemetry.measuredFps > 0 ? telemetry.measuredFps.toFixed(1) : '—'}
                            </strong>
                          </div>
                          <div className="telemetry-cell">
                            <span>{dict.meanInfLabel}</span>
                            <strong className="tabular">
                              {telemetry.meanInferenceMs > 0
                                ? `${telemetry.meanInferenceMs.toFixed(1)} ms`
                                : '—'}
                            </strong>
                          </div>
                          <div className="telemetry-cell">
                            <span>{dict.p95InfLabel}</span>
                            <strong className="tabular">
                              {telemetry.p95InferenceMs > 0
                                ? `${telemetry.p95InferenceMs.toFixed(1)} ms`
                                : '—'}
                            </strong>
                          </div>
                          <div className="telemetry-cell">
                            <span>{dict.availLabel}</span>
                            <strong className="tabular">
                              {telemetry.processedFrames > 0
                                ? `${telemetry.trackingAvailabilityPct.toFixed(0)}%`
                                : '—'}
                            </strong>
                          </div>
                          {isSitup ? (
                            <>
                              <div className="telemetry-cell">
                                <span>{dict.situpTrunkAngleLabel}</span>
                                <strong className="tabular">
                                  {situpMeas?.trunkElevationDeg != null
                                    ? `+${situpMeas.trunkElevationDeg.toFixed(1)}°`
                                    : '—'}
                                </strong>
                              </div>
                              <div className="telemetry-cell">
                                <span>{dict.situpHipAngleLabel}</span>
                                <strong className="tabular">
                                  {situpMeas?.hipAngleDeg != null
                                    ? `${situpMeas.hipAngleDeg.toFixed(1)}°`
                                    : '—'}
                                </strong>
                              </div>
                              <div className="telemetry-cell">
                                <span>{dict.situpSkRatioLabel}</span>
                                <strong className="tabular">
                                  {situpMeas?.shoulderKneeRatio != null
                                    ? situpMeas.shoulderKneeRatio.toFixed(2)
                                    : '—'}
                                </strong>
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="telemetry-cell">
                                <span>{dict.angleLabel}</span>
                                <strong className="tabular">
                                  {kneeAngleDeg != null ? `${kneeAngleDeg.toFixed(1)}°` : '—'}
                                </strong>
                              </div>
                              <div className="telemetry-cell">
                                <span>{dict.descentRatioLabel}</span>
                                <strong className="tabular">
                                  {descentRatio != null ? descentRatio.toFixed(2) : '—'}
                                </strong>
                              </div>
                            </>
                          )}
                          <div className="telemetry-cell">
                            <span>
                              {dict.activeLegLabel} / {dict.viewpointLabel}
                            </span>
                            <strong>{source ? `${activeLeg} · ${viewpoint}` : '—'}</strong>
                          </div>
                        </div>
                      </details>
                    </section>
                  </>
                )}
              </aside>
            </main>
          </div>
        )}
      </div>
    </div>
  )
}
