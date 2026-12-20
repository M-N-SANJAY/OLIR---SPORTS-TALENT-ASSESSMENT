import {
  classifySessionCompletion,
  computeAthleteOverviewStats,
  computePersonalRecords,
  normalizeSessionExerciseId,
} from './athleteProfileAnalytics'
import type { StoredWorkoutSession } from './sessionMetrics'
import type { ExerciseAttemptBase } from '../exercises/contract'

export type MilestoneId =
  | 'first_verified'
  | 'clean_form_set'
  | 'tempo_90'
  | 'volume_10'
  | 'volume_25'
  | 'dual_protocol'

export interface EarnedMilestone {
  readonly id: MilestoneId
  readonly earned: boolean
  readonly current: number
  readonly target: number
  readonly progressLabel: string
}

export type SessionHighlightId = 'personal_best' | 'clean_form_set' | 'tempo_90'

type AnyStoredSession = StoredWorkoutSession<ExerciseAttemptBase>

/**
 * Computes strictly real, deterministic milestones derived from persisted
 * IndexedDB sessions. Never invents streaks, composite scores, or fake badges.
 */
export function computeEarnedMilestones(
  sessions: readonly AnyStoredSession[],
): EarnedMilestone[] {
  const overview = computeAthleteOverviewStats(sessions)
  const completed = sessions.filter((s) => classifySessionCompletion(s) === 'COMPLETED')

  const hasFirstVerified = completed.some((s) => s.metrics.validReps >= 1)
  const hasCleanFormSet = completed.some(
    (s) => s.metrics.validReps >= 3 && s.metrics.invalidReps === 0,
  )
  const bestTempo = completed.reduce((max, s) => {
    if (s.metrics.validReps < 3 || s.metrics.tempoConsistencyPct === null) return max
    return Math.max(max, s.metrics.tempoConsistencyPct)
  }, 0)
  const hasTempo90 = bestTempo >= 90
  const hasDualProtocol = overview.squatCompletedCount > 0 && overview.situpCompletedCount > 0
  const dualCount =
    (overview.squatCompletedCount > 0 ? 1 : 0) + (overview.situpCompletedCount > 0 ? 1 : 0)

  return [
    {
      id: 'first_verified',
      earned: hasFirstVerified,
      current: hasFirstVerified ? 1 : 0,
      target: 1,
      progressLabel: hasFirstVerified ? '1 / 1' : '0 / 1',
    },
    {
      id: 'clean_form_set',
      earned: hasCleanFormSet,
      current: hasCleanFormSet ? 1 : 0,
      target: 1,
      progressLabel: hasCleanFormSet ? '1 / 1' : '0 / 1',
    },
    {
      id: 'tempo_90',
      earned: hasTempo90,
      current: Math.min(90, Math.round(bestTempo)),
      target: 90,
      progressLabel: bestTempo > 0 ? `${Math.round(bestTempo)}% / 90%` : '0% / 90%',
    },
    {
      id: 'volume_10',
      earned: overview.totalValidReps >= 10,
      current: Math.min(10, overview.totalValidReps),
      target: 10,
      progressLabel: `${Math.min(10, overview.totalValidReps)} / 10`,
    },
    {
      id: 'volume_25',
      earned: overview.totalValidReps >= 25,
      current: Math.min(25, overview.totalValidReps),
      target: 25,
      progressLabel: `${Math.min(25, overview.totalValidReps)} / 25`,
    },
    {
      id: 'dual_protocol',
      earned: hasDualProtocol,
      current: dualCount,
      target: 2,
      progressLabel: `${dualCount} / 2`,
    },
  ]
}

/**
 * Derives truthful achievement highlights earned by a single completed session.
 */
export function computeSessionHighlights(
  session: AnyStoredSession | null,
  allSessions: readonly AnyStoredSession[],
): SessionHighlightId[] {
  if (!session) return []
  if (classifySessionCompletion(session) !== 'COMPLETED') return []
  if (session.metrics.validReps < 1) return []

  const highlights: SessionHighlightId[] = []
  const exId = normalizeSessionExerciseId(session)
  if (exId === 'squat' || exId === 'situp') {
    const prs = computePersonalRecords(allSessions)
    const bucket = prs[exId].byMode[session.mode]
    if (bucket && bucket.recordSessionIds.includes(session.sessionId)) {
      highlights.push('personal_best')
    }
  }

  if (session.metrics.validReps >= 3 && session.metrics.invalidReps === 0) {
    highlights.push('clean_form_set')
  }
  if (
    session.metrics.validReps >= 3 &&
    session.metrics.tempoConsistencyPct !== null &&
    session.metrics.tempoConsistencyPct >= 90
  ) {
    highlights.push('tempo_90')
  }

  return highlights
}
