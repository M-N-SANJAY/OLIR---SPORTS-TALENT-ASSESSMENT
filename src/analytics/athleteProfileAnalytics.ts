import type { StoredWorkoutSession } from './sessionMetrics'
import type { ExerciseAttemptBase } from '../exercises/contract'
import { isSitupAttemptRecord, SitupReasonCode, SitupRomTier } from '../exercises/situp/situpTypes'
import {
  DepthQuality,
  DepthTier,
  RepOutcome,
  VerificationStatus,
  WorkoutMode,
  type RepAttemptRecord,
} from '../exercises/types'

export const ACTIVE_PROFILE_EXERCISES = ['squat', 'situp'] as const
export type ProfileExerciseId = (typeof ACTIVE_PROFILE_EXERCISES)[number]

export const PROFILE_WORKOUT_MODES: readonly WorkoutMode[] = [
  WorkoutMode.UNLIMITED,
  WorkoutMode.TIMED_30,
  WorkoutMode.TIMED_60,
] as const

export type SessionCompletionStatus =
  | 'COMPLETED'
  | 'RECOVERED_INTERRUPTED'
  | 'EARLY_STOP_TIMED'
  | 'FAILED_ANALYSIS'

export function isProfileExerciseId(id: unknown): id is ProfileExerciseId {
  return id === 'squat' || id === 'situp'
}

export function normalizeSessionExerciseId(
  session: Pick<StoredWorkoutSession<ExerciseAttemptBase>, 'exerciseId'>,
): string {
  return session.exerciseId ?? 'squat'
}

/**
 * Classifies whether a session is eligible for comparable personal records
 * and historical trend comparisons.
 */
export function classifySessionCompletion(
  session: Pick<
    StoredWorkoutSession<ExerciseAttemptBase>,
    'videoAnalysis' | 'verificationStatus' | 'source' | 'mode' | 'workoutDurationMs'
  >,
): SessionCompletionStatus {
  if (session.videoAnalysis && session.videoAnalysis.analysisStatus !== 'COMPLETED') {
    return 'FAILED_ANALYSIS'
  }
  if (session.verificationStatus === VerificationStatus.LOCAL_RECORDED_AWAITING_SYNC) {
    return 'RECOVERED_INTERRUPTED'
  }
  if (session.source === 'webcam') {
    if (session.mode === WorkoutMode.TIMED_30 && session.workoutDurationMs < 25_000) {
      return 'EARLY_STOP_TIMED'
    }
    if (session.mode === WorkoutMode.TIMED_60 && session.workoutDurationMs < 50_000) {
      return 'EARLY_STOP_TIMED'
    }
  }
  return 'COMPLETED'
}

function resolveAttemptDurationMs(attempt: ExerciseAttemptBase): number | null {
  if (Number.isFinite(attempt.durationMs) && attempt.durationMs > 0) {
    return Math.round(attempt.durationMs)
  }
  const ev = attempt.evidence
  if (
    ev &&
    Number.isFinite(ev.startTimestampMs) &&
    Number.isFinite(ev.completionTimestampMs) &&
    ev.completionTimestampMs > ev.startTimestampMs
  ) {
    return Math.round(ev.completionTimestampMs - ev.startTimestampMs)
  }
  return null
}

function resolveAttemptCompletionMs(attempt: ExerciseAttemptBase): number | null {
  const evTs = attempt.evidence?.completionTimestampMs
  if (typeof evTs === 'number' && Number.isFinite(evTs) && evTs >= 0) {
    return Math.round(evTs)
  }
  if (typeof attempt.timestampMs === 'number' && Number.isFinite(attempt.timestampMs) && attempt.timestampMs >= 0) {
    return Math.round(attempt.timestampMs)
  }
  return null
}

export interface ReliableDurationStats {
  readonly validDurationsMs: readonly number[]
  readonly avgValidDurationMs: number | null
  readonly fastestValidMs: number | null
  readonly slowestValidMs: number | null
  readonly tempoConsistencyPct: number | null
  readonly missingDurationCount: number
}

export function extractReliableValidRepDurations(
  attempts: readonly ExerciseAttemptBase[],
): ReliableDurationStats {
  const validDurationsMs: number[] = []
  let missingDurationCount = 0

  for (const a of attempts) {
    if (a.outcome !== RepOutcome.ACCEPTED_REP) continue
    const d = resolveAttemptDurationMs(a)
    if (d !== null) {
      validDurationsMs.push(d)
    } else {
      missingDurationCount += 1
    }
  }

  if (validDurationsMs.length === 0) {
    return {
      validDurationsMs,
      avgValidDurationMs: null,
      fastestValidMs: null,
      slowestValidMs: null,
      tempoConsistencyPct: null,
      missingDurationCount,
    }
  }

  const sum = validDurationsMs.reduce((acc, v) => acc + v, 0)
  const avg = sum / validDurationsMs.length
  const fastest = Math.min(...validDurationsMs)
  const slowest = Math.max(...validDurationsMs)

  let consistencyPct: number | null = null
  if (validDurationsMs.length >= 2 && avg > 0) {
    const variance =
      validDurationsMs.reduce((acc, v) => acc + (v - avg) * (v - avg), 0) /
      validDurationsMs.length
    const cvPct = (Math.sqrt(variance) / avg) * 100
    consistencyPct = Math.max(0, Math.min(100, Math.round((100 - cvPct) * 10) / 10))
  }

  return {
    validDurationsMs,
    avgValidDurationMs: Math.round(avg),
    fastestValidMs: fastest,
    slowestValidMs: slowest,
    tempoConsistencyPct: consistencyPct,
    missingDurationCount,
  }
}

export interface SquatSessionDetail {
  readonly belowParallelValidCount: number
  readonly parallelValidCount: number
  readonly clearPassCount: number
  readonly borderlineParallelCount: number
  readonly meanValidMinKneeAngleDeg: number | null
  readonly deepestValidKneeAngleDeg: number | null
}

export interface SitupSessionDetail {
  readonly fullSitupValidCount: number
  readonly standardSitupValidCount: number
  readonly meanValidPeakTrunkElevationDeg: number | null
  readonly bestValidPeakTrunkElevationDeg: number | null
  readonly meanValidMinHipAngleDeg: number | null
}

export interface ExerciseSessionDetailSummary {
  readonly sessionId: string
  readonly exerciseId: string
  readonly mode: WorkoutMode
  readonly completionStatus: SessionCompletionStatus
  readonly validReps: number
  readonly invalidReps: number
  readonly unscoredCount: number
  readonly durationMs: number
  readonly timing: ReliableDurationStats
  readonly rejectedReasonCounts: Readonly<Record<string, number>>
  readonly unscoredReasonCounts: Readonly<Record<string, number>>
  readonly squatDetail: SquatSessionDetail | null
  readonly situpDetail: SitupSessionDetail | null
}

function isSquatAttemptRecord(a: ExerciseAttemptBase): a is RepAttemptRecord {
  return (
    !isSitupAttemptRecord(a) &&
    'depthTier' in a &&
    'minKneeAngleDeg' in a &&
    'minDescentRatio' in a
  )
}

export function summarizeExerciseSessionDetail(
  session: StoredWorkoutSession<ExerciseAttemptBase>,
): ExerciseSessionDetailSummary {
  const exerciseId = normalizeSessionExerciseId(session)
  const completionStatus = classifySessionCompletion(session)
  const attempts = Array.isArray(session.attempts) ? session.attempts : []

  let validReps = 0
  let invalidReps = 0
  let unscoredCount = 0
  const rejectedReasonCounts: Record<string, number> = {}
  const unscoredReasonCounts: Record<string, number> = {}

  let belowParallelValidCount = 0
  let parallelValidCount = 0
  let clearPassCount = 0
  let borderlineParallelCount = 0
  const squatAngles: number[] = []

  let fullSitupValidCount = 0
  let standardSitupValidCount = 0
  const situpElevations: number[] = []
  const situpHipAngles: number[] = []

  for (const a of attempts) {
    if (a.outcome === RepOutcome.ACCEPTED_REP) {
      validReps += 1
      if (exerciseId === 'squat' && isSquatAttemptRecord(a)) {
        if (a.depthTier === DepthTier.BELOW_PARALLEL) belowParallelValidCount += 1
        else if (a.depthTier === DepthTier.PARALLEL) parallelValidCount += 1
        const q = a.evidence?.depthQuality ?? a.depthQuality ?? DepthQuality.NOT_APPLICABLE
        if (q === DepthQuality.CLEAR_PASS) clearPassCount += 1
        else if (q === DepthQuality.BORDERLINE_PARALLEL) borderlineParallelCount += 1
        if (Number.isFinite(a.minKneeAngleDeg) && a.minKneeAngleDeg > 0) {
          squatAngles.push(a.minKneeAngleDeg)
        }
      } else if (exerciseId === 'situp' && isSitupAttemptRecord(a)) {
        if (
          a.romTier === SitupRomTier.FULL_SITUP ||
          a.reasonCode === SitupReasonCode.VALID_FULL_SITUP
        ) {
          fullSitupValidCount += 1
        } else {
          standardSitupValidCount += 1
        }
        if (Number.isFinite(a.peakTrunkElevationDeg) && a.peakTrunkElevationDeg >= 0) {
          situpElevations.push(a.peakTrunkElevationDeg)
        }
        if (Number.isFinite(a.minHipAngleDeg) && a.minHipAngleDeg > 0) {
          situpHipAngles.push(a.minHipAngleDeg)
        }
      }
    } else if (a.outcome === RepOutcome.REJECTED_REP) {
      invalidReps += 1
      rejectedReasonCounts[a.reasonCode] = (rejectedReasonCounts[a.reasonCode] ?? 0) + 1
    } else {
      unscoredCount += 1
      unscoredReasonCounts[a.reasonCode] = (unscoredReasonCounts[a.reasonCode] ?? 0) + 1
    }
  }

  // Fallback only if attempts array is empty while summary counts were recorded.
  if (attempts.length === 0 && session.metrics) {
    validReps = session.metrics.validReps
    invalidReps = session.metrics.invalidReps
    unscoredCount = session.metrics.unscoredCount
  }

  const timing = extractReliableValidRepDurations(attempts)

  const squatDetail: SquatSessionDetail | null =
    exerciseId === 'squat'
      ? {
          belowParallelValidCount,
          parallelValidCount,
          clearPassCount,
          borderlineParallelCount,
          meanValidMinKneeAngleDeg:
            squatAngles.length > 0
              ? Math.round((squatAngles.reduce((s, v) => s + v, 0) / squatAngles.length) * 10) / 10
              : null,
          deepestValidKneeAngleDeg:
            squatAngles.length > 0 ? Math.round(Math.min(...squatAngles) * 10) / 10 : null,
        }
      : null

  const situpDetail: SitupSessionDetail | null =
    exerciseId === 'situp'
      ? {
          fullSitupValidCount,
          standardSitupValidCount,
          meanValidPeakTrunkElevationDeg:
            situpElevations.length > 0
              ? Math.round(
                  (situpElevations.reduce((s, v) => s + v, 0) / situpElevations.length) * 10,
                ) / 10
              : null,
          bestValidPeakTrunkElevationDeg:
            situpElevations.length > 0
              ? Math.round(Math.max(...situpElevations) * 10) / 10
              : null,
          meanValidMinHipAngleDeg:
            situpHipAngles.length > 0
              ? Math.round(
                  (situpHipAngles.reduce((s, v) => s + v, 0) / situpHipAngles.length) * 10,
                ) / 10
              : null,
        }
      : null

  return {
    sessionId: session.sessionId,
    exerciseId,
    mode: session.mode,
    completionStatus,
    validReps,
    invalidReps,
    unscoredCount,
    durationMs: Math.max(0, Math.round(session.workoutDurationMs)),
    timing,
    rejectedReasonCounts,
    unscoredReasonCounts,
    squatDetail,
    situpDetail,
  }
}

export interface RepTimelineGraphNode {
  readonly seq: number
  readonly outcome: RepOutcome
  readonly reasonCode: string
  readonly xNorm: number
  readonly xLabelSec: number | null
  readonly durationMs: number | null
  readonly yNorm: number | null
  readonly cumulativeValidReps: number
  readonly runningAvgValidSec: number | null
  readonly minKneeAngleDeg: number | null
  readonly peakTrunkElevationDeg: number | null
}

export interface RepTimelineGraphModel {
  readonly xAxisMode: 'elapsed_time' | 'sequence'
  readonly hasReliableTimestamps: boolean
  readonly hasReliableDurations: boolean
  readonly yMinSec: 0
  readonly yMaxSec: number
  readonly totalSpanSec: number | null
  readonly validTrendCount: number
  readonly nodes: readonly RepTimelineGraphNode[]
}

export function buildRepTimelineGraphModel(
  session: StoredWorkoutSession<ExerciseAttemptBase>,
): RepTimelineGraphModel {
  const attempts = Array.isArray(session.attempts) ? session.attempts : []
  if (attempts.length === 0) {
    return {
      xAxisMode: 'sequence',
      hasReliableTimestamps: false,
      hasReliableDurations: false,
      yMinSec: 0,
      yMaxSec: 4,
      totalSpanSec: null,
      validTrendCount: 0,
      nodes: [],
    }
  }

  const timestamps = attempts.map(resolveAttemptCompletionMs)
  const durations = attempts.map(resolveAttemptDurationMs)

  let monotonic = timestamps.every((ts): ts is number => ts !== null)
  if (monotonic) {
    for (let i = 1; i < timestamps.length; i += 1) {
      if (timestamps[i]! < timestamps[i - 1]!) {
        monotonic = false
        break
      }
    }
  }

  const firstTs = monotonic ? timestamps[0]! : 0
  const lastTs = monotonic ? timestamps[timestamps.length - 1]! : 0
  const hasReliableTimestamps = monotonic && attempts.length >= 2 && lastTs > firstTs
  const xAxisMode: 'elapsed_time' | 'sequence' = hasReliableTimestamps ? 'elapsed_time' : 'sequence'

  const positiveDurationsSec = durations
    .filter((d): d is number => d !== null && d > 0)
    .map((d) => d / 1000)
  const hasReliableDurations = positiveDurationsSec.length > 0
  const yMaxSec = hasReliableDurations
    ? Math.max(3, Math.ceil(Math.max(...positiveDurationsSec) * 1.15))
    : 4

  let cumulativeValidReps = 0
  let validDurSumSec = 0
  let validDurCount = 0
  let validTrendCount = 0

  const nodes: RepTimelineGraphNode[] = attempts.map((a, idx) => {
    const durMs = durations[idx]
    const durSec = durMs !== null ? durMs / 1000 : null

    if (a.outcome === RepOutcome.ACCEPTED_REP) {
      cumulativeValidReps += 1
      if (durSec !== null) {
        validDurSumSec += durSec
        validDurCount += 1
        validTrendCount += 1
      }
    }

    const xNorm =
      attempts.length === 1
        ? 0.5
        : xAxisMode === 'elapsed_time'
          ? (timestamps[idx]! - firstTs) / (lastTs - firstTs)
          : idx / (attempts.length - 1)

    const xLabelSec =
      monotonic && timestamps[idx] !== null
        ? Math.round(((timestamps[idx]! - firstTs) / 1000) * 10) / 10
        : null

    const yNorm = durSec !== null ? Math.max(0, Math.min(1, durSec / yMaxSec)) : null
    const runningAvgValidSec =
      validDurCount > 0 ? Math.round((validDurSumSec / validDurCount) * 100) / 100 : null

    return {
      seq: a.seq,
      outcome: a.outcome,
      reasonCode: a.reasonCode,
      xNorm,
      xLabelSec,
      durationMs: durMs,
      yNorm,
      cumulativeValidReps,
      runningAvgValidSec,
      minKneeAngleDeg: isSquatAttemptRecord(a) && Number.isFinite(a.minKneeAngleDeg) ? a.minKneeAngleDeg : null,
      peakTrunkElevationDeg:
        isSitupAttemptRecord(a) && Number.isFinite(a.peakTrunkElevationDeg)
          ? a.peakTrunkElevationDeg
          : null,
    }
  })

  return {
    xAxisMode,
    hasReliableTimestamps,
    hasReliableDurations,
    yMinSec: 0,
    yMaxSec,
    totalSpanSec: hasReliableTimestamps ? Math.round(((lastTs - firstTs) / 1000) * 10) / 10 : null,
    validTrendCount,
    nodes,
  }
}

export interface ModePersonalRecord {
  readonly exerciseId: ProfileExerciseId
  readonly mode: WorkoutMode
  readonly sessionId: string
  readonly endedAtIso: string
  readonly validReps: number
  readonly invalidReps: number
  readonly avgValidDurationMs: number | null
  readonly tempoConsistencyPct: number | null
  readonly tiedCount: number
  readonly recordSessionIds: readonly string[]
}

export interface SecondaryPersonalRecord {
  readonly exerciseId: ProfileExerciseId
  readonly sessionId: string
  readonly mode: WorkoutMode
  readonly endedAtIso: string
  readonly value: number
  readonly validReps: number
}

export interface ExercisePersonalRecords {
  readonly exerciseId: ProfileExerciseId
  readonly byMode: Record<WorkoutMode, ModePersonalRecord | null>
  readonly bestConsistency: SecondaryPersonalRecord | null
  readonly fastestAvgPace: SecondaryPersonalRecord | null
}

export interface AthletePersonalRecords {
  readonly squat: ExercisePersonalRecords
  readonly situp: ExercisePersonalRecords
}

function emptyExercisePR(exerciseId: ProfileExerciseId): ExercisePersonalRecords {
  return {
    exerciseId,
    byMode: {
      [WorkoutMode.UNLIMITED]: null,
      [WorkoutMode.TIMED_30]: null,
      [WorkoutMode.TIMED_60]: null,
    },
    bestConsistency: null,
    fastestAvgPace: null,
  }
}

function compareModePRCandidate(
  a: ExerciseSessionDetailSummary & { endedAtIso: string },
  b: ExerciseSessionDetailSummary & { endedAtIso: string },
): number {
  if (a.validReps !== b.validReps) return b.validReps - a.validReps
  if (a.invalidReps !== b.invalidReps) return a.invalidReps - b.invalidReps
  const aCons = a.timing.tempoConsistencyPct ?? -1
  const bCons = b.timing.tempoConsistencyPct ?? -1
  if (aCons !== bCons) return bCons - aCons
  return a.endedAtIso.localeCompare(b.endedAtIso)
}

export function computePersonalRecords(
  sessions: readonly StoredWorkoutSession<ExerciseAttemptBase>[],
): AthletePersonalRecords {
  const result: Record<ProfileExerciseId, ExercisePersonalRecords> = {
    squat: emptyExercisePR('squat'),
    situp: emptyExercisePR('situp'),
  }

  for (const exerciseId of ACTIVE_PROFILE_EXERCISES) {
    const eligible = sessions
      .filter((s) => normalizeSessionExerciseId(s) === exerciseId)
      .map((s) => ({
        ...summarizeExerciseSessionDetail(s),
        endedAtIso: s.endedAtIso,
      }))
      .filter((s) => s.completionStatus === 'COMPLETED' && s.validReps >= 1)

    const byMode: Record<WorkoutMode, ModePersonalRecord | null> = {
      [WorkoutMode.UNLIMITED]: null,
      [WorkoutMode.TIMED_30]: null,
      [WorkoutMode.TIMED_60]: null,
    }

    for (const mode of PROFILE_WORKOUT_MODES) {
      const cohort = eligible.filter((s) => s.mode === mode)
      if (cohort.length === 0) continue
      const sorted = [...cohort].sort(compareModePRCandidate)
      const winner = sorted[0]
      const tied = cohort.filter((s) => s.validReps === winner.validReps)
      byMode[mode] = {
        exerciseId,
        mode,
        sessionId: winner.sessionId,
        endedAtIso: winner.endedAtIso,
        validReps: winner.validReps,
        invalidReps: winner.invalidReps,
        avgValidDurationMs: winner.timing.avgValidDurationMs,
        tempoConsistencyPct: winner.timing.tempoConsistencyPct,
        tiedCount: tied.length,
        recordSessionIds: tied.map((t) => t.sessionId),
      }
    }

    const with3Plus = eligible.filter((s) => s.validReps >= 3)
    const consCandidates = with3Plus.filter((s) => s.timing.tempoConsistencyPct !== null)
    const bestConsistency =
      consCandidates.length > 0
        ? [...consCandidates].sort((a, b) => {
            const diff = b.timing.tempoConsistencyPct! - a.timing.tempoConsistencyPct!
            if (diff !== 0) return diff
            if (b.validReps !== a.validReps) return b.validReps - a.validReps
            return a.endedAtIso.localeCompare(b.endedAtIso)
          })[0]
        : null

    const paceCandidates = with3Plus.filter(
      (s) => s.timing.avgValidDurationMs !== null && s.timing.avgValidDurationMs > 0,
    )
    const fastestAvgPace =
      paceCandidates.length > 0
        ? [...paceCandidates].sort((a, b) => {
            const diff = a.timing.avgValidDurationMs! - b.timing.avgValidDurationMs!
            if (diff !== 0) return diff
            if (b.validReps !== a.validReps) return b.validReps - a.validReps
            return a.endedAtIso.localeCompare(b.endedAtIso)
          })[0]
        : null

    result[exerciseId] = {
      exerciseId,
      byMode,
      bestConsistency: bestConsistency
        ? {
            exerciseId,
            sessionId: bestConsistency.sessionId,
            mode: bestConsistency.mode,
            endedAtIso: bestConsistency.endedAtIso,
            value: bestConsistency.timing.tempoConsistencyPct!,
            validReps: bestConsistency.validReps,
          }
        : null,
      fastestAvgPace: fastestAvgPace
        ? {
            exerciseId,
            sessionId: fastestAvgPace.sessionId,
            mode: fastestAvgPace.mode,
            endedAtIso: fastestAvgPace.endedAtIso,
            value: fastestAvgPace.timing.avgValidDurationMs!,
            validReps: fastestAvgPace.validReps,
          }
        : null,
    }
  }

  return result
}

export interface HistoryTrendPoint {
  readonly sessionId: string
  readonly endedAtIso: string
  readonly validReps: number
  readonly invalidReps: number
  readonly unscoredCount: number
  readonly avgValidDurationMs: number | null
  readonly tempoConsistencyPct: number | null
  readonly isPersonalBest: boolean
}

export interface ComparableSessionComparison {
  readonly vsPrevious: {
    readonly previousSessionId: string
    readonly previousEndedAtIso: string
    readonly validRepsDelta: number
    readonly avgDurationDeltaMs: number | null
    readonly consistencyDeltaPct: number | null
  } | null
  readonly vsPersonalBest: {
    readonly isPersonalBest: boolean
    readonly validRepsDeltaFromBest: number
    readonly bestValidReps: number
    readonly bestSessionId: string
  } | null
}

export interface ComparableHistorySeries {
  readonly exerciseId: ProfileExerciseId
  readonly mode: WorkoutMode
  readonly yMinReps: 0
  readonly yMaxReps: number
  readonly hasSufficientHistoryForTrend: boolean
  readonly points: readonly HistoryTrendPoint[]
  readonly comparison: ComparableSessionComparison
}

export function buildComparableHistorySeries(
  sessions: readonly StoredWorkoutSession<ExerciseAttemptBase>[],
  exerciseId: ProfileExerciseId,
  mode: WorkoutMode,
  focusSessionId?: string | null,
): ComparableHistorySeries {
  const cohort = sessions
    .filter((s) => normalizeSessionExerciseId(s) === exerciseId && s.mode === mode)
    .map((s) => ({
      summary: summarizeExerciseSessionDetail(s),
      endedAtIso: s.endedAtIso,
    }))
    .filter((item) => item.summary.completionStatus === 'COMPLETED')
    .sort((a, b) => a.endedAtIso.localeCompare(b.endedAtIso))

  if (cohort.length === 0) {
    return {
      exerciseId,
      mode,
      yMinReps: 0,
      yMaxReps: 5,
      hasSufficientHistoryForTrend: false,
      points: [],
      comparison: { vsPrevious: null, vsPersonalBest: null },
    }
  }

  const maxValidReps = Math.max(...cohort.map((item) => item.summary.validReps))
  const yMaxReps = Math.max(5, Math.ceil(maxValidReps * 1.15))

  const points: HistoryTrendPoint[] = cohort.map((item) => ({
    sessionId: item.summary.sessionId,
    endedAtIso: item.endedAtIso,
    validReps: item.summary.validReps,
    invalidReps: item.summary.invalidReps,
    unscoredCount: item.summary.unscoredCount,
    avgValidDurationMs: item.summary.timing.avgValidDurationMs,
    tempoConsistencyPct: item.summary.timing.tempoConsistencyPct,
    isPersonalBest: maxValidReps >= 1 && item.summary.validReps === maxValidReps,
  }))

  let focusIdx = focusSessionId ? points.findIndex((p) => p.sessionId === focusSessionId) : -1
  if (focusIdx < 0) focusIdx = points.length - 1
  const focus = points[focusIdx]
  const prev = focusIdx > 0 ? points[focusIdx - 1] : null

  const bestPoint = points.find((p) => p.validReps === maxValidReps) ?? focus

  return {
    exerciseId,
    mode,
    yMinReps: 0,
    yMaxReps,
    hasSufficientHistoryForTrend: points.length >= 2,
    points,
    comparison: {
      vsPrevious: prev
        ? {
            previousSessionId: prev.sessionId,
            previousEndedAtIso: prev.endedAtIso,
            validRepsDelta: focus.validReps - prev.validReps,
            avgDurationDeltaMs:
              focus.avgValidDurationMs !== null && prev.avgValidDurationMs !== null
                ? focus.avgValidDurationMs - prev.avgValidDurationMs
                : null,
            consistencyDeltaPct:
              focus.tempoConsistencyPct !== null && prev.tempoConsistencyPct !== null
                ? Math.round((focus.tempoConsistencyPct - prev.tempoConsistencyPct) * 10) / 10
                : null,
          }
        : null,
      vsPersonalBest:
        maxValidReps >= 1
          ? {
              isPersonalBest: focus.validReps === maxValidReps,
              validRepsDeltaFromBest: focus.validReps - maxValidReps,
              bestValidReps: maxValidReps,
              bestSessionId: bestPoint.sessionId,
            }
          : null,
    },
  }
}

export interface AthleteOverviewStats {
  readonly completedSessionCount: number
  readonly interruptedOrEarlyCount: number
  readonly failedUploadCount: number
  readonly totalValidReps: number
  readonly totalInvalidReps: number
  readonly totalUnscoredCount: number
  readonly squatCompletedCount: number
  readonly squatValidReps: number
  readonly situpCompletedCount: number
  readonly situpValidReps: number
  readonly availableCountsByCohort: Record<ProfileExerciseId, Record<WorkoutMode, number>>
}

export function computeAthleteOverviewStats(
  sessions: readonly StoredWorkoutSession<ExerciseAttemptBase>[],
): AthleteOverviewStats {
  let completedSessionCount = 0
  let interruptedOrEarlyCount = 0
  let failedUploadCount = 0
  let totalValidReps = 0
  let totalInvalidReps = 0
  let totalUnscoredCount = 0
  let squatCompletedCount = 0
  let squatValidReps = 0
  let situpCompletedCount = 0
  let situpValidReps = 0

  const availableCountsByCohort: Record<ProfileExerciseId, Record<WorkoutMode, number>> = {
    squat: {
      [WorkoutMode.UNLIMITED]: 0,
      [WorkoutMode.TIMED_30]: 0,
      [WorkoutMode.TIMED_60]: 0,
    },
    situp: {
      [WorkoutMode.UNLIMITED]: 0,
      [WorkoutMode.TIMED_30]: 0,
      [WorkoutMode.TIMED_60]: 0,
    },
  }

  for (const s of sessions) {
    const exId = normalizeSessionExerciseId(s)
    if (!isProfileExerciseId(exId)) continue
    const detail = summarizeExerciseSessionDetail(s)

    if (detail.completionStatus === 'FAILED_ANALYSIS') {
      failedUploadCount += 1
      continue
    }

    totalValidReps += detail.validReps
    totalInvalidReps += detail.invalidReps
    totalUnscoredCount += detail.unscoredCount

    if (exId === 'squat') squatValidReps += detail.validReps
    else situpValidReps += detail.validReps

    if (detail.completionStatus === 'COMPLETED') {
      completedSessionCount += 1
      availableCountsByCohort[exId][detail.mode] += 1
      if (exId === 'squat') squatCompletedCount += 1
      else situpCompletedCount += 1
    } else {
      interruptedOrEarlyCount += 1
    }
  }

  return {
    completedSessionCount,
    interruptedOrEarlyCount,
    failedUploadCount,
    totalValidReps,
    totalInvalidReps,
    totalUnscoredCount,
    squatCompletedCount,
    squatValidReps,
    situpCompletedCount,
    situpValidReps,
    availableCountsByCohort,
  }
}
