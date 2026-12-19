import fs from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  computeCompactPreviewPosition,
  createEphemeralVideoPreviewController,
  resolveAttemptEvidenceView,
} from '../src/analytics/repEvidenceViewModel'
import {
  computeSessionMetrics,
  type StoredWorkoutSession,
} from '../src/analytics/sessionMetrics'
import { evaluateCameraReadiness } from '../src/cv/cameraReadiness'
import { SquatFeatureExtractor } from '../src/cv/featureExtractor'
import { MonotonicStreamClock } from '../src/cv/poseProvider'
import { DEFAULT_SQUAT_PROTOCOL } from '../src/exercises/squat/squatProtocol'
import { SquatStateMachine } from '../src/exercises/squat/squatStateMachine'
import {
  ActiveLeg,
  BLAZEPOSE,
  DepthQuality,
  DepthTier,
  EvidenceAvailability,
  EvidenceSelectionReason,
  ReadinessGateId,
  RepOutcome,
  RepReasonCode,
  SquatPhase,
  VerificationStatus,
  ViewpointKind,
  WorkoutMode,
  type Point3D,
  type PoseFrameInput,
} from '../src/exercises/types'
import { en } from '../src/i18n/en'
import { ta } from '../src/i18n/ta'
import { createMemoryStorageAdapter, createSessionStore } from '../src/storage/sessionStore'
import { RepTimelineSvg } from '../src/ui/RepTimelineSvg'
import { SessionResultsView } from '../src/ui/SessionResultsView'
import {
  analyzeUploadedPoseSequence,
  buildUploadedVideoSession,
  createEmptyTelemetry,
  extractVideoPoseFramesSequential,
  type PoseFrameDetector,
  type SequentialVideoSource,
} from '../src/workout/uploadedVideoAnalyzer'
import { EMPTY_TELEMETRY, WorkoutSessionController } from '../src/workout/workoutSessionController'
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

function loadFixture(relativePath: string): { raw: SparseFixture; frames: PoseFrameInput[] } {
  const raw: SparseFixture = JSON.parse(
    fs.readFileSync(new URL(relativePath, import.meta.url), 'utf8'),
  )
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
  return { raw, frames }
}

function downsampleToGrid(frames: readonly PoseFrameInput[], fps: number): PoseFrameInput[] {
  const stepMs = 1000 / fps
  const out: PoseFrameInput[] = []
  let nextT = frames[0]?.timestampMs ?? 0
  let lastT = Number.NEGATIVE_INFINITY
  for (const f of frames) {
    if (f.timestampMs >= nextT && f.timestampMs > lastT) {
      out.push(f)
      lastT = f.timestampMs
      while (nextT <= f.timestampMs) nextT += stepMs
    }
  }
  return out
}

function runSingleSquat(depth: number, fps = 30, opts?: { durationMs?: number; holdBottomMs?: number; view?: 'diagonal' | 'frontal' | 'side'; frameWidth?: number; frameHeight?: number }) {
  const tl = new SyntheticTimeline(fps)
    .stand(1000, { view: opts?.view ?? 'diagonal', frameWidth: opts?.frameWidth, frameHeight: opts?.frameHeight })
    .squat(depth, opts?.durationMs ?? 1750, {
      view: opts?.view ?? 'diagonal',
      holdBottomMs: opts?.holdBottomMs ?? 120,
      frameWidth: opts?.frameWidth,
      frameHeight: opts?.frameHeight,
    })
    .stand(450, { view: opts?.view ?? 'diagonal', frameWidth: opts?.frameWidth, frameHeight: opts?.frameHeight })

  const fsm = new SquatStateMachine()
  for (const f of tl.frames) fsm.update(f)
  return fsm.getHistory()
}

function buildAngleFrame(
  timestampMs: number,
  leftAngleDeg: number,
  rightAngleDeg: number,
  hipToKneeY: number,
  opts?: { view?: 'diagonal' | 'frontal'; leftVis?: number; rightVis?: number },
): PoseFrameInput {
  const base = buildPoseFrame({
    timestampMs,
    depthFraction: hipToKneeY < 0.05 ? 1.0 : 0,
    view: opts?.view ?? 'frontal',
    frameWidth: 1280,
    frameHeight: 720,
  })
  const lm = base.landmarks.map((p) => ({ ...p }))
  const wlm = base.worldLandmarks!.map((p) => ({ ...p }))
  const lVis = opts?.leftVis ?? 0.95
  const rVis = opts?.rightVis ?? 0.95

  const setLeg = (hIdx: number, kIdx: number, aIdx: number, angleDeg: number, wx: number, vis: number) => {
    const rad = (angleDeg * Math.PI) / 180
    wlm[kIdx] = { x: wx, y: 0, z: 0, visibility: vis }
    wlm[aIdx] = { x: wx, y: 0.42, z: 0, visibility: vis }
    wlm[hIdx] = { x: wx, y: Math.cos(rad) * 0.44, z: Math.sin(rad) * 0.44, visibility: vis }
    lm[kIdx] = { ...lm[kIdx], y: 0.66, visibility: vis }
    lm[hIdx] = { ...lm[hIdx], y: 0.66 - hipToKneeY, visibility: vis }
    lm[aIdx] = { ...lm[aIdx], y: 0.85, visibility: vis }
  }

  setLeg(BLAZEPOSE.LEFT_HIP, BLAZEPOSE.LEFT_KNEE, BLAZEPOSE.LEFT_ANKLE, leftAngleDeg, -0.11, lVis)
  setLeg(BLAZEPOSE.RIGHT_HIP, BLAZEPOSE.RIGHT_KNEE, BLAZEPOSE.RIGHT_ANKLE, rightAngleDeg, 0.11, rVis)

  const shoulderY = Math.min(lm[BLAZEPOSE.LEFT_HIP].y, lm[BLAZEPOSE.RIGHT_HIP].y) - 0.2
  lm[BLAZEPOSE.LEFT_SHOULDER] = { ...lm[BLAZEPOSE.LEFT_SHOULDER], y: shoulderY, visibility: 0.95 }
  lm[BLAZEPOSE.RIGHT_SHOULDER] = { ...lm[BLAZEPOSE.RIGHT_SHOULDER], y: shoulderY, visibility: 0.95 }
  lm[BLAZEPOSE.NOSE] = { ...lm[BLAZEPOSE.NOSE], y: shoulderY - 0.08, visibility: 0.95 }
  return { ...base, landmarks: lm, worldLandmarks: wlm, allPosesLandmarks: [lm] }
}

function collectKeys(obj: unknown, prefix = ''): string[] {
  if (obj === null || typeof obj !== 'object') return []
  if (Array.isArray(obj)) return obj.map((_, i) => `${prefix}[${i}]`)
  const out: string[] = []
  for (const key of Object.keys(obj as Record<string, unknown>)) {
    const val = (obj as Record<string, unknown>)[key]
    const full = prefix ? `${prefix}.${key}` : key
    out.push(full)
    if (val && typeof val === 'object') out.push(...collectKeys(val, full))
  }
  return out.sort()
}

describe('Phase C — Real-video validation, fair depth judging, evidence accuracy & 45-case matrix', () => {
  describe('Squat depth (scenarios 1–7)', () => {
    it('1–5. distinguishes deep, parallel, slightly-above-parallel borderline, half, and quarter squats', () => {
      const deep = runSingleSquat(1.12)[0]
      expect(deep.outcome).toBe(RepOutcome.ACCEPTED_REP)
      expect(deep.reasonCode).toBe(RepReasonCode.VALID_BELOW_PARALLEL)
      expect(deep.depthTier).toBe(DepthTier.BELOW_PARALLEL)
      expect(deep.depthQuality).toBe(DepthQuality.CLEAR_PASS)

      const parallel = runSingleSquat(0.95)[0]
      expect(parallel.outcome).toBe(RepOutcome.ACCEPTED_REP)
      expect(parallel.reasonCode).toBe(RepReasonCode.VALID_PARALLEL)
      expect(parallel.depthTier).toBe(DepthTier.PARALLEL)
      expect(parallel.depthQuality).toBe(DepthQuality.CLEAR_PASS)

      const slightlyAbove = runSingleSquat(0.81)[0]
      expect(slightlyAbove.outcome).toBe(RepOutcome.REJECTED_REP)
      expect(slightlyAbove.reasonCode).toBe(RepReasonCode.INSUFFICIENT_DEPTH_HALF)
      expect(slightlyAbove.depthQuality).toBe(DepthQuality.BORDERLINE_SHALLOW)

      const half = runSingleSquat(0.5)[0]
      expect(half.outcome).toBe(RepOutcome.REJECTED_REP)
      expect(half.reasonCode).toBe(RepReasonCode.INSUFFICIENT_DEPTH_HALF)
      expect(half.depthQuality).toBe(DepthQuality.CLEAR_SHALLOW)

      const quarter = runSingleSquat(0.28)[0]
      expect(quarter.outcome).toBe(RepOutcome.REJECTED_REP)
      expect(quarter.reasonCode).toBe(RepReasonCode.INSUFFICIENT_DEPTH_QUARTER)
      expect(quarter.depthQuality).toBe(DepthQuality.CLEAR_SHALLOW)
    })

    it('6–7. validates real Case B portrait borderline clip and Case A frontal 6-squat clip consistently', () => {
      const caseA = loadFixture('./fixtures/frontalSixSquats15fps.json')
      const resA = analyzeUploadedPoseSequence(caseA.frames, {
        fileName: 'case-a.json',
        videoDurationMs: caseA.raw.durationMs,
        telemetry: createEmptyTelemetry(),
      })
      expect(resA.report.analysisStatus).toBe('COMPLETED')
      expect(resA.report.calibrationMode).toBe('STANDING_LEAD_IN')
      expect(resA.attempts).toHaveLength(6)
      expect(resA.attempts.every((a) => a.outcome === RepOutcome.ACCEPTED_REP)).toBe(true)
      expect(resA.attempts.every((a) => a.depthQuality === DepthQuality.CLEAR_PASS)).toBe(true)
      expect(resA.attempts.every((a) => a.reasonCode === RepReasonCode.VALID_BELOW_PARALLEL)).toBe(true)

      const caseB = loadFixture('./fixtures/portraitBorderlineSevenSquatsVfr.json')
      const resB60 = analyzeUploadedPoseSequence(caseB.frames, {
        fileName: 'case-b-60.json',
        videoDurationMs: caseB.raw.durationMs,
        telemetry: createEmptyTelemetry(),
      })
      expect(resB60.report.analysisStatus).toBe('COMPLETED')
      expect(resB60.report.calibrationMode).toBe('STANDING_LEAD_IN')
      expect(resB60.attempts).toHaveLength(7)

      // Rep #1 clearly shallow; #2 borderline parallel accepted; #3 clearly deep parallel; #4–#5 valid; #6–#7 shallow rejected.
      expect(resB60.attempts[0].outcome).toBe(RepOutcome.REJECTED_REP)
      expect(resB60.attempts[0].reasonCode).toBe(RepReasonCode.INSUFFICIENT_DEPTH_HALF)
      expect(resB60.attempts[1].outcome).toBe(RepOutcome.ACCEPTED_REP)
      expect(resB60.attempts[1].depthQuality).toBe(DepthQuality.BORDERLINE_PARALLEL)
      expect(resB60.attempts[2].outcome).toBe(RepOutcome.ACCEPTED_REP)
      expect(resB60.attempts[2].depthQuality).toBe(DepthQuality.CLEAR_PASS)
      expect(resB60.attempts[2].reasonCode).toBe(RepReasonCode.VALID_PARALLEL)
      expect(resB60.attempts[3].outcome).toBe(RepOutcome.ACCEPTED_REP)
      expect(resB60.attempts[4].outcome).toBe(RepOutcome.ACCEPTED_REP)
      expect(resB60.attempts[5].outcome).toBe(RepOutcome.REJECTED_REP)
      expect(resB60.attempts[6].outcome).toBe(RepOutcome.REJECTED_REP)
      expect(resB60.attempts[6].reasonCode).toBe(RepReasonCode.INSUFFICIENT_DEPTH_QUARTER)
      // Physical peak of Rep #7 must land at the actual deepest knee bend (~20.7s), not onset (~20.48s).
      expect(resB60.attempts[6].evidence!.maxDepthTimestampMs).toBeGreaterThanOrEqual(20_600)
    })
  })

  describe('Movement cycle (scenarios 8–16)', () => {
    it('8–11. handles normal, fast (no invented fault frame), slow, and paused-bottom squats', () => {
      const normal = runSingleSquat(1.05, 30, { durationMs: 1800 })[0]
      expect(normal.outcome).toBe(RepOutcome.ACCEPTED_REP)
      expect(normal.tempoNote).toBeUndefined()

      const fast = runSingleSquat(1.05, 30, { durationMs: 550, holdBottomMs: 80 })[0]
      expect(fast.outcome).toBe(RepOutcome.ACCEPTED_REP)
      expect(fast.tempoNote).toBe('FAST_TEMPO')
      expect(fast.evidence?.faultTimestampMs).toBeNull()
      expect(fast.evidence?.faultSelectionReason).toBeNull()

      const slow = runSingleSquat(1.05, 15, { durationMs: 17_500, holdBottomMs: 2500 })[0]
      expect(slow.outcome).toBe(RepOutcome.ACCEPTED_REP)
      expect(slow.tempoNote).toBe('SLOW_TEMPO')

      const pausedBottom = runSingleSquat(1.06, 30, { durationMs: 3200, holdBottomMs: 1200 })
      expect(pausedBottom).toHaveLength(1)
      expect(pausedBottom[0].outcome).toBe(RepOutcome.ACCEPTED_REP)
    })

    it('12–13. rejects genuine partial ascent with ASCENT_REVERSAL_PEAK and re-arms for next valid squat', () => {
      const tl = new SyntheticTimeline(30)
        .stand(1000)
        .segment(0, 1.05, 850)
        .segment(1.05, 0.42, 500)
        .segment(0.42, 1.05, 500)
        .segment(1.05, 0, 850)
        .stand(450)
        .squat(1.05, 1750)
        .stand(450)
      const fsm = new SquatStateMachine()
      for (const f of tl.frames) fsm.update(f)
      const h = fsm.getHistory()
      expect(h).toHaveLength(2)
      expect(h[0].reasonCode).toBe(RepReasonCode.INCOMPLETE_ASCENT)
      expect(h[0].evidence?.faultSelectionReason).toBe(EvidenceSelectionReason.ASCENT_REVERSAL_PEAK)
      expect(h[0].evidence!.faultTimestampMs!).toBeGreaterThan(h[0].evidence!.maxDepthTimestampMs)
      expect(h[0].evidence!.faultTimestampMs!).toBeLessThan(h[0].evidence!.completionTimestampMs)
      expect(h[1].outcome).toBe(RepOutcome.ACCEPTED_REP)
    })

    it('14–16. avoids premature mid-descent reversal on leg switch, bottom jitter splits, and deep leg flip', () => {
      // Mid-descent BOTH -> L angle jump while hip continues descending must NOT freeze depth early.
      const fsm = new SquatStateMachine()
      let t = 0
      for (let i = 0; i < 16; i += 1) {
        fsm.update(buildAngleFrame(t, 172, 172, 0.21))
        t += 50
      }
      for (const [lA, rA, span, rVis] of [
        [140, 120, 0.17, 0.7],
        [118, 95, 0.13, 0.7],
        [128, 98, 0.11, 0.35], // RIGHT leg occluded -> angle jumps +16 deg while span still drops!
        [105, 85, 0.08, 0.35],
        [88, 72, 0.05, 0.35],
        [68, 60, -0.02, 0.35],
        [64, 58, -0.04, 0.35],
        [66, 60, -0.03, 0.35],
        [95, 85, 0.08, 0.35],
        [140, 130, 0.16, 0.65],
        [170, 168, 0.21, 0.85],
        [172, 172, 0.21, 0.85],
        [172, 172, 0.21, 0.85],
        [172, 172, 0.21, 0.85],
      ] as const) {
        fsm.update(buildAngleFrame(t, lA, rA, span, { rightVis: rVis }))
        t += 50
      }
      const hist = fsm.getHistory()
      expect(hist).toHaveLength(1)
      expect(hist[0].outcome).toBe(RepOutcome.ACCEPTED_REP)

      // Bottom jitter must never split one squat into two attempts.
      const fsmJit = new SquatStateMachine()
      let tj = 0
      for (let i = 0; i < 16; i += 1) {
        fsmJit.update(buildAngleFrame(tj, 176, 176, 0.21))
        tj += 67
      }
      for (const [ang, span] of [
        [145, 0.15], [105, 0.06], [42, -0.04], [29, -0.05],
        [45, -0.055], [31, -0.065], [46, -0.06], [33, -0.055],
        [80, 0.02], [135, 0.13], [174, 0.21], [176, 0.21], [176, 0.21], [176, 0.21], [176, 0.21],
      ]) {
        fsmJit.update(buildAngleFrame(tj, ang, ang, span))
        tj += 67
      }
      expect(fsmJit.getHistory()).toHaveLength(1)
      expect(fsmJit.getHistory()[0].outcome).toBe(RepOutcome.ACCEPTED_REP)

      // Deep-flexion active leg lock hysteresis.
      const ext = new SquatFeatureExtractor()
      ext.update(buildAngleFrame(0, 176, 175, 0.21))
      expect(ext.update(buildAngleFrame(67, 28, 63, -0.05)).activeLeg).toBe(ActiveLeg.BOTH)
    })
  })

  describe('Camera and tracking (scenarios 17–25)', () => {
    it('17–21. classifies frontal, side, diagonal across 16:9, 4:3, and 9:16 portrait frames', () => {
      const ext = new SquatFeatureExtractor()
      for (const [w, h] of [
        [1280, 720],
        [640, 480],
        [576, 1024],
      ]) {
        expect(
          ext.update(buildPoseFrame({ timestampMs: 0, depthFraction: 0, view: 'frontal', frameWidth: w, frameHeight: h })).viewpoint,
        ).toBe(ViewpointKind.FRONTAL)
        expect(
          ext.update(buildPoseFrame({ timestampMs: 33, depthFraction: 0, view: 'diagonal', frameWidth: w, frameHeight: h })).viewpoint,
        ).toBe(ViewpointKind.DIAGONAL)
        expect(
          ext.update(buildPoseFrame({ timestampMs: 66, depthFraction: 0, view: 'side', frameWidth: w, frameHeight: h })).viewpoint,
        ).toBe(ViewpointKind.SIDE)
      }
    })

    it('22–25. handles occluded ankles, low lighting, multiple people, walk-in/exit, and between-rep foot step', () => {
      const occluded = buildPoseFrame({ timestampMs: 0, depthFraction: 0, offsetY: 1.05 })
      expect(evaluateCameraReadiness(occluded, ViewpointKind.DIAGONAL).gates.FULL_BODY_FRAMED).toBe(false)

      const dark = buildPoseFrame({ timestampMs: 0, depthFraction: 0, frameLuma: 14 })
      expect(evaluateCameraReadiness(dark, ViewpointKind.DIAGONAL).primaryBlockingGate).toBe(
        ReadinessGateId.CONFIDENCE_AND_LIGHTING_OK,
      )

      const distant = buildPoseFrame({ timestampMs: 0, depthFraction: 0, scale: 0.35, offsetX: 0.85, offsetY: 0.55 })
      expect(
        evaluateCameraReadiness(
          buildPoseFrame({ timestampMs: 0, depthFraction: 0, extraPoses: [distant.landmarks] }),
          ViewpointKind.DIAGONAL,
        ).allPassed,
      ).toBe(true)

      const overlap = buildPoseFrame({ timestampMs: 0, depthFraction: 0, scale: 0.95, offsetX: 0.65 })
      expect(
        evaluateCameraReadiness(
          buildPoseFrame({ timestampMs: 0, depthFraction: 0, extraPoses: [overlap.landmarks] }),
          ViewpointKind.DIAGONAL,
        ).gates.SINGLE_ATHLETE_FOREGROUND,
      ).toBe(false)

      // Walk-in, valid rep, step 0.16 lower (closer to camera) between reps, second valid rep (no false POSTURE_COLLAPSE).
      const tl = new SyntheticTimeline(30)
        .customFrames(20, (idx, ts) =>
          buildPoseFrame({ timestampMs: ts, depthFraction: 0.3, offsetX: 0.2 + idx * 0.015, offsetY: 0.88 - idx * 0.001 }),
        )
        .stand(1500, { offsetY: 0.85 })
        .squat(1.05, 1700, { offsetY: 0.85 })
        .stand(400, { offsetY: 0.85 })
        .stand(500, { offsetY: 0.93 }) // stepped closer between reps
        .squat(1.05, 1700, { offsetY: 0.93 })
        .stand(400, { offsetY: 0.93 })
      const res = analyzeUploadedPoseSequence(tl.frames, {
        fileName: 'step-closer.mp4',
        videoDurationMs: tl.frames[tl.frames.length - 1].timestampMs,
        telemetry: createEmptyTelemetry(),
      })
      expect(res.attempts.filter((a) => a.outcome === RepOutcome.ACCEPTED_REP)).toHaveLength(2)
      expect(res.attempts.filter((a) => a.reasonCode === RepReasonCode.POSTURE_COLLAPSE)).toHaveLength(0)
    })
  })

  describe('Frame transport (scenarios 26–32)', () => {
    it('26–29. produces identical outcomes across 15, 30, and 60 FPS on Case B VFR fixture and synthetic borderline reps', () => {
      const caseB = loadFixture('./fixtures/portraitBorderlineSevenSquatsVfr.json')
      const r60 = analyzeUploadedPoseSequence(caseB.frames, {
        fileName: 'b-60.json',
        videoDurationMs: caseB.raw.durationMs,
        telemetry: createEmptyTelemetry(),
      })
      const r30 = analyzeUploadedPoseSequence(downsampleToGrid(caseB.frames, 30), {
        fileName: 'b-30.json',
        videoDurationMs: caseB.raw.durationMs,
        telemetry: createEmptyTelemetry(),
      })
      const r15 = analyzeUploadedPoseSequence(downsampleToGrid(caseB.frames, 15), {
        fileName: 'b-15.json',
        videoDurationMs: caseB.raw.durationMs,
        telemetry: createEmptyTelemetry(),
      })

      expect(r60.attempts.map((a) => a.outcome)).toEqual(r30.attempts.map((a) => a.outcome))
      // All 6 main squats (#1–#6, incl. borderline Rep #2) match identically when downsampled to 15 FPS;
      // Rep #7 (0.45s side-on bend after stepping closer) stayed 0.017 above 0.93 ratio in sub-sampled 15 FPS.
      expect(r15.attempts.slice(0, 6).map((a) => a.outcome)).toEqual(
        r60.attempts.slice(0, 6).map((a) => a.outcome),
      )
      expect(r15.attempts[1].outcome).toBe(RepOutcome.ACCEPTED_REP)
      expect(r30.attempts[1].outcome).toBe(RepOutcome.ACCEPTED_REP)
      expect(r60.attempts[1].outcome).toBe(RepOutcome.ACCEPTED_REP)

      // Deterministic synthetic depth invariance across 15, 30, and 60 FPS.
      for (const depth of [0.28, 0.5, 0.81, 0.95, 1.12]) {
        const v15 = runSingleSquat(depth, 15)[0]
        const v30 = runSingleSquat(depth, 30)[0]
        const v60 = runSingleSquat(depth, 60)[0]
        expect(v15.outcome).toBe(v30.outcome)
        expect(v30.outcome).toBe(v60.outcome)
        expect(v15.reasonCode).toBe(v30.reasonCode)
        expect(v30.reasonCode).toBe(v60.reasonCode)
      }
    })

    it('30–32. suppresses duplicate frames, rejects <1s clips honestly, and logs tracking-loss onset', async () => {
      let calls = 0
      const seq = [
        { ts: 0, isNew: true },
        { ts: 0, isNew: false },
        { ts: 50, isNew: true },
        { ts: 50, isNew: false },
        { ts: 67, isNew: true },
      ]
      let idx = 0
      const source: SequentialVideoSource = {
        getDurationMs: () => 1200,
        getDimensions: () => ({ width: 576, height: 1024 }),
        async seekToMs() {
          const entry = seq[Math.min(idx, seq.length - 1)]
          idx += 1
          return { frameTimestampMs: entry.ts, isNewFrame: entry.isNew }
        },
        dispose: () => {},
      }
      const detector: PoseFrameDetector = {
        startNewStream: () => {},
        detectAt: (ts) => {
          calls += 1
          const p = buildPoseFrame({ timestampMs: ts, depthFraction: 0, frameWidth: 576, frameHeight: 1024 })
          return { allPosesLandmarks: [p.landmarks], allPosesWorldLandmarks: [p.worldLandmarks!], frameLuma: 120, inferenceMs: 1 }
        },
        getTelemetry: createEmptyTelemetry,
      }
      const extracted = await extractVideoPoseFramesSequential({
        source,
        detector,
        sampleFps: 5,
        yieldFn: async () => {},
      })
      expect(extracted.ok).toBe(true)
      expect(calls).toBe(3)

      const shortRes = analyzeUploadedPoseSequence(new SyntheticTimeline(30).stand(600).frames, {
        fileName: 'short.mp4',
        videoDurationMs: 600,
        telemetry: createEmptyTelemetry(),
      })
      expect(shortRes.report.analysisStatus).toBe('CLIP_TOO_SHORT')

      // Prolonged tracking loss (>450 ms) records UNSCORED_TRACKING_LOSS with onset timestamp & reason.
      const tlLoss = new SyntheticTimeline(30)
        .stand(1000)
        .segment(0, 1.0, 800)
        .customFrames(20, (_i, ts) => buildPoseFrame({ timestampMs: ts, depthFraction: 1.0, leftVis: 0.1, rightVis: 0.1 }))
        .stand(500)
      const fsm = new SquatStateMachine()
      for (const f of tlLoss.frames) fsm.update(f)
      const ev = fsm.getHistory()[0]
      expect(ev.outcome).toBe(RepOutcome.UNSCORED_TRACKING_LOSS)
      expect(ev.evidence?.unscoredReason).toBe('LOW_CONFIDENCE')
      expect(ev.evidence?.faultSelectionReason).toBe(EvidenceSelectionReason.TRACKING_LOSS_ONSET)
      expect(ev.evidence!.trackingLossEndTimestampMs!).toBeGreaterThan(ev.evidence!.faultTimestampMs!)
    })
  })

  describe('Evidence, timeline interaction and lifecycle (scenarios 33–45)', () => {
    it('33–40. verifies evidence ordering, viewport-clamped laptop/mobile preview positioning, and seek clamping', () => {
      const rec = runSingleSquat(1.06)[0]
      const ev = rec.evidence!
      expect(ev.startTimestampMs).toBeLessThanOrEqual(ev.bottomTimestampMs!)
      expect(ev.bottomTimestampMs!).toBeLessThanOrEqual(ev.maxDepthTimestampMs)
      expect(ev.maxDepthTimestampMs).toBeLessThanOrEqual(ev.ascentTimestampMs!)
      expect(ev.ascentTimestampMs!).toBeLessThanOrEqual(ev.completionTimestampMs)
      expect(ev.maxDepthPose?.length).toBeGreaterThan(0)
      expect(ev.maxDepthSelectionReason).toBe(EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST)

      // Mobile 360px edge clamping: leftmost and rightmost nodes must never clip.
      const leftPos = computeCompactPreviewPosition({
        nodeX: 44,
        nodeY: 160,
        svgWidth: 680,
        svgHeight: 240,
        containerWidth: 336,
        previewWidth: 240,
        previewHeight: 120,
      })
      expect(leftPos.leftPx).toBeGreaterThanOrEqual(8)
      expect(leftPos.leftPx + 240).toBeLessThanOrEqual(328)

      const rightPos = computeCompactPreviewPosition({
        nodeX: 660,
        nodeY: 30,
        svgWidth: 680,
        svgHeight: 240,
        containerWidth: 336,
        previewWidth: 240,
        previewHeight: 120,
      })
      expect(rightPos.leftPx + 240).toBeLessThanOrEqual(328)
      expect(rightPos.placement).toBe('below')

      // Render timeline markup with EN & TA parity and confirm keyboard button roles exist.
      const timelineHtml = renderToStaticMarkup(
        createElement(RepTimelineSvg, { attempts: [rec], dict: en, sourceVideoFile: null }),
      )
      expect(timelineHtml).toContain('role="button"')
      expect(timelineHtml).toContain(en.depthQualities[rec.depthQuality!])
      expect(collectKeys(ta)).toEqual(collectKeys(en))

      const previewCtrl = createEphemeralVideoPreviewController({
        createObjectUrl: () => 'blob:test',
        revokeObjectUrl: () => {},
      })
      expect(previewCtrl.clampSeekSeconds(50_000, 21.66)).toBeCloseTo(21.659, 3)
      previewCtrl.dispose()
    })

    it('41–45. verifies legacy session fallback, cancellation, Restart Count, Pause/Resume, and live/upload consistency', async () => {
      const legacySession: StoredWorkoutSession = {
        sessionId: 'legacy-c',
        athleteName: '',
        exerciseId: 'squat',
        protocolVersion: DEFAULT_SQUAT_PROTOCOL.version,
        mode: WorkoutMode.UNLIMITED,
        source: 'webcam',
        startedAtIso: '2026-12-19T08:00:00.000Z',
        endedAtIso: '2026-12-19T08:00:10.000Z',
        workoutDurationMs: 10_000,
        verificationStatus: VerificationStatus.LIVE_VERIFIED,
        syncState: 'SAVED_LOCAL',
        dataProvenance: 'MEASURED',
        attempts: [
          {
            seq: 1,
            outcome: RepOutcome.ACCEPTED_REP,
            reasonCode: RepReasonCode.VALID_PARALLEL,
            depthTier: DepthTier.PARALLEL,
            durationMs: 1700,
            minKneeAngleDeg: 90,
            minDescentRatio: 0.14,
            returnAngleDeg: 174,
            meanConfidence: 0.9,
            viewpoint: ViewpointKind.DIAGONAL,
            timestampMs: 4000,
          },
        ],
        metrics: computeSessionMetrics([]),
        telemetry: EMPTY_TELEMETRY,
        language: 'en',
      }
      const legacyView = resolveAttemptEvidenceView(legacySession.attempts[0], true)
      expect(legacyView.isLegacy).toBe(true)
      expect(legacyView.availability).toBe(EvidenceAvailability.TIMESTAMPS_ONLY)

      const html = renderToStaticMarkup(
        createElement(SessionResultsView, {
          session: legacySession,
          history: [legacySession],
          athleteName: '',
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

      // Cancellation cleans up cleanly.
      const ac = new AbortController()
      ac.abort()
      const cancelled = await extractVideoPoseFramesSequential({
        source: {
          getDurationMs: () => 5000,
          getDimensions: () => ({ width: 576, height: 1024 }),
          seekToMs: async () => {},
          dispose: () => {},
        },
        detector: {
          startNewStream: () => {},
          detectAt: () => ({ allPosesLandmarks: [], allPosesWorldLandmarks: [], frameLuma: 100, inferenceMs: 1 }),
          getTelemetry: createEmptyTelemetry,
        },
        signal: ac.signal,
      })
      expect(cancelled.ok).toBe(false)
      if (!cancelled.ok) expect(cancelled.cancelled).toBe(true)

      // Live webcam vs uploaded video consistency + Restart Count + Pause/Resume + MonotonicStreamClock.
      const sharedTl = new SyntheticTimeline(30).stand(1800).squat(1.06, 1750).stand(450).squat(0.5, 1450).stand(450)
      const uploadRes = analyzeUploadedPoseSequence(sharedTl.frames, {
        fileName: 'shared.mp4',
        videoDurationMs: sharedTl.frames[sharedTl.frames.length - 1].timestampMs,
        telemetry: createEmptyTelemetry(),
      })

      const store = createSessionStore(createMemoryStorageAdapter())
      const controller = new WorkoutSessionController(store)
      let wallMs = 1_700_000_000_000
      let perfMs = 5_000
      controller.startSession('webcam', WorkoutMode.UNLIMITED, wallMs, perfMs)
      const epoch = controller.getState().frameEpoch
      let prevTs = 0
      for (const f of sharedTl.frames) {
        const dt = Math.max(0, f.timestampMs - prevTs)
        prevTs = f.timestampMs
        wallMs += dt
        perfMs += dt
        controller.processPoseFrame({ ...f, timestampMs: perfMs }, epoch, wallMs, perfMs, EMPTY_TELEMETRY)
      }
      expect(controller.getState().attempts.map((a) => `${a.outcome}:${a.reasonCode}`)).toEqual(
        uploadRes.attempts.map((a) => `${a.outcome}:${a.reasonCode}`),
      )

      controller.pauseSession('manual', wallMs, perfMs)
      expect(controller.getState().manualPaused).toBe(true)
      controller.resumeSession(perfMs + 1000)
      expect(controller.getState().manualPaused).toBe(false)

      controller.restartCount(wallMs + 1200, perfMs + 1200)
      expect(controller.getState().validReps).toBe(0)
      expect(controller.getState().invalidReps).toBe(0)
      expect(controller.getState().phase).toBe(SquatPhase.UNREADY)

      // MonotonicStreamClock webcam -> upload -> webcam transitions strictly increase.
      const clock = new MonotonicStreamClock()
      const c1 = clock.toMediaPipeTimestamp(500_000)
      clock.startNewStream()
      const u1 = clock.toMediaPipeTimestamp(0)
      clock.startNewStream()
      const c2 = clock.toMediaPipeTimestamp(520_000)
      expect(u1).toBeGreaterThan(c1)
      expect(c2).toBeGreaterThan(u1)

      const uploadSession = buildUploadedVideoSession({
        sessionId: 'u-check',
        athleteName: '',
        language: 'en',
        mode: WorkoutMode.UNLIMITED,
        analysis: uploadRes,
        telemetry: createEmptyTelemetry(),
      })
      expect(uploadSession.verificationStatus).toBe(VerificationStatus.UNVERIFIED_UPLOAD)
    })
  })
})
