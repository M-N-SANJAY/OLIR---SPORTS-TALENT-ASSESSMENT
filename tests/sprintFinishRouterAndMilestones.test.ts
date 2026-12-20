import { describe, expect, it } from 'vitest'
import {
  computeEarnedMilestones,
  computeSessionHighlights,
} from '../src/analytics/milestones'
import { computeSessionMetrics, type StoredWorkoutSession } from '../src/analytics/sessionMetrics'
import type { ExerciseAttemptBase } from '../src/exercises/contract'
import {
  DepthQuality,
  DepthTier,
  RepOutcome,
  RepReasonCode,
  VerificationStatus,
  WorkoutMode,
  type RepAttemptRecord,
} from '../src/exercises/types'
import { en } from '../src/i18n/en'
import { ta } from '../src/i18n/ta'
import {
  formatHashRoute,
  getRouteNavDestination,
  isImmersiveRoute,
  parseHashRoute,
  resolveLiveSessionStatus,
} from '../src/ui/router'

function makeRep(seq: number, outcome: RepOutcome, durationMs = 2000): RepAttemptRecord {
  return {
    seq,
    outcome,
    reasonCode:
      outcome === RepOutcome.ACCEPTED_REP
        ? RepReasonCode.VALID_BELOW_PARALLEL
        : outcome === RepOutcome.REJECTED_REP
          ? RepReasonCode.INSUFFICIENT_DEPTH_HALF
          : RepReasonCode.TRACKING_LOSS_ABORT,
    depthTier: outcome === RepOutcome.ACCEPTED_REP ? DepthTier.BELOW_PARALLEL : DepthTier.HALF,
    depthQuality:
      outcome === RepOutcome.ACCEPTED_REP ? DepthQuality.CLEAR_PASS : DepthQuality.CLEAR_SHALLOW,
    durationMs,
    minKneeAngleDeg: outcome === RepOutcome.ACCEPTED_REP ? 78 : 114,
    minDescentRatio: outcome === RepOutcome.ACCEPTED_REP ? 0.0 : 0.25,
    meanConfidence: 0.94,
    viewpoint: 'diagonal',
    timestampMs: seq * 2500,
  }
}

function makeSession(
  id: string,
  exerciseId: 'squat' | 'situp',
  mode: WorkoutMode,
  attempts: RepAttemptRecord[],
  endedAtIso = '2026-12-20T05:00:00.000Z',
): StoredWorkoutSession<ExerciseAttemptBase> {
  return {
    sessionId: id,
    athleteName: 'Arjun',
    exerciseId,
    protocolVersion: '1.0.0',
    mode,
    source: 'webcam',
    startedAtIso: endedAtIso,
    endedAtIso,
    workoutDurationMs: mode === WorkoutMode.TIMED_60 ? 60_000 : mode === WorkoutMode.TIMED_30 ? 30_000 : 45_000,
    verificationStatus: VerificationStatus.LIVE_VERIFIED,
    syncState: 'SAVED_LOCAL',
    dataProvenance: 'MEASURED',
    attempts,
    metrics: computeSessionMetrics(attempts),
    telemetry: {
      activeDelegate: 'GPU',
      measuredFps: 30,
      meanInferenceMs: 18,
      p95InferenceMs: 24,
      processedFrames: 600,
      poseDetectedFrames: 590,
      trackingAvailabilityPct: 98,
    },
    language: 'en',
  }
}

describe('Hash router & immersive navigation invariants', () => {
  it('parses and formats every supported route cleanly and sanitizes unknown values', () => {
    expect(parseHashRoute('')).toEqual({ name: 'home' })
    expect(parseHashRoute('#/')).toEqual({ name: 'home' })
    expect(parseHashRoute('#/exercises')).toEqual({ name: 'exercises' })
    expect(parseHashRoute('#/setup/situp')).toEqual({ name: 'setup', exerciseId: 'situp' })
    expect(parseHashRoute('#/setup/unknown')).toEqual({ name: 'setup', exerciseId: 'squat' })
    expect(parseHashRoute('#/live/squat')).toEqual({ name: 'live', exerciseId: 'squat' })
    expect(parseHashRoute('#/upload/situp')).toEqual({ name: 'upload', exerciseId: 'situp' })
    expect(parseHashRoute('#/results/abc-123')).toEqual({ name: 'results', sessionId: 'abc-123' })
    expect(parseHashRoute('#/analytics')).toEqual({ name: 'progress', tab: 'analytics' })
    expect(parseHashRoute('#/history')).toEqual({ name: 'progress', tab: 'history' })
    expect(parseHashRoute('#/profile')).toEqual({ name: 'profile', editing: false })
    expect(parseHashRoute('#/profile/edit')).toEqual({ name: 'profile', editing: true })
    expect(parseHashRoute('#/settings')).toEqual({ name: 'settings' })

    expect(formatHashRoute({ name: 'progress', tab: 'history' })).toBe('#/history')
    expect(formatHashRoute({ name: 'progress', tab: 'analytics' })).toBe('#/analytics')
    expect(formatHashRoute({ name: 'profile', editing: true })).toBe('#/profile/edit')
    expect(formatHashRoute({ name: 'results', sessionId: 's 1' })).toBe('#/results/s%201')

    expect(isImmersiveRoute({ name: 'live', exerciseId: 'squat' })).toBe(true)
    expect(isImmersiveRoute({ name: 'upload', exerciseId: 'situp' })).toBe(true)
    expect(isImmersiveRoute({ name: 'setup', exerciseId: 'squat' })).toBe(false)
    expect(getRouteNavDestination({ name: 'setup', exerciseId: 'squat' })).toBe('exercises')
    expect(getRouteNavDestination({ name: 'results', sessionId: '1' })).toBe('progress')
  })

  it('never emits valid/Active tone while uncalibrated or paused', () => {
    const setupStatus = resolveLiveSessionStatus({
      cameraError: null,
      modelLoading: false,
      cameraReacquiring: false,
      cameraStreamReleased: false,
      manualPaused: false,
      visibilityPaused: false,
      isCalibrated: false,
      phase: 'UNREADY',
      phaseLabel: en.phases.UNREADY,
      dict: en,
    })
    expect(setupStatus.tone).toBe('caution')
    expect(setupStatus.label).toBe(en.phases.UNREADY)
    expect(setupStatus.label).not.toBe(en.sessionActiveBadge)

    const calibStatus = resolveLiveSessionStatus({
      cameraError: null,
      modelLoading: false,
      cameraReacquiring: false,
      cameraStreamReleased: false,
      manualPaused: false,
      visibilityPaused: false,
      isCalibrated: false,
      phase: 'CALIBRATING',
      phaseLabel: en.phases.CALIBRATING,
      dict: en,
    })
    expect(calibStatus.tone).toBe('info')

    const pausedStatus = resolveLiveSessionStatus({
      cameraError: null,
      modelLoading: false,
      cameraReacquiring: false,
      cameraStreamReleased: false,
      manualPaused: true,
      visibilityPaused: false,
      isCalibrated: true,
      phase: 'READY_STANDING',
      phaseLabel: en.phases.READY_STANDING,
      dict: en,
    })
    expect(pausedStatus.tone).toBe('caution')
    expect(pausedStatus.label).toBe(en.sessionPausedBadge)

    const readyStatus = resolveLiveSessionStatus({
      cameraError: null,
      modelLoading: false,
      cameraReacquiring: false,
      cameraStreamReleased: false,
      manualPaused: false,
      visibilityPaused: false,
      isCalibrated: true,
      phase: 'READY_STANDING',
      phaseLabel: en.phases.READY_STANDING,
      dict: en,
    })
    expect(readyStatus.tone).toBe('valid')

    const taSetup = resolveLiveSessionStatus({
      cameraError: null,
      modelLoading: false,
      cameraReacquiring: false,
      cameraStreamReleased: false,
      manualPaused: false,
      visibilityPaused: false,
      isCalibrated: false,
      phase: 'UNREADY',
      phaseLabel: ta.phases.UNREADY,
      dict: ta,
    })
    expect(taSetup.label).toBe(ta.phases.UNREADY)
  })
})

describe('Honest milestones & session highlights', () => {
  it('earns zero milestones on empty history and computes real achievements from saved sessions', () => {
    const empty = computeEarnedMilestones([])
    expect(empty.every((m) => !m.earned)).toBe(true)
    expect(computeSessionHighlights(null, [])).toEqual([])

    const cleanSquat = makeSession(
      'sq-clean',
      'squat',
      WorkoutMode.UNLIMITED,
      [
        makeRep(1, RepOutcome.ACCEPTED_REP, 2000),
        makeRep(2, RepOutcome.ACCEPTED_REP, 2050),
        makeRep(3, RepOutcome.ACCEPTED_REP, 2020),
        makeRep(4, RepOutcome.ACCEPTED_REP, 2010),
        makeRep(5, RepOutcome.ACCEPTED_REP, 2000),
      ],
      '2026-12-19T08:00:00.000Z',
    )
    const situpWithReject = makeSession(
      'su-1',
      'situp',
      WorkoutMode.TIMED_60,
      [
        makeRep(1, RepOutcome.ACCEPTED_REP, 2100),
        makeRep(2, RepOutcome.ACCEPTED_REP, 2150),
        makeRep(3, RepOutcome.REJECTED_REP, 1200),
        makeRep(4, RepOutcome.ACCEPTED_REP, 2120),
        makeRep(5, RepOutcome.ACCEPTED_REP, 2140),
        makeRep(6, RepOutcome.ACCEPTED_REP, 2110),
      ],
      '2026-12-20T08:00:00.000Z',
    )

    const ms = computeEarnedMilestones([cleanSquat, situpWithReject])
    const byId = Object.fromEntries(ms.map((m) => [m.id, m.earned]))
    expect(byId.first_verified).toBe(true)
    expect(byId.clean_form_set).toBe(true)
    expect(byId.tempo_90).toBe(true)
    expect(byId.volume_10).toBe(true)
    expect(byId.volume_25).toBe(false)
    expect(byId.dual_protocol).toBe(true)

    expect(computeSessionHighlights(cleanSquat, [cleanSquat, situpWithReject])).toEqual([
      'personal_best',
      'clean_form_set',
      'tempo_90',
    ])
    expect(computeSessionHighlights(situpWithReject, [cleanSquat, situpWithReject])).toEqual([
      'personal_best',
      'tempo_90',
    ])
  })
})
