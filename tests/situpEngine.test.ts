import { describe, expect, it } from 'vitest'
import { defaultExerciseRegistry } from '../src/exercises/registry'
import { situpExerciseModule } from '../src/exercises/situp/situpExerciseModule'
import { DEFAULT_SITUP_PROTOCOL } from '../src/exercises/situp/situpProtocol'
import { evaluateSitupCameraReadiness } from '../src/exercises/situp/situpReadiness'
import { SitupStateMachine } from '../src/exercises/situp/situpStateMachine'
import {
  SitupPhase,
  SitupReasonCode,
  isSitupAttemptRecord,
  isSitupMeasurements,
  type SitupAttemptRecord,
} from '../src/exercises/situp/situpTypes'
import { analyzeUploadedSitupSequence } from '../src/exercises/situp/situpUploadedAnalyzer'
import {
  ReadinessGateId,
  RepOutcome,
  ViewpointKind,
  WorkoutMode,
  type PoseFrameInput,
} from '../src/exercises/types'
import {
  createMemoryStorageAdapter,
  createSessionStore,
} from '../src/storage/sessionStore'
import { createEmptyTelemetry } from '../src/workout/uploadedVideoAnalyzer'
import {
  EMPTY_TELEMETRY,
  WorkoutSessionController,
} from '../src/workout/workoutSessionController'
import {
  SitupSyntheticTimeline,
  buildSitupPoseFrame,
} from './synthetic/situpGenerator'

function runLive(frames: readonly PoseFrameInput[]): {
  fsm: SitupStateMachine
  events: SitupAttemptRecord[]
} {
  const fsm = new SitupStateMachine(DEFAULT_SITUP_PROTOCOL)
  const events: SitupAttemptRecord[] = []
  for (const frame of frames) {
    const step = fsm.update(frame)
    if (step.event) events.push(step.event)
  }
  return { fsm, events }
}

function runUpload(frames: readonly PoseFrameInput[], fileName = 'test-situp.mp4') {
  const durationMs = frames.length > 0 ? frames[frames.length - 1].timestampMs : 0
  return analyzeUploadedSitupSequence(
    frames,
    { fileName, videoDurationMs: durationMs, telemetry: createEmptyTelemetry() },
    DEFAULT_SITUP_PROTOCOL,
  )
}

describe('Phase 4 — Dedicated Sit-up Exercise Engine (18 required scenarios)', () => {
  it('1. accepts valid complete sit-up across side/diagonal, head_left/head_right, and ±10° tilted camera', () => {
    const configs = [
      { view: 'side' as const, orientation: 'head_left' as const, groundTiltDeg: 0 },
      { view: 'side' as const, orientation: 'head_right' as const, groundTiltDeg: 10 },
      { view: 'diagonal' as const, orientation: 'head_left' as const, groundTiltDeg: -10 },
      { view: 'diagonal' as const, orientation: 'head_right' as const, groundTiltDeg: 0 },
    ]
    for (const cfg of configs) {
      const tl = new SitupSyntheticTimeline(30)
        .hold(1100, 0, cfg)
        .rep(72, 1800, cfg)
        .hold(500, 0, cfg)
      const { fsm, events } = runLive(tl.frames)
      expect(fsm.getCounts().validReps).toBe(1)
      expect(fsm.getCounts().invalidReps).toBe(0)
      expect(events[0].outcome).toBe(RepOutcome.ACCEPTED_REP)
      expect([SitupReasonCode.VALID_SITUP, SitupReasonCode.VALID_FULL_SITUP]).toContain(
        events[0].reasonCode,
      )
    }
  })

  it('2. counts 5 consecutive valid sit-ups accurately in 16:9 landscape and 9:16 portrait frames', () => {
    for (const dims of [
      { frameWidth: 1280, frameHeight: 720, scale: 0.9 },
      { frameWidth: 576, frameHeight: 1024, scale: 0.72 },
    ]) {
      const tl = new SitupSyntheticTimeline(30).hold(1100, 0, { view: 'side', ...dims })
      for (let i = 0; i < 5; i += 1) {
        tl.rep(72 + (i % 2) * 4, 1750, { view: 'side', ...dims }).hold(350, 0, {
          view: 'side',
          ...dims,
        })
      }
      const { fsm, events } = runLive(tl.frames)
      expect(fsm.getCounts().validReps).toBe(5)
      expect(fsm.getCounts().invalidReps).toBe(0)
      expect(events.every((e) => e.outcome === RepOutcome.ACCEPTED_REP)).toBe(true)
    }
  })

  it('3. rejects micro-crunches with MICRO_CRUNCH and ignores tiny supine breathing shifts', () => {
    const tl = new SitupSyntheticTimeline(30)
      .hold(1100, 0, { view: 'side' })
      .rep(7, 800, { view: 'side' }) // breathing micro-shift (ignored)
      .hold(400, 0, { view: 'side' })
      .rep(21, 1200, { view: 'side' }) // micro-crunch (rejected)
      .hold(400, 0, { view: 'side' })

    const { fsm, events } = runLive(tl.frames)
    expect(fsm.getCounts().validReps).toBe(0)
    expect(fsm.getCounts().invalidReps).toBe(1)
    expect(events[0].reasonCode).toBe(SitupReasonCode.MICRO_CRUNCH)
  })

  it('4. rejects partial sit-ups (~40°) with PARTIAL_SITUP', () => {
    const tl = new SitupSyntheticTimeline(30)
      .hold(1100, 0, { view: 'side' })
      .rep(40, 1400, { view: 'side' })
      .hold(400, 0, { view: 'side' })

    const { fsm, events } = runLive(tl.frames)
    expect(fsm.getCounts().validReps).toBe(0)
    expect(fsm.getCounts().invalidReps).toBe(1)
    expect(events[0].reasonCode).toBe(SitupReasonCode.PARTIAL_SITUP)
  })

  it('5. rejects both pure glute bridges and hip-bridged sit-ups with GLUTE_BRIDGE', () => {
    const tl = new SitupSyntheticTimeline(30)
      .hold(1100, 0, { view: 'side' })
      .rep(0, 1400, { view: 'side', peakHipLift: 0.34 }) // pure glute bridge
      .hold(450, 0, { view: 'side' })
      .rep(72, 1800, { view: 'side', peakHipLift: 0.28 }) // sit-up with excessive hip lift
      .hold(450, 0, { view: 'side' })

    const { fsm, events } = runLive(tl.frames)
    expect(fsm.getCounts().validReps).toBe(0)
    expect(fsm.getCounts().invalidReps).toBe(2)
    expect(events[0].reasonCode).toBe(SitupReasonCode.GLUTE_BRIDGE)
    expect(events[1].reasonCode).toBe(SitupReasonCode.GLUTE_BRIDGE)
  })

  it('6. rejects excessive foot lifting, kipping momentum, and ignores reverse knee-tuck compensation', () => {
    const tl = new SitupSyntheticTimeline(30)
      .hold(1100, 0, { view: 'side' })
      .rep(72, 1800, { view: 'side', peakFootLift: 0.32 }) // excessive foot lift
      .hold(450, 0, { view: 'side' })
      .rep(74, 520, { view: 'side', holdTopMs: 80 }) // fast ballistic kip
      .hold(450, 0, { view: 'side' })
      .rep(0, 1200, { view: 'side', peakKneePullTuck: 0.9 }) // knees tucked, shoulders flat
      .hold(450, 0, { view: 'side' })

    const { fsm, events } = runLive(tl.frames)
    expect(fsm.getCounts().validReps).toBe(0)
    expect(events.some((e) => e.reasonCode === SitupReasonCode.EXCESSIVE_FOOT_LIFT)).toBe(true)
    expect(events.some((e) => e.reasonCode === SitupReasonCode.KIPPING_MOMENTUM)).toBe(true)
  })

  it('7. rejects incomplete return on early re-rise and propped-up stall and requires supine re-arm', () => {
    const reRise = new SitupSyntheticTimeline(30)
      .hold(1100, 0, { view: 'side' })
      .segment(0, 72, 700, { view: 'side' })
      .hold(120, 72, { view: 'side' })
      .segment(72, 26, 500, { view: 'side' }) // stopped above supine band
      .segment(26, 72, 500, { view: 'side' }) // re-rose -> INCOMPLETE_RETURN
      .segment(72, 0, 700, { view: 'side' })
      .hold(450, 0, { view: 'side' })
      .rep(72, 1800, { view: 'side' })
      .hold(400, 0, { view: 'side' })

    const r1 = runLive(reRise.frames)
    expect(r1.events.some((e) => e.reasonCode === SitupReasonCode.INCOMPLETE_RETURN)).toBe(true)
    expect(r1.fsm.getCounts().validReps).toBe(1)

    const stall = new SitupSyntheticTimeline(30)
      .hold(1100, 0, { view: 'side' })
      .segment(0, 72, 700, { view: 'side' })
      .hold(120, 72, { view: 'side' })
      .segment(72, 28, 500, { view: 'side' })
      .hold(3600, 28, { view: 'side' }) // propped-up stall > 3200 ms

    const r2 = runLive(stall.frames)
    expect(r2.fsm.getCounts().validReps).toBe(0)
    expect(r2.events[0]?.reasonCode).toBe(SitupReasonCode.INCOMPLETE_RETURN)
  })

  it('8. bridges short tracking dropouts (<= 450 ms) and aborts long rising dropouts unscored', () => {
    const shortLoss = new SitupSyntheticTimeline(30)
      .hold(1100, 0, { view: 'side' })
      .segment(0, 45, 500, { view: 'side' })
      .customFrames(8, (_i, ts) =>
        buildSitupPoseFrame({
          timestampMs: ts,
          trunkElevationDeg: 55,
          view: 'side',
          leftVis: 0.1,
          rightVis: 0.1,
        }),
      ) // ~267 ms dropout -> bridged
      .segment(55, 72, 350, { view: 'side' })
      .hold(120, 72, { view: 'side' })
      .segment(72, 0, 700, { view: 'side' })
      .hold(400, 0, { view: 'side' })

    const sRes = runLive(shortLoss.frames)
    expect(sRes.fsm.getCounts().validReps).toBe(1)
    expect(sRes.fsm.getCounts().unscoredCount).toBe(0)

    const longLoss = new SitupSyntheticTimeline(30)
      .hold(1100, 0, { view: 'side' })
      .segment(0, 45, 550, { view: 'side' })
      .customFrames(20, (_i, ts) =>
        buildSitupPoseFrame({
          timestampMs: ts,
          trunkElevationDeg: 55,
          view: 'side',
          leftVis: 0.1,
          rightVis: 0.1,
        }),
      ) // ~667 ms dropout -> unscored abort
      .segment(55, 0, 700, { view: 'side' })
      .hold(400, 0, { view: 'side' })

    const lRes = runLive(longLoss.frames)
    expect(lRes.fsm.getCounts().validReps).toBe(0)
    expect(lRes.fsm.getCounts().invalidReps).toBe(0)
    expect(lRes.fsm.getCounts().unscoredCount).toBe(1)
    expect(lRes.events[0].outcome).toBe(RepOutcome.UNSCORED_TRACKING_LOSS)
    expect(lRes.events[0].reasonCode).toBe(SitupReasonCode.TRACKING_LOSS_ABORT)
  })

  it('9. aborts tracking loss during return unscored (never accepted as valid)', () => {
    const tl = new SitupSyntheticTimeline(30)
      .hold(1100, 0, { view: 'side' })
      .segment(0, 72, 700, { view: 'side' })
      .hold(120, 72, { view: 'side' })
      .segment(72, 35, 350, { view: 'side' })
      .customFrames(20, (_i, ts) =>
        buildSitupPoseFrame({
          timestampMs: ts,
          trunkElevationDeg: 20,
          view: 'side',
          leftVis: 0.1,
          rightVis: 0.1,
        }),
      )
      .hold(500, 0, { view: 'side' })

    const { fsm, events } = runLive(tl.frames)
    expect(fsm.getCounts().validReps).toBe(0)
    expect(fsm.getCounts().invalidReps).toBe(0)
    expect(fsm.getCounts().unscoredCount).toBe(1)
    expect(events[0].outcome).toBe(RepOutcome.UNSCORED_TRACKING_LOSS)
  })

  it('10. recovers cleanly after unscored tracking loss without losing baseline and counts next sit-up', () => {
    const tl = new SitupSyntheticTimeline(30)
      .hold(1100, 0, { view: 'side' })
      .segment(0, 50, 550, { view: 'side' })
      .customFrames(20, (_i, ts) =>
        buildSitupPoseFrame({
          timestampMs: ts,
          trunkElevationDeg: 40,
          view: 'side',
          leftVis: 0.1,
          rightVis: 0.1,
        }),
      )
      .hold(500, 0, { view: 'side' })
      .rep(72, 1800, { view: 'side' })
      .hold(400, 0, { view: 'side' })

    const { fsm } = runLive(tl.frames)
    expect(fsm.getBaseline()).not.toBeNull()
    expect(fsm.getCounts().unscoredCount).toBe(1)
    expect(fsm.getCounts().validReps).toBe(1)
    expect(fsm.getCounts().invalidReps).toBe(0)
  })

  it('11. suppresses duplicate frames and never double-counts repeated timestamps', () => {
    const tl = new SitupSyntheticTimeline(30)
      .hold(1100, 0, { view: 'side' })
      .rep(72, 1800, { view: 'side' })
      .hold(400, 0, { view: 'side' })

    const withDupes: PoseFrameInput[] = []
    for (const f of tl.frames) {
      withDupes.push(f)
      withDupes.push({ ...f }) // exact duplicate timestamp
    }

    const { fsm, events } = runLive(withDupes)
    expect(fsm.getCounts().validReps).toBe(1)
    expect(fsm.getCounts().invalidReps).toBe(0)
    expect(events).toHaveLength(1)
  })

  it('12. handles irregular VFR timestamps cleanly without false kipping velocity spikes', () => {
    const baseTl = new SitupSyntheticTimeline(60)
      .hold(1100, 0, { view: 'side' })
      .rep(72, 1900, { view: 'side' })
      .hold(450, 0, { view: 'side' })

    // Subsample with irregular VFR deltas simulating WhatsApp / mobile thermal throttling.
    const vfrFrames: PoseFrameInput[] = []
    const steps = [1, 4, 2, 1, 5, 2, 1]
    let idx = 0
    let stepIdx = 0
    while (idx < baseTl.frames.length) {
      vfrFrames.push(baseTl.frames[idx])
      idx += steps[stepIdx % steps.length]
      stepIdx += 1
    }

    const { fsm } = runLive(vfrFrames)
    expect(fsm.getCounts().validReps).toBe(1)
    expect(fsm.getCounts().invalidReps).toBe(0)
  })

  it('13. rejects frontal view in live readiness, calibration, and uploaded video analysis', () => {
    const frontal = buildSitupPoseFrame({
      timestampMs: 0,
      trunkElevationDeg: 0,
      view: 'frontal',
    })
    const readiness = evaluateSitupCameraReadiness(frontal)
    expect(readiness.viewpoint).toBe(ViewpointKind.FRONTAL)
    expect(readiness.gates[ReadinessGateId.VIEWPOINT_SUITABLE]).toBe(false)
    expect(readiness.allPassed).toBe(false)

    const tl = new SitupSyntheticTimeline(30)
      .hold(1200, 0, { view: 'frontal' })
      .rep(72, 1800, { view: 'frontal' })
      .hold(500, 0, { view: 'frontal' })

    const live = runLive(tl.frames)
    expect(live.fsm.getBaseline()).toBeNull()
    expect(live.fsm.getPhase()).toBe(SitupPhase.WAITING_READINESS)
    expect(live.fsm.getCounts().validReps).toBe(0)

    const upload = runUpload(tl.frames, 'frontal-situp.mp4')
    expect(upload.report.analysisStatus).toBe('CALIBRATION_FAILED')
    expect(upload.report.failureReason).toBe('FRONTAL_VIEW_UNSUITABLE')
    expect(upload.attempts).toHaveLength(0)
  })

  it('14. succeeds supine bent-knee calibration after >= 750 ms of stillness', () => {
    const tl = new SitupSyntheticTimeline(30).hold(1100, 0, { view: 'side' })
    const fsm = new SitupStateMachine(DEFAULT_SITUP_PROTOCOL)
    let calibrated = false
    for (const f of tl.frames) {
      const step = fsm.update(f)
      if (step.baseline !== null) {
        calibrated = true
        break
      }
    }
    expect(calibrated).toBe(true)
    expect(fsm.getPhase()).toBe(SitupPhase.READY_SUPINE)
    expect(fsm.getBaseline()).not.toBeNull()
  })

  it('15. fails supine calibration cleanly for standing upright, straight legs, and continuous movement', () => {
    const standing = new SitupSyntheticTimeline(30).hold(1200, 0, {
      view: 'side',
      posture: 'standing',
    })
    const stFsm = new SitupStateMachine(DEFAULT_SITUP_PROTOCOL)
    let stLast = stFsm.update(standing.frames[0])
    for (const f of standing.frames) stLast = stFsm.update(f)
    expect(stFsm.getBaseline()).toBeNull()
    expect(stLast.measurements.calibrationBlockReason).toBe('NOT_SUPINE')

    const straightLegs = new SitupSyntheticTimeline(30).hold(1200, 0, {
      view: 'side',
      kneeBendDeg: 172,
    })
    const slFsm = new SitupStateMachine(DEFAULT_SITUP_PROTOCOL)
    let slLast = slFsm.update(straightLegs.frames[0])
    for (const f of straightLegs.frames) slLast = slFsm.update(f)
    expect(slFsm.getBaseline()).toBeNull()
    expect(slLast.measurements.calibrationBlockReason).toBe('KNEES_NOT_BENT')

    const moving = new SitupSyntheticTimeline(30).segment(0, 35, 1200, { view: 'side' })
    const mvFsm = new SitupStateMachine(DEFAULT_SITUP_PROTOCOL)
    let mvLast = mvFsm.update(moving.frames[0])
    for (const f of moving.frames) mvLast = mvFsm.update(f)
    expect(mvFsm.getBaseline()).toBeNull()
    expect(['MOVING_INTO_POSITION', 'NOT_SUPINE']).toContain(
      mvLast.measurements.calibrationBlockReason,
    )
  })

  it('16. excludes initial standing/sitting-down positioning before supine calibration in live & uploaded runs', () => {
    const tl = new SitupSyntheticTimeline(30)
      .hold(800, 0, { view: 'side', posture: 'standing' })
      .hold(600, 0, { view: 'side', posture: 'seated_transition' })
      .hold(1200, 0, { view: 'side', posture: 'supine' })
      .rep(72, 1800, { view: 'side' })
      .hold(350, 0, { view: 'side' })
      .rep(72, 1800, { view: 'side' })
      .hold(400, 0, { view: 'side' })

    const live = runLive(tl.frames)
    expect(live.fsm.getCounts().validReps).toBe(2)
    expect(live.fsm.getCounts().invalidReps).toBe(0)

    const upload = runUpload(tl.frames, 'positioning-situp.mp4')
    expect(upload.report.analysisStatus).toBe('COMPLETED')
    expect(upload.report.calibrationMode).toBe('SUPINE_LEAD_IN')
    expect(upload.attempts.filter((a) => a.outcome === RepOutcome.ACCEPTED_REP)).toHaveLength(2)
    expect(upload.attempts.filter((a) => a.outcome === RepOutcome.REJECTED_REP)).toHaveLength(0)
  })

  it('17. prevents oscillation double-counting during rapid mid/top pumping and sub-240ms glitches', () => {
    const tl = new SitupSyntheticTimeline(30)
      .hold(1100, 0, { view: 'side' })
      .rep(18, 180, { view: 'side', holdTopMs: 30 }) // brief noise glitch ignored
      .hold(300, 0, { view: 'side' })
      .segment(0, 72, 650, { view: 'side' })
      .segment(72, 42, 350, { view: 'side' })
      .segment(42, 72, 350, { view: 'side' })
      .segment(72, 42, 350, { view: 'side' })
      .segment(42, 72, 350, { view: 'side' })
      .segment(72, 0, 650, { view: 'side' })
      .hold(400, 0, { view: 'side' })

    const { fsm } = runLive(tl.frames)
    expect(fsm.getCounts().validReps).toBe(0)
    expect(fsm.getCounts().invalidReps).toBeGreaterThanOrEqual(1)
  })

  it('18. guarantees live/uploaded consistency, Tier 2 recovery, lazy registry load, and controller persistence', async () => {
    const tl = new SitupSyntheticTimeline(30)
      .hold(1200, 0, { view: 'diagonal' })
      .rep(72, 1800, { view: 'diagonal' })
      .hold(350, 0, { view: 'diagonal' })
      .rep(40, 1400, { view: 'diagonal' }) // partial
      .hold(350, 0, { view: 'diagonal' })
      .rep(72, 1800, { view: 'diagonal', peakHipLift: 0.28 }) // glute bridge
      .hold(350, 0, { view: 'diagonal' })
      .rep(74, 1850, { view: 'diagonal' })
      .hold(400, 0, { view: 'diagonal' })

    const liveEngine = situpExerciseModule.createLiveEngine()
    for (const f of tl.frames) liveEngine.update(f)

    const upload = situpExerciseModule.analyzeUploadedSequence(tl.frames, {
      fileName: 'consistency.mp4',
      videoDurationMs: tl.frames[tl.frames.length - 1].timestampMs,
      telemetry: createEmptyTelemetry(),
    })

    expect(upload.report.analysisStatus).toBe('COMPLETED')
    expect(upload.attempts.map((a) => `${a.outcome}:${a.reasonCode}`)).toEqual(
      liveEngine.getHistory().map((a) => `${a.outcome}:${a.reasonCode}`),
    )
    expect(upload.summary.validReps).toBe(2)
    expect(upload.summary.invalidReps).toBe(2)

    // Tier 2 recovered supine hold when clip starts directly with a sit-up.
    const directTl = new SitupSyntheticTimeline(30)
      .rep(72, 1800, { view: 'side' })
      .hold(600, 0, { view: 'side' })
      .rep(72, 1800, { view: 'side' })
      .hold(400, 0, { view: 'side' })
    const directUpload = runUpload(directTl.frames, 'direct-start.mp4')
    expect(directUpload.report.analysisStatus).toBe('COMPLETED')
    expect(directUpload.report.calibrationMode).toBe('RECOVERED_SUPINE_HOLD')
    expect(directUpload.attempts.filter((a) => a.outcome === RepOutcome.ACCEPTED_REP)).toHaveLength(2)

    // Lazy dynamic registry loads situp module & WorkoutSessionController persists it cleanly.
    const loaded = await defaultExerciseRegistry.load('situp')
    expect(loaded).toBe(situpExerciseModule)

    const store = createSessionStore(createMemoryStorageAdapter())
    const ctrl = new WorkoutSessionController<unknown, SitupAttemptRecord, unknown, string, unknown>(
      store,
      loaded as unknown as typeof situpExerciseModule,
    )
    let wallMs = 1_700_000_000_000
    let perfMs = 1_000
    ctrl.startSession('webcam', WorkoutMode.UNLIMITED, wallMs, perfMs)
    const epoch = ctrl.getState().frameEpoch
    let prevTs: number | null = null
    for (const f of tl.frames) {
      const dt = prevTs === null ? 0 : Math.max(0, f.timestampMs - prevTs)
      prevTs = f.timestampMs
      wallMs += dt
      perfMs += dt
      ctrl.processPoseFrame({ ...f, timestampMs: perfMs }, epoch, wallMs, perfMs, EMPTY_TELEMETRY)
    }

    const mid = ctrl.getState()
    expect(mid.exerciseId).toBe('situp')
    expect(mid.kneeAngleDeg).toBeNull()
    expect(mid.descentRatio).toBeNull()
    expect(isSitupMeasurements(mid.measurements)).toBe(true)
    expect(mid.validReps).toBe(2)
    expect(mid.invalidReps).toBe(2)
    expect(mid.attempts.every(isSitupAttemptRecord)).toBe(true)

    const saved = await ctrl.finishSession({
      athleteName: 'Meera',
      language: 'ta',
      nowWallMs: wallMs + 200,
      nowPerfMs: perfMs + 200,
    })
    expect(saved?.exerciseId).toBe('situp')
    expect(saved?.metrics.validReps).toBe(2)
    expect(saved?.metrics.invalidReps).toBe(2)
  })
})
