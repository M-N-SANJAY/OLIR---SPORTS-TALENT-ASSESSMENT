import type {
  UploadedVideoAnalysisReport,
  VideoCalibrationMode,
  VideoFailureReason,
} from '../../analytics/sessionMetrics'
import type { ExerciseSequenceMeta } from '../contract'
import {
  BLAZEPOSE,
  EvidenceAvailability,
  ReadinessGateId,
  ViewpointKind,
  type PoseFrameInput,
} from '../types'
import { VerticalJumpFeatureExtractor } from './verticalJumpFeatureExtractor'
import { DEFAULT_VERTICAL_JUMP_PROTOCOL } from './verticalJumpProtocol'
import { evaluateVerticalJumpReadinessDetailed } from './verticalJumpReadiness'
import {
  VerticalJumpStateMachine,
  buildVerticalJumpBaselineFromSamples,
  type VerticalJumpCalibrationSample,
} from './verticalJumpStateMachine'
import type {
  VerticalJumpAttemptRecord,
  VerticalJumpBaseline,
  VerticalJumpCalibrationBlockReason,
  VerticalJumpProtocolConfig,
} from './verticalJumpTypes'

export interface VerticalJumpUploadedSequenceAnalysis {
  readonly report: UploadedVideoAnalysisReport
  readonly attempts: VerticalJumpAttemptRecord[]
  readonly baseline: VerticalJumpBaseline | null
}

interface ScannedJumpSample {
  readonly index: number
  readonly timestampMs: number
  readonly aspectRatio: number
  readonly allPassed: boolean
  readonly usable: boolean
  readonly bothFeetConfident: boolean
  readonly hasPose: boolean
  readonly viewpoint: ViewpointKind
  readonly primaryBlockingGate: ReadinessGateId | null
  readonly calibrationBlockReason: VerticalJumpCalibrationBlockReason
  readonly lightingLow: boolean
  readonly noseY: number | null
  readonly hipMidX: number | null
  readonly hipMidY: number | null
  readonly shoulderMidX: number | null
  readonly shoulderMidY: number | null
  readonly kneeMidX: number | null
  readonly kneeMidY: number | null
  readonly leftFootX: number | null
  readonly leftFootY: number | null
  readonly rightFootX: number | null
  readonly rightFootY: number | null
  readonly leftAnkleX: number | null
  readonly leftAnkleY: number | null
  readonly rightAnkleX: number | null
  readonly rightAnkleY: number | null
  readonly bodyHeightRatio: number | null
  readonly torsoLength: number | null
  readonly legLength: number | null
  readonly rawKneeAngleDeg: number | null
  readonly rawHipAngleDeg: number | null
  readonly cameraTiltDeg: number | null
  readonly facingDir: 1 | -1
}

function frameAspectRatio(frame: PoseFrameInput): number {
  if (
    typeof frame.frameWidth === 'number' &&
    typeof frame.frameHeight === 'number' &&
    frame.frameWidth > 0 &&
    frame.frameHeight > 0
  ) {
    return frame.frameWidth / frame.frameHeight
  }
  return 1
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function isStandingCandidate(
  s: ScannedJumpSample,
  protocol: VerticalJumpProtocolConfig,
): boolean {
  return (
    s.allPassed &&
    s.usable &&
    s.bothFeetConfident &&
    s.noseY !== null &&
    s.hipMidX !== null &&
    s.hipMidY !== null &&
    s.shoulderMidX !== null &&
    s.shoulderMidY !== null &&
    s.kneeMidX !== null &&
    s.kneeMidY !== null &&
    s.leftFootX !== null &&
    s.leftFootY !== null &&
    s.rightFootX !== null &&
    s.rightFootY !== null &&
    s.leftAnkleX !== null &&
    s.leftAnkleY !== null &&
    s.rightAnkleX !== null &&
    s.rightAnkleY !== null &&
    s.bodyHeightRatio !== null &&
    s.torsoLength !== null &&
    s.legLength !== null &&
    s.rawKneeAngleDeg !== null &&
    s.rawHipAngleDeg !== null &&
    s.cameraTiltDeg !== null &&
    s.rawKneeAngleDeg >= protocol.calibrationMinKneeAngleDeg &&
    s.rawHipAngleDeg >= protocol.calibrationMinHipAngleDeg &&
    Math.abs(s.cameraTiltDeg) <= protocol.calibrationMaxTiltDeg
  )
}

function toCalibSample(s: ScannedJumpSample): VerticalJumpCalibrationSample {
  return {
    timestampMs: s.timestampMs,
    aspectRatio: s.aspectRatio,
    noseY: s.noseY!,
    hipMidX: s.hipMidX!,
    hipMidY: s.hipMidY!,
    shoulderMidX: s.shoulderMidX!,
    shoulderMidY: s.shoulderMidY!,
    kneeMidX: s.kneeMidX!,
    kneeMidY: s.kneeMidY!,
    leftFootX: s.leftFootX!,
    leftFootY: s.leftFootY!,
    rightFootX: s.rightFootX!,
    rightFootY: s.rightFootY!,
    leftAnkleX: s.leftAnkleX!,
    leftAnkleY: s.leftAnkleY!,
    rightAnkleX: s.rightAnkleX!,
    rightAnkleY: s.rightAnkleY!,
    bodyHeightRatio: s.bodyHeightRatio!,
    torsoLength: s.torsoLength!,
    legLength: s.legLength!,
    kneeAngleDeg: s.rawKneeAngleDeg!,
    hipAngleDeg: s.rawHipAngleDeg!,
    cameraTiltDeg: s.cameraTiltDeg!,
    facingDir: s.facingDir,
    viewpoint: s.viewpoint,
  }
}

function evaluateWindowStability(
  samples: readonly ScannedJumpSample[],
  start: number,
  end: number,
  protocol: VerticalJumpProtocolConfig,
): { baseline: VerticalJumpBaseline; instability: number } | null {
  if (start < 0 || end >= samples.length || end < start) return null
  const slice = samples.slice(start, end + 1)
  if (!slice.every((s) => isStandingCandidate(s, protocol))) return null

  const meanH = Math.max(0.15, median(slice.map((s) => s.bodyHeightRatio!)))
  const comYs = slice.map(
    (s) => 0.55 * s.hipMidY! + 0.3 * s.shoulderMidY! + 0.15 * s.kneeMidY!,
  )
  const knees = slice.map((s) => s.rawKneeAngleDeg!)
  const lAnkleXs = slice.map((s) => s.leftAnkleX! * s.aspectRatio)
  const lAnkleYs = slice.map((s) => s.leftAnkleY!)
  const rAnkleXs = slice.map((s) => s.rightAnkleX! * s.aspectRatio)
  const rAnkleYs = slice.map((s) => s.rightAnkleY!)

  const comSpread = (Math.max(...comYs) - Math.min(...comYs)) / meanH
  const kneeSpread = Math.max(...knees) - Math.min(...knees)
  const footDrift =
    Math.max(
      Math.hypot(
        Math.max(...lAnkleXs) - Math.min(...lAnkleXs),
        Math.max(...lAnkleYs) - Math.min(...lAnkleYs),
      ),
      Math.hypot(
        Math.max(...rAnkleXs) - Math.min(...rAnkleXs),
        Math.max(...rAnkleYs) - Math.min(...rAnkleYs),
      ),
    ) / meanH

  if (
    comSpread > protocol.calibrationMaxComSpreadRatio ||
    kneeSpread > protocol.calibrationMaxKneeSpreadDeg ||
    footDrift > protocol.calibrationMaxFootDriftRatio
  ) {
    return null
  }

  return {
    baseline: buildVerticalJumpBaselineFromSamples(
      slice.map(toCalibSample),
      samples[end].timestampMs,
      protocol.calibrationMaxTiltDeg,
    ),
    instability:
      comSpread / Math.max(0.01, protocol.calibrationMaxComSpreadRatio) +
      kneeSpread / Math.max(1, protocol.calibrationMaxKneeSpreadDeg) +
      footDrift / Math.max(0.01, protocol.calibrationMaxFootDriftRatio),
  }
}

function findLeadInBaseline(
  samples: readonly ScannedJumpSample[],
  protocol: VerticalJumpProtocolConfig,
): { baseline: VerticalJumpBaseline; startIndex: number } | null {
  const minFrames = Math.min(protocol.calibrationFrames, 10)
  for (let start = 0; start <= samples.length - protocol.calibrationMinFramesLowFps; start += 1) {
    if (!isStandingCandidate(samples[start], protocol)) continue
    let best: { baseline: VerticalJumpBaseline; instability: number } | null = null
    for (let end = start; end < samples.length; end += 1) {
      if (!isStandingCandidate(samples[end], protocol)) break
      const evaluated = evaluateWindowStability(samples, start, end, protocol)
      if (!evaluated) break
      const count = end - start + 1
      const elapsed = samples[end].timestampMs - samples[start].timestampMs
      const avgStep = count > 1 ? elapsed / (count - 1) : 33.3
      const needed = avgStep > 45 ? protocol.calibrationMinFramesLowFps : minFrames
      if (count >= needed && elapsed >= protocol.calibrationMinDurationMs) {
        best = evaluated
        break
      }
    }
    if (best) {
      return { baseline: best.baseline, startIndex: start }
    }
  }
  return null
}

function findRecoveredUprightHold(
  samples: readonly ScannedJumpSample[],
  protocol: VerticalJumpProtocolConfig,
): VerticalJumpBaseline | null {
  const minFrames = 6
  const minMs = 380
  let best: { baseline: VerticalJumpBaseline; instability: number } | null = null

  for (let start = 0; start <= samples.length - minFrames; start += 1) {
    if (!isStandingCandidate(samples[start], protocol)) continue
    for (let end = start + minFrames - 1; end < samples.length; end += 1) {
      if (!isStandingCandidate(samples[end], protocol)) break
      const elapsed = samples[end].timestampMs - samples[start].timestampMs
      if (elapsed < minMs) continue
      const evaluated = evaluateWindowStability(samples, start, end, protocol)
      if (!evaluated) break
      if (!best || evaluated.instability < best.instability) {
        best = evaluated
      }
      break
    }
  }
  return best?.baseline ?? null
}

function findInterRepUprightPlateaus(
  samples: readonly ScannedJumpSample[],
  protocol: VerticalJumpProtocolConfig,
): VerticalJumpBaseline | null {
  const plateaus: ScannedJumpSample[][] = []
  let i = 0
  while (i < samples.length) {
    if (!isStandingCandidate(samples[i], protocol)) {
      i += 1
      continue
    }
    const run: ScannedJumpSample[] = []
    while (i < samples.length && isStandingCandidate(samples[i], protocol)) {
      run.push(samples[i])
      i += 1
    }
    if (run.length >= 3) plateaus.push(run)
  }

  if (plateaus.length < 2) return null
  const combined = plateaus.flat()
  const knees = combined.map((s) => s.rawKneeAngleDeg!)
  if (Math.max(...knees) - Math.min(...knees) > 16) return null

  return buildVerticalJumpBaselineFromSamples(
    combined.map(toCalibSample),
    combined[combined.length - 1].timestampMs,
    protocol.calibrationMaxTiltDeg,
  )
}

function diagnoseCalibrationFailure(
  samples: readonly ScannedJumpSample[],
): VideoFailureReason {
  const withPose = samples.filter((s) => s.hasPose)
  if (withPose.length === 0) return 'NO_POSE_DETECTED'

  const ratio = (pred: (s: ScannedJumpSample) => boolean) =>
    withPose.filter(pred).length / withPose.length

  if (ratio((s) => s.viewpoint === ViewpointKind.FRONTAL) >= 0.45) {
    return 'FRONTAL_VIEW_UNSUITABLE'
  }
  if (ratio((s) => s.primaryBlockingGate === ReadinessGateId.SINGLE_ATHLETE_FOREGROUND) >= 0.35) {
    return 'MULTIPLE_ATHLETES'
  }
  if (ratio((s) => s.calibrationBlockReason === 'INSUFFICIENT_HEADROOM') >= 0.45) {
    return 'INSUFFICIENT_HEADROOM'
  }
  if (ratio((s) => s.calibrationBlockReason === 'BOTH_FEET_NOT_VISIBLE') >= 0.45) {
    return 'BOTH_FEET_NOT_VISIBLE'
  }
  if (ratio((s) => s.primaryBlockingGate === ReadinessGateId.FULL_BODY_FRAMED) >= 0.45) {
    return 'FULL_BODY_NOT_VISIBLE'
  }
  if (ratio((s) => s.primaryBlockingGate === ReadinessGateId.DISTANCE_OK) >= 0.45) {
    return 'DISTANCE_UNSUITABLE'
  }
  if (
    ratio(
      (s) =>
        s.lightingLow || s.primaryBlockingGate === ReadinessGateId.CONFIDENCE_AND_LIGHTING_OK,
    ) >= 0.45
  ) {
    return 'LOW_LIGHT_OR_CONFIDENCE'
  }
  return 'NO_STABLE_STANDING_POSE'
}

/**
 * Deterministic uploaded-video analyzer for bilateral vertical jumps.
 * Executes the exact same VerticalJumpStateMachine as live webcam mode after
 * discovering a stable standing baseline (excluding walk-in positioning).
 */
export function analyzeUploadedVerticalJumpSequence(
  frames: readonly PoseFrameInput[],
  meta: ExerciseSequenceMeta,
  protocol: VerticalJumpProtocolConfig = DEFAULT_VERTICAL_JUMP_PROTOCOL,
): VerticalJumpUploadedSequenceAnalysis {
  // Deduplicate non-monotonic timestamps so VFR clips cannot double-count or regress time.
  const uniqueFrames: PoseFrameInput[] = []
  let lastTs = Number.NEGATIVE_INFINITY
  for (const f of frames) {
    if (Number.isFinite(f.timestampMs) && f.timestampMs > lastTs) {
      uniqueFrames.push(f)
      lastTs = f.timestampMs
    }
  }

  const processedFrames = uniqueFrames.length
  const poseDetectedFrames = uniqueFrames.filter(
    (f) => f.landmarks.length > 0 || (f.allPosesLandmarks && f.allPosesLandmarks.length > 0),
  ).length
  const trackingAvailabilityPct =
    processedFrames > 0
      ? Math.round((poseDetectedFrames / processedFrames) * 1000) / 10
      : 0

  if (processedFrames === 0 || poseDetectedFrames === 0) {
    return {
      report: {
        analysisStatus: 'INSUFFICIENT_POSE_TRACKING',
        failureReason: 'NO_POSE_DETECTED',
        calibrationMode: 'NONE',
        videoDurationMs: Math.max(0, Math.round(meta.videoDurationMs)),
        processedFrames,
        poseDetectedFrames,
        trackingAvailabilityPct,
        openingPartialSkipped: false,
        fileName: meta.fileName,
      },
      attempts: [],
      baseline: null,
    }
  }

  const scanExtractor = new VerticalJumpFeatureExtractor(protocol)
  const samples: ScannedJumpSample[] = uniqueFrames.map((frame, index) => {
    const detail = evaluateVerticalJumpReadinessDetailed(frame, protocol, {
      isCalibrated: false,
    })
    const primaryIdx =
      detail.readiness.primaryPoseIndex >= 0 ? detail.readiness.primaryPoseIndex : 0
    const f = scanExtractor.update(frame, null, primaryIdx)
    const activeLandmarks =
      frame.allPosesLandmarks && frame.allPosesLandmarks.length > 0
        ? frame.allPosesLandmarks[primaryIdx] ?? frame.landmarks
        : frame.landmarks
    const nose = activeLandmarks[BLAZEPOSE.NOSE]
    const facingDir: 1 | -1 =
      nose && f.shoulderMidX !== null && nose.x < f.shoulderMidX ? -1 : 1

    return {
      index,
      timestampMs: frame.timestampMs,
      aspectRatio: frameAspectRatio(frame),
      allPassed: detail.readiness.allPassed,
      usable: f.usable,
      bothFeetConfident: f.bothFeetConfident,
      hasPose: detail.readiness.gates[ReadinessGateId.PERSON_DETECTED],
      viewpoint: f.viewpoint,
      primaryBlockingGate: detail.readiness.primaryBlockingGate,
      calibrationBlockReason: detail.calibrationBlockReason,
      lightingLow: detail.readiness.lightingLow,
      noseY: f.noseY,
      hipMidX: f.hipMidX,
      hipMidY: f.hipMidY,
      shoulderMidX: f.shoulderMidX,
      shoulderMidY: f.shoulderMidY,
      kneeMidX: f.kneeMidX,
      kneeMidY: f.kneeMidY,
      leftFootX: f.leftFootX,
      leftFootY: f.leftFootY,
      rightFootX: f.rightFootX,
      rightFootY: f.rightFootY,
      leftAnkleX: f.leftAnkleX,
      leftAnkleY: f.leftAnkleY,
      rightAnkleX: f.rightAnkleX,
      rightAnkleY: f.rightAnkleY,
      bodyHeightRatio: f.bodyHeightRatio,
      torsoLength: f.torsoLength,
      legLength: f.legLength,
      rawKneeAngleDeg: f.rawKneeAngleDeg,
      rawHipAngleDeg: f.rawHipAngleDeg,
      cameraTiltDeg: f.cameraTiltDeg,
      facingDir,
    }
  })

  const withPose = samples.filter((s) => s.hasPose)
  const uprightWithPose = withPose.filter(
    (s) =>
      s.rawKneeAngleDeg !== null &&
      s.rawKneeAngleDeg >= protocol.standingReArmKneeAngleDeg,
  )
  const frontalCheckPool = uprightWithPose.length >= 6 ? uprightWithPose : withPose
  const frontalRatioShare =
    frontalCheckPool.length > 0
      ? frontalCheckPool.filter((s) => s.viewpoint === ViewpointKind.FRONTAL).length /
        frontalCheckPool.length
      : 0

  let calibrationMode: VideoCalibrationMode = 'NONE'
  let baseline: VerticalJumpBaseline | null = null
  let scoringStartTimestampMs: number | undefined
  let awaitingStandingReArm = false
  let openingPartialSkipped = false

  if (frontalRatioShare < 0.8) {
    const leadIn = findLeadInBaseline(samples, protocol)
    if (leadIn) {
      calibrationMode = 'STANDING_LEAD_IN'
      baseline = leadIn.baseline
      scoringStartTimestampMs = samples[leadIn.startIndex].timestampMs
    } else {
      const recoveredHold = findRecoveredUprightHold(samples, protocol)
      const recovered = recoveredHold ?? findInterRepUprightPlateaus(samples, protocol)
      if (recovered) {
        calibrationMode = recoveredHold
          ? 'RECOVERED_UPRIGHT_HOLD'
          : 'INTER_REP_UPRIGHT_PLATEAUS'
        baseline = recovered

        const firstUsable = samples.find((s) => s.usable && s.rawKneeAngleDeg !== null)
        if (firstUsable) {
          const footHeightDiff = Math.abs(
            Math.max(firstUsable.leftFootY ?? 0, firstUsable.rightFootY ?? 0) -
              recovered.originY,
          )
          const kneeBent =
            firstUsable.rawKneeAngleDeg! < protocol.standingReArmKneeAngleDeg
          if (kneeBent || footHeightDiff > 0.04 * recovered.standingBodyHeight) {
            awaitingStandingReArm = true
            openingPartialSkipped = true
          }
        }
      }
    }
  }

  if (!baseline) {
    return {
      report: {
        analysisStatus: 'CALIBRATION_FAILED',
        failureReason: diagnoseCalibrationFailure(samples),
        calibrationMode: 'NONE',
        videoDurationMs: Math.max(0, Math.round(meta.videoDurationMs)),
        processedFrames,
        poseDetectedFrames,
        trackingAvailabilityPct,
        openingPartialSkipped: false,
        fileName: meta.fileName,
      },
      attempts: [],
      baseline: null,
    }
  }

  const fsm = new VerticalJumpStateMachine(protocol)
  fsm.seedVerifiedBaseline(baseline, {
    awaitingStandingReArm,
    scoringStartTimestampMs,
    evidenceAvailability: EvidenceAvailability.VIDEO_SEEKABLE,
  })

  for (const frame of uniqueFrames) {
    fsm.update(frame)
  }
  fsm.finalizeClipEnd(uniqueFrames[uniqueFrames.length - 1].timestampMs)

  return {
    report: {
      analysisStatus: 'COMPLETED',
      failureReason: null,
      calibrationMode,
      videoDurationMs: Math.max(0, Math.round(meta.videoDurationMs)),
      processedFrames,
      poseDetectedFrames,
      trackingAvailabilityPct,
      openingPartialSkipped,
      fileName: meta.fileName,
    },
    attempts: [...fsm.getHistory()],
    baseline,
  }
}
