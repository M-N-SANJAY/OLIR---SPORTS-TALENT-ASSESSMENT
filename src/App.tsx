import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import {
  computeSessionMetrics,
  formatClock,
  type StoredWorkoutSession,
} from './analytics/sessionMetrics'
import { AudioEngine } from './coaching/audioEngine'
import { CoachingArbiter } from './coaching/coachingArbiter'
import { CuePriority, EarconKind, type CoachingCueId } from './coaching/phraseCatalog'
import { DEFAULT_SQUAT_PROTOCOL } from './exercises/squat/squatProtocol'
import { SquatStateMachine } from './exercises/squat/squatStateMachine'
import {
  DistanceFeedback,
  ReadinessGateId,
  RepOutcome,
  RepReasonCode,
  SquatPhase,
  WorkoutMode,
  type RuntimeTelemetry,
  type SquatStepResult,
} from './exercises/types'
import { en } from './i18n/en'
import { ta } from './i18n/ta'
import type { Language } from './i18n/types'
import { resolveVerificationStatus } from './integrity/sessionContinuity'
import {
  clearAllLocalData,
  clearDraft,
  listSessions,
  loadDraft,
  loadSettings,
  saveDraft,
  saveSession,
  saveSettings,
} from './storage/sessionStore'
import { PoseStageCanvas } from './ui/PoseStageCanvas'
import { ReadinessChecklist } from './ui/ReadinessChecklist'
import { SessionResultsView } from './ui/SessionResultsView'
import { SetupGuideSvg } from './ui/SetupGuideSvg'
import type { CameraErrorCode, StageUiSnapshot } from './ui/stageTypes'

const EMPTY_TELEMETRY: RuntimeTelemetry = {
  activeDelegate: 'NONE',
  measuredFps: 0,
  meanInferenceMs: 0,
  p95InferenceMs: 0,
  processedFrames: 0,
  poseDetectedFrames: 0,
  trackingAvailabilityPct: 0,
}

function durationForMode(mode: WorkoutMode): number | null {
  if (mode === WorkoutMode.TIMED_30) return 30_000
  if (mode === WorkoutMode.TIMED_60) return 60_000
  return null
}

function cueForBlockingGate(step: SquatStepResult): CoachingCueId | null {
  const gate = step.readiness.primaryBlockingGate
  if (gate === ReadinessGateId.SINGLE_ATHLETE_FOREGROUND) return 'cue_second_person'
  if (gate === ReadinessGateId.CONFIDENCE_AND_LIGHTING_OK) {
    return step.readiness.lightingLow ? 'setup_lighting' : 'cue_tracking_paused'
  }
  if (gate === ReadinessGateId.DISTANCE_OK) {
    return step.readiness.distanceFeedback === DistanceFeedback.TOO_CLOSE
      ? 'setup_move_back'
      : 'setup_move_closer'
  }
  if (gate === ReadinessGateId.FULL_BODY_FRAMED || gate === ReadinessGateId.PERSON_DETECTED) {
    return 'setup_frame_full'
  }
  return null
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
  const [lang, setLang] = useState<Language>('en')
  const [muted, setMuted] = useState(false)
  const [athleteName, setAthleteName] = useState('')
  const [activeTab, setActiveTab] = useState<'workout' | 'results'>('workout')
  const [mode, setMode] = useState<WorkoutMode>(WorkoutMode.UNLIMITED)

  const [source, setSource] = useState<'webcam' | 'local_video' | null>(null)
  const [videoFileUrl, setVideoFileUrl] = useState<string | null>(null)
  const [modelLoading, setModelLoading] = useState(false)
  const [delegate, setDelegate] = useState<'GPU' | 'CPU' | 'NONE'>('NONE')
  const [cameraError, setCameraError] = useState<CameraErrorCode | null>(null)
  const [manualPaused, setManualPaused] = useState(false)
  const [visibilityNotice, setVisibilityNotice] = useState(false)

  const [snapshot, setSnapshot] = useState<StageUiSnapshot | null>(null)
  const [activeCueText, setActiveCueText] = useState<string | null>(null)
  const [activeCueTone, setActiveCueTone] = useState<'default' | 'lime' | 'amber' | 'cyan'>('default')
  const [elapsedMs, setElapsedMs] = useState(0)

  const [sessions, setSessions] = useState<StoredWorkoutSession[]>([])
  const [selectedSession, setSelectedSession] = useState<StoredWorkoutSession | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const fsmRef = useRef<SquatStateMachine>(new SquatStateMachine(DEFAULT_SQUAT_PROTOCOL))
  const arbiterRef = useRef<CoachingArbiter>(new CoachingArbiter())
  const audioRef = useRef<AudioEngine>(new AudioEngine(false))
  const telemetrySinkRef = useRef<RuntimeTelemetry>(EMPTY_TELEMETRY)
  const startedWallRef = useRef<number | null>(null)
  const startedPerfRef = useRef<number | null>(null)
  const tabHiddenCountRef = useRef(0)
  const prevCalibratedRef = useRef(false)
  const lastCountdownSecRef = useRef<number | null>(null)
  const elapsedRef = useRef(0)

  const dict = lang === 'ta' ? ta : en

  // Sync <html lang="..."> so Anek Tamil / Anek Latin apply automatically.
  useEffect(() => {
    document.documentElement.lang = lang
    document.title = `${dict.brandName} — ${dict.brandSubtitle}`
  }, [lang, dict.brandName, dict.brandSubtitle])

  useEffect(() => {
    audioRef.current.setMuted(muted)
  }, [muted])

  // Load persisted settings, session history, and any interrupted draft.
  useEffect(() => {
    let active = true
    void (async () => {
      const [settings, savedSessions, draft] = await Promise.all([
        loadSettings(),
        listSessions(),
        loadDraft(),
      ])
      if (!active) return
      setLang(settings.language)
      setMuted(settings.muted)
      setAthleteName(settings.athleteName)
      setSessions(savedSessions)
      if (savedSessions.length > 0) setSelectedSession(savedSessions[0])
      if (draft && draft.attempts.length > 0) {
        const recovered: StoredWorkoutSession = {
          sessionId: `draft-${Date.now()}`,
          athleteName: settings.athleteName,
          exerciseId: 'squat',
          protocolVersion: DEFAULT_SQUAT_PROTOCOL.version,
          mode: draft.mode,
          source: 'webcam',
          startedAtIso: draft.startedAtIso,
          endedAtIso: draft.updatedAtIso,
          workoutDurationMs: draft.elapsedActiveMs,
          verificationStatus: 'LOCAL_RECORDED_AWAITING_SYNC',
          syncState: 'SAVED_LOCAL',
          dataProvenance: 'MEASURED',
          attempts: draft.attempts,
          metrics: computeSessionMetrics(draft.attempts),
          telemetry: EMPTY_TELEMETRY,
          language: settings.language,
        }
        await saveSession(recovered)
        await clearDraft()
        if (!active) return
        const refreshed = await listSessions()
        setSessions(refreshed)
        setSelectedSession(recovered)
        setToast(settings.language === 'ta' ? ta.draftRecoveredNotice : en.draftRecoveredNotice)
      }
    })()

    return () => {
      active = false
    }
  }, [])

  // Persist user settings on change.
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

  const finishAndSave = useCallback(
    async (explicitSource?: 'webcam' | 'local_video' | null) => {
      const currentSource = explicitSource ?? source
      if (!currentSource) return

      const attempts = [...fsmRef.current.getHistory()]
      const metrics = computeSessionMetrics(attempts)
      const nowWall = Date.now()
      const nowPerf = performance.now()
      const startedWall = startedWallRef.current ?? nowWall
      const startedPerf = startedPerfRef.current ?? nowPerf
      const durationMs = Math.max(elapsedRef.current, Math.round(nowPerf - startedPerf))

      const verificationStatus = resolveVerificationStatus(
        {
          source: currentSource,
          startedWallMs: startedWall,
          startedPerfMs: startedPerf,
          tabHiddenCount: tabHiddenCountRef.current,
          streamDisconnected: false,
        },
        nowWall,
        nowPerf,
      )

      const session: StoredWorkoutSession = {
        sessionId:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `olir-${nowWall}`,
        athleteName: athleteName.trim(),
        exerciseId: 'squat',
        protocolVersion: DEFAULT_SQUAT_PROTOCOL.version,
        mode,
        source: currentSource,
        startedAtIso: new Date(startedWall).toISOString(),
        endedAtIso: new Date(nowWall).toISOString(),
        workoutDurationMs: durationMs,
        verificationStatus,
        syncState: 'SAVED_LOCAL',
        dataProvenance: 'MEASURED',
        attempts,
        metrics,
        telemetry: telemetrySinkRef.current,
        language: lang,
      }

      await saveSession(session)
      await clearDraft()
      const updated = await listSessions()
      setSessions(updated)
      setSelectedSession(session)

      audioRef.current.playEarcon(EarconKind.SESSION_DONE)
      audioRef.current.speakCue('session_complete', dict.cues.session_complete, lang)

      setSource(null)
      if (videoFileUrl) {
        URL.revokeObjectURL(videoFileUrl)
        setVideoFileUrl(null)
      }
      setManualPaused(false)
      setActiveTab('results')
      startedWallRef.current = null
      startedPerfRef.current = null
      tabHiddenCountRef.current = 0
      prevCalibratedRef.current = false
      lastCountdownSecRef.current = null
    },
    [athleteName, dict.cues.session_complete, lang, mode, source, videoFileUrl],
  )

  // Handle document visibility auto-pause (REQ-040 non-accusatory continuity).
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && source === 'webcam' && !manualPaused) {
        tabHiddenCountRef.current += 1
        setManualPaused(true)
        setVisibilityNotice(true)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [source, manualPaused])

  // Protect active workout against accidental refresh/close (REQ-021).
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (source && fsmRef.current.getHistory().length > 0) {
        e.preventDefault()
        e.returnValue = dict.confirmLeaveWorkout
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [source, dict.confirmLeaveWorkout])

  // Cleanup audio & object URL on unmount.
  useEffect(() => {
    const audio = audioRef.current
    return () => {
      audio.dispose()
    }
  }, [])

  // Workout timer & spoken final-5-second countdown (REQ-019, REQ-020).
  const isCalibrated = snapshot?.step.baseline !== null && snapshot?.step.baseline !== undefined
  const targetMs = durationForMode(mode)

  useEffect(() => {
    if (!source || manualPaused || !isCalibrated) return
    const id = window.setInterval(() => {
      elapsedRef.current += 250
      const current = elapsedRef.current
      setElapsedMs(current)

      if (targetMs !== null) {
        const remainingMs = Math.max(0, targetMs - current)
        const remainingSec = Math.ceil(remainingMs / 1000)
        if (remainingSec >= 1 && remainingSec <= 5 && remainingSec !== lastCountdownSecRef.current) {
          lastCountdownSecRef.current = remainingSec
          const cueKey = `countdown_${remainingSec}` as CoachingCueId
          audioRef.current.playEarcon(EarconKind.COUNTDOWN_TICK)
          audioRef.current.speakCue(cueKey, dict.cues[cueKey], lang)
          setActiveCueText(dict.cues[cueKey])
          setActiveCueTone('amber')
        }
        if (remainingMs <= 0) {
          window.clearInterval(id)
          void finishAndSave()
        }
      }
    }, 250)
    return () => window.clearInterval(id)
  }, [source, manualPaused, isCalibrated, targetMs, dict.cues, lang, finishAndSave])

  const handleModelStatus = useCallback((loading: boolean, activeDel: 'GPU' | 'CPU' | 'NONE') => {
    setModelLoading(loading)
    setDelegate(activeDel)
  }, [])

  const handleCameraError = useCallback((code: CameraErrorCode | null) => {
    setCameraError(code)
  }, [])

  const handleRepEvent = useCallback(
    (step: SquatStepResult) => {
      const ev = step.event
      if (!ev) return

      const nowMs = performance.now()
      if (ev.outcome === RepOutcome.ACCEPTED_REP) {
        audioRef.current.playEarcon(
          ev.reasonCode === RepReasonCode.VALID_BELOW_PARALLEL
            ? EarconKind.BELOW_PARALLEL
            : EarconKind.VALID_REP,
        )
        setActiveCueText(dict.reasons[ev.reasonCode])
        setActiveCueTone('lime')
      } else if (ev.outcome === RepOutcome.REJECTED_REP) {
        audioRef.current.playEarcon(EarconKind.REJECTED_REP)
        const cueId = cueForRejection(ev.reasonCode)
        const arb = arbiterRef.current.evaluate(
          {
            cueId,
            priority: CuePriority.FORM_CORRECTION,
            timestampMs: nowMs,
            isFormCorrection: true,
            forceSpeak: true,
          },
          { trackingConfident: step.confidence >= 0.5 },
        )
        setActiveCueText(dict.reasons[ev.reasonCode])
        setActiveCueTone('amber')
        if (arb) {
          audioRef.current.speakCue(cueId, dict.cues[cueId], lang)
        }
      } else {
        audioRef.current.playEarcon(EarconKind.TRACKING_PAUSE)
        setActiveCueText(dict.reasons.TRACKING_LOSS_ABORT)
        setActiveCueTone('cyan')
      }

      // Checkpoint draft safely into IndexedDB on every discrete attempt.
      void saveDraft({
        id: 'active_draft',
        mode,
        startedAtIso: new Date(startedWallRef.current ?? Date.now()).toISOString(),
        elapsedActiveMs: elapsedRef.current,
        attempts: [...fsmRef.current.getHistory()],
        updatedAtIso: new Date().toISOString(),
      })
    },
    [dict.cues, dict.reasons, lang, mode],
  )

  const handleSnapshot = useCallback(
    (next: StageUiSnapshot) => {
      setSnapshot(next)
      const nowMs = performance.now()
      const step = next.step

      if (step.baseline !== null && !prevCalibratedRef.current) {
        prevCalibratedRef.current = true
        startedWallRef.current = Date.now()
        startedPerfRef.current = nowMs
        audioRef.current.playEarcon(EarconKind.CALIBRATED)
        audioRef.current.speakCue('calib_done', dict.cues.calib_done, lang)
        setActiveCueText(dict.cues.calib_done)
        setActiveCueTone('lime')
        return
      }

      if (step.event) return

      if (step.phase === SquatPhase.UNREADY) {
        const cueId = cueForBlockingGate(step)
        if (cueId) {
          const arb = arbiterRef.current.evaluate(
            { cueId, priority: CuePriority.SAFETY_FRAME, timestampMs: nowMs },
            { trackingConfident: true },
          )
          setActiveCueText(dict.cues[cueId])
          setActiveCueTone('amber')
          if (arb) audioRef.current.speakCue(cueId, dict.cues[cueId], lang)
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
        const arb = arbiterRef.current.evaluate(
          { cueId, priority: CuePriority.TRACKING, timestampMs: nowMs },
          { trackingConfident: false },
        )
        setActiveCueText(dict.cues[cueId])
        setActiveCueTone('cyan')
        if (arb) audioRef.current.speakCue(cueId, dict.cues[cueId], lang)
      }
    },
    [dict.cues, lang],
  )

  const handleStartWebcam = () => {
    fsmRef.current.resetAll()
    arbiterRef.current.reset()
    telemetrySinkRef.current = EMPTY_TELEMETRY
    elapsedRef.current = 0
    setElapsedMs(0)
    setSnapshot(null)
    setCameraError(null)
    setManualPaused(false)
    setVisibilityNotice(false)
    prevCalibratedRef.current = false
    lastCountdownSecRef.current = null
    tabHiddenCountRef.current = 0
    startedWallRef.current = Date.now()
    startedPerfRef.current = performance.now()
    if (videoFileUrl) {
      URL.revokeObjectURL(videoFileUrl)
      setVideoFileUrl(null)
    }
    setActiveCueText(dict.cues.setup_ready)
    setActiveCueTone('default')
    setActiveTab('workout')
    setSource('webcam')
  }

  const handleSelectLocalVideo = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    fsmRef.current.resetAll()
    arbiterRef.current.reset()
    telemetrySinkRef.current = EMPTY_TELEMETRY
    elapsedRef.current = 0
    setElapsedMs(0)
    setSnapshot(null)
    setCameraError(null)
    setManualPaused(false)
    setVisibilityNotice(false)
    prevCalibratedRef.current = false
    lastCountdownSecRef.current = null
    startedWallRef.current = Date.now()
    startedPerfRef.current = performance.now()
    if (videoFileUrl) URL.revokeObjectURL(videoFileUrl)
    setVideoFileUrl(URL.createObjectURL(file))
    setActiveTab('workout')
    setSource('local_video')
  }

  const handleLocalVideoEnded = useCallback(() => {
    void finishAndSave('local_video')
  }, [finishAndSave])

  const handleStopWithoutSave = () => {
    setSource(null)
    if (videoFileUrl) {
      URL.revokeObjectURL(videoFileUrl)
      setVideoFileUrl(null)
    }
    setManualPaused(false)
    setSnapshot(null)
    setActiveCueText(null)
  }

  const handleRecalibrate = () => {
    fsmRef.current.recalibrate()
    prevCalibratedRef.current = false
    arbiterRef.current.reset()
    setActiveCueText(dict.cues.setup_ready)
    setActiveCueTone('cyan')
  }

  const handleResetCounts = () => {
    fsmRef.current.resetAll()
    prevCalibratedRef.current = false
    arbiterRef.current.reset()
    elapsedRef.current = 0
    setElapsedMs(0)
    lastCountdownSecRef.current = null
    setActiveCueText(dict.cues.setup_ready)
    setActiveCueTone('default')
    void clearDraft()
  }

  const handleExportJson = (session: StoredWorkoutSession) => {
    const blob = new Blob([JSON.stringify(session, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `olir-squat-${session.sessionId.slice(0, 8)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleDeleteAll = async () => {
    if (!window.confirm(dict.deleteConfirm)) return
    await clearAllLocalData()
    setSessions([])
    setSelectedSession(null)
    setAthleteName('')
    showToast(dict.deletedToast)
  }

  const step = snapshot?.step ?? null
  const telemetry = snapshot?.telemetry ?? EMPTY_TELEMETRY
  const validReps = step?.validReps ?? 0
  const invalidReps = step?.invalidReps ?? 0
  const unscoredCount = step?.unscoredCount ?? 0
  const romPct = Math.min(100, Math.round((step?.romProgress ?? 0) * 100))
  const remainingMs = targetMs !== null ? Math.max(0, targetMs - elapsedMs) : null
  const phase = step?.phase ?? SquatPhase.UNREADY

  const phaseBadgeTone =
    phase === SquatPhase.BOTTOM_VALIDATED || phase === SquatPhase.READY_STANDING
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
                disabled={source !== null}
                onClick={() => setMode(m)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </nav>

      {toast && (
        <div className="notice-banner" role="status">
          {toast}
        </div>
      )}
      {visibilityNotice && source === 'webcam' && (
        <div className="notice-banner cyan" role="status">
          {dict.cameraPausedVisibility}
        </div>
      )}
      {source === 'local_video' && (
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
          onSelectSession={setSelectedSession}
          onChangeAthleteName={handleChangeAthleteName}
          onExportJson={handleExportJson}
          onDeleteAll={() => void handleDeleteAll()}
          onNewWorkout={() => setActiveTab('workout')}
        />
      ) : (
        <main className="workout-grid">
          <section className="stage-card" aria-label={dict.heroTitle}>
            <div className="stage-viewport">
              {source && (
                <PoseStageCanvas
                  source={source}
                  videoFileUrl={videoFileUrl}
                  manualPaused={manualPaused}
                  fsmRef={fsmRef}
                  onModelStatus={handleModelStatus}
                  onCameraError={handleCameraError}
                  onSnapshot={handleSnapshot}
                  onRepEvent={handleRepEvent}
                  onLocalVideoEnded={handleLocalVideoEnded}
                  telemetrySinkRef={telemetrySinkRef}
                />
              )}

              {source && !cameraError && (
                <div className="stage-top-badges">
                  <span className={`phase-badge ${phaseBadgeTone}`}>
                    <span className="phase-dot" aria-hidden="true" />
                    {modelLoading ? dict.loadingModel : dict.phases[phase]}
                  </span>
                  {delegate !== 'NONE' && (
                    <span className="phase-badge tabular">
                      {delegate}
                      {telemetry.measuredFps > 0 ? ` · ${telemetry.measuredFps.toFixed(0)} fps` : ''}
                    </span>
                  )}
                </div>
              )}

              {!source && (
                <div className="stage-empty">
                  <h1>{dict.heroTitle}</h1>
                  <p>{dict.heroLead}</p>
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
                </div>
              )}

              {cameraError && (
                <div className="stage-empty" role="alert">
                  <span className="status-tag coral">Camera</span>
                  <p>{dict.cameraErrors[cameraError]}</p>
                  <div className="stage-cta-row">
                    <button type="button" className="btn-primary" onClick={handleStartWebcam}>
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
                {activeCueText ?? dict.cues.waiting_camera}
              </span>
              {step?.kneeAngleDeg !== null && step?.kneeAngleDeg !== undefined && (
                <span className="status-tag tabular">{Math.round(step.kneeAngleDeg)}°</span>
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
                    {formatClock(remainingMs ?? elapsedMs)}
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
                  <span>{dict.depthGaugeLabel}</span>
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

              {source && (
                <div className="controls-grid" style={{ marginTop: 14 }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setVisibilityNotice(false)
                      setManualPaused((p) => !p)
                    }}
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
                  <button type="button" className="btn-secondary" onClick={handleResetCounts}>
                    {dict.btnReset}
                  </button>
                  <button
                    type="button"
                    className="btn-danger span-2"
                    onClick={handleStopWithoutSave}
                  >
                    {dict.stopCamera}
                  </button>
                </div>
              )}
            </section>

            <ReadinessChecklist
              readiness={step?.readiness ?? null}
              calibrationProgress={step?.calibrationProgress ?? 0}
              isCalibrated={isCalibrated}
              dict={dict}
            />

            <section className="panel">
              <h2 className="panel-title" style={{ marginBottom: 10 }}>
                {dict.guideTitle}
              </h2>
              <div className="guide-card">
                <SetupGuideSvg />
                <ul className="guide-list">
                  <li>{dict.guideTip1}</li>
                  <li>{dict.guideTip2}</li>
                  <li>{dict.guideTip3}</li>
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
                  <div className="telemetry-cell">
                    <span>{dict.angleLabel}</span>
                    <strong className="tabular">
                      {step?.kneeAngleDeg != null ? `${step.kneeAngleDeg.toFixed(1)}°` : '—'}
                    </strong>
                  </div>
                  <div className="telemetry-cell">
                    <span>{dict.descentRatioLabel}</span>
                    <strong className="tabular">
                      {step?.descentRatio != null ? step.descentRatio.toFixed(2) : '—'}
                    </strong>
                  </div>
                  <div className="telemetry-cell">
                    <span>
                      {dict.activeLegLabel} / {dict.viewpointLabel}
                    </span>
                    <strong>
                      {step ? `${step.activeLeg} · ${step.viewpoint}` : '—'}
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
