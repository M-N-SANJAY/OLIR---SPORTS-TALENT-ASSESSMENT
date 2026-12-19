import type {
  SessionSummaryMetrics,
  UploadedVideoAnalysisReport,
} from '../analytics/sessionMetrics'
import type {
  CompactPoseJoint,
  EvidenceAvailability,
  PoseFrameInput,
  ReadinessEvaluation,
  RepOutcome,
  RuntimeTelemetry,
  WorkoutMode,
} from './types'

export const EXERCISE_IDS = ['squat', 'situp', 'vertical_jump', 'short_run'] as const
export type ExerciseId = (typeof EXERCISE_IDS)[number]

export type TrackingPauseReason =
  | 'LOW_CONFIDENCE'
  | 'OUT_OF_FRAME'
  | 'SECOND_PERSON'
  | 'LOW_LIGHT'

export interface ExerciseCounts {
  readonly validReps: number
  readonly invalidReps: number
  readonly unscoredCount: number
}

export interface ExerciseAttemptEvidenceBase {
  readonly attemptId: string
  readonly startTimestampMs: number
  readonly completionTimestampMs: number
  readonly faultTimestampMs: number | null
  readonly durationMs: number
  readonly landmarkConfidence: number
  readonly outcome: RepOutcome
  readonly availability: EvidenceAvailability
  readonly maxDepthPose?: readonly CompactPoseJoint[]
  readonly faultPose?: readonly CompactPoseJoint[] | null
}

export interface ExerciseAttemptBase {
  readonly seq: number
  readonly outcome: RepOutcome
  readonly reasonCode: string
  readonly durationMs: number
  readonly meanConfidence: number
  readonly timestampMs: number
  readonly evidence?: ExerciseAttemptEvidenceBase
}

export interface ExerciseEngineStep<
  TMeasurement = unknown,
  TAttempt extends ExerciseAttemptBase = ExerciseAttemptBase,
  TBaseline = unknown,
  TPhase extends string = string,
> {
  readonly exerciseId: ExerciseId
  readonly phase: TPhase
  readonly isCalibrated: boolean
  readonly calibrationProgress: number
  readonly baseline: TBaseline | null
  /** Normalized 0..1.1 cycle/ROM completion ratio (pure numeric, unformatted). */
  readonly cycleProgress: number
  readonly counts: ExerciseCounts
  readonly confidence: number
  readonly readiness: ReadinessEvaluation
  readonly trackingPausedReason: TrackingPauseReason | null
  /** Independent exercise-defined numeric/structural measurements. */
  readonly measurements: TMeasurement
  readonly event: TAttempt | null
}

export interface LiveExerciseEngine<
  TMeasurement = unknown,
  TAttempt extends ExerciseAttemptBase = ExerciseAttemptBase,
  TBaseline = unknown,
  TPhase extends string = string,
  TSummary = SessionSummaryMetrics,
> {
  readonly exerciseId: ExerciseId
  readonly protocolVersion: string
  update(frame: PoseFrameInput): ExerciseEngineStep<TMeasurement, TAttempt, TBaseline, TPhase>
  getPhase(): TPhase
  getBaseline(): TBaseline | null
  isCalibrated(): boolean
  getCounts(): ExerciseCounts
  getHistory(): readonly TAttempt[]
  getSummary(): TSummary
  resetAll(): void
  recalibrate(): void
  abortInFlightCycleOnPause(): void
}

export interface ExerciseSequenceMeta {
  readonly fileName: string
  readonly videoDurationMs: number
  readonly telemetry: RuntimeTelemetry
}

export interface ExerciseUploadedAnalysis<
  TAttempt extends ExerciseAttemptBase = ExerciseAttemptBase,
  TBaseline = unknown,
  TSummary = SessionSummaryMetrics,
> {
  readonly report: UploadedVideoAnalysisReport
  readonly attempts: readonly TAttempt[]
  readonly baseline: TBaseline | null
  readonly summary: TSummary
}

export interface ExerciseModule<
  TMeasurement = unknown,
  TAttempt extends ExerciseAttemptBase = ExerciseAttemptBase,
  TBaseline = unknown,
  TPhase extends string = string,
  TSummary = SessionSummaryMetrics,
> {
  readonly id: ExerciseId
  readonly protocolVersion: string
  readonly supportedModes: readonly WorkoutMode[]
  createLiveEngine(): LiveExerciseEngine<TMeasurement, TAttempt, TBaseline, TPhase, TSummary>
  analyzeUploadedSequence(
    frames: readonly PoseFrameInput[],
    meta: ExerciseSequenceMeta,
  ): ExerciseUploadedAnalysis<TAttempt, TBaseline, TSummary>
}

export type AnyLiveExerciseEngine = LiveExerciseEngine<
  unknown,
  ExerciseAttemptBase,
  unknown,
  string,
  unknown
>

export type AnyExerciseModule = ExerciseModule<
  unknown,
  ExerciseAttemptBase,
  unknown,
  string,
  unknown
>

export function isExerciseModule(candidate: unknown): candidate is AnyExerciseModule {
  if (!candidate || typeof candidate !== 'object') return false
  const obj = candidate as Record<string, unknown>
  return (
    typeof obj.id === 'string' &&
    typeof obj.protocolVersion === 'string' &&
    typeof obj.createLiveEngine === 'function' &&
    typeof obj.analyzeUploadedSequence === 'function'
  )
}
