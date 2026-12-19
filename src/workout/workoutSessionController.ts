import {
  computeSessionMetrics,
  type SessionSummaryMetrics,
  type StoredWorkoutSession,
} from '../analytics/sessionMetrics'
import { CoachingArbiter } from '../coaching/coachingArbiter'
import {
  isExerciseModule,
  type ExerciseAttemptBase,
  type ExerciseEngineStep,
  type ExerciseId,
  type ExerciseModule,
  type LiveExerciseEngine,
} from '../exercises/contract'
import {
  createSquatExerciseModule,
  isSquatMeasurements,
  squatExerciseModule,
  type SquatMeasurements,
} from '../exercises/squat/squatExerciseModule'
import {
  ActiveLeg,
  SquatPhase,
  ViewpointKind,
  WorkoutMode,
  type ExerciseProtocolConfig,
  type PoseFrameInput,
  type ReadinessEvaluation,
  type RepAttemptRecord,
  type RuntimeTelemetry,
  type StandingBaseline,
} from '../exercises/types'
import type { Language } from '../i18n/types'
import { resolveVerificationStatus } from '../integrity/sessionContinuity'
import type { SessionStore } from '../storage/sessionStore'
import type { CameraErrorCode } from '../ui/stageTypes'

export const EMPTY_TELEMETRY: RuntimeTelemetry = {
  activeDelegate: 'NONE',
  measuredFps: 0,
  meanInferenceMs: 0,
  p95InferenceMs: 0,
  processedFrames: 0,
  poseDetectedFrames: 0,
  trackingAvailabilityPct: 0,
}

export type WorkoutLifecycle = 'idle' | 'calibrating' | 'active' | 'paused' | 'error'

export interface WorkoutViewState<
  TPhase extends string = SquatPhase,
  TAttempt extends ExerciseAttemptBase = RepAttemptRecord,
  TMeasurement = SquatMeasurements,
> {
  sessionId: string
  attemptGeneration: number
  frameEpoch: number
  exerciseId: ExerciseId
  protocolVersion: string
  source: 'webcam' | 'local_video' | null
  lifecycle: WorkoutLifecycle
  mode: WorkoutMode
  manualPaused: boolean
  visibilityPaused: boolean
  cameraError: CameraErrorCode | null
  cameraStreamReleased: boolean
  phase: TPhase
  isCalibrated: boolean
  calibrationProgress: number
  readiness: ReadinessEvaluation | null
  validReps: number
  invalidReps: number
  unscoredCount: number
  attempts: readonly TAttempt[]
  liveMetrics: SessionSummaryMetrics
  elapsedActiveMs: number
  remainingMs: number | null
  countdownSec: number | null
  romProgress: number
  kneeAngleDeg: number | null
  descentRatio: number | null
  activeLeg: ActiveLeg
  viewpoint: ViewpointKind
  measurements: TMeasurement | null
  trackingPausedReason: ExerciseEngineStep['trackingPausedReason']
  telemetry: RuntimeTelemetry
}

export interface ProcessFrameResult<
  TMeasurement = SquatMeasurements,
  TAttempt extends ExerciseAttemptBase = RepAttemptRecord,
  TBaseline = StandingBaseline,
  TPhase extends string = SquatPhase,
> {
  accepted: boolean
  step: ExerciseEngineStep<TMeasurement, TAttempt, TBaseline, TPhase> | null
  newlyCalibrated: boolean
  repEvent: TAttempt | null
}

export interface TimerTickResult {
  countdownSec: number | null
  shouldAutoFinish: boolean
}

export function durationForMode(mode: WorkoutMode): number | null {
  if (mode === WorkoutMode.TIMED_30) return 30_000
  if (mode === WorkoutMode.TIMED_60) return 60_000
  return null
}

function createSessionId(nowWallMs: number, generation: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `olir-${nowWallMs}-${generation}-${Math.random().toString(36).slice(2, 8)}`
}

type StateListener<
  TPhase extends string,
  TAttempt extends ExerciseAttemptBase,
  TMeasurement,
> = (state: WorkoutViewState<TPhase, TAttempt, TMeasurement>) => void

/**
 * Single authoritative owner of workout lifecycle, timers, counters, active
 * exercise engine, coaching cooldowns, frame-epoch invalidation, and fenced
 * draft persistence. Pure TypeScript (zero React/DOM dependencies).
 */
export class WorkoutSessionController<
  TMeasurement = SquatMeasurements,
  TAttempt extends ExerciseAttemptBase = RepAttemptRecord,
  TBaseline = StandingBaseline,
  TPhase extends string = SquatPhase,
  TSummary = SessionSummaryMetrics,
> {
  private readonly store: SessionStore
  private exerciseModule: ExerciseModule<TMeasurement, TAttempt, TBaseline, TPhase, TSummary>
  private engine: LiveExerciseEngine<TMeasurement, TAttempt, TBaseline, TPhase, TSummary>
  private readonly arbiter: CoachingArbiter
  private readonly listeners: Set<StateListener<TPhase, TAttempt, TMeasurement>>

  private sessionId: string
  private attemptGeneration: number
  private frameEpoch: number
  private source: 'webcam' | 'local_video' | null
  private lifecycle: WorkoutLifecycle
  private mode: WorkoutMode
  private manualPaused: boolean
  private visibilityPaused: boolean
  private cameraError: CameraErrorCode | null
  private cameraStreamReleased: boolean
  private telemetry: RuntimeTelemetry
  private lastStep: ExerciseEngineStep<TMeasurement, TAttempt, TBaseline, TPhase> | null
  private cachedAttempts: TAttempt[]
  private cachedMetrics: SessionSummaryMetrics

  private elapsedActiveMs: number
  private lastTickPerfMs: number | null
  private pausedTotalMs: number
  private pauseStartedPerfMs: number | null
  private startedWallMs: number | null
  private hasCalibratedInAttempt: boolean
  private tabHiddenCount: number
  private lastCountdownSec: number | null
  private autoFinished: boolean
  private finishing: boolean
  private lastDraftSaveElapsedMs: number

  private lastUiNotifyMs: number
  private lastNotifiedPhase: TPhase | null
  private lastNotifiedCalibBucket: number
  private lastNotifiedBlockingGate: string | null
  private lastNotifiedElapsedSec: number

  constructor(
    store: SessionStore,
    moduleOrProtocol:
      | ExerciseModule<TMeasurement, TAttempt, TBaseline, TPhase, TSummary>
      | ExerciseProtocolConfig = squatExerciseModule as unknown as ExerciseModule<
      TMeasurement,
      TAttempt,
      TBaseline,
      TPhase,
      TSummary
    >,
  ) {
    this.store = store
    this.exerciseModule = isExerciseModule(moduleOrProtocol)
      ? (moduleOrProtocol as ExerciseModule<TMeasurement, TAttempt, TBaseline, TPhase, TSummary>)
      : (createSquatExerciseModule(moduleOrProtocol) as unknown as ExerciseModule<
          TMeasurement,
          TAttempt,
          TBaseline,
          TPhase,
          TSummary
        >)
    this.engine = this.exerciseModule.createLiveEngine()
    this.arbiter = new CoachingArbiter()
    this.listeners = new Set()

    this.sessionId = ''
    this.attemptGeneration = 0
    this.frameEpoch = 0
    this.source = null
    this.lifecycle = 'idle'
    this.mode = WorkoutMode.UNLIMITED
    this.manualPaused = false
    this.visibilityPaused = false
    this.cameraError = null
    this.cameraStreamReleased = false
    this.telemetry = EMPTY_TELEMETRY
    this.lastStep = null
    this.cachedAttempts = []
    this.cachedMetrics = computeSessionMetrics([])

    this.elapsedActiveMs = 0
    this.lastTickPerfMs = null
    this.pausedTotalMs = 0
    this.pauseStartedPerfMs = null
    this.startedWallMs = null
    this.hasCalibratedInAttempt = false
    this.tabHiddenCount = 0
    this.lastCountdownSec = null
    this.autoFinished = false
    this.finishing = false
    this.lastDraftSaveElapsedMs = 0

    this.lastUiNotifyMs = 0
    this.lastNotifiedPhase = null
    this.lastNotifiedCalibBucket = -1
    this.lastNotifiedBlockingGate = null
    this.lastNotifiedElapsedSec = -1
  }

  getArbiter(): CoachingArbiter {
    return this.arbiter
  }

  getExerciseId(): ExerciseId {
    return this.exerciseModule.id
  }

  getProtocolVersion(): string {
    return this.exerciseModule.protocolVersion
  }

  getExerciseModule(): ExerciseModule<TMeasurement, TAttempt, TBaseline, TPhase, TSummary> {
    return this.exerciseModule
  }

  setExerciseModule(
    nextModule: ExerciseModule<TMeasurement, TAttempt, TBaseline, TPhase, TSummary>,
  ): boolean {
    if (this.source !== null || this.finishing) return false
    this.exerciseModule = nextModule
    this.engine = nextModule.createLiveEngine()
    this.attemptGeneration += 1
    this.frameEpoch += 1
    this.arbiter.reset()
    this.lastStep = null
    this.cachedAttempts = []
    this.cachedMetrics = computeSessionMetrics([])
    this.lastNotifiedPhase = null
    this.lastNotifiedCalibBucket = -1
    this.lastNotifiedBlockingGate = null
    this.lastNotifiedElapsedSec = -1
    this.emit(true)
    return true
  }

  subscribe(listener: StateListener<TPhase, TAttempt, TMeasurement>): () => void {
    this.listeners.add(listener)
    listener(this.getState())
    return () => {
      this.listeners.delete(listener)
    }
  }

  getState(): WorkoutViewState<TPhase, TAttempt, TMeasurement> {
    const step = this.lastStep
    const targetMs = durationForMode(this.mode)
    const remainingMs =
      targetMs === null ? null : Math.max(0, targetMs - Math.round(this.elapsedActiveMs))
    const counts = this.engine.getCounts()
    const squatMeas = step && isSquatMeasurements(step.measurements) ? step.measurements : null
    const measObj =
      step && step.measurements && typeof step.measurements === 'object'
        ? (step.measurements as Record<string, unknown>)
        : null
    const activeLeg =
      squatMeas?.activeLeg ??
      (measObj && typeof measObj.activeLeg === 'string'
        ? (measObj.activeLeg as ActiveLeg)
        : ActiveLeg.NONE)
    const viewpoint =
      squatMeas?.viewpoint ??
      (measObj && typeof measObj.viewpoint === 'string'
        ? (measObj.viewpoint as ViewpointKind)
        : ViewpointKind.UNKNOWN)

    return {
      sessionId: this.sessionId,
      attemptGeneration: this.attemptGeneration,
      frameEpoch: this.frameEpoch,
      exerciseId: this.exerciseModule.id,
      protocolVersion: this.exerciseModule.protocolVersion,
      source: this.source,
      lifecycle: this.lifecycle,
      mode: this.mode,
      manualPaused: this.manualPaused,
      visibilityPaused: this.visibilityPaused,
      cameraError: this.cameraError,
      cameraStreamReleased: this.cameraStreamReleased,
      phase: step?.phase ?? this.engine.getPhase(),
      isCalibrated: this.engine.isCalibrated(),
      calibrationProgress: step?.calibrationProgress ?? 0,
      readiness: step?.readiness ?? null,
      validReps: counts.validReps,
      invalidReps: counts.invalidReps,
      unscoredCount: counts.unscoredCount,
      attempts: this.cachedAttempts,
      liveMetrics: this.cachedMetrics,
      elapsedActiveMs: Math.round(this.elapsedActiveMs),
      remainingMs,
      countdownSec: this.lastCountdownSec,
      romProgress: step?.cycleProgress ?? 0,
      kneeAngleDeg: squatMeas?.kneeAngleDeg ?? null,
      descentRatio: squatMeas?.descentRatio ?? null,
      activeLeg,
      viewpoint,
      measurements: step?.measurements ?? null,
      trackingPausedReason: step?.trackingPausedReason ?? null,
      telemetry: this.telemetry,
    }
  }

  private emit(force: boolean, nowPerfMs = 0): void {
    const step = this.lastStep
    const currentPhase = step?.phase ?? this.engine.getPhase()
    const calibBucket = Math.floor((step?.calibrationProgress ?? 0) * 20)
    const blockingGate = step?.readiness.primaryBlockingGate ?? null
    const elapsedSec = Math.floor(this.elapsedActiveMs / 1000)

    const discreteChange =
      force ||
      currentPhase !== this.lastNotifiedPhase ||
      calibBucket !== this.lastNotifiedCalibBucket ||
      blockingGate !== this.lastNotifiedBlockingGate ||
      elapsedSec !== this.lastNotifiedElapsedSec

    if (!discreteChange && nowPerfMs - this.lastUiNotifyMs < 250) {
      return
    }

    this.lastUiNotifyMs = nowPerfMs
    this.lastNotifiedPhase = currentPhase
    this.lastNotifiedCalibBucket = calibBucket
    this.lastNotifiedBlockingGate = blockingGate
    this.lastNotifiedElapsedSec = elapsedSec

    const snapshot = this.getState()
    for (const listener of this.listeners) {
      listener(snapshot)
    }
  }

  private resetAttemptInternal(nowWallMs: number): void {
    this.attemptGeneration += 1
    this.frameEpoch += 1
    this.sessionId = createSessionId(nowWallMs, this.attemptGeneration)

    this.engine.resetAll()
    this.arbiter.reset()
    this.telemetry = EMPTY_TELEMETRY
    this.lastStep = null
    this.cachedAttempts = []
    this.cachedMetrics = computeSessionMetrics([])

    this.manualPaused = false
    this.visibilityPaused = false
    this.elapsedActiveMs = 0
    this.lastTickPerfMs = null
    this.pausedTotalMs = 0
    this.pauseStartedPerfMs = null
    this.startedWallMs = nowWallMs
    this.hasCalibratedInAttempt = false
    this.tabHiddenCount = 0
    this.lastCountdownSec = null
    this.autoFinished = false
    this.lastDraftSaveElapsedMs = 0
    this.lastNotifiedPhase = null
    this.lastNotifiedCalibBucket = -1
    this.lastNotifiedBlockingGate = null
    this.lastNotifiedElapsedSec = -1
  }

  private advanceActiveClock(nowPerfMs: number): void {
    if (this.lastTickPerfMs === null || !Number.isFinite(nowPerfMs)) return
    const dt = Math.max(0, nowPerfMs - this.lastTickPerfMs)
    this.elapsedActiveMs += dt
    this.lastTickPerfMs = nowPerfMs
  }

  private syncAttemptsCache(): void {
    this.cachedAttempts = this.engine.getHistory().map((a) => ({ ...a }))
    this.cachedMetrics = computeSessionMetrics(this.cachedAttempts)
  }

  private persistDraftCheckpoint(nowWallMs: number): void {
    if (!this.source) return
    if (this.cachedAttempts.length === 0 && this.elapsedActiveMs < 1000) return

    void this.store.saveDraft({
      id: 'active_draft',
      sessionId: this.sessionId,
      runGeneration: this.attemptGeneration,
      exerciseId: this.exerciseModule.id,
      protocolVersion: this.exerciseModule.protocolVersion,
      mode: this.mode,
      source: this.source,
      startedAtIso: new Date(this.startedWallMs ?? nowWallMs).toISOString(),
      elapsedActiveMs: Math.round(this.elapsedActiveMs),
      attempts: this.cachedAttempts,
      updatedAtIso: new Date(nowWallMs).toISOString(),
    })
  }

  setMode(mode: WorkoutMode): void {
    if (this.source !== null) return
    this.mode = mode
    this.lastCountdownSec = null
    this.emit(true)
  }

  startSession(
    source: 'webcam' | 'local_video',
    mode: WorkoutMode,
    nowWallMs: number,
    nowPerfMs: number,
  ): void {
    this.mode = mode
    this.source = source
    this.cameraError = null
    this.cameraStreamReleased = false
    this.finishing = false
    this.resetAttemptInternal(nowWallMs)
    this.lifecycle = 'calibrating'
    void this.store.clearDraft(this.attemptGeneration)
    this.emit(true, nowPerfMs)
  }

  /**
   * Explicit Restart Count policy:
   * - Resets accepted, rejected, and paused/unscored counters to 0.
   * - Clears active per-rep timeline, live averages, elapsed time, and timed countdown.
   * - Resets FSM & calibration so athlete must pass readiness/calibration cleanly.
   * - Increments attemptGeneration & frameEpoch to reject any stale async camera
   *   callbacks or draft writes from the prior attempt.
   * - Mints a fresh sessionId so the new attempt is isolated from prior history.
   * - Unpauses active camera session so UI refreshes immediately without freezing.
   * - Clears ONLY the active draft; NEVER deletes historical completed sessions or settings.
   */
  restartCount(nowWallMs: number, nowPerfMs: number): void {
    if (this.source === null || this.finishing) return
    this.resetAttemptInternal(nowWallMs)
    this.lifecycle = this.cameraError ? 'error' : 'calibrating'
    void this.store.clearDraft(this.attemptGeneration)
    this.emit(true, nowPerfMs)
  }

  /**
   * Recalibrates standing baseline while preserving valid/rejected counts,
   * elapsed active time, attempt history, and sessionId.
   */
  recalibrate(nowPerfMs: number): void {
    if (this.source === null || this.finishing) return
    if (!this.manualPaused && this.engine.isCalibrated()) {
      this.advanceActiveClock(nowPerfMs)
    }
    this.lastTickPerfMs = null
    this.frameEpoch += 1
    this.engine.recalibrate()
    this.arbiter.reset()
    this.lastStep = null
    this.lifecycle = this.cameraError ? 'error' : this.manualPaused ? 'paused' : 'calibrating'
    this.emit(true, nowPerfMs)
  }

  pauseSession(reason: 'manual' | 'visibility', nowWallMs: number, nowPerfMs: number): void {
    if (this.source === null || this.manualPaused || this.finishing) return
    if (this.engine.isCalibrated()) {
      this.advanceActiveClock(nowPerfMs)
    }
    this.lastTickPerfMs = null
    if (this.hasCalibratedInAttempt && this.pauseStartedPerfMs === null) {
      this.pauseStartedPerfMs = nowPerfMs
    }
    this.manualPaused = true
    this.visibilityPaused = reason === 'visibility'
    if (reason === 'visibility') {
      this.tabHiddenCount += 1
    }
    this.frameEpoch += 1
    this.engine.abortInFlightCycleOnPause()
    this.lastStep = null
    this.lifecycle = this.cameraError ? 'error' : 'paused'
    this.persistDraftCheckpoint(nowWallMs)
    this.emit(true, nowPerfMs)
  }

  resumeSession(nowPerfMs: number): void {
    if (this.source === null || !this.manualPaused || this.finishing) return
    if (this.pauseStartedPerfMs !== null) {
      this.pausedTotalMs += Math.max(0, nowPerfMs - this.pauseStartedPerfMs)
      this.pauseStartedPerfMs = null
    }
    this.manualPaused = false
    this.visibilityPaused = false
    this.frameEpoch += 1
    if (this.cameraError) {
      this.lifecycle = 'error'
    } else if (this.engine.isCalibrated()) {
      this.lifecycle = 'active'
      this.lastTickPerfMs = nowPerfMs
    } else {
      this.lifecycle = 'calibrating'
      this.lastTickPerfMs = null
    }
    this.emit(true, nowPerfMs)
  }

  /**
   * Suspends an active webcam session when the page enters background on Android
   * or desktop: pauses tracking, preserves counts/elapsed time, persists a draft
   * checkpoint, and marks the camera stream intentionally released so UI can
   * offer a user-initiated Resume without emitting a false CAMERA_DISCONNECTED.
   */
  suspendForBackground(nowWallMs: number, nowPerfMs: number): void {
    if (this.source !== 'webcam' || this.finishing) return
    if (!this.manualPaused) {
      this.pauseSession('visibility', nowWallMs, nowPerfMs)
    } else {
      this.visibilityPaused = true
      this.tabHiddenCount += 1
      this.frameEpoch += 1
      this.persistDraftCheckpoint(nowWallMs)
    }
    this.cameraStreamReleased = true
    this.emit(true, nowPerfMs)
  }

  /**
   * Marks a previously background-released or errored webcam stream reacquired
   * after an explicit user action, clearing any prior error and resuming the
   * paused session while keeping all counts and active elapsed time intact.
   */
  notifyCameraReacquiredAndResume(nowPerfMs: number): void {
    if (this.source !== 'webcam' || this.finishing) return
    this.cameraStreamReleased = false
    this.cameraError = null
    if (this.manualPaused) {
      this.resumeSession(nowPerfMs)
      return
    }
    if (this.pauseStartedPerfMs !== null) {
      this.pausedTotalMs += Math.max(0, nowPerfMs - this.pauseStartedPerfMs)
      this.pauseStartedPerfMs = null
    }
    this.lifecycle = this.engine.isCalibrated() ? 'active' : 'calibrating'
    if (this.engine.isCalibrated()) {
      this.lastTickPerfMs = nowPerfMs
    }
    this.emit(true, nowPerfMs)
  }

  handleCameraError(code: CameraErrorCode | null, nowWallMs: number, nowPerfMs: number): void {
    if (code === this.cameraError) return
    if (code !== null) {
      if (!this.manualPaused && this.engine.isCalibrated()) {
        this.advanceActiveClock(nowPerfMs)
      }
      this.lastTickPerfMs = null
      if (this.hasCalibratedInAttempt && this.pauseStartedPerfMs === null) {
        this.pauseStartedPerfMs = nowPerfMs
      }
      this.cameraError = code
      this.frameEpoch += 1
      this.engine.abortInFlightCycleOnPause()
      this.lastStep = null
      this.lifecycle = 'error'
      this.persistDraftCheckpoint(nowWallMs)
    } else {
      if (this.pauseStartedPerfMs !== null && !this.manualPaused) {
        this.pausedTotalMs += Math.max(0, nowPerfMs - this.pauseStartedPerfMs)
        this.pauseStartedPerfMs = null
      }
      this.cameraError = null
      this.lifecycle = this.manualPaused
        ? 'paused'
        : this.engine.isCalibrated()
          ? 'active'
          : 'calibrating'
      if (!this.manualPaused && this.engine.isCalibrated()) {
        this.lastTickPerfMs = nowPerfMs
      }
    }
    this.emit(true, nowPerfMs)
  }

  processPoseFrame(
    frame: PoseFrameInput,
    frameEpoch: number,
    nowWallMs: number,
    nowPerfMs: number,
    telemetry?: RuntimeTelemetry,
  ): ProcessFrameResult<TMeasurement, TAttempt, TBaseline, TPhase> {
    // Reject any stale async inference callback from a prior epoch/attempt/pause.
    if (
      this.source === null ||
      this.manualPaused ||
      this.cameraError !== null ||
      this.finishing ||
      frameEpoch !== this.frameEpoch
    ) {
      return { accepted: false, step: null, newlyCalibrated: false, repEvent: null }
    }

    if (telemetry) {
      this.telemetry = { ...telemetry }
    }

    const wasCalibrated = this.engine.isCalibrated()
    const step = this.engine.update(frame)
    const isNowCalibrated = step.isCalibrated
    const newlyCalibrated = !wasCalibrated && isNowCalibrated

    if (newlyCalibrated) {
      if (!this.hasCalibratedInAttempt) {
        this.hasCalibratedInAttempt = true
        this.startedWallMs = nowWallMs
        this.pausedTotalMs = 0
        this.pauseStartedPerfMs = null
      }
      this.lastTickPerfMs = nowPerfMs
      this.lifecycle = 'active'
    }

    this.lastStep = step

    if (step.event !== null) {
      this.advanceActiveClock(nowPerfMs)
      this.syncAttemptsCache()
      this.lastDraftSaveElapsedMs = this.elapsedActiveMs
      this.persistDraftCheckpoint(nowWallMs)
    }

    this.emit(newlyCalibrated || step.event !== null, nowPerfMs)

    return {
      accepted: true,
      step,
      newlyCalibrated,
      repEvent: step.event,
    }
  }

  tickTimer(nowWallMs: number, nowPerfMs: number, attemptGeneration: number): TimerTickResult {
    if (
      this.source === null ||
      this.manualPaused ||
      this.cameraError !== null ||
      this.finishing ||
      this.autoFinished ||
      attemptGeneration !== this.attemptGeneration ||
      !this.engine.isCalibrated()
    ) {
      return { countdownSec: null, shouldAutoFinish: false }
    }

    this.advanceActiveClock(nowPerfMs)

    if (
      (this.cachedAttempts.length > 0 || this.elapsedActiveMs >= 2000) &&
      this.elapsedActiveMs - this.lastDraftSaveElapsedMs >= 2000
    ) {
      this.lastDraftSaveElapsedMs = this.elapsedActiveMs
      this.persistDraftCheckpoint(nowWallMs)
    }

    const targetMs = durationForMode(this.mode)
    let emittedCountdown: number | null = null
    let shouldAutoFinish = false

    if (targetMs !== null) {
      const remainingMs = Math.max(0, targetMs - this.elapsedActiveMs)
      const remainingSec = Math.ceil(remainingMs / 1000)
      if (remainingSec >= 1 && remainingSec <= 5 && remainingSec !== this.lastCountdownSec) {
        this.lastCountdownSec = remainingSec
        emittedCountdown = remainingSec
      }
      if (remainingMs <= 0) {
        this.autoFinished = true
        shouldAutoFinish = true
      }
    }

    this.emit(emittedCountdown !== null || shouldAutoFinish, nowPerfMs)
    return { countdownSec: emittedCountdown, shouldAutoFinish }
  }

  async finishSession(options: {
    athleteName: string
    language: Language
    nowWallMs: number
    nowPerfMs: number
  }): Promise<StoredWorkoutSession<TAttempt> | null> {
    if (this.source === null || this.finishing) return null
    this.finishing = true

    if (!this.manualPaused && this.cameraError === null && this.engine.isCalibrated()) {
      this.advanceActiveClock(options.nowPerfMs)
    }
    if (this.pauseStartedPerfMs !== null) {
      this.pausedTotalMs += Math.max(0, options.nowPerfMs - this.pauseStartedPerfMs)
      this.pauseStartedPerfMs = null
    }

    const currentSource = this.source
    const currentSessionId =
      this.sessionId || createSessionId(options.nowWallMs, this.attemptGeneration)
    const startedWall = this.startedWallMs ?? options.nowWallMs
    const durationMs = Math.round(this.elapsedActiveMs)
    const wallElapsedMs = Math.max(0, options.nowWallMs - startedWall)
    const attempts = this.engine.getHistory().map((a) => ({ ...a }))
    const metrics = computeSessionMetrics(attempts)
    const streamDisconnected = this.cameraError === 'CAMERA_DISCONNECTED'

    const verificationStatus = resolveVerificationStatus({
      source: currentSource,
      activeElapsedMs: durationMs,
      wallElapsedMs,
      pausedTotalMs: Math.round(this.pausedTotalMs),
      tabHiddenCount: this.tabHiddenCount,
      streamDisconnected,
    })

    const session: StoredWorkoutSession<TAttempt> = {
      sessionId: currentSessionId,
      athleteName: options.athleteName.trim(),
      exerciseId: this.exerciseModule.id,
      protocolVersion: this.exerciseModule.protocolVersion,
      mode: this.mode,
      source: currentSource,
      startedAtIso: new Date(startedWall).toISOString(),
      endedAtIso: new Date(options.nowWallMs).toISOString(),
      workoutDurationMs: durationMs,
      verificationStatus,
      syncState: 'SAVED_LOCAL',
      dataProvenance: 'MEASURED',
      attempts,
      metrics,
      telemetry: { ...this.telemetry },
      language: options.language,
    }

    // Invalidate prior attempt immediately before awaiting persistence so no
    // concurrent camera frame or timer tick can race into the finished session.
    this.attemptGeneration += 1
    this.frameEpoch += 1
    this.source = null
    this.lifecycle = 'idle'
    this.cameraError = null
    this.cameraStreamReleased = false
    this.manualPaused = false
    this.visibilityPaused = false
    this.engine.resetAll()
    this.arbiter.reset()
    this.lastStep = null
    this.cachedAttempts = []
    this.cachedMetrics = computeSessionMetrics([])
    this.elapsedActiveMs = 0
    this.lastTickPerfMs = null
    this.pausedTotalMs = 0
    this.startedWallMs = null
    this.hasCalibratedInAttempt = false
    this.lastCountdownSec = null
    this.autoFinished = false
    this.tabHiddenCount = 0
    this.lastDraftSaveElapsedMs = 0
    this.sessionId = ''

    try {
      await this.store.saveSession(session)
      await this.store.clearDraft(this.attemptGeneration)
    } finally {
      this.finishing = false
    }

    this.emit(true, options.nowPerfMs)
    return session
  }

  stopWithoutSave(nowPerfMs = 0): void {
    this.attemptGeneration += 1
    this.frameEpoch += 1
    this.source = null
    this.cameraError = null
    this.cameraStreamReleased = false
    this.lifecycle = 'idle'
    this.manualPaused = false
    this.visibilityPaused = false
    this.engine.resetAll()
    this.arbiter.reset()
    this.lastStep = null
    this.cachedAttempts = []
    this.cachedMetrics = computeSessionMetrics([])
    this.elapsedActiveMs = 0
    this.lastTickPerfMs = null
    this.pausedTotalMs = 0
    this.pauseStartedPerfMs = null
    this.startedWallMs = null
    this.hasCalibratedInAttempt = false
    this.lastCountdownSec = null
    this.autoFinished = false
    this.tabHiddenCount = 0
    this.lastDraftSaveElapsedMs = 0
    this.sessionId = ''
    this.telemetry = EMPTY_TELEMETRY
    void this.store.clearDraft(this.attemptGeneration)
    this.emit(true, nowPerfMs)
  }
}
