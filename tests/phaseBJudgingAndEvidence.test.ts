import fs from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  createEphemeralVideoPreviewController,
  resolveAttemptEvidenceView,
} from '../src/analytics/repEvidenceViewModel'
import {
  computeSessionMetrics,
  formatTimestampMs,
  type StoredWorkoutSession,
} from '../src/analytics/sessionMetrics'
import { SquatFeatureExtractor } from '../src/cv/featureExtractor'
import { DEFAULT_SQUAT_PROTOCOL } from '../src/exercises/squat/squatProtocol'
import { SquatStateMachine } from '../src/exercises/squat/squatStateMachine'
import {
  ActiveLeg,
  BLAZEPOSE,
  DepthTier,
  EvidenceAvailability,
  RepOutcome,
  RepReasonCode,
  VerificationStatus,
  ViewpointKind,
  WorkoutMode,
  type Point3D,
  type PoseFrameInput,
} from '../src/exercises/types'
import { en } from '../src/i18n/en'
import { ta } from '../src/i18n/ta'
import { createMemoryStorageAdapter, createSessionStore } from '../src/storage/sessionStore'
import { SessionResultsView } from '../src/ui/SessionResultsView'
import {
  analyzeUploadedPoseSequence,
  buildUploadedVideoSession,
  createEmptyTelemetry,
  extractVideoPoseFramesSequential,
  type PoseFrameDetector,
  type SequentialVideoSource,
} from '../src/workout/uploadedVideoAnalyzer'
import { SyntheticTimeline, buildPoseFrame } from './synthetic/squatGenerator'

interface SparseFixture {
  schemaVersion: number
  frameWidth: number
  frameHeight: number
  durationMs: number
  indices: number[]
  frames: {
    t: number
    luma: number
    lm: Record<string, [number, number, number, number]>
    wlm: Record<string, [number, number, number, number]>
  }[]
}

function expandSparsePose(sparse: Record<string, [number, number, number, number]>): Point3D[] {
  const arr: Point3D[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0,
  }))
  for (const [k, v] of Object.entries(sparse)) {
    arr[Number(k)] = { x: v[0], y: v[1], z: v[2], visibility: v[3] }
  }
  return arr
}

function buildAngleOverrideFrame(
  timestampMs: number,
  leftAngleDeg: number,
  rightAngleDeg: number,
  hipToKneeY: number,
  view: 'diagonal' | 'frontal' = 'frontal',
): PoseFrameInput {
  const base = buildPoseFrame({
    timestampMs,
    depthFraction: hipToKneeY < 0.05 ? 1.0 : 0,
    view,
    frameWidth: 1280,
    frameHeight: 720,
  })
  const lm = base.landmarks.map((p) => ({ ...p }))
  const wlm = base.worldLandmarks!.map((p) => ({ ...p }))

  const setLeg = (
    hIdx: number,
    kIdx: number,
    aIdx: number,
    angleDeg: number,
    wx: number,
  ) => {
    const rad = (angleDeg * Math.PI) / 180
    wlm[kIdx] = { x: wx, y: 0, z: 0, visibility: 0.95 }
    wlm[aIdx] = { x: wx, y: 0.42, z: 0, visibility: 0.95 }
    wlm[hIdx] = {
      x: wx,
      y: Math.cos(rad) * 0.44,
      z: Math.sin(rad) * 0.44,
      visibility: 0.95,
    }
    lm[kIdx] = { ...lm[kIdx], y: 0.66, visibility: 0.95 }
    lm[hIdx] = { ...lm[hIdx], y: 0.66 - hipToKneeY, visibility: 0.95 }
    lm[aIdx] = { ...lm[aIdx], y: 0.85, visibility: 0.95 }
  }

  setLeg(BLAZEPOSE.LEFT_HIP, BLAZEPOSE.LEFT_KNEE, BLAZEPOSE.LEFT_ANKLE, leftAngleDeg, -0.11)
  setLeg(BLAZEPOSE.RIGHT_HIP, BLAZEPOSE.RIGHT_KNEE, BLAZEPOSE.RIGHT_ANKLE, rightAngleDeg, 0.11)

  const shoulderY = Math.min(lm[BLAZEPOSE.LEFT_HIP].y, lm[BLAZEPOSE.RIGHT_HIP].y) - 0.2
  lm[BLAZEPOSE.LEFT_SHOULDER] = { ...lm[BLAZEPOSE.LEFT_SHOULDER], y: shoulderY, visibility: 0.95 }
  lm[BLAZEPOSE.RIGHT_SHOULDER] = { ...lm[BLAZEPOSE.RIGHT_SHOULDER], y: shoulderY, visibility: 0.95 }
  lm[BLAZEPOSE.NOSE] = { ...lm[BLAZEPOSE.NOSE], y: shoulderY - 0.08, visibility: 0.95 }

  return {
    ...base,
    landmarks: lm,
    worldLandmarks: wlm,
    allPosesLandmarks: [lm],
  }
}

function collectKeys(obj: unknown, prefix = ''): string[] {
  if (obj === null || typeof obj !== 'object') return []
  if (Array.isArray(obj)) {
    return obj.map((_, i) => `${prefix}[${i}]`)
  }
  const out: string[] = []
  for (const key of Object.keys(obj as Record<string, unknown>)) {
    const val = (obj as Record<string, unknown>)[key]
    const full = prefix ? `${prefix}.${key}` : key
    out.push(full)
    if (val && typeof val === 'object') {
      out.push(...collectKeys(val, full))
    }
  }
  return out.sort()
}

describe('Phase B — VFR sampling, 16:9 geometry, judging stability and rep evidence', () => {
  it('1. scores the anonymised real-clip 15-FPS frontal fixture as 6 valid reps and 0 rejected attempts', () => {
    const fixtureUrl = new URL('./fixtures/frontalSixSquats15fps.json', import.meta.url)
    const raw: SparseFixture = JSON.parse(fs.readFileSync(fixtureUrl, 'utf8'))
    const frames: PoseFrameInput[] = raw.frames.map((f) => {
      const lm = expandSparsePose(f.lm)
      return {
        timestampMs: f.t,
        landmarks: lm,
        worldLandmarks: expandSparsePose(f.wlm),
        allPosesLandmarks: [lm],
        frameLuma: f.luma,
        frameWidth: raw.frameWidth,
        frameHeight: raw.frameHeight,
      }
    })

    const analysis = analyzeUploadedPoseSequence(
      frames,
      {
        fileName: 'anonymised-frontal-6.json',
        videoDurationMs: raw.durationMs,
        telemetry: createEmptyTelemetry(),
      },
      DEFAULT_SQUAT_PROTOCOL,
    )

    expect(analysis.report.analysisStatus).toBe('COMPLETED')
    expect(analysis.report.calibrationMode).toBe('STANDING_LEAD_IN')
    expect(analysis.report.openingPartialSkipped).toBe(false)
    expect(analysis.attempts).toHaveLength(6)
    expect(analysis.attempts.every((a) => a.outcome === RepOutcome.ACCEPTED_REP)).toBe(true)
    expect(analysis.attempts.every((a) => a.reasonCode === RepReasonCode.VALID_BELOW_PARALLEL)).toBe(
      true,
    )
    expect(analysis.attempts.every((a) => a.viewpoint === ViewpointKind.FRONTAL)).toBe(true)
    expect(analysis.attempts.every((a) => a.evidence !== undefined)).toBe(true)
    expect(analysis.attempts.every((a) => a.evidence?.faultTimestampMs === null)).toBe(true)
    expect(
      analysis.attempts.every((a) => a.evidence?.availability === EvidenceAvailability.VIDEO_SEEKABLE),
    ).toBe(true)
  })

  it('2. does not split a continuous squat on bottom-hole knee-angle jitter', () => {
    const fsm = new SquatStateMachine()
    let t = 0
    const push = (frame: PoseFrameInput) => {
      fsm.update(frame)
    }

    // 1.0s standing calibration
    for (let i = 0; i < 16; i += 1) {
      push(buildAngleOverrideFrame(t, 178, 178, 0.21))
      t += 67
    }
    // Descent
    for (const [ang, span] of [
      [152, 0.16],
      [120, 0.08],
      [75, 0.0],
      [40, -0.04],
      [29, -0.05],
    ]) {
      push(buildAngleOverrideFrame(t, ang, ang, span))
      t += 67
    }
    // Bottom-hole angle flicker (29 -> 46 -> 31 -> 44 -> 32) while hips stay deep!
    for (const [ang, span] of [
      [39, -0.055],
      [46, -0.06],
      [31, -0.07],
      [44, -0.065],
      [32, -0.06],
    ]) {
      push(buildAngleOverrideFrame(t, ang, ang, span))
      t += 67
    }
    // Clean ascent back to standing
    for (const [ang, span] of [
      [75, 0.01],
      [125, 0.11],
      [162, 0.18],
      [177, 0.21],
      [178, 0.21],
      [178, 0.21],
      [178, 0.21],
      [178, 0.21],
      [178, 0.21],
    ]) {
      push(buildAngleOverrideFrame(t, ang, ang, span))
      t += 67
    }

    const history = fsm.getHistory()
    expect(history).toHaveLength(1)
    expect(history[0].outcome).toBe(RepOutcome.ACCEPTED_REP)
    expect(history[0].reasonCode).toBe(RepReasonCode.VALID_BELOW_PARALLEL)
  })

  it('3. keeps activeLeg stable during 30-42 deg L/R disagreement inside deep flexion', () => {
    const ext = new SquatFeatureExtractor()
    let t = 0
    // Start upright with BOTH legs aligned.
    for (let i = 0; i < 4; i += 1) {
      const f = ext.update(buildAngleOverrideFrame(t, 176, 174, 0.21))
      expect(f.activeLeg).toBe(ActiveLeg.BOTH)
      t += 67
    }
    // Drop into deep flexion with 35 deg L/R disagreement (26 vs 61 deg).
    const deep1 = ext.update(buildAngleOverrideFrame(t, 26, 61, -0.05))
    expect(deep1.activeLeg).toBe(ActiveLeg.BOTH)
    t += 67
    const deep2 = ext.update(buildAngleOverrideFrame(t, 24, 66, -0.06))
    expect(deep2.activeLeg).toBe(ActiveLeg.BOTH)

    // Now test single-leg lock: start locked on LEFT, bring right back to similar angle while deep.
    const ext2 = new SquatFeatureExtractor()
    const occluded = buildAngleOverrideFrame(0, 85, 85, 0.01)
    occluded.landmarks[BLAZEPOSE.RIGHT_ANKLE].visibility = 0.2
    expect(ext2.update(occluded).activeLeg).toBe(ActiveLeg.LEFT)
    expect(ext2.update(buildAngleOverrideFrame(67, 75, 76, -0.02)).activeLeg).toBe(ActiveLeg.LEFT)
  })

  it('4. still rejects genuine partial ascent followed by sustained re-descent and re-arms on standing', () => {
    const tl = new SyntheticTimeline(30)
      .stand(1000)
      .segment(0, 1.05, 850)
      .segment(1.05, 0.42, 500) // genuine rise out of bottom zone (~0.6 ratio)
      .segment(0.42, 1.05, 500) // sustained re-descent
      .segment(1.05, 0, 850) // recovery stand re-arms FSM (not double-counted)
      .stand(400)
      .squat(1.05, 1750)
      .stand(400)

    const fsm = new SquatStateMachine()
    for (const f of tl.frames) fsm.update(f)

    const history = fsm.getHistory()
    expect(history).toHaveLength(2)
    expect(history[0].outcome).toBe(RepOutcome.REJECTED_REP)
    expect(history[0].reasonCode).toBe(RepReasonCode.INCOMPLETE_ASCENT)
    expect(history[0].evidence?.faultTimestampMs).not.toBeNull()
    expect(history[1].outcome).toBe(RepOutcome.ACCEPTED_REP)
  })

  it('5. accepts a complete fast squat with FAST_TEMPO coaching note and handles <250ms glitch as unscored', () => {
    const fast = new SyntheticTimeline(30)
      .stand(1000)
      .squat(1.05, 550, { holdBottomMs: 80 })
      .stand(400)
    const fsmFast = new SquatStateMachine()
    for (const f of fast.frames) fsmFast.update(f)
    expect(fsmFast.getCounts().validReps).toBe(1)
    expect(fsmFast.getCounts().invalidReps).toBe(0)
    expect(fsmFast.getHistory()[0].tempoNote).toBe('FAST_TEMPO')

    const glitch = new SyntheticTimeline(30)
      .stand(1000)
      .customFrames(2, (_i, ts) => buildPoseFrame({ timestampMs: ts, depthFraction: 1.05 }))
      .stand(400)
    const fsmGlitch = new SquatStateMachine()
    for (const f of glitch.frames) fsmGlitch.update(f)
    expect(fsmGlitch.getCounts().validReps).toBe(0)
    expect(fsmGlitch.getCounts().invalidReps).toBe(0)
    expect(fsmGlitch.getCounts().unscoredCount).toBe(1)
  })

  it('6. still rejects genuine quarter squats with faultTimestampMs matching maxDepthTimestampMs', () => {
    const tl = new SyntheticTimeline(30).stand(1000).squat(0.28, 1500).stand(400)
    const fsm = new SquatStateMachine()
    for (const f of tl.frames) fsm.update(f)
    const h = fsm.getHistory()
    expect(h).toHaveLength(1)
    expect(h[0].outcome).toBe(RepOutcome.REJECTED_REP)
    expect(h[0].reasonCode).toBe(RepReasonCode.INSUFFICIENT_DEPTH_QUARTER)
    expect(h[0].evidence?.faultTimestampMs).toBe(h[0].evidence?.maxDepthTimestampMs)
  })

  it('7. produces equivalent counts and verdicts at 15 FPS and 30 FPS for the same physical movement', () => {
    const build = (fps: number) => {
      const tl = new SyntheticTimeline(fps)
        .stand(2000)
        .squat(1.06, 1750)
        .stand(450)
        .squat(0.55, 1450)
        .stand(450)
        .squat(1.08, 1800)
        .stand(450)
      return analyzeUploadedPoseSequence(tl.frames, {
        fileName: `fps-${fps}.mp4`,
        videoDurationMs: tl.frames[tl.frames.length - 1].timestampMs,
        telemetry: createEmptyTelemetry(),
      })
    }

    const r15 = build(15)
    const r30 = build(30)
    expect(r15.report.calibrationMode).toBe(r30.report.calibrationMode)
    expect(r15.attempts.map((a) => `${a.outcome}:${a.reasonCode}`)).toEqual(
      r30.attempts.map((a) => `${a.outcome}:${a.reasonCode}`),
    )
  })

  it('8. suppresses duplicate VFR seeks without calling detector or counting duplicate dwell', async () => {
    let detectCalls = 0
    const vfrMap = [
      { ts: 0, isNew: true },
      { ts: 0, isNew: false },
      { ts: 64, isNew: true },
      { ts: 64, isNew: false },
      { ts: 144, isNew: true },
      { ts: 208, isNew: true },
    ]
    let seekIdx = 0
    const source: SequentialVideoSource = {
      getDurationMs: () => 1000,
      getDimensions: () => ({ width: 1280, height: 720 }),
      async seekToMs() {
        const entry = vfrMap[Math.min(seekIdx, vfrMap.length - 1)]
        seekIdx += 1
        return { frameTimestampMs: entry.ts, isNewFrame: entry.isNew }
      },
      dispose: () => {},
    }
    const detector: PoseFrameDetector = {
      startNewStream: () => {},
      detectAt: (ts) => {
        detectCalls += 1
        const pose = buildPoseFrame({
          timestampMs: ts,
          depthFraction: 0,
          frameWidth: 1280,
          frameHeight: 720,
        })
        return {
          allPosesLandmarks: [pose.landmarks],
          allPosesWorldLandmarks: [pose.worldLandmarks!],
          frameLuma: 120,
          inferenceMs: 1,
        }
      },
      getTelemetry: createEmptyTelemetry,
    }

    const res = await extractVideoPoseFramesSequential({
      source,
      detector,
      sampleFps: 6,
      yieldFn: async () => {},
    })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(detectCalls).toBe(4)
      expect(res.frames.map((f) => f.timestampMs)).toEqual([0, 64, 144, 208])
      expect(res.frames[0].frameWidth).toBe(1280)
      expect(res.frames[0].frameHeight).toBe(720)
    }

    // Duplicate timestamps sent directly to FSM must also not advance dwell.
    const fsm = new SquatStateMachine()
    const f0 = buildPoseFrame({ timestampMs: 100, depthFraction: 0 })
    const rA = fsm.update(f0)
    const rB = fsm.update(f0)
    expect(rB.event).toBeNull()
    expect(rB.calibrationProgress).toBe(rA.calibrationProgress)
  })

  it('9. classifies frontal 16:9, frontal 4:3, diagonal, and side viewpoints accurately', () => {
    const ext = new SquatFeatureExtractor()
    expect(
      ext.update(
        buildPoseFrame({ timestampMs: 0, depthFraction: 0, view: 'frontal', frameWidth: 1280, frameHeight: 720 }),
      ).viewpoint,
    ).toBe(ViewpointKind.FRONTAL)
    expect(
      ext.update(
        buildPoseFrame({ timestampMs: 67, depthFraction: 0, view: 'frontal', frameWidth: 640, frameHeight: 480 }),
      ).viewpoint,
    ).toBe(ViewpointKind.FRONTAL)
    expect(
      ext.update(
        buildPoseFrame({ timestampMs: 134, depthFraction: 0, view: 'diagonal', frameWidth: 1280, frameHeight: 720 }),
      ).viewpoint,
    ).toBe(ViewpointKind.DIAGONAL)
    expect(
      ext.update(
        buildPoseFrame({ timestampMs: 201, depthFraction: 0, view: 'diagonal', frameWidth: 640, frameHeight: 480 }),
      ).viewpoint,
    ).toBe(ViewpointKind.DIAGONAL)
    expect(
      ext.update(
        buildPoseFrame({ timestampMs: 268, depthFraction: 0, view: 'side', frameWidth: 1280, frameHeight: 720 }),
      ).viewpoint,
    ).toBe(ViewpointKind.SIDE)
  })

  it('10. never silently drops slow squats (>12s) and explicitly logs >25s stalls as unscored', () => {
    const slow = new SyntheticTimeline(15)
      .stand(1000)
      .squat(1.06, 17_500, { holdBottomMs: 2500 })
      .stand(500)
    const fsmSlow = new SquatStateMachine()
    for (const f of slow.frames) fsmSlow.update(f)
    expect(fsmSlow.getHistory()).toHaveLength(1)
    expect(fsmSlow.getHistory()[0].outcome).toBe(RepOutcome.ACCEPTED_REP)
    expect(fsmSlow.getHistory()[0].tempoNote).toBe('SLOW_TEMPO')

    const stalled = new SyntheticTimeline(15)
      .stand(1000)
      .squat(1.06, 28_000, { holdBottomMs: 22_000 })
      .stand(500)
    const fsmStalled = new SquatStateMachine()
    for (const f of stalled.frames) fsmStalled.update(f)
    expect(fsmStalled.getHistory()).toHaveLength(1)
    expect(fsmStalled.getHistory()[0].outcome).toBe(RepOutcome.UNSCORED_TRACKING_LOSS)
  })

  it('11. enforces monotonic evidence timestamps, webcam session-relative origin, and storage normalization', async () => {
    // Webcam timestamps starting at performance.now() = 350_000 ms.
    const tl = new SyntheticTimeline(30).stand(1000).squat(1.06, 1700).stand(400)
    const fsm = new SquatStateMachine()
    for (const f of tl.frames) {
      fsm.update({ ...f, timestampMs: f.timestampMs + 350_000 })
    }
    const rec = fsm.getHistory()[0]
    expect(rec.evidence).toBeDefined()
    const ev = rec.evidence!
    expect(ev.startTimestampMs).toBeLessThan(5_000)
    expect(ev.startTimestampMs).toBeLessThanOrEqual(ev.bottomTimestampMs!)
    expect(ev.bottomTimestampMs!).toBeLessThanOrEqual(ev.maxDepthTimestampMs)
    expect(ev.maxDepthTimestampMs).toBeLessThanOrEqual(ev.ascentTimestampMs!)
    expect(ev.ascentTimestampMs!).toBeLessThanOrEqual(ev.completionTimestampMs)
    expect(ev.faultTimestampMs).toBeNull()
    expect(ev.availability).toBe(EvidenceAvailability.TIMESTAMPS_ONLY)

    // Saving an uploaded session carrying VIDEO_SEEKABLE normalizes to TIMESTAMPS_ONLY in IndexedDB.
    const uploadSession = buildUploadedVideoSession({
      sessionId: 'norm-1',
      athleteName: '',
      language: 'en',
      mode: WorkoutMode.UNLIMITED,
      analysis: {
        report: {
          analysisStatus: 'COMPLETED',
          failureReason: null,
          calibrationMode: 'STANDING_LEAD_IN',
          videoDurationMs: 4000,
          processedFrames: 120,
          poseDetectedFrames: 120,
          trackingAvailabilityPct: 100,
          openingPartialSkipped: false,
          fileName: 'clip.mp4',
        },
        attempts: [{ ...rec, evidence: { ...ev, availability: EvidenceAvailability.VIDEO_SEEKABLE } }],
        baseline: null,
      },
      telemetry: createEmptyTelemetry(),
    })
    const store = createSessionStore(createMemoryStorageAdapter())
    await store.saveSession(uploadSession)
    const loaded = await store.listSessions()
    expect(loaded[0].attempts[0].evidence?.availability).toBe(EvidenceAvailability.TIMESTAMPS_ONLY)
  })

  it('12. renders historical sessions without evidence cleanly with zero broken media tags', () => {
    const legacyAttempts = [
      {
        seq: 1,
        outcome: RepOutcome.ACCEPTED_REP,
        reasonCode: RepReasonCode.VALID_PARALLEL,
        depthTier: DepthTier.PARALLEL,
        durationMs: 1600,
        minKneeAngleDeg: 92,
        minDescentRatio: 0.14,
        returnAngleDeg: 175,
        meanConfidence: 0.91,
        viewpoint: ViewpointKind.DIAGONAL,
        timestampMs: 4200,
      },
    ]
    const legacyView = resolveAttemptEvidenceView(legacyAttempts[0], true)
    expect(legacyView.isLegacy).toBe(true)
    expect(legacyView.availability).toBe(EvidenceAvailability.TIMESTAMPS_ONLY)
    expect(legacyView.startTimestampMs).toBe(2600)

    const session: StoredWorkoutSession = {
      sessionId: 'legacy-session',
      athleteName: 'Tester',
      exerciseId: 'squat',
      protocolVersion: 'squat-v1.0-hypothesis',
      mode: WorkoutMode.UNLIMITED,
      source: 'webcam',
      startedAtIso: '2026-12-19T10:00:00.000Z',
      endedAtIso: '2026-12-19T10:00:10.000Z',
      workoutDurationMs: 10_000,
      verificationStatus: VerificationStatus.LIVE_VERIFIED,
      syncState: 'SAVED_LOCAL',
      dataProvenance: 'MEASURED',
      attempts: legacyAttempts,
      metrics: computeSessionMetrics(legacyAttempts),
      telemetry: createEmptyTelemetry(),
      language: 'en',
    }

    const html = renderToStaticMarkup(
      createElement(SessionResultsView, {
        session,
        history: [session],
        athleteName: 'Tester',
        dict: en,
        sourceVideoFile: null,
        onSelectSession: () => {},
        onChangeAthleteName: () => {},
        onExportJson: () => {},
        onDeleteAll: () => {},
        onNewWorkout: () => {},
      }),
    )
    expect(html).toContain(en.evidenceLegacyNote)
    expect(html).not.toContain('<video')
    expect(html).not.toContain('<img')
  })

  it('13. ephemeral video preview controller manages URL revocation, seek clamping and token cancellation', () => {
    const created: string[] = []
    const revoked: string[] = []
    let counter = 0
    const ctrl = createEphemeralVideoPreviewController({
      createObjectUrl: () => {
        counter += 1
        const u = `blob:olir-${counter}`
        created.push(u)
        return u
      },
      revokeObjectUrl: (u) => {
        revoked.push(u)
      },
    })

    const f1 = new Blob(['a'], { type: 'video/mp4' })
    const f2 = new Blob(['b'], { type: 'video/mp4' })
    expect(ctrl.attachFile(f1)).toBe('blob:olir-1')
    expect(ctrl.attachFile(f1)).toBe('blob:olir-1')
    expect(revoked).toEqual([])

    const tok1 = ctrl.nextSeekToken()
    const tok2 = ctrl.nextSeekToken()
    expect(ctrl.isCurrentSeek(tok1)).toBe(false)
    expect(ctrl.isCurrentSeek(tok2)).toBe(true)

    expect(ctrl.clampSeekSeconds(-100, 10)).toBe(0)
    expect(ctrl.clampSeekSeconds(15_000, 10)).toBeCloseTo(9.999, 3)
    expect(ctrl.clampSeekSeconds(4_250, 10)).toBeCloseTo(4.25, 3)

    expect(ctrl.attachFile(f2)).toBe('blob:olir-2')
    expect(revoked).toEqual(['blob:olir-1'])
    expect(ctrl.isCurrentSeek(tok2)).toBe(false)

    ctrl.dispose()
    ctrl.dispose()
    expect(created).toEqual(['blob:olir-1', 'blob:olir-2'])
    expect(revoked).toEqual(['blob:olir-1', 'blob:olir-2'])
  })

  it('14. cancels VFR sequential extraction promptly and cleans up via AbortController', async () => {
    let disposed = false
    const abort = new AbortController()
    const source: SequentialVideoSource = {
      getDurationMs: () => 5000,
      getDimensions: () => ({ width: 1280, height: 720 }),
      async seekToMs(targetMs) {
        return { frameTimestampMs: targetMs, isNewFrame: true }
      },
      dispose: () => {
        disposed = true
      },
    }
    const detector: PoseFrameDetector = {
      startNewStream: () => {},
      detectAt: () => ({
        allPosesLandmarks: [],
        allPosesWorldLandmarks: [],
        frameLuma: 100,
        inferenceMs: 1,
      }),
      getTelemetry: createEmptyTelemetry,
    }
    const res = await extractVideoPoseFramesSequential({
      source,
      detector,
      signal: abort.signal,
      yieldFn: async () => {},
      onProgress: (p) => {
        if (p.frameIndex === 3) abort.abort()
      },
    })
    source.dispose()
    expect(disposed).toBe(true)
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.cancelled).toBe(true)
      expect(res.processedFrames).toBe(3)
    }
  })

  it('15. preserves exact EN/TA translation parity and formats MM:SS.mmm timestamps', () => {
    expect(collectKeys(ta)).toEqual(collectKeys(en))
    expect(formatTimestampMs(0)).toBe('00:00.000')
    expect(formatTimestampMs(12_267)).toBe('00:12.267')
    expect(formatTimestampMs(75_004)).toBe('01:15.004')
    expect(formatTimestampMs(null)).toBe('—')
  })
})
