import type { ExerciseAttemptBase, ExerciseId } from '../exercises/contract'
import {
  RepOutcome,
  type RepAttemptRecord,
  type RepReasonCode,
  type RuntimeTelemetry,
  type VerificationStatus,
  type WorkoutMode,
} from '../exercises/types'

export interface SessionSummaryMetrics {
  validReps: number
  invalidReps: number
  unscoredCount: number
  avgValidDurationMs: number | null
  fastestValidMs: number | null
  slowestValidMs: number | null
  /** 100 minus coefficient of variation (%), clamped 0..100; null if < 2 valid reps. */
  tempoConsistencyPct: number | null
  validDurationCvPct: number | null
  reasonBreakdown: Partial<Record<string, number>>
}

export type VideoAnalysisStatus =
  | 'COMPLETED'
  | 'CALIBRATION_FAILED'
  | 'INSUFFICIENT_POSE_TRACKING'
  | 'CLIP_TOO_SHORT'
  | 'VIDEO_DECODE_FAILED'
  | 'FILE_TOO_LARGE'

export type VideoFailureReason =
  | 'NO_STABLE_STANDING_POSE'
  | 'NO_STABLE_SUPINE_POSE'
  | 'FRONTAL_VIEW_UNSUITABLE'
  | 'INSUFFICIENT_HEADROOM'
  | 'BOTH_FEET_NOT_VISIBLE'
  | 'FULL_BODY_NOT_VISIBLE'
  | 'DISTANCE_UNSUITABLE'
  | 'LOW_LIGHT_OR_CONFIDENCE'
  | 'MULTIPLE_ATHLETES'
  | 'NO_POSE_DETECTED'
  | 'CLIP_UNDER_MIN_DURATION'
  | 'CLIP_OVER_MAX_DURATION'
  | 'FILE_OVER_MAX_SIZE'
  | 'DECODE_ERROR'
  | null

export type VideoCalibrationMode =
  | 'LIVE_STANDING'
  | 'STANDING_LEAD_IN'
  | 'RECOVERED_UPRIGHT_HOLD'
  | 'INTER_REP_UPRIGHT_PLATEAUS'
  | 'SUPINE_LEAD_IN'
  | 'RECOVERED_SUPINE_HOLD'
  | 'INTER_REP_SUPINE_PLATEAUS'
  | 'NONE'

export interface UploadedVideoAnalysisReport {
  analysisStatus: VideoAnalysisStatus
  failureReason: VideoFailureReason
  calibrationMode: VideoCalibrationMode
  videoDurationMs: number
  processedFrames: number
  poseDetectedFrames: number
  trackingAvailabilityPct: number
  openingPartialSkipped: boolean
  fileName: string
}

export interface StoredWorkoutSession<
  TAttempt extends ExerciseAttemptBase = RepAttemptRecord,
> {
  sessionId: string
  athleteName: string
  exerciseId: ExerciseId
  protocolVersion: string
  mode: WorkoutMode
  source: 'webcam' | 'local_video'
  startedAtIso: string
  endedAtIso: string
  workoutDurationMs: number
  verificationStatus: VerificationStatus
  syncState: 'SAVED_LOCAL'
  dataProvenance: 'MEASURED'
  attempts: TAttempt[]
  metrics: SessionSummaryMetrics
  telemetry: RuntimeTelemetry
  language: 'en' | 'ta'
  videoAnalysis?: UploadedVideoAnalysisReport
}

/**
 * Computes workout metrics strictly excluding invalid and unscored attempts
 * from valid-rep duration averages, extrema, and consistency (REQ-026).
 */
export function computeSessionMetrics(
  attempts: readonly Pick<ExerciseAttemptBase, 'outcome' | 'reasonCode' | 'durationMs'>[],
): SessionSummaryMetrics {
  const valid = attempts.filter((r) => r.outcome === RepOutcome.ACCEPTED_REP)
  const invalid = attempts.filter((r) => r.outcome === RepOutcome.REJECTED_REP)
  const unscored = attempts.filter((r) => r.outcome === RepOutcome.UNSCORED_TRACKING_LOSS)

  const reasonBreakdown: Partial<Record<RepReasonCode, number>> = {}
  for (const r of attempts) {
    const key = r.reasonCode as RepReasonCode
    reasonBreakdown[key] = (reasonBreakdown[key] ?? 0) + 1
  }

  if (valid.length === 0) {
    return {
      validReps: 0,
      invalidReps: invalid.length,
      unscoredCount: unscored.length,
      avgValidDurationMs: null,
      fastestValidMs: null,
      slowestValidMs: null,
      tempoConsistencyPct: null,
      validDurationCvPct: null,
      reasonBreakdown,
    }
  }

  const durations = valid.map((r) => r.durationMs)
  const sum = durations.reduce((acc, d) => acc + d, 0)
  const avg = sum / durations.length
  const fastest = Math.min(...durations)
  const slowest = Math.max(...durations)

  let cvPct: number | null = null
  let consistencyPct: number | null = null

  if (durations.length >= 2 && avg > 0) {
    const variance =
      durations.reduce((acc, d) => acc + (d - avg) * (d - avg), 0) / durations.length
    const stdDev = Math.sqrt(variance)
    cvPct = (stdDev / avg) * 100
    consistencyPct = Math.max(0, Math.min(100, Math.round((100 - cvPct) * 10) / 10))
  }

  return {
    validReps: valid.length,
    invalidReps: invalid.length,
    unscoredCount: unscored.length,
    avgValidDurationMs: Math.round(avg),
    fastestValidMs: fastest,
    slowestValidMs: slowest,
    tempoConsistencyPct: consistencyPct,
    validDurationCvPct: cvPct === null ? null : Math.round(cvPct * 10) / 10,
    reasonBreakdown,
  }
}

export function formatSeconds(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '—'
  return `${(ms / 1000).toFixed(2)}s`
}

export function formatClock(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(clamped / 60)
  const s = clamped % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

export function formatTimestampMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—'
  const clamped = Math.max(0, Math.round(ms))
  const minutes = Math.floor(clamped / 60_000)
  const seconds = Math.floor((clamped % 60_000) / 1000)
  const millis = clamped % 1000
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}.${millis.toString().padStart(3, '0')}`
}
