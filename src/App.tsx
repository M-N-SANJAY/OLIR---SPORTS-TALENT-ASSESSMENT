import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { formatClock, type StoredWorkoutSession } from './analytics/sessionMetrics'
import { AudioEngine } from './coaching/audioEngine'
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
  isVerticalJumpAttemptRecord,
  isVerticalJumpMeasurements,
  VerticalJumpPhase,
} from './exercises/verticalJump/verticalJumpTypes'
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
import type { Language } from './i18n/types'
import { initPwaServiceWorker, type PwaController } from './pwa/registerPwa'
import { ScreenWakeLockManager } from './pwa/wakeLock'
import {
  clearAllLocalData,
  defaultSessionStore,
  listSessions,
  loadSettings,
  recoverDraftToSession,
  saveSettings,
} from './storage/sessionStore'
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
  if (gate === ReadinessGateId.VIEWPOINT_SUITABLE && exerciseId === 'vertical_jump') {
    return 'vjump_setup_side_view'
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
  const [loadingTargetId, setLoadingTargetId] = useState<'situp' | 'vertical_jump' | null>(null)
  const [preWorkoutCountdown, setPreWorkoutCountdown] = useState<number | 'GO' | null>(null)
  const countdownActiveRef = useRef(false)
  const countdownTimerRef = useRef<number | null>(null)
  const countdownGoTimeoutRef = useRef<number | null>(null)
  const [lang, setLang] = useState<Language>('en')
  const [muted, setMuted] = useState(false)
  const [athleteName, setAthleteName] = useState('')
  const [activeTab, setActiveTab] = useState<'workout' | 'results'>('workout')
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

  const [activeCueText, setActiveCueText] = useState<string | null>(null)
  const [activeCueTone, setActiveCueTone] = useState<'default' | 'lime' | 'amber' | 'cyan'>(
    'default',
  )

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

  useEffect(() => {
    audioEngine.setMuted(muted)
  }, [audioEngine, muted])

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

  // Load persisted settings, session history, and any interrupted draft (idempotent).
  useEffect(() => {
    let active = true
    void (async () => {
      const [settings, savedSessions] = await Promise.all([loadSettings(), listSessions()])
      if (!active) return
      setLang(settings.language)
      setMuted(settings.muted)
      setAthleteName(settings.athleteName)
      setSessions(savedSessions)
      if (savedSessions.length > 0) setSelectedSession(savedSessions[0])

      const recovered = await recoverDraftToSession({
        athleteName: settings.athleteName,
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
    })()

    return () => {
      active = false
    }
  }, [])

  const persistSettings = useCallback(
    (nextLang: Language, nextMuted: boolean, nextName: string) => {
      void saveSettings({ language: nextLang, muted: nextMuted, athleteName: nextName })
    },
    [],
  )

  const handleToggleLang = () => {
    const next: Language = lang === 'en' ? 'ta' : 'en'
    setLang(next)
    persistSettings(next, muted, athleteName)
  }

  const handleToggleMute = () => {
    const next = !muted
    setMuted(next)
    persistSettings(lang, next, athleteName)
  }

  const handleChangeAthleteName = (name: string) => {
    setAthleteName(name)
    persistSettings(lang, muted, name)
  }

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev))
    }, 4000)
  }, [])

  const clearPreWorkoutCountdown = useCallback(() => {
    countdownActiveRef.current = false
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current)
      countdownTimerRef.current = null
    }
    if (countdownGoTimeoutRef.current !== null) {
      window.clearTimeout(countdownGoTimeoutRef.current)
      countdownGoTimeoutRef.current = null
    }
    setPreWorkoutCountdown(null)
  }, [])

  const startPreWorkoutCountdown = useCallback(() => {
    clearPreWorkoutCountdown()
    countdownActiveRef.current = true
    let remaining = 3
    setPreWorkoutCountdown(remaining)
    audioEngine.playEarcon(EarconKind.COUNTDOWN_TICK)
    setActiveCueText(dict.vjumpCountdownLabel)
    setActiveCueTone('amber')

    countdownTimerRef.current = window.setInterval(() => {
      remaining -= 1
      if (remaining > 0) {
        setPreWorkoutCountdown(remaining)
        audioEngine.playEarcon(EarconKind.COUNTDOWN_TICK)
      } else {
        if (countdownTimerRef.current !== null) {
          window.clearInterval(countdownTimerRef.current)
          countdownTimerRef.current = null
        }
        setPreWorkoutCountdown('GO')
        setActiveCueText(dict.vjumpCountdownGo)
        setActiveCueTone('lime')
        audioEngine.playEarcon(EarconKind.CALIBRATED)
        countdownGoTimeoutRef.current = window.setTimeout(() => {
          countdownActiveRef.current = false
          setPreWorkoutCountdown(null)
          countdownGoTimeoutRef.current = null
        }, 450)
      }
    }, 1000)
  }, [audioEngine, clearPreWorkoutCountdown, dict.vjumpCountdownGo, dict.vjumpCountdownLabel])

  useEffect(() => {
    return () => {
      clearPreWorkoutCountdown()
    }
  }, [clearPreWorkoutCountdown])

  const finishAndSave = useCallback(async () => {
    clearPreWorkoutCountdown()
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
    setActiveCueText(null)
    setActiveCueTone('default')
    setActiveTab('results')
  }, [athleteName, audioEngine, clearPreWorkoutCountdown, controller, dict.cues.session_complete, lang, wakeLock])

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
      clearPreWorkoutCountdown()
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
  }, [clearPreWorkoutCountdown, controller, wakeLock])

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
        setActiveCueText(dict.cues[cueKey])
        setActiveCueTone('amber')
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
      if (
        controller.getExerciseId() === 'vertical_jump' &&
        countdownActiveRef.current
      ) {
        return {
          phase: VerticalJumpPhase.READY_STANDING,
          romProgress: 0,
          activeLeg: 'BOTH',
          readiness: { primaryPoseIndex: 0 },
        }
      }
      const nowWall = Date.now()
      const nowPerf = performance.now()
      const res = controller.processPoseFrame(frame, frameEpoch, nowWall, nowPerf, telemetry)
      if (!res.accepted || !res.step) return null

      const arbiter = controller.getArbiter()
      const activeExercise = res.step.exerciseId

      if (activeExercise === 'vertical_jump') {
        const vjMeas = isVerticalJumpMeasurements(res.step.measurements)
          ? res.step.measurements
          : null
        const overlayStep: StageOverlayStep = {
          phase: res.step.phase,
          romProgress: res.step.cycleProgress,
          activeLeg: 'BOTH',
          readiness: { primaryPoseIndex: res.step.readiness.primaryPoseIndex },
        }

        if (res.newlyCalibrated) {
          startPreWorkoutCountdown()
          return overlayStep
        }

        if (res.repEvent && isVerticalJumpAttemptRecord(res.repEvent)) {
          const ev = res.repEvent
          if (ev.outcome === RepOutcome.ACCEPTED_REP) {
            audioEngine.playEarcon(EarconKind.VALID_REP)
            const hText =
              ev.estimatedHeightCm !== null
                ? `${ev.estimatedHeightCm}${ev.uncertaintyCm !== null ? ` ± ${ev.uncertaintyCm}` : ''} cm`
                : '—'
            setActiveCueText(
              `${dict.vjumpReasons[ev.reasonCode]} · ${hText} (${dict.vjumpConfidenceLevels[ev.confidenceTier]})`,
            )
            setActiveCueTone('lime')
          } else if (ev.outcome === RepOutcome.REJECTED_REP) {
            audioEngine.playEarcon(EarconKind.REJECTED_REP)
            setActiveCueText(dict.vjumpReasons[ev.reasonCode])
            setActiveCueTone('amber')
          } else {
            audioEngine.playEarcon(EarconKind.TRACKING_PAUSE)
            setActiveCueText(dict.vjumpReasons[ev.reasonCode])
            setActiveCueTone('cyan')
          }
          return overlayStep
        }

        if (res.step.phase === VerticalJumpPhase.WAITING_READINESS) {
          const reason = vjMeas?.calibrationBlockReason ?? null
          if (reason) {
            setActiveCueText(dict.vjumpCalibrationBlockReasons[reason])
            setActiveCueTone('amber')
          } else {
            const cueId = cueForBlockingGate('vertical_jump', res.step.readiness)
            if (cueId) {
              setActiveCueText(dict.cues[cueId])
              setActiveCueTone('amber')
            }
          }
        } else if (res.step.phase === VerticalJumpPhase.STANDING_CALIBRATION) {
          const reason = vjMeas?.calibrationBlockReason ?? null
          setActiveCueText(
            reason ? dict.vjumpCalibrationBlockReasons[reason] : dict.cues.vjump_calib_ready,
          )
          setActiveCueTone(reason ? 'amber' : 'cyan')
        } else if (res.step.phase === VerticalJumpPhase.PAUSED_UNCERTAIN) {
          const cueId: CoachingCueId =
            res.step.trackingPausedReason === 'SECOND_PERSON'
              ? 'cue_second_person'
              : res.step.trackingPausedReason === 'LOW_LIGHT'
                ? 'setup_lighting'
                : 'cue_tracking_paused'
          setActiveCueText(dict.cues[cueId])
          setActiveCueTone('cyan')
        } else if (res.step.phase === VerticalJumpPhase.FLIGHT) {
          setActiveCueText(dict.vjumpPhases.FLIGHT)
          setActiveCueTone('lime')
        }

        return overlayStep
      }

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
          setActiveCueText(dict.cues.situp_calib_done)
          setActiveCueTone('lime')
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
              setActiveCueText(dict.repFastTempoNote)
              setActiveCueTone('cyan')
            } else {
              setActiveCueText(dict.situpReasons[ev.reasonCode])
              setActiveCueTone('lime')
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
            setActiveCueText(dict.situpReasons[ev.reasonCode])
            setActiveCueTone('amber')
            if (arb) {
              audioEngine.speakCue(cueId, dict.cues[cueId], lang)
            }
          } else {
            audioEngine.playEarcon(EarconKind.TRACKING_PAUSE)
            setActiveCueText(dict.situpReasons.TRACKING_LOSS_ABORT)
            setActiveCueTone('cyan')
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
            setActiveCueText(dict.cues[cueId])
            setActiveCueTone('amber')
            if (arb) audioEngine.speakCue(cueId, dict.cues[cueId], lang)
          }
        } else if (res.step.phase === SitupPhase.SUPINE_CALIBRATING) {
          const reason = situpMeas?.calibrationBlockReason ?? null
          setActiveCueText(
            reason ? dict.situpCalibrationBlockReasons[reason] : dict.cues.situp_calib_ready,
          )
          setActiveCueTone(reason ? 'amber' : 'cyan')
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
          setActiveCueText(dict.cues[cueId])
          setActiveCueTone('cyan')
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
        setActiveCueText(dict.cues.calib_done)
        setActiveCueTone('lime')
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
            setActiveCueText(dict.repFastTempoNote)
            setActiveCueTone('cyan')
            if (arb) {
              audioEngine.speakCue('cue_slow_down', dict.cues.cue_slow_down, lang)
            }
          } else {
            setActiveCueText(dict.reasons[ev.reasonCode])
            setActiveCueTone('lime')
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
          setActiveCueText(dict.reasons[ev.reasonCode])
          setActiveCueTone('amber')
          if (arb) {
            audioEngine.speakCue(cueId, dict.cues[cueId], lang)
          }
        } else {
          audioEngine.playEarcon(EarconKind.TRACKING_PAUSE)
          setActiveCueText(dict.reasons.TRACKING_LOSS_ABORT)
          setActiveCueTone('cyan')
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
          setActiveCueText(dict.cues[cueId])
          setActiveCueTone('amber')
          if (arb) audioEngine.speakCue(cueId, dict.cues[cueId], lang)
        }
      } else if (step.phase === SquatPhase.CALIBRATING) {
        setActiveCueText(dict.cues.setup_ready)
        setActiveCueTone('cyan')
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
        setActiveCueText(dict.cues[cueId])
        setActiveCueTone('cyan')
        if (arb) audioEngine.speakCue(cueId, dict.cues[cueId], lang)
      }

      return step
    },
    [
      audioEngine,
      controller,
      dict.cues,
      dict.reasons,
      dict.repFastTempoNote,
      dict.situpCalibrationBlockReasons,
      dict.situpReasons,
      dict.vjumpCalibrationBlockReasons,
      dict.vjumpConfidenceLevels,
      dict.vjumpPhases.FLIGHT,
      dict.vjumpReasons,
      lang,
      startPreWorkoutCountdown,
    ],
  )

  const handleSelectExercise = async (targetId: 'squat' | 'situp' | 'vertical_jump') => {
    const state = controller.getState()
    if (state.source !== null || pendingVideoFile !== null || state.exerciseId === targetId) return
    clearPreWorkoutCountdown()
    if (targetId === 'squat') {
      controller.setExerciseModule(squatExerciseModule)
      setActiveCueText(dict.cues.waiting_camera)
      setActiveCueTone('default')
      return
    }
    setLoadingExercise(true)
    setLoadingTargetId(targetId)
    try {
      const mod = await defaultExerciseRegistry.load(targetId)
      controller.setExerciseModule(mod)
      if (targetId === 'vertical_jump') {
        controller.setMode(WorkoutMode.UNLIMITED)
        setActiveCueText(dict.cues.vjump_calib_ready)
      } else {
        setActiveCueText(dict.cues.situp_calib_ready)
      }
      setActiveCueTone('default')
    } catch {
      showToast(dict.cameraErrors.UNKNOWN)
    } finally {
      setLoadingExercise(false)
      setLoadingTargetId(null)
    }
  }

  const handleStartWebcam = () => {
    clearPreWorkoutCountdown()
    setPendingVideoFile(null)
    setEphemeralVideo(null)
    setCameraReacquiring(false)
    setVideoAspect('landscape')
    const exId = controller.getExerciseId()
    controller.startSession(
      'webcam',
      exId === 'vertical_jump' ? WorkoutMode.UNLIMITED : viewState.mode,
      Date.now(),
      performance.now(),
    )
    setActiveCueText(
      exId === 'vertical_jump'
        ? dict.cues.vjump_calib_ready
        : exId === 'situp'
          ? dict.cues.situp_calib_ready
          : dict.cues.setup_ready,
    )
    setActiveCueTone('default')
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
      setActiveCueText(null)
      setActiveCueTone('default')
      setActiveTab('results')
      return
    }

    setEphemeralVideo(null)
    setPendingVideoFile(file)
    setActiveCueText(dict.uploadAnalyzingTitle)
    setActiveCueTone('cyan')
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
      setActiveCueText(null)
      setActiveCueTone('default')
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
    setActiveCueText(null)
    setActiveCueTone('default')
    showToast(dict.uploadCancelledToast)
  }, [dict.uploadCancelledToast, showToast])

  const handleStopWithoutSave = () => {
    clearPreWorkoutCountdown()
    void wakeLock.release()
    controller.stopWithoutSave(performance.now())
    setPendingVideoFile(null)
    setCameraReacquiring(false)
    setActiveCueText(null)
    setActiveCueTone('default')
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
      clearPreWorkoutCountdown()
      void wakeLock.release()
      controller.pauseSession('manual', Date.now(), performance.now())
    }
  }

  const handleRecalibrate = () => {
    clearPreWorkoutCountdown()
    controller.recalibrate(performance.now())
    const exId = controller.getExerciseId()
    setActiveCueText(
      exId === 'vertical_jump'
        ? dict.cues.vjump_calib_ready
        : exId === 'situp'
          ? dict.cues.situp_calib_ready
          : dict.cues.setup_ready,
    )
    setActiveCueTone('cyan')
  }

  const handleRestartCount = () => {
    clearPreWorkoutCountdown()
    audioEngine.stopSpeech()
    void wakeLock.release()
    controller.restartCount(Date.now(), performance.now())
    if (viewState.source === 'webcam' && viewState.cameraStreamReleased) {
      setCameraReacquiring(true)
      setReacquireToken((prev) => prev + 1)
    }
    const exId = controller.getExerciseId()
    setActiveCueText(
      exId === 'vertical_jump'
        ? dict.cues.vjump_calib_ready
        : exId === 'situp'
          ? dict.cues.situp_calib_ready
          : dict.cues.setup_ready,
    )
    setActiveCueTone('default')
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
  const isVerticalJump = exerciseId === 'vertical_jump'
  const situpMeas = isSitupMeasurements(measurements) ? measurements : null
  const vjMeas = isVerticalJumpMeasurements(measurements) ? measurements : null
  const romPct = Math.min(100, Math.round(romProgress * 100))
  const phaseLabel = isVerticalJump
    ? (dict.vjumpPhases[phase as VerticalJumpPhase] ?? phase)
    : isSitup
      ? (dict.situpPhases[phase as SitupPhase] ?? phase)
      : (dict.phases[phase as SquatPhase] ?? phase)
  const phaseBadgeTone = isVerticalJump
    ? phase === VerticalJumpPhase.FLIGHT || phase === VerticalJumpPhase.LANDING_VALIDATED
      ? 'lime'
      : phase === VerticalJumpPhase.PAUSED_UNCERTAIN ||
          phase === VerticalJumpPhase.STANDING_CALIBRATION
        ? 'cyan'
        : phase === VerticalJumpPhase.WAITING_READINESS
          ? 'amber'
          : ''
    : isSitup
      ? phase === SitupPhase.TOP_VALIDATED || phase === SitupPhase.READY_SUPINE
        ? 'lime'
        : phase === SitupPhase.PAUSED_UNCERTAIN || phase === SitupPhase.SUPINE_CALIBRATING
          ? 'cyan'
          : phase === SitupPhase.WAITING_READINESS
            ? 'amber'
            : ''
      : phase === SquatPhase.BOTTOM_VALIDATED || phase === SquatPhase.READY_STANDING
        ? 'lime'
        : phase === SquatPhase.PAUSED_UNCERTAIN || phase === SquatPhase.CALIBRATING
          ? 'cyan'
          : phase === SquatPhase.UNREADY
            ? 'amber'
            : ''

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-mark" aria-hidden="true">
            {lang === 'ta' ? 'ஒ' : 'O'}
          </div>
          <div className="brand-text">
            <span className="brand-title">{dict.brandName}</span>
            <span className="brand-sub">{dict.brandSubtitle}</span>
          </div>
        </div>

        <div className="topbar-actions">
          <span className="privacy-pill">{dict.privacyBadge}</span>
          <button
            type="button"
            className={`chip-btn ${!muted ? 'active' : ''}`}
            onClick={handleToggleMute}
            aria-pressed={!muted}
          >
            {muted ? dict.audioMuted : dict.audioOn}
          </button>
          <button type="button" className="chip-btn" onClick={handleToggleLang}>
            {dict.langSwitchLabel}
          </button>
        </div>
      </header>

      <nav className="nav-tabs" aria-label="Primary">
        <div className="tab-group" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'workout'}
            className={`tab-btn ${activeTab === 'workout' ? 'active' : ''}`}
            onClick={() => setActiveTab('workout')}
          >
            {dict.navWorkout}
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
        </div>

        {activeTab === 'workout' && (
          <div className="nav-options-row">
            <div className="mode-group" aria-label={dict.exerciseLabel}>
              <span className="mode-label">{dict.exerciseLabel}:</span>
              <button
                type="button"
                className={`chip-btn ${exerciseId === 'squat' ? 'active' : ''}`}
                disabled={source !== null || pendingVideoFile !== null || loadingExercise}
                aria-pressed={exerciseId === 'squat'}
                onClick={() => void handleSelectExercise('squat')}
              >
                {dict.exerciseSquat}
              </button>
              <button
                type="button"
                className={`chip-btn ${exerciseId === 'situp' ? 'active' : ''}`}
                disabled={source !== null || pendingVideoFile !== null || loadingExercise}
                aria-pressed={exerciseId === 'situp'}
                onClick={() => void handleSelectExercise('situp')}
              >
                {loadingExercise && loadingTargetId === 'situp'
                  ? dict.loadingExercise
                  : dict.exerciseSitup}
              </button>
              <button
                type="button"
                className={`chip-btn ${exerciseId === 'vertical_jump' ? 'active' : ''}`}
                disabled={source !== null || pendingVideoFile !== null || loadingExercise}
                aria-pressed={exerciseId === 'vertical_jump'}
                onClick={() => void handleSelectExercise('vertical_jump')}
              >
                {loadingExercise && loadingTargetId === 'vertical_jump'
                  ? dict.loadingVerticalJump
                  : dict.exerciseVerticalJump}
              </button>
            </div>

            <div className="mode-group" aria-label={dict.modeLabel}>
              <span className="mode-label">{dict.modeLabel}:</span>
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
                  className={`chip-btn ${mode === m ? 'active' : ''}`}
                  disabled={
                    source !== null ||
                    pendingVideoFile !== null ||
                    (isVerticalJump && m !== WorkoutMode.UNLIMITED)
                  }
                  title={
                    isVerticalJump && m !== WorkoutMode.UNLIMITED
                      ? dict.vjumpUnlimitedOnlyNote
                      : undefined
                  }
                  onClick={() => controller.setMode(m)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="mode-group" aria-label={dict.cameraFacingLabel}>
              <span className="mode-label">{dict.cameraFacingLabel}:</span>
              <button
                type="button"
                className={`chip-btn ${cameraFacing === 'user' ? 'active' : ''}`}
                disabled={pendingVideoFile !== null || cameraReacquiring}
                aria-pressed={cameraFacing === 'user'}
                onClick={() => setCameraFacing('user')}
              >
                {dict.cameraFront}
              </button>
              <button
                type="button"
                className={`chip-btn ${cameraFacing === 'environment' ? 'active' : ''}`}
                disabled={pendingVideoFile !== null || cameraReacquiring}
                aria-pressed={cameraFacing === 'environment'}
                onClick={() => setCameraFacing('environment')}
              >
                {dict.cameraRear}
              </button>
            </div>
          </div>
        )}
      </nav>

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

      {activeTab === 'results' ? (
        <SessionResultsView
          session={selectedSession}
          history={sessions}
          athleteName={athleteName}
          dict={dict}
          sourceVideoFile={
            selectedSession && ephemeralVideo?.sessionId === selectedSession.sessionId
              ? ephemeralVideo.file
              : null
          }
          onSelectSession={(nextSession) => {
            setSelectedSession(nextSession)
            setEphemeralVideo((prev) => (prev && prev.sessionId === nextSession.sessionId ? prev : null))
          }}
          onChangeAthleteName={handleChangeAthleteName}
          onExportJson={handleExportJson}
          onDeleteAll={() => void handleDeleteAll()}
          onNewWorkout={() => {
            setEphemeralVideo(null)
            setActiveTab('workout')
          }}
        />
      ) : (
        <main className="workout-grid">
          <section className="stage-card" aria-label={dict.heroTitle}>
            <div
              className={`stage-viewport ${
                !source && !pendingVideoFile ? 'is-empty' : `is-live aspect-${videoAspect}`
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

              {!pendingVideoFile && source === 'webcam' && !cameraError && !cameraStreamReleased && preWorkoutCountdown !== null && (
                <div className="vjump-countdown-overlay" role="status" aria-live="assertive">
                  <div className="vjump-countdown-num tabular">
                    {preWorkoutCountdown === 'GO' ? dict.vjumpCountdownGo : preWorkoutCountdown}
                  </div>
                  <div className="vjump-countdown-label">{dict.vjumpCountdownLabel}</div>
                </div>
              )}

              {!pendingVideoFile && source === 'webcam' && !cameraError && !cameraStreamReleased && (
                <div className="stage-top-badges">
                  <span className={`phase-badge ${phaseBadgeTone}`}>
                    <span className="phase-dot" aria-hidden="true" />
                    {modelLoading
                      ? dict.loadingModel
                      : cameraReacquiring
                        ? dict.cameraReacquiring
                        : phaseLabel}
                  </span>
                  {delegate !== 'NONE' && (
                    <span className="phase-badge tabular">
                      {delegate}
                      {telemetry.measuredFps > 0 ? ` · ${telemetry.measuredFps.toFixed(0)} fps` : ''}
                    </span>
                  )}
                </div>
              )}

              {!pendingVideoFile && source === 'webcam' && !cameraError && cameraStreamReleased && (
                <div className="stage-empty" role="status">
                  <span className="status-tag">{dict.cameraFacingLabel}</span>
                  <p>{cameraReacquiring ? dict.cameraReacquiring : dict.cameraReleasedBackgroundNotice}</p>
                  <div className="stage-cta-row">
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={cameraReacquiring}
                      onClick={handleTogglePause}
                    >
                      {cameraReacquiring ? dict.cameraReacquiring : dict.btnResume}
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

              {!source && !pendingVideoFile && (
                <div className="stage-empty">
                  <h1>
                    {isVerticalJump
                      ? dict.vjumpHeroTitle
                      : isSitup
                        ? dict.situpHeroTitle
                        : dict.heroTitle}
                  </h1>
                  <p>
                    {isVerticalJump
                      ? dict.vjumpHeroLead
                      : isSitup
                        ? dict.situpHeroLead
                        : dict.heroLead}
                  </p>
                  <div className="stage-cta-row">
                    <button type="button" className="btn-primary" onClick={handleStartWebcam}>
                      {dict.startCamera}
                    </button>
                    <label className="btn-secondary file-btn-label">
                      {dict.testVideoBtn}
                      <input
                        className="sr-only-input"
                        type="file"
                        accept="video/*"
                        onChange={handleSelectLocalVideo}
                      />
                    </label>
                  </div>
                  <p className="muted-note">{dict.testVideoNote}</p>
                  <div className="upload-guide">
                    <strong className="upload-guide-title">{dict.uploadGuideTitle}</strong>
                    <ul className="upload-guide-list">
                      {(isVerticalJump
                        ? dict.vjumpUploadGuideSteps
                        : isSitup
                          ? dict.situpUploadGuideSteps
                          : dict.uploadGuideSteps
                      ).map((stepText) => (
                        <li key={stepText}>{stepText}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {cameraError && (
                <div className="stage-empty" role="alert">
                  <span className="status-tag coral">Camera</span>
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
                      {dict.btnRetryCamera}
                    </button>
                    <button type="button" className="btn-secondary" onClick={handleStopWithoutSave}>
                      {dict.stopCamera}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="cue-bar" aria-live="polite">
              <span className={`cue-text ${activeCueTone}`}>
                {activeCueText ??
                  (isVerticalJump
                    ? dict.cues.vjump_calib_ready
                    : isSitup
                      ? dict.cues.situp_calib_ready
                      : dict.cues.waiting_camera)}
              </span>
              {!isSitup && !isVerticalJump && kneeAngleDeg !== null && (
                <span className="status-tag tabular">{Math.round(kneeAngleDeg)}°</span>
              )}
              {isSitup && situpMeas?.trunkElevationDeg !== null && situpMeas?.trunkElevationDeg !== undefined && (
                <span className="status-tag tabular">
                  +{Math.round(situpMeas.trunkElevationDeg)}°
                </span>
              )}
              {isVerticalJump && vjMeas?.lastEstimatedHeightCm != null && (
                <span className="status-tag lime tabular">
                  {vjMeas.lastEstimatedHeightCm}
                  {vjMeas.lastUncertaintyCm != null ? ` ± ${vjMeas.lastUncertaintyCm}` : ''} cm
                </span>
              )}
            </div>
          </section>

          <aside className="rail">
            <section className="panel" aria-label={dict.validRepsLabel}>
              <div className="counter-hero">
                <div>
                  <div className="valid-counter-label">{dict.validRepsLabel}</div>
                  <div className="valid-counter-value tabular">{validReps}</div>
                </div>
                <div className="timer-box">
                  <div className="timer-label">
                    {remainingMs !== null ? dict.timeLeftLabel : dict.elapsedLabel}
                  </div>
                  <div
                    className={`timer-value tabular ${
                      remainingMs !== null && remainingMs <= 5000 && remainingMs > 0 ? 'urgent' : ''
                    }`}
                  >
                    {formatClock(remainingMs ?? elapsedActiveMs)}
                  </div>
                </div>
              </div>

              <div className="sub-counters">
                <div className="sub-stat">
                  <span className="sub-stat-label">{dict.rejectedLabel}</span>
                  <span className="sub-stat-value amber tabular">{invalidReps}</span>
                </div>
                <div className="sub-stat">
                  <span className="sub-stat-label">{dict.unscoredLabel}</span>
                  <span className="sub-stat-value cyan tabular">{unscoredCount}</span>
                </div>
              </div>

              <div className="rom-block">
                <div className="rom-header">
                  <span>
                    {isVerticalJump
                      ? dict.vjumpFlightGaugeLabel
                      : isSitup
                        ? dict.situpRomGaugeLabel
                        : dict.depthGaugeLabel}
                  </span>
                  <span className="tabular">{romPct}%</span>
                </div>
                <div className="progress-track">
                  <div
                    className={`progress-fill ${
                      romPct >= 96 ? 'lime' : romPct >= 45 ? '' : 'amber'
                    }`}
                    style={{ width: `${romPct}%` }}
                  />
                </div>
              </div>

              {isVerticalJump && (
                <div className="telemetry-grid" style={{ marginTop: 12 }}>
                  <div className="telemetry-cell">
                    <span>{dict.vjumpEstimatedHeightLabel}</span>
                    <strong className="tabular lime">
                      {vjMeas?.lastEstimatedHeightCm != null
                        ? `${vjMeas.lastEstimatedHeightCm}${vjMeas.lastUncertaintyCm != null ? ` ± ${vjMeas.lastUncertaintyCm}` : ''} cm`
                        : '—'}
                    </strong>
                  </div>
                  <div className="telemetry-cell">
                    <span>{dict.vjumpBestHeightLabel}</span>
                    <strong className="tabular">
                      {vjMeas?.bestEstimatedHeightCm != null
                        ? `${vjMeas.bestEstimatedHeightCm} cm`
                        : '—'}
                    </strong>
                  </div>
                  <div className="telemetry-cell">
                    <span>{dict.vjumpConfidenceLabel}</span>
                    <strong>
                      {vjMeas?.lastConfidenceTier
                        ? dict.vjumpConfidenceLevels[vjMeas.lastConfidenceTier]
                        : '—'}
                    </strong>
                  </div>
                  <div className="telemetry-cell">
                    <span>{dict.vjumpFlightDurationLabel}</span>
                    <strong className="tabular">
                      {vjMeas?.liveFlightDurationMs != null
                        ? `${vjMeas.liveFlightDurationMs} ms`
                        : '—'}
                    </strong>
                  </div>
                </div>
              )}

              {source && (
                <>
                  <div className="controls-grid" style={{ marginTop: 14 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={handleTogglePause}
                    >
                      {manualPaused ? dict.btnResume : dict.btnPause}
                    </button>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => void finishAndSave()}
                    >
                      {dict.btnFinish}
                    </button>
                    <button type="button" className="btn-secondary" onClick={handleRecalibrate}>
                      {dict.btnRecalibrate}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      title={dict.restartCountHint}
                      onClick={handleRestartCount}
                    >
                      {dict.btnReset}
                    </button>
                    {source === 'webcam' && (
                      <button
                        type="button"
                        className="btn-secondary span-2"
                        aria-label={dict.cameraSwitchAria}
                        disabled={cameraReacquiring || modelLoading}
                        onClick={handleSwitchCameraFacing}
                      >
                        {dict.cameraFacingLabel}:{' '}
                        {cameraFacing === 'user' ? dict.cameraFront : dict.cameraRear}
                        {' → '}
                        {cameraFacing === 'user' ? dict.cameraRear : dict.cameraFront}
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
                  <p className="muted-note" style={{ marginTop: 8 }}>
                    {dict.restartCountHint}
                  </p>
                </>
              )}
            </section>

            <ReadinessChecklist
              readiness={readiness}
              calibrationProgress={calibrationProgress}
              isCalibrated={isCalibrated}
              exerciseId={exerciseId}
              situpCalibrationBlockReason={situpMeas?.calibrationBlockReason ?? null}
              vjumpCalibrationBlockReason={vjMeas?.calibrationBlockReason ?? null}
              dict={dict}
            />

            <section className="panel">
              <h2 className="panel-title" style={{ marginBottom: 10 }}>
                {dict.guideTitle}
              </h2>
              <div className="guide-card">
                <SetupGuideSvg exerciseId={exerciseId} />
                <ul className="guide-list">
                  <li>
                    {isVerticalJump
                      ? dict.vjumpGuideTip1
                      : isSitup
                        ? dict.situpGuideTip1
                        : dict.guideTip1}
                  </li>
                  <li>
                    {isVerticalJump
                      ? dict.vjumpGuideTip2
                      : isSitup
                        ? dict.situpGuideTip2
                        : dict.guideTip2}
                  </li>
                  <li>
                    {isVerticalJump
                      ? dict.vjumpGuideTip3
                      : isSitup
                        ? dict.situpGuideTip3
                        : dict.guideTip3}
                  </li>
                </ul>
              </div>
            </section>

            <section className="panel">
              <details className="telemetry-details">
                <summary>{dict.telemetryToggle}</summary>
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
                  {isVerticalJump ? (
                    <>
                      <div className="telemetry-cell">
                        <span>{dict.angleLabel}</span>
                        <strong className="tabular">
                          {vjMeas?.kneeAngleDeg != null ? `${vjMeas.kneeAngleDeg.toFixed(1)}°` : '—'}
                        </strong>
                      </div>
                      <div className="telemetry-cell">
                        <span>{dict.vjumpCameraTiltLabel}</span>
                        <strong className="tabular">
                          {vjMeas?.cameraTiltDeg != null ? `${vjMeas.cameraTiltDeg.toFixed(1)}°` : '—'}
                        </strong>
                      </div>
                    </>
                  ) : isSitup ? (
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
                    <strong>
                      {source ? `${activeLeg} · ${viewpoint}` : '—'}
                    </strong>
                  </div>
                </div>
              </details>
            </section>
          </aside>
        </main>
      )}
    </div>
  )
}
