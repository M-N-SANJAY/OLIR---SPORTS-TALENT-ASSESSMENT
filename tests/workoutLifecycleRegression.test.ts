import { describe, expect, it } from 'vitest'
import { DEFAULT_SQUAT_PROTOCOL } from '../src/exercises/squat/squatProtocol'
import {
  RepOutcome,
  SquatPhase,
  VerificationStatus,
  WorkoutMode,
  type PoseFrameInput,
} from '../src/exercises/types'
import {
  createMemoryStorageAdapter,
  createSessionStore,
} from '../src/storage/sessionStore'
import {
  EMPTY_TELEMETRY,
  WorkoutSessionController,
} from '../src/workout/workoutSessionController'
import { buildPoseFrame, SyntheticTimeline } from './synthetic/squatGenerator'

/**
 * Helper to pump a SyntheticTimeline through WorkoutSessionController with
 * synchronized monotonic wall/perf clocks starting at caller-supplied offsets.
 */
function feedTimeline(
  controller: WorkoutSessionController,
  timeline: SyntheticTimeline,
  clock: { wallMs: number; perfMs: number },
): void {
  const epoch = controller.getState().frameEpoch
  let prevFrameTs: number | null = null
  for (const frame of timeline.frames) {
    const dt = prevFrameTs === null ? 0 : Math.max(0, frame.timestampMs - prevFrameTs)
    prevFrameTs = frame.timestampMs
    clock.wallMs += dt
    clock.perfMs += dt
    const shifted: PoseFrameInput = {
      ...frame,
      timestampMs: Math.round(clock.perfMs),
    }
    controller.processPoseFrame(shifted, epoch, clock.wallMs, clock.perfMs, EMPTY_TELEMETRY)
    controller.tickTimer(clock.wallMs, clock.perfMs, controller.getState().attemptGeneration)
  }
}

describe('WorkoutSessionController — lifecycle & restart regression suite', () => {
  it('1. starts, calibrates, counts valid + rejected reps, and computes live averages', () => {
    const store = createSessionStore(createMemoryStorageAdapter())
    const controller = new WorkoutSessionController(store)
    const clock = { wallMs: 1_700_000_000_000, perfMs: 1_000 }

    controller.startSession('webcam', WorkoutMode.UNLIMITED, clock.wallMs, clock.perfMs)
    const tl = new SyntheticTimeline(30)
      .stand(1000, { view: 'diagonal' })
      .squat(1.05, 1900, { view: 'diagonal' })
      .stand(350, { view: 'diagonal' })
      .squat(1.05, 1900, { view: 'diagonal' })
      .stand(350, { view: 'diagonal' })
      .squat(0.5, 1500, { view: 'diagonal' }) // half squat rejected
      .stand(350, { view: 'diagonal' })
      .squat(1.05, 1900, { view: 'diagonal' })
      .stand(400, { view: 'diagonal' })

    feedTimeline(controller, tl, clock)

    const s = controller.getState()
    expect(s.isCalibrated).toBe(true)
    expect(s.validReps).toBe(3)
    expect(s.invalidReps).toBe(1)
    expect(s.attempts).toHaveLength(4)
    expect(s.liveMetrics.avgValidDurationMs).not.toBeNull()
    expect(s.elapsedActiveMs).toBeGreaterThan(7_000)
  })

  it('2 & 3. restarts cleanly after reps and counts only post-restart attempts', async () => {
    const store = createSessionStore(createMemoryStorageAdapter())
    const controller = new WorkoutSessionController(store)
    const clock = { wallMs: 1_700_000_000_000, perfMs: 1_000 }

    controller.startSession('webcam', WorkoutMode.UNLIMITED, clock.wallMs, clock.perfMs)
    const firstSessionId = controller.getState().sessionId

    feedTimeline(
      controller,
      new SyntheticTimeline(30)
        .stand(1000)
        .squat(1.05, 1900)
        .stand(350)
        .squat(1.05, 1900)
        .stand(350)
        .squat(0.5, 1400)
        .stand(350),
      clock,
    )
    expect(controller.getState().validReps).toBe(2)
    expect(controller.getState().invalidReps).toBe(1)

    clock.wallMs += 500
    clock.perfMs += 500
    controller.restartCount(clock.wallMs, clock.perfMs)

    // Immediately after Restart Count, ALL counters, timer, timeline, metrics, and calibration reset.
    const afterRestart = controller.getState()
    expect(afterRestart.validReps).toBe(0)
    expect(afterRestart.invalidReps).toBe(0)
    expect(afterRestart.unscoredCount).toBe(0)
    expect(afterRestart.elapsedActiveMs).toBe(0)
    expect(afterRestart.attempts).toHaveLength(0)
    expect(afterRestart.liveMetrics.avgValidDurationMs).toBeNull()
    expect(afterRestart.isCalibrated).toBe(false)
    expect(afterRestart.phase).toBe(SquatPhase.UNREADY)
    expect(afterRestart.sessionId).not.toBe(firstSessionId)
    expect(await store.loadDraft()).toBeNull()

    // Perform 2 new valid squats after restart.
    feedTimeline(
      controller,
      new SyntheticTimeline(30)
        .stand(1000)
        .squat(1.05, 1900)
        .stand(350)
        .squat(1.05, 1900)
        .stand(400),
      clock,
    )

    const mid = controller.getState()
    expect(mid.validReps).toBe(2)
    expect(mid.invalidReps).toBe(0)
    expect(mid.attempts).toHaveLength(2)
    expect(mid.attempts.map((a) => a.seq)).toEqual([1, 2])

    const saved = await controller.finishSession({
      athleteName: 'Arjun',
      language: 'en',
      nowWallMs: clock.wallMs,
      nowPerfMs: clock.perfMs,
    })
    expect(saved).not.toBeNull()
    expect(saved!.metrics.validReps).toBe(2)
    expect(saved!.metrics.invalidReps).toBe(0)
    expect(saved!.attempts).toHaveLength(2)
    expect(saved!.workoutDurationMs).toBeLessThan(6_000)
  })

  it('4. handles multiple consecutive restarts including while paused and mid-descent', async () => {
    const store = createSessionStore(createMemoryStorageAdapter())
    const controller = new WorkoutSessionController(store)
    const clock = { wallMs: 1_700_000_000_000, perfMs: 5_000 }

    controller.startSession('webcam', WorkoutMode.UNLIMITED, clock.wallMs, clock.perfMs)

    // Run 1 -> 2 valid reps -> Restart #1
    feedTimeline(
      controller,
      new SyntheticTimeline(30)
        .stand(1000)
        .squat(1.05, 1900)
        .stand(350)
        .squat(1.05, 1900)
        .stand(350),
      clock,
    )
    expect(controller.getState().validReps).toBe(2)
    controller.restartCount((clock.wallMs += 200), (clock.perfMs += 200))
    expect(controller.getState().validReps).toBe(0)

    // Run 2 -> 3 reps -> Pause mid-squat -> Restart #2 while paused
    feedTimeline(
      controller,
      new SyntheticTimeline(30)
        .stand(1000)
        .squat(1.05, 1900)
        .stand(350)
        .squat(1.05, 1900)
        .stand(350)
        .squat(1.05, 1900)
        .segment(0, 1.0, 700),
      clock,
    )
    expect(controller.getState().validReps).toBe(3)
    controller.pauseSession('manual', (clock.wallMs += 100), (clock.perfMs += 100))
    expect(controller.getState().manualPaused).toBe(true)

    controller.restartCount((clock.wallMs += 2000), (clock.perfMs += 2000))
    expect(controller.getState().manualPaused).toBe(false)
    expect(controller.getState().validReps).toBe(0)
    expect(controller.getState().elapsedActiveMs).toBe(0)

    // Run 3 -> mid-descent -> Restart #3 -> calibrate & count 2 clean reps
    feedTimeline(
      controller,
      new SyntheticTimeline(30).stand(1000).segment(0, 1.05, 800),
      clock,
    )
    controller.restartCount((clock.wallMs += 100), (clock.perfMs += 100))
    expect(controller.getState().validReps).toBe(0)
    expect(controller.getState().isCalibrated).toBe(false)

    feedTimeline(
      controller,
      new SyntheticTimeline(30)
        .stand(1000)
        .squat(1.05, 1900)
        .stand(350)
        .squat(1.05, 1900)
        .stand(400),
      clock,
    )
    const saved = await controller.finishSession({
      athleteName: '',
      language: 'ta',
      nowWallMs: clock.wallMs,
      nowPerfMs: clock.perfMs,
    })
    expect(saved!.metrics.validReps).toBe(2)
    expect(saved!.metrics.invalidReps).toBe(0)
    expect(saved!.attempts.map((a) => a.seq)).toEqual([1, 2])
  })

  it('5. rejects stale camera frame callbacks and stale async draft writes after restart', async () => {
    const store = createSessionStore(createMemoryStorageAdapter())
    const controller = new WorkoutSessionController(store)
    const clock = { wallMs: 1_700_000_000_000, perfMs: 1_000 }

    controller.startSession('webcam', WorkoutMode.UNLIMITED, clock.wallMs, clock.perfMs)
    const staleEpoch = controller.getState().frameEpoch
    const staleGen = controller.getState().attemptGeneration

    // Queue a draft write tagged with the old generation, then immediately restart.
    const staleDraftPromise = store.saveDraft({
      id: 'active_draft',
      sessionId: 'old-session',
      runGeneration: staleGen,
      mode: WorkoutMode.UNLIMITED,
      source: 'webcam',
      startedAtIso: new Date(clock.wallMs).toISOString(),
      elapsedActiveMs: 9999,
      attempts: [],
      updatedAtIso: new Date(clock.wallMs).toISOString(),
    })
    controller.restartCount((clock.wallMs += 50), (clock.perfMs += 50))
    await staleDraftPromise

    // Also try sending another stale draft AFTER restart finished.
    await store.saveDraft({
      id: 'active_draft',
      sessionId: 'old-session',
      runGeneration: staleGen,
      mode: WorkoutMode.UNLIMITED,
      source: 'webcam',
      startedAtIso: new Date(clock.wallMs).toISOString(),
      elapsedActiveMs: 9999,
      attempts: [
        {
          seq: 1,
          outcome: RepOutcome.ACCEPTED_REP,
          reasonCode: 'VALID_PARALLEL',
          depthTier: 'parallel',
          durationMs: 1800,
          minKneeAngleDeg: 95,
          minDescentRatio: 0.15,
          returnAngleDeg: 175,
          meanConfidence: 0.95,
          viewpoint: 'diagonal',
          timestampMs: 2000,
        },
      ],
      updatedAtIso: new Date(clock.wallMs).toISOString(),
    })
    expect(await store.loadDraft()).toBeNull()

    // Stale frame callback using pre-restart frameEpoch must be dropped silently.
    const frame = buildPoseFrame({ timestampMs: clock.perfMs, depthFraction: 0 })
    const res = controller.processPoseFrame(frame, staleEpoch, clock.wallMs, clock.perfMs)
    expect(res.accepted).toBe(false)
    expect(controller.getState().validReps).toBe(0)
  })

  it('6. pauses and resumes accurately without counting paused time or falsely flagging skew', async () => {
    const store = createSessionStore(createMemoryStorageAdapter())
    const controller = new WorkoutSessionController(store)
    const clock = { wallMs: 1_700_000_000_000, perfMs: 1_000 }

    controller.startSession('webcam', WorkoutMode.UNLIMITED, clock.wallMs, clock.perfMs)
    feedTimeline(
      controller,
      new SyntheticTimeline(30)
        .stand(1000)
        .squat(1.05, 1900)
        .stand(350)
        .squat(1.05, 1900)
        .segment(0, 0.9, 600), // mid-squat when paused
      clock,
    )
    const elapsedBeforePause = controller.getState().elapsedActiveMs
    expect(controller.getState().validReps).toBe(2)

    controller.pauseSession('manual', clock.wallMs, clock.perfMs)
    // Simulate 25s spent paused (user stands up, gets water, etc.).
    clock.wallMs += 25_000
    clock.perfMs += 25_000
    controller.tickTimer(clock.wallMs, clock.perfMs, controller.getState().attemptGeneration)
    expect(controller.getState().elapsedActiveMs).toBe(elapsedBeforePause)

    controller.resumeSession(clock.perfMs)
    // Standing up immediately after resume must NOT emit a phantom rep from aborted mid-squat.
    feedTimeline(
      controller,
      new SyntheticTimeline(30).stand(400).squat(1.05, 1900).stand(400),
      clock,
    )

    const saved = await controller.finishSession({
      athleteName: 'Kavya',
      language: 'ta',
      nowWallMs: clock.wallMs,
      nowPerfMs: clock.perfMs,
    })
    expect(saved!.metrics.validReps).toBe(3)
    expect(saved!.verificationStatus).toBe(VerificationStatus.LIVE_VERIFIED)
    // 25s pause must be excluded from workout duration.
    expect(saved!.workoutDurationMs).toBeLessThan(12_000)
  })

  it('7. preserves completed session history and user settings across Restart Count and new sessions', async () => {
    const store = createSessionStore(createMemoryStorageAdapter())
    await store.saveSettings({ language: 'ta', muted: true, athleteName: 'Meera' })
    const controller = new WorkoutSessionController(store)
    const clock = { wallMs: 1_700_000_000_000, perfMs: 1_000 }

    // Session A: 2 reps finished
    controller.startSession('webcam', WorkoutMode.UNLIMITED, clock.wallMs, clock.perfMs)
    feedTimeline(
      controller,
      new SyntheticTimeline(30)
        .stand(1000)
        .squat(1.05, 1900)
        .stand(350)
        .squat(1.05, 1900)
        .stand(400),
      clock,
    )
    const sessionA = await controller.finishSession({
      athleteName: 'Meera',
      language: 'ta',
      nowWallMs: clock.wallMs,
      nowPerfMs: clock.perfMs,
    })
    expect(sessionA!.metrics.validReps).toBe(2)

    // Session B: 1 rep -> Restart Count -> 3 reps -> Finish
    clock.wallMs += 5_000
    clock.perfMs += 5_000
    controller.startSession('webcam', WorkoutMode.UNLIMITED, clock.wallMs, clock.perfMs)
    feedTimeline(
      controller,
      new SyntheticTimeline(30).stand(1000).squat(1.05, 1900).stand(400),
      clock,
    )
    controller.restartCount((clock.wallMs += 200), (clock.perfMs += 200))
    feedTimeline(
      controller,
      new SyntheticTimeline(30)
        .stand(1000)
        .squat(1.05, 1900)
        .stand(350)
        .squat(1.05, 1900)
        .stand(350)
        .squat(1.05, 1900)
        .stand(400),
      clock,
    )
    const sessionB = await controller.finishSession({
      athleteName: 'Meera',
      language: 'ta',
      nowWallMs: clock.wallMs,
      nowPerfMs: clock.perfMs,
    })
    expect(sessionB!.metrics.validReps).toBe(3)
    expect(sessionB!.sessionId).not.toBe(sessionA!.sessionId)

    const allSessions = await store.listSessions()
    expect(allSessions).toHaveLength(2)
    expect(allSessions.find((s) => s.sessionId === sessionA!.sessionId)?.metrics.validReps).toBe(2)
    expect(allSessions.find((s) => s.sessionId === sessionB!.sessionId)?.metrics.validReps).toBe(3)

    const settings = await store.loadSettings()
    expect(settings.language).toBe('ta')
    expect(settings.muted).toBe(true)
    expect(settings.athleteName).toBe('Meera')
  })

  it('8. resets timed workout countdown cleanly on restart and prevents double-finish', async () => {
    const store = createSessionStore(createMemoryStorageAdapter())
    const controller = new WorkoutSessionController(store)
    const clock = { wallMs: 1_700_000_000_000, perfMs: 1_000 }

    controller.startSession('webcam', WorkoutMode.TIMED_30, clock.wallMs, clock.perfMs)
    feedTimeline(
      controller,
      new SyntheticTimeline(30).stand(1000).squat(1.05, 1900).stand(400),
      clock,
    )

    // Advance active clock to 26s elapsed (4s remaining -> triggers countdown 4).
    const gen1 = controller.getState().attemptGeneration
    clock.wallMs += 23_700
    clock.perfMs += 23_700
    const tickRes = controller.tickTimer(clock.wallMs, clock.perfMs, gen1)
    expect(tickRes.countdownSec).toBe(4)
    expect(controller.getState().remainingMs).toBeLessThanOrEqual(4_000)

    // Restart mid-countdown.
    controller.restartCount((clock.wallMs += 200), (clock.perfMs += 200))
    expect(controller.getState().validReps).toBe(0)
    expect(controller.getState().elapsedActiveMs).toBe(0)
    expect(controller.getState().remainingMs).toBe(30_000)
    expect(controller.getState().countdownSec).toBeNull()

    // Old attemptGeneration timer tick must be ignored.
    expect(controller.tickTimer(clock.wallMs + 10_000, clock.perfMs + 10_000, gen1)).toEqual({
      countdownSec: null,
      shouldAutoFinish: false,
    })

    // Re-calibrate and run cleanly to 0s.
    feedTimeline(controller, new SyntheticTimeline(30).stand(1000), clock)
    const gen2 = controller.getState().attemptGeneration
    const seenCountdowns: number[] = []
    let autoFinishCount = 0
    for (let i = 0; i < 32; i += 1) {
      clock.wallMs += 1000
      clock.perfMs += 1000
      const t = controller.tickTimer(clock.wallMs, clock.perfMs, gen2)
      if (t.countdownSec !== null) seenCountdowns.push(t.countdownSec)
      if (t.shouldAutoFinish) autoFinishCount += 1
    }
    expect(seenCountdowns).toEqual([5, 4, 3, 2, 1])
    expect(autoFinishCount).toBe(1)

    // Concurrent finishSession calls must persist only once.
    const [r1, r2] = await Promise.all([
      controller.finishSession({
        athleteName: '',
        language: 'en',
        nowWallMs: clock.wallMs,
        nowPerfMs: clock.perfMs,
      }),
      controller.finishSession({
        athleteName: '',
        language: 'en',
        nowWallMs: clock.wallMs,
        nowPerfMs: clock.perfMs,
      }),
    ])
    expect(Boolean(r1) !== Boolean(r2)).toBe(true)
    expect(await store.listSessions()).toHaveLength(1)
  })

  it('9. separates tracking loss from rejected reps and preserves reps on camera disconnect', async () => {
    const store = createSessionStore(createMemoryStorageAdapter())
    const controller = new WorkoutSessionController(store)
    const clock = { wallMs: 1_700_000_000_000, perfMs: 1_000 }

    controller.startSession('webcam', WorkoutMode.UNLIMITED, clock.wallMs, clock.perfMs)
    const tl = new SyntheticTimeline(30)
      .stand(1000)
      .squat(1.05, 1900)
      .stand(350)
      .segment(0, 1.0, 700)
      .customFrames(22, (_i, ts) =>
        buildPoseFrame({ timestampMs: ts, depthFraction: 1.0, leftVis: 0.1, rightVis: 0.1 }),
      )
      .stand(500)
      .squat(1.05, 1900)
      .stand(400)

    feedTimeline(controller, tl, clock)
    expect(controller.getState().validReps).toBe(2)
    expect(controller.getState().invalidReps).toBe(0)
    expect(controller.getState().unscoredCount).toBe(1)

    // Camera disconnects mid-session — athlete must be able to Finish & Save cleanly.
    controller.handleCameraError('CAMERA_DISCONNECTED', (clock.wallMs += 300), (clock.perfMs += 300))
    expect(controller.getState().lifecycle).toBe('error')
    expect(controller.getState().validReps).toBe(2)

    const saved = await controller.finishSession({
      athleteName: '',
      language: 'en',
      nowWallMs: clock.wallMs,
      nowPerfMs: clock.perfMs,
    })
    expect(saved!.metrics.validReps).toBe(2)
    expect(saved!.metrics.unscoredCount).toBe(1)
  })

  it('10. recovers interrupted draft idempotently across simulated refresh and StrictMode double-mount', async () => {
    const adapter = createMemoryStorageAdapter()
    const store1 = createSessionStore(adapter)
    const controller1 = new WorkoutSessionController(store1)
    const clock = { wallMs: 1_700_000_000_000, perfMs: 1_000 }

    controller1.startSession('webcam', WorkoutMode.UNLIMITED, clock.wallMs, clock.perfMs)
    feedTimeline(
      controller1,
      new SyntheticTimeline(30)
        .stand(1000)
        .squat(1.05, 1900)
        .stand(350)
        .squat(1.05, 1900)
        .stand(350)
        .squat(1.05, 1900)
        .stand(400),
      clock,
    )
    const originalSessionId = controller1.getState().sessionId
    expect(await store1.loadDraft()).not.toBeNull()

    // Simulate browser refresh with a brand-new store instance sharing IndexedDB adapter.
    const store2 = createSessionStore(adapter)
    const [rec1, rec2] = await Promise.all([
      store2.recoverDraftToSession({
        athleteName: 'Priya',
        language: 'en',
        protocolVersion: DEFAULT_SQUAT_PROTOCOL.version,
        fallbackTelemetry: EMPTY_TELEMETRY,
      }),
      store2.recoverDraftToSession({
        athleteName: 'Priya',
        language: 'en',
        protocolVersion: DEFAULT_SQUAT_PROTOCOL.version,
        fallbackTelemetry: EMPTY_TELEMETRY,
      }),
    ])

    expect(rec1).not.toBeNull()
    expect(rec1!.sessionId).toBe(originalSessionId)
    expect(rec1!.metrics.validReps).toBe(3)
    expect(rec1!.verificationStatus).toBe(VerificationStatus.LOCAL_RECORDED_AWAITING_SYNC)
    expect(rec2?.sessionId).toBe(rec1?.sessionId)

    // Only ONE recovered record stored, and draft is cleared so reload never re-recovers it.
    expect(await store2.listSessions()).toHaveLength(1)
    expect(await store2.loadDraft()).toBeNull()

    const recAgain = await store2.recoverDraftToSession({
      athleteName: 'Priya',
      language: 'en',
      protocolVersion: DEFAULT_SQUAT_PROTOCOL.version,
      fallbackTelemetry: EMPTY_TELEMETRY,
    })
    expect(recAgain).toBeNull()
  })
})
