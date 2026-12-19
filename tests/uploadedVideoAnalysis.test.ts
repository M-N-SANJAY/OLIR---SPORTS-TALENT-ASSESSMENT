import { describe, expect, it } from 'vitest'
import { MonotonicStreamClock } from '../src/cv/poseProvider'
import { DEFAULT_SQUAT_PROTOCOL } from '../src/exercises/squat/squatProtocol'
import {
  RepOutcome,
  RepReasonCode,
  VerificationStatus,
  WorkoutMode,
  type PoseFrameInput,
} from '../src/exercises/types'
import { en } from '../src/i18n/en'
import { ta } from '../src/i18n/ta'
import { createMemoryStorageAdapter, createSessionStore } from '../src/storage/sessionStore'
import {
  UPLOAD_LIMITS,
  analyzeUploadedPoseSequence,
  buildUploadedVideoSession,
  createEmptyTelemetry,
  extractVideoPoseFramesSequential,
  validateUploadedVideoFile,
  type PoseFrameDetector,
  type SequentialVideoSource,
} from '../src/workout/uploadedVideoAnalyzer'
import { SyntheticTimeline, buildPoseFrame } from './synthetic/squatGenerator'

function emptyPoseFrame(timestampMs: number): PoseFrameInput {
  return {
    timestampMs,
    landmarks: [],
    allPosesLandmarks: [],
    frameLuma: 120,
  }
}

describe('Uploaded-video two-path calibration and sequential analysis', () => {
  it('1. scores standing lead-in (2.5s) followed by 3 valid squats as COMPLETED + UNVERIFIED_UPLOAD', () => {
    const tl = new SyntheticTimeline(30)
      .stand(2500)
      .squat(1.05, 1800)
      .stand(400)
      .squat(1.08, 1750)
      .stand(400)
      .squat(1.04, 1850)
      .stand(500)

    const analysis = analyzeUploadedPoseSequence(
      tl.frames,
      {
        fileName: 'lead-in-valid.mp4',
        videoDurationMs: tl.frames[tl.frames.length - 1].timestampMs,
        telemetry: createEmptyTelemetry(),
      },
      DEFAULT_SQUAT_PROTOCOL,
    )

    expect(analysis.report.analysisStatus).toBe('COMPLETED')
    expect(analysis.report.calibrationMode).toBe('STANDING_LEAD_IN')
    expect(analysis.report.openingPartialSkipped).toBe(false)
    expect(analysis.report.processedFrames).toBe(tl.frames.length)
    expect(analysis.report.poseDetectedFrames).toBe(tl.frames.length)
    expect(analysis.report.trackingAvailabilityPct).toBe(100)

    const accepted = analysis.attempts.filter((a) => a.outcome === RepOutcome.ACCEPTED_REP)
    const rejected = analysis.attempts.filter((a) => a.outcome === RepOutcome.REJECTED_REP)
    expect(accepted).toHaveLength(3)
    expect(rejected).toHaveLength(0)

    const session = buildUploadedVideoSession({
      sessionId: 'upload-test-1',
      athleteName: 'Arjun',
      language: 'en',
      mode: WorkoutMode.UNLIMITED,
      analysis,
      telemetry: createEmptyTelemetry(),
    })
    expect(session.source).toBe('local_video')
    expect(session.verificationStatus).toBe(VerificationStatus.UNVERIFIED_UPLOAD)
    expect(session.metrics.validReps).toBe(3)
  })

  it('2. rejects half and quarter squats after a standing lead-in without weakening thresholds', () => {
    const tl = new SyntheticTimeline(30)
      .stand(2200)
      .squat(0.55, 1500)
      .stand(500)
      .squat(0.32, 1300)
      .stand(500)

    const analysis = analyzeUploadedPoseSequence(tl.frames, {
      fileName: 'lead-in-shallow.mp4',
      videoDurationMs: tl.frames[tl.frames.length - 1].timestampMs,
      telemetry: createEmptyTelemetry(),
    })

    expect(analysis.report.analysisStatus).toBe('COMPLETED')
    expect(analysis.report.calibrationMode).toBe('STANDING_LEAD_IN')
    expect(analysis.attempts.filter((a) => a.outcome === RepOutcome.ACCEPTED_REP)).toHaveLength(0)
    const rejected = analysis.attempts.filter((a) => a.outcome === RepOutcome.REJECTED_REP)
    expect(rejected).toHaveLength(2)
    expect(rejected[0].reasonCode).toBe(RepReasonCode.INSUFFICIENT_DEPTH_HALF)
    expect(rejected[1].reasonCode).toBe(RepReasonCode.INSUFFICIENT_DEPTH_QUARTER)
  })

  it('3a. recovers baseline from upright hold (Tier 2A) when video starts directly with squats', () => {
    // Immediate squat (zero 24-frame lead-in), then a 650 ms standing hold between reps.
    const tl = new SyntheticTimeline(30)
      .squat(1.05, 1800)
      .stand(650)
      .squat(1.06, 1800)
      .stand(400)

    const analysis = analyzeUploadedPoseSequence(tl.frames, {
      fileName: 'direct-hold.mp4',
      videoDurationMs: tl.frames[tl.frames.length - 1].timestampMs,
      telemetry: createEmptyTelemetry(),
    })

    expect(analysis.report.analysisStatus).toBe('COMPLETED')
    expect(analysis.report.calibrationMode).toBe('RECOVERED_UPRIGHT_HOLD')
    expect(analysis.report.openingPartialSkipped).toBe(false)
    expect(analysis.attempts.filter((a) => a.outcome === RepOutcome.ACCEPTED_REP)).toHaveLength(2)
  })

  it('3b. recovers baseline from agreeing inter-rep upright plateaus (Tier 2B) without 500 ms hold', () => {
    // Linear transitions with short 240 ms upright pauses between reps:
    // never holds >= 158 deg for 15 frames / 500 ms (Tier 2A), so Tier 2B must recover it.
    const tl = new SyntheticTimeline(30)
      .segment(0, 1.06, 750)
      .segment(1.06, 1.06, 120)
      .segment(1.06, 0, 750)
      .stand(240)
      .segment(0, 1.05, 750)
      .segment(1.05, 1.05, 120)
      .segment(1.05, 0, 750)
      .stand(240)
      .segment(0, 1.05, 750)
      .segment(1.05, 1.05, 120)
      .segment(1.05, 0, 750)
      .stand(240)

    const analysis = analyzeUploadedPoseSequence(tl.frames, {
      fileName: 'direct-plateaus.mp4',
      videoDurationMs: tl.frames[tl.frames.length - 1].timestampMs,
      telemetry: createEmptyTelemetry(),
    })

    expect(analysis.report.analysisStatus).toBe('COMPLETED')
    expect(analysis.report.calibrationMode).toBe('INTER_REP_UPRIGHT_PLATEAUS')
    expect(analysis.report.openingPartialSkipped).toBe(false)
    expect(analysis.attempts.filter((a) => a.outcome === RepOutcome.ACCEPTED_REP)).toHaveLength(3)
  })

  it('4. skips truncated mid-squat opening fragment unscored until full standing return', () => {
    // Starts at bottom depth 1.0 (mid-squat), rises to stand, then performs 2 complete squats.
    const tl = new SyntheticTimeline(30)
      .segment(1.0, 0.0, 900)
      .stand(650)
      .squat(1.06, 1800)
      .stand(400)
      .squat(1.05, 1800)
      .stand(400)

    const analysis = analyzeUploadedPoseSequence(tl.frames, {
      fileName: 'mid-squat-start.mp4',
      videoDurationMs: tl.frames[tl.frames.length - 1].timestampMs,
      telemetry: createEmptyTelemetry(),
    })

    expect(analysis.report.analysisStatus).toBe('COMPLETED')
    expect(analysis.report.calibrationMode).toBe('RECOVERED_UPRIGHT_HOLD')
    expect(analysis.report.openingPartialSkipped).toBe(true)
    expect(analysis.attempts.filter((a) => a.outcome === RepOutcome.ACCEPTED_REP)).toHaveLength(2)
    expect(analysis.attempts.filter((a) => a.outcome === RepOutcome.REJECTED_REP)).toHaveLength(0)
  })

  it('5. returns explicit CALIBRATION_FAILED for continuous crouched bounces with no standing stance', () => {
    const tl = new SyntheticTimeline(30)
    for (let r = 0; r < 4; r += 1) {
      tl.segment(0.5, 0.95, 700).segment(0.95, 0.5, 700)
    }

    const analysis = analyzeUploadedPoseSequence(tl.frames, {
      fileName: 'no-standing.mp4',
      videoDurationMs: tl.frames[tl.frames.length - 1].timestampMs,
      telemetry: createEmptyTelemetry(),
    })

    expect(analysis.report.analysisStatus).toBe('CALIBRATION_FAILED')
    expect(analysis.report.failureReason).toBe('NO_STABLE_STANDING_POSE')
    expect(analysis.report.calibrationMode).toBe('NONE')
    expect(analysis.attempts).toHaveLength(0)
    expect(analysis.baseline).toBeNull()
  })

  it('6. reports FULL_BODY_NOT_VISIBLE or LOW_LIGHT_OR_CONFIDENCE for clipped/low-visibility videos', () => {
    // Clipped ankles pushed past bottom edge (y = 1.05).
    const clipped = new SyntheticTimeline(30).stand(3000, { offsetY: 1.08 })
    const clippedAnalysis = analyzeUploadedPoseSequence(clipped.frames, {
      fileName: 'clipped-ankles.mp4',
      videoDurationMs: clipped.frames[clipped.frames.length - 1].timestampMs,
      telemetry: createEmptyTelemetry(),
    })
    expect(clippedAnalysis.report.analysisStatus).toBe('CALIBRATION_FAILED')
    expect(clippedAnalysis.report.failureReason).toBe('FULL_BODY_NOT_VISIBLE')

    // Poor confidence / visibility below threshold across whole clip.
    const blurry = new SyntheticTimeline(30).stand(3000, { leftVis: 0.2, rightVis: 0.2 })
    const blurryAnalysis = analyzeUploadedPoseSequence(blurry.frames, {
      fileName: 'low-vis.mp4',
      videoDurationMs: blurry.frames[blurry.frames.length - 1].timestampMs,
      telemetry: createEmptyTelemetry(),
    })
    expect(blurryAnalysis.report.analysisStatus).toBe('INSUFFICIENT_POSE_TRACKING')
    expect(blurryAnalysis.report.failureReason).toBe('LOW_LIGHT_OR_CONFIDENCE')
  })

  it('7. records UNSCORED_TRACKING_LOSS (not rejected) when pose drops > 450 ms mid-rep', () => {
    const tl = new SyntheticTimeline(30)
      .stand(1500)
      .segment(0, 0.85, 700)
      .customFrames(18, (_idx, ts) => emptyPoseFrame(ts)) // ~600 ms tracking dropout
      .stand(900)
      .squat(1.06, 1800)
      .stand(400)

    const analysis = analyzeUploadedPoseSequence(tl.frames, {
      fileName: 'tracking-loss.mp4',
      videoDurationMs: tl.frames[tl.frames.length - 1].timestampMs,
      telemetry: createEmptyTelemetry(),
    })

    expect(analysis.report.analysisStatus).toBe('COMPLETED')
    expect(analysis.report.trackingAvailabilityPct).toBeLessThan(100)
    expect(
      analysis.attempts.some(
        (a) =>
          a.outcome === RepOutcome.UNSCORED_TRACKING_LOSS &&
          a.reasonCode === RepReasonCode.TRACKING_LOSS_ABORT,
      ),
    ).toBe(true)
    expect(analysis.attempts.filter((a) => a.outcome === RepOutcome.ACCEPTED_REP)).toHaveLength(1)
    expect(analysis.attempts.filter((a) => a.outcome === RepOutcome.REJECTED_REP)).toHaveLength(0)
  })

  it('8. enforces duration, file-size, and invalid-dimension limits honestly', async () => {
    expect(
      validateUploadedVideoFile({
        name: 'huge.mp4',
        size: UPLOAD_LIMITS.MAX_FILE_SIZE_BYTES + 1,
        type: 'video/mp4',
      }),
    ).toEqual({
      ok: false,
      status: 'FILE_TOO_LARGE',
      reason: 'FILE_OVER_MAX_SIZE',
    })

    expect(
      validateUploadedVideoFile({ name: 'empty.mp4', size: 0, type: 'video/mp4' }),
    ).toEqual({
      ok: false,
      status: 'VIDEO_DECODE_FAILED',
      reason: 'DECODE_ERROR',
    })

    const shortClip = new SyntheticTimeline(30).stand(700)
    const shortAnalysis = analyzeUploadedPoseSequence(shortClip.frames, {
      fileName: 'short.mp4',
      videoDurationMs: 700,
      telemetry: createEmptyTelemetry(),
    })
    expect(shortAnalysis.report.analysisStatus).toBe('CLIP_TOO_SHORT')
    expect(shortAnalysis.report.failureReason).toBe('CLIP_UNDER_MIN_DURATION')

    const tooLongAnalysis = analyzeUploadedPoseSequence(shortClip.frames, {
      fileName: 'too-long.mp4',
      videoDurationMs: UPLOAD_LIMITS.MAX_CLIP_DURATION_MS + 5000,
      telemetry: createEmptyTelemetry(),
    })
    expect(tooLongAnalysis.report.analysisStatus).toBe('CLIP_TOO_SHORT')
    expect(tooLongAnalysis.report.failureReason).toBe('CLIP_OVER_MAX_DURATION')

    const badSource: SequentialVideoSource = {
      getDurationMs: () => 5000,
      getDimensions: () => ({ width: 0, height: 0 }),
      seekToMs: async () => {},
      dispose: () => {},
    }
    const stubDetector: PoseFrameDetector = {
      startNewStream: () => {},
      detectAt: () => ({
        allPosesLandmarks: [],
        allPosesWorldLandmarks: [],
        frameLuma: 120,
        inferenceMs: 1,
      }),
      getTelemetry: createEmptyTelemetry,
    }
    const decodeRes = await extractVideoPoseFramesSequential({
      source: badSource,
      detector: stubDetector,
    })
    expect(decodeRes.ok).toBe(false)
    if (!decodeRes.ok) {
      expect(decodeRes.status).toBe('VIDEO_DECODE_FAILED')
      expect(decodeRes.reason).toBe('DECODE_ERROR')
    }
  })

  it('9. processes every frame sequentially under slow async inference and supports AbortController cancellation', async () => {
    const seekedTimes: number[] = []
    const progressEvents: number[] = []
    let inFlight = 0
    let maxConcurrent = 0

    const slowSource: SequentialVideoSource = {
      getDurationMs: () => 1200, // 36 frames @ 30 fps
      getDimensions: () => ({ width: 640, height: 480 }),
      async seekToMs(targetMs) {
        inFlight += 1
        maxConcurrent = Math.max(maxConcurrent, inFlight)
        await new Promise((r) => setTimeout(r, 2))
        seekedTimes.push(targetMs)
        inFlight -= 1
      },
      dispose: () => {},
    }

    let streamResets = 0
    const detector: PoseFrameDetector = {
      startNewStream: () => {
        streamResets += 1
      },
      detectAt: (ts) => {
        const pose = buildPoseFrame({ timestampMs: ts, depthFraction: 0 })
        return {
          allPosesLandmarks: [pose.landmarks],
          allPosesWorldLandmarks: pose.worldLandmarks ? [pose.worldLandmarks] : [],
          frameLuma: 120,
          inferenceMs: 2,
        }
      },
      getTelemetry: createEmptyTelemetry,
    }

    const res = await extractVideoPoseFramesSequential({
      source: slowSource,
      detector,
      yieldFn: async () => {},
      onProgress: (p) => progressEvents.push(p.frameIndex),
    })

    expect(streamResets).toBe(1)
    expect(maxConcurrent).toBe(1)
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.frames).toHaveLength(36)
      expect(seekedTimes).toHaveLength(36)
      expect(progressEvents[0]).toBe(1)
      expect(progressEvents[progressEvents.length - 1]).toBe(36)
      expect(res.frames[1].timestampMs - res.frames[0].timestampMs).toBeGreaterThanOrEqual(33)
    }

    // Cancellation stops promptly mid-stream.
    const abort = new AbortController()
    const cancelledRes = await extractVideoPoseFramesSequential({
      source: slowSource,
      detector,
      signal: abort.signal,
      yieldFn: async () => {},
      onProgress: (p) => {
        if (p.frameIndex === 5) abort.abort()
      },
    })
    expect(cancelledRes.ok).toBe(false)
    if (!cancelledRes.ok) {
      expect(cancelledRes.cancelled).toBe(true)
      expect(cancelledRes.processedFrames).toBe(5)
    }
  })

  it('10. MonotonicStreamClock keeps fresh origins and preserves media-time deltas across webcam and multiple uploads', () => {
    const clock = new MonotonicStreamClock()

    // Webcam run: performance.now() around 300k..600k.
    const w0 = clock.toMediaPipeTimestamp(300_000)
    const w1 = clock.toMediaPipeTimestamp(300_033)
    const w2 = clock.toMediaPipeTimestamp(600_000)
    expect(w1 - w0).toBe(33)
    expect(w2).toBeGreaterThan(w1)

    // Upload #1: mediaTime 0..15_000 ms.
    clock.startNewStream()
    const u1a = clock.toMediaPipeTimestamp(0)
    const u1b = clock.toMediaPipeTimestamp(33.33)
    const u1c = clock.toMediaPipeTimestamp(66.67)
    const u1d = clock.toMediaPipeTimestamp(15_000)
    expect(u1a).toBeGreaterThan(w2)
    expect(u1b - u1a).toBe(33)
    expect(u1c - u1b).toBe(34)
    expect(u1d - u1a).toBe(15_000)

    // Upload #2: mediaTime 0..10_000 ms.
    clock.startNewStream()
    const u2a = clock.toMediaPipeTimestamp(0)
    const u2b = clock.toMediaPipeTimestamp(33.33)
    const u2c = clock.toMediaPipeTimestamp(10_000)
    expect(u2a).toBeGreaterThan(u1d)
    expect(u2b - u2a).toBe(33)
    expect(u2c - u2a).toBe(10_000)

    // Return to webcam: performance.now() around 750k..760k.
    clock.startNewStream()
    const w3 = clock.toMediaPipeTimestamp(750_000)
    const w4 = clock.toMediaPipeTimestamp(750_033)
    const w5 = clock.toMediaPipeTimestamp(760_000)
    expect(w3).toBeGreaterThan(u2c)
    expect(w4 - w3).toBe(33)
    expect(w5 - w3).toBe(10_000)
  })

  it('11. always keeps UNVERIFIED_UPLOAD and preserves bilingual checklist and cloned videoAnalysis', async () => {
    expect(en.uploadGuideTitle).toBe('Before recording')
    expect(en.uploadGuideSteps).toHaveLength(4)
    expect(ta.uploadGuideTitle).toBe('பதிவு செய்வதற்கு முன்')
    expect(ta.uploadGuideSteps).toHaveLength(4)

    const failedAnalysis = analyzeUploadedPoseSequence([], {
      fileName: 'empty.mp4',
      videoDurationMs: 3000,
      telemetry: createEmptyTelemetry(),
    })
    expect(failedAnalysis.report.analysisStatus).toBe('INSUFFICIENT_POSE_TRACKING')
    expect(failedAnalysis.report.failureReason).toBe('NO_POSE_DETECTED')

    const failedSession = buildUploadedVideoSession({
      sessionId: 'upload-failed-1',
      athleteName: '',
      language: 'ta',
      mode: WorkoutMode.UNLIMITED,
      analysis: failedAnalysis,
      telemetry: createEmptyTelemetry(),
    })
    expect(failedSession.verificationStatus).toBe(VerificationStatus.UNVERIFIED_UPLOAD)

    const store = createSessionStore(createMemoryStorageAdapter())
    await store.saveSession(failedSession)
    failedSession.videoAnalysis!.fileName = 'mutated.mp4'
    const listed = await store.listSessions()
    expect(listed).toHaveLength(1)
    expect(listed[0].videoAnalysis?.fileName).toBe('empty.mp4')
  })
})
