import { describe, expect, it } from 'vitest'
import { RepOutcome, ViewpointKind, type PoseFrameInput } from '../src/exercises/types'
import {
  STANDARD_GRAVITY_M_S2,
  computeJumpHeightCmFromFlightMs,
  computeJumpHeightMetersFromFlightSeconds,
  estimateJumpUncertaintyAndConfidence,
  interpolateThresholdCrossingMs,
} from '../src/exercises/verticalJump/jumpPhysics'
import { DEFAULT_VERTICAL_JUMP_PROTOCOL } from '../src/exercises/verticalJump/verticalJumpProtocol'
import { evaluateVerticalJumpReadinessDetailed } from '../src/exercises/verticalJump/verticalJumpReadiness'
import { VerticalJumpStateMachine } from '../src/exercises/verticalJump/verticalJumpStateMachine'
import {
  BilateralTakeoffQuality,
  JumpHeightConfidence,
  VerticalJumpPhase,
  VerticalJumpReasonCode,
  computeVerticalJumpSummaryStats,
  type VerticalJumpAttemptRecord,
} from '../src/exercises/verticalJump/verticalJumpTypes'
import { analyzeUploadedVerticalJumpSequence } from '../src/exercises/verticalJump/verticalJumpUploadedAnalyzer'
import { verticalJumpExerciseModule } from '../src/exercises/verticalJump/verticalJumpExerciseModule'
import { createEmptyTelemetry } from '../src/workout/uploadedVideoAnalyzer'
import {
  VerticalJumpTimeline,
  buildJumpPoseFrame,
} from './synthetic/verticalJumpGenerator'

function runLive(frames: readonly PoseFrameInput[]): {
  fsm: VerticalJumpStateMachine
  events: VerticalJumpAttemptRecord[]
} {
  const fsm = new VerticalJumpStateMachine(DEFAULT_VERTICAL_JUMP_PROTOCOL)
  const events: VerticalJumpAttemptRecord[] = []
  for (const frame of frames) {
    const step = fsm.update(frame)
    if (step.event) events.push(step.event)
  }
  return { fsm, events }
}

function runUpload(frames: readonly PoseFrameInput[], fileName = 'test-vjump.mp4') {
  const durationMs = frames.length > 0 ? frames[frames.length - 1].timestampMs : 0
  return analyzeUploadedVerticalJumpSequence(
    frames,
    {
      fileName,
      videoDurationMs: durationMs,
      telemetry: createEmptyTelemetry(),
    },
    DEFAULT_VERTICAL_JUMP_PROTOCOL,
  )
}

describe('Vertical Jump physics module (independent verification)', () => {
  it('computes h = g * t^2 / 8 accurately and rejects non-positive inputs', () => {
    expect(STANDARD_GRAVITY_M_S2).toBe(9.80665)
    expect(computeJumpHeightMetersFromFlightSeconds(0)).toBeNull()
    expect(computeJumpHeightMetersFromFlightSeconds(-0.4)).toBeNull()
    expect(computeJumpHeightMetersFromFlightSeconds(Number.NaN)).toBeNull()

    // Exact textbook reference: 40 cm => t = sqrt(8 * 0.40 / 9.80665) = 0.571236... s
    const t40 = Math.sqrt((8 * 0.4) / STANDARD_GRAVITY_M_S2)
    expect(computeJumpHeightMetersFromFlightSeconds(t40)).toBeCloseTo(0.4, 6)
    expect(computeJumpHeightCmFromFlightMs(t40 * 1000)).toBeCloseTo(40, 4)

    // Linear threshold interpolation stays strictly inside [prevTs, currTs].
    expect(interpolateThresholdCrossingMs(100, 0.01, 133, 0.05, 0.03, 'rising')).toBeCloseTo(116.5, 5)
    expect(interpolateThresholdCrossingMs(200, 0.05, 233, 0.01, 0.03, 'falling')).toBeCloseTo(216.5, 5)
  })
})

describe('Phase 5 — Vertical Jump assessment engine (28 required synthetic scenarios)', () => {
  it('1. calibrates from a stable standing baseline', () => {
    const tl = new VerticalJumpTimeline(30).stand(1100)
    const { fsm } = runLive(tl.frames)
    expect(fsm.getBaseline()).not.toBeNull()
    expect(fsm.getPhase()).toBe(VerticalJumpPhase.READY_STANDING)
    expect(fsm.getBaseline()!.standingBodyHeight).toBeGreaterThan(0.3)
  })

  it('2. succeeds calibration on diagonal view with right-to-left facing', () => {
    const tl = new VerticalJumpTimeline(30, { view: 'diagonal', facingDir: -1 }).stand(1100)
    const { fsm } = runLive(tl.frames)
    expect(fsm.getBaseline()).not.toBeNull()
    expect(fsm.getBaseline()!.viewpoint).toBe(ViewpointKind.DIAGONAL)
    expect(fsm.getBaseline()!.facingDir).toBe(-1)
  })

  it('3. fails calibration when athlete keeps bending/moving', () => {
    const tl = new VerticalJumpTimeline(30)
      .kneeBendNoTakeoff(900, 120)
      .kneeBendNoTakeoff(900, 125)
    const { fsm } = runLive(tl.frames)
    expect(fsm.getBaseline()).toBeNull()
    expect(fsm.getPhase()).not.toBe(VerticalJumpPhase.READY_STANDING)
  })

  it('4. accepts a valid bilateral 40 cm vertical jump with honest height & uncertainty', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1000)
      .jump({ heightCm: 40 })
      .stand(800)
    const { events } = runLive(tl.frames)
    expect(events).toHaveLength(1)
    const ev = events[0]
    expect(ev.outcome).toBe(RepOutcome.ACCEPTED_REP)
    expect(ev.reasonCode).toBe(VerticalJumpReasonCode.VALID_VERTICAL_JUMP)
    expect(ev.bilateralTakeoff).toBe(BilateralTakeoffQuality.BILATERAL_SYNC)
    expect(ev.equalHeightAssumed).toBe(true)
    expect(ev.estimatedHeightCm).not.toBeNull()
    expect(ev.uncertaintyCm).not.toBeNull()
    // Expect flight-time estimate close to 40 cm (within honest timing band ±6 cm).
    expect(Math.abs(ev.estimatedHeightCm! - 40)).toBeLessThanOrEqual(6)
    expect(ev.confidenceTier).not.toBe(JumpHeightConfidence.UNSCORED)
  })

  it('5. counts multiple consecutive jumps accurately with distinct heights', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1000)
      .jump({ heightCm: 30 })
      .stand(900)
      .jump({ heightCm: 50 })
      .stand(900)
    const { events } = runLive(tl.frames)
    expect(events).toHaveLength(2)
    expect(events[0].outcome).toBe(RepOutcome.ACCEPTED_REP)
    expect(events[1].outcome).toBe(RepOutcome.ACCEPTED_REP)
    expect(events[1].estimatedHeightCm!).toBeGreaterThan(events[0].estimatedHeightCm! + 8)
  })

  it('6. rejects knee bend without takeoff', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1000)
      .kneeBendNoTakeoff(1000, 110)
      .stand(700)
    const { events } = runLive(tl.frames)
    expect(events).toHaveLength(1)
    expect(events[0].outcome).toBe(RepOutcome.REJECTED_REP)
    expect(events[0].reasonCode).toBe(VerticalJumpReasonCode.KNEE_BEND_NO_TAKEOFF)
    expect(events[0].estimatedHeightCm).toBeNull()
  })

  it('7. rejects calf raise (heels/ankles rise while toes stay planted)', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1000)
      .calfRaise(950, 0.09)
      .stand(700)
    const { events } = runLive(tl.frames)
    expect(events).toHaveLength(1)
    expect(events[0].outcome).toBe(RepOutcome.REJECTED_REP)
    expect(events[0].reasonCode).toBe(VerticalJumpReasonCode.CALF_RAISE_NO_TAKEOFF)
    expect(events[0].estimatedHeightCm).toBeNull()
  })

  it('8. rejects single-foot hop', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1000)
      .singleFootHop(550, 0.25)
      .stand(700)
    const { events } = runLive(tl.frames)
    expect(events).toHaveLength(1)
    expect(events[0].outcome).toBe(RepOutcome.REJECTED_REP)
    expect(events[0].reasonCode).toBe(VerticalJumpReasonCode.SINGLE_FOOT_HOP)
    expect(events[0].estimatedHeightCm).toBeNull()
  })

  it('9. rejects walking and stepping motion', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1000)
      .walkAcross(1100, 0.52)
      .stand(700)
    const { events } = runLive(tl.frames)
    expect(events.length).toBeGreaterThanOrEqual(1)
    expect(events[0].outcome).toBe(RepOutcome.REJECTED_REP)
    expect(events[0].reasonCode).toBe(VerticalJumpReasonCode.STEP_OR_WALK_NOT_JUMP)
    expect(events[0].estimatedHeightCm).toBeNull()
  })

  it('10. rejects uneven takeoff (> 95 ms stagger between feet)', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1000)
      .jump({ heightCm: 38, takeoffStaggerMs: 135 })
      .stand(900)
    const { events } = runLive(tl.frames)
    expect(events).toHaveLength(1)
    expect(events[0].outcome).toBe(RepOutcome.REJECTED_REP)
    expect(events[0].reasonCode).toBe(VerticalJumpReasonCode.UNEVEN_TAKEOFF)
    expect(events[0].bilateralTakeoff).toBe(BilateralTakeoffQuality.UNEVEN)
    expect(events[0].estimatedHeightCm).toBeNull()
  })

  it('11. rejects tuck jump (knees pulled tight during flight)', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1000)
      .jump({ heightCm: 42, tuckKneeDeg: 78 })
      .stand(900)
    const { events } = runLive(tl.frames)
    expect(events).toHaveLength(1)
    expect(events[0].outcome).toBe(RepOutcome.REJECTED_REP)
    expect(events[0].reasonCode).toBe(VerticalJumpReasonCode.TUCK_JUMP)
    expect(events[0].estimatedHeightCm).toBeNull()
  })

  it('12. rejects excessive forward/backward horizontal drift', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1000)
      .jump({ heightCm: 38, horizontalDriftRatio: 0.42 })
      .stand(900)
    const { events } = runLive(tl.frames)
    expect(events).toHaveLength(1)
    expect(events[0].outcome).toBe(RepOutcome.REJECTED_REP)
    expect(events[0].reasonCode).toBe(VerticalJumpReasonCode.EXCESSIVE_HORIZONTAL_DRIFT)
    expect(events[0].estimatedHeightCm).toBeNull()
  })

  it('13. rejects unstable landing with post-landing drift or knee collapse', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1000)
      .jump({ heightCm: 38, unstablePostLandingKneeDeg: 78 })
      .stand(900)
    const { events } = runLive(tl.frames)
    expect(events).toHaveLength(1)
    expect(events[0].outcome).toBe(RepOutcome.REJECTED_REP)
    expect(events[0].reasonCode).toBe(VerticalJumpReasonCode.UNSTABLE_LANDING)
    expect(events[0].estimatedHeightCm).toBeNull()
  })

  it('14. rejects incomplete landing (re-hop bounce before stabilizing)', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1000)
      .jump({ heightCm: 38, reHopAfterLanding: true })
      .stand(900)
    const { events } = runLive(tl.frames)
    expect(events).toHaveLength(1)
    expect(events[0].outcome).toBe(RepOutcome.REJECTED_REP)
    expect(events[0].reasonCode).toBe(VerticalJumpReasonCode.INCOMPLETE_LANDING)
    expect(events[0].estimatedHeightCm).toBeNull()
  })

  it('15. marks tracking loss during preparation as unscored', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1000)
      .jump({ heightCm: 38, countermoveMs: 700, dropStage: 'prep', dropDurationMs: 360 })
      .stand(900)
    const { events } = runLive(tl.frames)
    expect(events.some((e) => e.outcome === RepOutcome.UNSCORED_TRACKING_LOSS)).toBe(true)
    const drop = events.find((e) => e.outcome === RepOutcome.UNSCORED_TRACKING_LOSS)!
    expect(drop.reasonCode).toBe(VerticalJumpReasonCode.TRACKING_LOSS_ABORT)
    expect(drop.estimatedHeightCm).toBeNull()
  })

  it('16. marks tracking loss during flight as unscored (never guesses height)', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1000)
      .jump({ heightCm: 40, dropStage: 'flight', dropDurationMs: 180 })
      .stand(900)
    const { events } = runLive(tl.frames)
    expect(events.some((e) => e.outcome === RepOutcome.UNSCORED_TRACKING_LOSS)).toBe(true)
    const drop = events.find((e) => e.outcome === RepOutcome.UNSCORED_TRACKING_LOSS)!
    expect(drop.reasonCode).toBe(VerticalJumpReasonCode.TRACKING_LOSS_ABORT)
    expect(drop.estimatedHeightCm).toBeNull()
  })

  it('17. marks tracking loss during landing as unscored', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1000)
      .jump({ heightCm: 40, dropStage: 'landing', dropDurationMs: 240 })
      .stand(900)
    const { events } = runLive(tl.frames)
    expect(events.some((e) => e.outcome === RepOutcome.UNSCORED_TRACKING_LOSS)).toBe(true)
    const drop = events.find((e) => e.outcome === RepOutcome.UNSCORED_TRACKING_LOSS)!
    expect(drop.reasonCode).toBe(VerticalJumpReasonCode.TRACKING_LOSS_ABORT)
    expect(drop.estimatedHeightCm).toBeNull()
  })

  it('18. suppresses duplicate frames safely without double counting', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1000)
      .jump({ heightCm: 40 })
      .duplicateLastFrames(5)
      .stand(800)
    const { events } = runLive(tl.frames)
    expect(events).toHaveLength(1)
    expect(events[0].outcome).toBe(RepOutcome.ACCEPTED_REP)
  })

  it('19. handles irregular timestamps and VFR accurately', () => {
    const tl = new VerticalJumpTimeline(30).stand(1000).jump({ heightCm: 40 }).stand(800)
    const vfrFrames = tl.withVfrJitter([22, 48, 28, 41, 30, 52])
    const { events } = runLive(vfrFrames)
    expect(events).toHaveLength(1)
    expect(events[0].outcome).toBe(RepOutcome.ACCEPTED_REP)
    expect(events[0].estimatedHeightCm).not.toBeNull()
  })

  it('20. marks severely low frame-rate flights unscored or downgraded honestly', () => {
    const lowFpsEst = estimateJumpUncertaintyAndConfidence({
      flightDurationMs: 560,
      flightFrameCount: 2,
      maxFlightGapMs: 180,
      takeoffFrameStepMs: 180,
      landingFrameStepMs: 180,
      takeoffKneeAngleDeg: 175,
      landingKneeAngleDeg: 175,
      takeoffHipAngleDeg: 175,
      landingHipAngleDeg: 175,
      takeoffComUpRatio: 0.08,
      landingComUpRatio: 0.08,
      cameraTiltDeg: 0,
      viewpoint: ViewpointKind.SIDE,
      minFlightFootVis: 0.9,
      horizontalDriftRatio: 0.02,
      slightStaggerTakeoff: false,
      hadTrackingBridge: false,
      minFlightFrames: DEFAULT_VERTICAL_JUMP_PROTOCOL.minFlightFrames,
      maxAllowedFlightGapMs: DEFAULT_VERTICAL_JUMP_PROTOCOL.maxFlightFrameGapMs,
      lowFpsFrameGapMs: DEFAULT_VERTICAL_JUMP_PROTOCOL.lowFpsFrameGapMs,
      postureWarnKneeDiffDeg: DEFAULT_VERTICAL_JUMP_PROTOCOL.postureWarnKneeDiffDeg,
      postureWarnHipDiffDeg: DEFAULT_VERTICAL_JUMP_PROTOCOL.postureWarnHipDiffDeg,
      postureWarnComDiffRatio: DEFAULT_VERTICAL_JUMP_PROTOCOL.postureWarnComDiffRatio,
      minPlausibleFlightMs: DEFAULT_VERTICAL_JUMP_PROTOCOL.minFlightDurationMs,
      maxPlausibleFlightMs: DEFAULT_VERTICAL_JUMP_PROTOCOL.maxFlightDurationMs,
    })
    expect(lowFpsEst.confidenceTier).toBe(JumpHeightConfidence.UNSCORED)
    expect(lowFpsEst.estimatedHeightCm).toBeNull()
    expect(lowFpsEst.limitingFactors).toContain('LARGE_FRAME_GAP')

    // 14 FPS (~71 ms steps) still completes a jump honestly with degraded confidence.
    const tl = new VerticalJumpTimeline(14).stand(1000).jump({ heightCm: 45 }).stand(900)
    const { events } = runLive(tl.frames)
    expect(events).toHaveLength(1)
    expect(events[0].confidenceTier).not.toBe(JumpHeightConfidence.HIGH)
  })

  it('21. blocks calibration when headroom above athlete is insufficient', () => {
    const frame = buildJumpPoseFrame({ timestampMs: 0, headroomTight: true })
    const detail = evaluateVerticalJumpReadinessDetailed(frame, DEFAULT_VERTICAL_JUMP_PROTOCOL)
    expect(detail.readiness.allPassed).toBe(false)
    expect(detail.calibrationBlockReason).toBe('INSUFFICIENT_HEADROOM')

    const tl = new VerticalJumpTimeline(30, { headroomTight: true }).stand(1100)
    const res = runUpload(tl.frames)
    expect(res.report.analysisStatus).toBe('CALIBRATION_FAILED')
    expect(res.report.failureReason).toBe('INSUFFICIENT_HEADROOM')
  })

  it('22. rejects frontal view in both live readiness and uploaded analyzer', () => {
    const frame = buildJumpPoseFrame({ timestampMs: 0, view: 'frontal' })
    const detail = evaluateVerticalJumpReadinessDetailed(frame, DEFAULT_VERTICAL_JUMP_PROTOCOL)
    expect(detail.readiness.viewpoint).toBe(ViewpointKind.FRONTAL)
    expect(detail.readiness.allPassed).toBe(false)
    expect(detail.calibrationBlockReason).toBe('FRONTAL_VIEW_UNSUITABLE')

    const tl = new VerticalJumpTimeline(30, { view: 'frontal' })
      .stand(1000)
      .jump({ heightCm: 40 })
      .stand(800)
    const res = runUpload(tl.frames)
    expect(res.report.analysisStatus).toBe('CALIBRATION_FAILED')
    expect(res.report.failureReason).toBe('FRONTAL_VIEW_UNSUITABLE')
  })

  it('23. handles moderate camera tilt (10°) via gravity-aligned basis and flags limiting factor', () => {
    const tl = new VerticalJumpTimeline(30, { cameraTiltDeg: 10 })
      .stand(1000)
      .jump({ heightCm: 40 })
      .stand(800)
    const { fsm, events } = runLive(tl.frames)
    expect(fsm.getBaseline()).not.toBeNull()
    expect(Math.abs(fsm.getBaseline()!.cameraTiltDeg - 10)).toBeLessThanOrEqual(2)
    expect(events).toHaveLength(1)
    expect(events[0].outcome).toBe(RepOutcome.ACCEPTED_REP)
    expect(events[0].limitingFactors).toContain('HIGH_CAMERA_TILT')
    expect(Math.abs(events[0].estimatedHeightCm! - 40)).toBeLessThanOrEqual(8)
  })

  it('24. excludes initial walk-in positioning before discovering standing baseline', () => {
    const tl = new VerticalJumpTimeline(30)
      .walkAcross(900, 0.36)
      .stand(1100)
      .jump({ heightCm: 40 })
      .stand(800)
    const res = runUpload(tl.frames)
    expect(res.report.analysisStatus).toBe('COMPLETED')
    expect(res.attempts).toHaveLength(1)
    expect(res.attempts[0].outcome).toBe(RepOutcome.ACCEPTED_REP)
  })

  it('25. prevents duplicate counting across rapid landing settling and multiple attempts', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1000)
      .jump({ heightCm: 35 })
      .stand(650)
      .jump({ heightCm: 42 })
      .stand(650)
      .jump({ heightCm: 38 })
      .stand(700)
    const { events } = runLive(tl.frames)
    expect(events).toHaveLength(3)
    expect(events.filter((e) => e.outcome === RepOutcome.ACCEPTED_REP)).toHaveLength(3)
  })

  it('26. resets state and calibration cleanly on recalibrate and resetAll', () => {
    const tl = new VerticalJumpTimeline(30).stand(1000).jump({ heightCm: 40 }).stand(800)
    const { fsm } = runLive(tl.frames)
    expect(fsm.getCounts().validReps).toBe(1)

    fsm.recalibrate()
    expect(fsm.getBaseline()).toBeNull()
    expect(fsm.getPhase()).toBe(VerticalJumpPhase.WAITING_READINESS)
    expect(fsm.getCounts().validReps).toBe(1)

    fsm.resetAll()
    expect(fsm.getBaseline()).toBeNull()
    expect(fsm.getCounts()).toEqual({ validReps: 0, invalidReps: 0, unscoredCount: 0 })
    expect(fsm.getHistory()).toHaveLength(0)
  })

  it('27. keeps live engine and uploaded analyzer strictly consistent on identical sequence', () => {
    const tl = new VerticalJumpTimeline(30)
      .stand(1100)
      .jump({ heightCm: 40 })
      .stand(850)
      .kneeBendNoTakeoff(1000, 112)
      .stand(750)

    const live = runLive(tl.frames)
    const upload = verticalJumpExerciseModule.analyzeUploadedSequence(tl.frames, {
      fileName: 'parity.mp4',
      videoDurationMs: tl.frames[tl.frames.length - 1].timestampMs,
      telemetry: createEmptyTelemetry(),
    })

    expect(upload.report.analysisStatus).toBe('COMPLETED')
    expect(upload.attempts).toHaveLength(live.events.length)
    expect(upload.attempts.map((a) => `${a.outcome}:${a.reasonCode}`)).toEqual(
      live.events.map((e) => `${e.outcome}:${e.reasonCode}`),
    )
    expect(upload.attempts[0].estimatedHeightCm).toBe(live.events[0].estimatedHeightCm)
  })

  it('28. detects equal-CoM-height assumption violations and handles truncated clip endings honestly', () => {
    // Severe crouched touchdown (takeoff ~176° vs touchdown ~112° => diff 64° > 45°).
    const tlAsym = new VerticalJumpTimeline(30)
      .stand(1000)
      .jump({ heightCm: 40, touchdownKneeDeg: 112 })
      .stand(900)
    const asym = runLive(tlAsym.frames)
    expect(asym.events).toHaveLength(1)
    expect(asym.events[0].outcome).toBe(RepOutcome.REJECTED_REP)
    expect(asym.events[0].reasonCode).toBe(
      VerticalJumpReasonCode.UNEQUAL_TAKEOFF_LANDING_POSTURE,
    )
    expect(asym.events[0].equalHeightAssumed).toBe(false)
    expect(asym.events[0].estimatedHeightCm).toBeNull()

    // Moderate posture asymmetry weakens equalHeightAssumed and lowers confidence to LOW.
    const warnEst = estimateJumpUncertaintyAndConfidence({
      flightDurationMs: 571,
      flightFrameCount: 16,
      maxFlightGapMs: 34,
      takeoffFrameStepMs: 33.3,
      landingFrameStepMs: 33.3,
      takeoffKneeAngleDeg: 174,
      landingKneeAngleDeg: 146,
      takeoffHipAngleDeg: 174,
      landingHipAngleDeg: 158,
      takeoffComUpRatio: 0.06,
      landingComUpRatio: 0.01,
      cameraTiltDeg: 0,
      viewpoint: ViewpointKind.SIDE,
      minFlightFootVis: 0.92,
      horizontalDriftRatio: 0.03,
      slightStaggerTakeoff: false,
      hadTrackingBridge: false,
      minFlightFrames: DEFAULT_VERTICAL_JUMP_PROTOCOL.minFlightFrames,
      maxAllowedFlightGapMs: DEFAULT_VERTICAL_JUMP_PROTOCOL.maxFlightFrameGapMs,
      lowFpsFrameGapMs: DEFAULT_VERTICAL_JUMP_PROTOCOL.lowFpsFrameGapMs,
      postureWarnKneeDiffDeg: DEFAULT_VERTICAL_JUMP_PROTOCOL.postureWarnKneeDiffDeg,
      postureWarnHipDiffDeg: DEFAULT_VERTICAL_JUMP_PROTOCOL.postureWarnHipDiffDeg,
      postureWarnComDiffRatio: DEFAULT_VERTICAL_JUMP_PROTOCOL.postureWarnComDiffRatio,
      minPlausibleFlightMs: DEFAULT_VERTICAL_JUMP_PROTOCOL.minFlightDurationMs,
      maxPlausibleFlightMs: DEFAULT_VERTICAL_JUMP_PROTOCOL.maxFlightDurationMs,
    })
    expect(warnEst.equalHeightAssumed).toBe(false)
    expect(warnEst.confidenceTier).toBe(JumpHeightConfidence.LOW)
    expect(warnEst.limitingFactors).toContain('POSTURE_ASYMMETRY')

    // Truncated clip ending mid-flight emits INCOMPLETE_LANDING with null height (never 0 cm).
    const tlTrunc = new VerticalJumpTimeline(30)
      .stand(1000)
      .jump({ heightCm: 45, truncateInFlight: true })
    const trunc = runUpload(tlTrunc.frames)
    expect(trunc.report.analysisStatus).toBe('COMPLETED')
    expect(trunc.attempts).toHaveLength(1)
    expect(trunc.attempts[0].outcome).toBe(RepOutcome.UNSCORED_TRACKING_LOSS)
    expect(trunc.attempts[0].reasonCode).toBe(VerticalJumpReasonCode.INCOMPLETE_LANDING)
    expect(trunc.attempts[0].estimatedHeightCm).toBeNull()

    const stats = computeVerticalJumpSummaryStats(trunc.attempts)
    expect(stats.bestHeightCm).toBeNull()
    expect(stats.meanHeightCm).toBeNull()
    expect(stats.scoredJumps).toBe(0)
  })
})
