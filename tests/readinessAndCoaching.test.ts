import { describe, expect, it } from 'vitest'
import { CoachingArbiter } from '../src/coaching/coachingArbiter'
import { CuePriority } from '../src/coaching/phraseCatalog'
import { evaluateCameraReadiness } from '../src/cv/cameraReadiness'
import { DistanceFeedback, ReadinessGateId, ViewpointKind } from '../src/exercises/types'
import { buildPoseFrame } from './synthetic/squatGenerator'

describe('evaluateCameraReadiness — 6 readiness gates', () => {
  it('passes when single full-body athlete stands well-framed and lit', () => {
    const frame = buildPoseFrame({ timestampMs: 0, depthFraction: 0, scale: 1.0 })
    const res = evaluateCameraReadiness(frame, ViewpointKind.DIAGONAL)
    expect(res.allPassed).toBe(true)
    expect(res.primaryBlockingGate).toBeNull()
  })

  it('blocks when athlete is too close or too far', () => {
    const tooClose = buildPoseFrame({ timestampMs: 0, depthFraction: 0, scale: 1.48, offsetY: 0.96 })
    const resClose = evaluateCameraReadiness(tooClose, ViewpointKind.DIAGONAL)
    expect(resClose.gates.DISTANCE_OK).toBe(false)
    expect(resClose.distanceFeedback).toBe(DistanceFeedback.TOO_CLOSE)

    const tooFar = buildPoseFrame({ timestampMs: 0, depthFraction: 0, scale: 0.42 })
    const resFar = evaluateCameraReadiness(tooFar, ViewpointKind.DIAGONAL)
    expect(resFar.gates.DISTANCE_OK).toBe(false)
    expect(resFar.distanceFeedback).toBe(DistanceFeedback.TOO_FAR)
  })

  it('blocks on low lighting or clipped ankles', () => {
    const dark = buildPoseFrame({ timestampMs: 0, depthFraction: 0, frameLuma: 12 })
    expect(evaluateCameraReadiness(dark, ViewpointKind.DIAGONAL).primaryBlockingGate).toBe(
      ReadinessGateId.CONFIDENCE_AND_LIGHTING_OK,
    )

    const clipped = buildPoseFrame({ timestampMs: 0, depthFraction: 0, offsetY: 1.02 })
    expect(evaluateCameraReadiness(clipped, ViewpointKind.DIAGONAL).gates.FULL_BODY_FRAMED).toBe(
      false,
    )
  })

  it('ignores distant small bystander (<48% scale) but pauses overlapping second athlete', () => {
    const distant = buildPoseFrame({
      timestampMs: 0,
      depthFraction: 0,
      scale: 0.35,
      offsetX: 0.85,
      offsetY: 0.55,
    })
    const withBystander = buildPoseFrame({
      timestampMs: 0,
      depthFraction: 0,
      scale: 1.0,
      extraPoses: [distant.landmarks],
    })
    expect(evaluateCameraReadiness(withBystander, ViewpointKind.DIAGONAL).allPassed).toBe(true)

    const beside = buildPoseFrame({
      timestampMs: 0,
      depthFraction: 0,
      scale: 0.95,
      offsetX: 0.68,
      offsetY: 0.85,
    })
    const withSecondAthlete = buildPoseFrame({
      timestampMs: 0,
      depthFraction: 0,
      scale: 1.0,
      extraPoses: [beside.landmarks],
    })
    const res = evaluateCameraReadiness(withSecondAthlete, ViewpointKind.DIAGONAL)
    expect(res.gates.SINGLE_ATHLETE_FOREGROUND).toBe(false)
    expect(res.secondPersonConflict).toBe(true)
  })
})

describe('CoachingArbiter — priority, cooldowns, low-confidence suppression', () => {
  it('suppresses form corrections when tracking confidence is low', () => {
    const arbiter = new CoachingArbiter()
    const suppressed = arbiter.evaluate(
      {
        cueId: 'cue_go_deeper',
        priority: CuePriority.FORM_CORRECTION,
        timestampMs: 1000,
        isFormCorrection: true,
      },
      { trackingConfident: false },
    )
    expect(suppressed).toBeNull()
  })

  it('throttles repeated identical cues and lets countdown override', () => {
    const arbiter = new CoachingArbiter(2600, 5500)
    const first = arbiter.evaluate(
      {
        cueId: 'cue_go_deeper',
        priority: CuePriority.FORM_CORRECTION,
        timestampMs: 1000,
        isFormCorrection: true,
      },
      { trackingConfident: true },
    )
    expect(first?.cueId).toBe('cue_go_deeper')

    const repeatSoon = arbiter.evaluate(
      {
        cueId: 'cue_go_deeper',
        priority: CuePriority.FORM_CORRECTION,
        timestampMs: 3000,
        isFormCorrection: true,
      },
      { trackingConfident: true },
    )
    expect(repeatSoon).toBeNull()

    const countdown = arbiter.evaluate(
      {
        cueId: 'countdown_5',
        priority: CuePriority.COUNTDOWN,
        timestampMs: 3100,
      },
      { trackingConfident: false },
    )
    expect(countdown?.cueId).toBe('countdown_5')
  })
})
