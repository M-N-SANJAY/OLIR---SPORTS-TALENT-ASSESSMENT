import type {
  UploadedVideoAnalysisReport,
  VideoCalibrationMode,
  VideoFailureReason,
} from '../../analytics/sessionMetrics'
import type { ExerciseSequenceMeta } from '../contract'
import {
  EvidenceAvailability,
  ReadinessGateId,
  ViewpointKind,
  type PoseFrameInput,
} from '../types'
import {
  SitupFeatureExtractor,
  projectOntoSupineFrame,
} from './situpFeatureExtractor'
import { DEFAULT_SITUP_PROTOCOL } from './situpProtocol'
import { evaluateSitupCameraReadiness } from './situpReadiness'
import {
  SitupStateMachine,
  buildSupineBaselineFromSamples,
  type SupineCalibrationSample,
} from './situpStateMachine'
import type {
  SitupAttemptRecord,
  SitupProtocolConfig,
  SupineBaseline,
} from './situpTypes'

export interface SitupUploadedSequenceAnalysis {
  readonly report: UploadedVideoAnalysisReport
  readonly attempts: SitupAttemptRecord[]
  readonly baseline: SupineBaseline | null
}

interface ScannedSitupSample {
  readonly index: number
  readonly timestampMs: number
  readonly allPassed: boolean
  readonly usable: boolean
  readonly hasPose: boolean
  readonly viewpoint: ViewpointKind
  readonly primaryBlockingGate: ReadinessGateId | null
  readonly lightingLow: boolean
  readonly bodyTiltDeg: number | null
  readonly hipAnkleTiltDeg: number | null
  readonly instTrunkAngleDeg: number | null
  readonly rawKneeAngleDeg: number | null
  readonly instKneeLiftRatio: number | null
  readonly rawHipAngleDeg: number | null
  readonly shoulderX: number | null
  readonly shoulderY: number | null
  readonly hipX: number | null
  readonly hipY: number | null
  readonly kneeX: number | null
  readonly kneeY: number | null
  readonly ankleX: number | null
  readonly ankleY: number | null
  readonly frontalRatio: number | null
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function isSupineCandidate(
  s: ScannedSitupSample,
  protocol: SitupProtocolConfig,
): boolean {
  return (
    s.allPassed &&
    s.usable &&
    s.shoulderX !== null &&
    s.shoulderY !== null &&
    s.hipX !== null &&
    s.hipY !== null &&
    s.kneeX !== null &&
    s.kneeY !== null &&
    s.ankleX !== null &&
    s.ankleY !== null &&
    s.bodyTiltDeg !== null &&
    s.hipAnkleTiltDeg !== null &&
    s.instTrunkAngleDeg !== null &&
    s.rawKneeAngleDeg !== null &&
    s.instKneeLiftRatio !== null &&
    Math.abs(s.bodyTiltDeg) <= protocol.maxBodyTiltDeg &&
    Math.abs(s.hipAnkleTiltDeg) <= protocol.maxHipAnkleTiltDeg &&
    s.instTrunkAngleDeg >= protocol.minSupineTrunkAngleDeg &&
    s.instTrunkAngleDeg <= protocol.maxSupineTrunkAngleDeg &&
    s.rawKneeAngleDeg >= protocol.minBentKneeAngleDeg &&
    s.rawKneeAngleDeg <= protocol.maxBentKneeAngleDeg &&
    s.instKneeLiftRatio >= protocol.minKneeLiftRatio
  )
}

function toCalibSample(s: ScannedSitupSample): SupineCalibrationSample {
  return {
    timestampMs: s.timestampMs,
    shoulderX: s.shoulderX!,
    shoulderY: s.shoulderY!,
    hipX: s.hipX!,
    hipY: s.hipY!,
    kneeX: s.kneeX!,
    kneeY: s.kneeY!,
    ankleX: s.ankleX!,
    ankleY: s.ankleY!,
    frontalRatio: s.frontalRatio,
    instTrunkAngleDeg: s.instTrunkAngleDeg!,
    instHipAngleDeg: s.rawHipAngleDeg ?? 180,
  }
}

function evaluateWindowStability(
  samples: readonly ScannedSitupSample[],
  start: number,
  end: number,
  protocol: SitupProtocolConfig,
): { baseline: SupineBaseline; instability: number } | null {
  if (start < 0 || end >= samples.length || end < start) return null
  const slice = samples.slice(start, end + 1)
  if (!slice.every((s) => isSupineCandidate(s, protocol))) return null

  const trunks = slice.map((s) => s.instTrunkAngleDeg!)
  const hips = slice.map((s) => s.rawHipAngleDeg ?? 180)
  const hipXs = slice.map((s) => s.hipX!)
  const hipYs = slice.map((s) => s.hipY!)
  const ankXs = slice.map((s) => s.ankleX!)
  const ankYs = slice.map((s) => s.ankleY!)

  const trunkSpread = Math.max(...trunks) - Math.min(...trunks)
  const hipSpread = Math.max(...hips) - Math.min(...hips)
  const hipDrift = Math.hypot(
    Math.max(...hipXs) - Math.min(...hipXs),
    Math.max(...hipYs) - Math.min(...hipYs),
  )
  const ankDrift = Math.hypot(
    Math.max(...ankXs) - Math.min(...ankXs),
    Math.max(...ankYs) - Math.min(...ankYs),
  )

  if (
    trunkSpread > protocol.maxCalibWindowTrunkSpreadDeg ||
    hipSpread > protocol.maxCalibWindowHipSpreadDeg ||
    hipDrift > protocol.maxCalibJointDriftNorm ||
    ankDrift > protocol.maxCalibJointDriftNorm
  ) {
    return null
  }

  return {
    baseline: buildSupineBaselineFromSamples(slice.map(toCalibSample), samples[end].timestampMs),
    instability:
      trunkSpread / Math.max(1, protocol.maxCalibWindowTrunkSpreadDeg) +
      hipSpread / Math.max(1, protocol.maxCalibWindowHipSpreadDeg) +
      (hipDrift + ankDrift) / Math.max(0.01, protocol.maxCalibJointDriftNorm * 2),
  }
}

function isFloorPlantedNear(s: ScannedSitupSample, baseline: SupineBaseline): boolean {
  if (
    !s.usable ||
    s.hipX === null ||
    s.hipY === null ||
    s.ankleX === null ||
    s.ankleY === null
  ) {
    return false
  }
  const baseTorso = Math.max(0.05, baseline.supineTorsoLength)
  const hipNormalOff =
    Math.abs(
      (s.hipX - baseline.supineHipX) * baseline.normalUnitX +
        (s.hipY - baseline.supineHipY) * baseline.normalUnitY,
    ) / baseTorso
  const ankNormalOff =
    Math.abs(
      (s.ankleX - baseline.supineAnkleX) * baseline.normalUnitX +
        (s.ankleY - baseline.supineAnkleY) * baseline.normalUnitY,
    ) / baseTorso
  const hipGroundOff =
    Math.abs(
      (s.hipX - baseline.supineHipX) * baseline.groundUnitX +
        (s.hipY - baseline.supineHipY) * baseline.groundUnitY,
    ) / baseTorso
  return hipNormalOff <= 0.45 && ankNormalOff <= 0.45 && hipGroundOff <= 0.6
}

function sampleElevationFromBaseline(s: ScannedSitupSample, baseline: SupineBaseline): number | null {
  if (
    s.shoulderX === null ||
    s.shoulderY === null ||
    s.hipX === null ||
    s.hipY === null ||
    s.kneeX === null ||
    s.kneeY === null ||
    s.ankleX === null ||
    s.ankleY === null
  ) {
    return null
  }
  const proj = projectOntoSupineFrame({
    shoulderX: s.shoulderX,
    shoulderY: s.shoulderY,
    hipX: s.hipX,
    hipY: s.hipY,
    kneeX: s.kneeX,
    kneeY: s.kneeY,
    ankleX: s.ankleX,
    ankleY: s.ankleY,
    groundUnitX: baseline.groundUnitX,
    groundUnitY: baseline.groundUnitY,
    normalUnitX: baseline.normalUnitX,
    normalUnitY: baseline.normalUnitY,
    foreshorteningScale: baseline.foreshorteningScale,
  })
  return proj.trunkAngleDeg - baseline.supineTrunkAngleDeg
}

function hasPlantedSitupBefore(
  samples: readonly ScannedSitupSample[],
  windowStart: number,
  baseline: SupineBaseline,
  protocol: SitupProtocolConfig,
): boolean {
  let sawSupine = 0
  let elevatedRun = 0
  for (let i = 0; i < windowStart; i += 1) {
    const s = samples[i]
    if (!s.allPassed || !isFloorPlantedNear(s, baseline)) {
      elevatedRun = 0
      continue
    }
    const elev = sampleElevationFromBaseline(s, baseline)
    if (elev === null) continue
    if (elev <= protocol.supineReturnMaxElevationDeg) {
      sawSupine += 1
      elevatedRun = 0
    } else if (sawSupine >= 2 && elev >= protocol.microCrunchMaxElevationDeg) {
      elevatedRun += 1
      if (elevatedRun >= 2) return true
    } else {
      elevatedRun = 0
    }
  }
  return false
}

function findLeadInBaseline(
  samples: readonly ScannedSitupSample[],
  protocol: SitupProtocolConfig,
): { baseline: SupineBaseline; startIndex: number } | null {
  const minLeadInFrames = Math.min(protocol.calibrationFrames, 10)
  for (let start = 0; start <= samples.length - minLeadInFrames; start += 1) {
    if (!isSupineCandidate(samples[start], protocol)) continue
    let bestEnd = -1
    let bestEval: { baseline: SupineBaseline; instability: number } | null = null

    for (let end = start; end < samples.length; end += 1) {
      if (!isSupineCandidate(samples[end], protocol)) break
      const evaluated = evaluateWindowStability(samples, start, end, protocol)
      if (!evaluated) break

      const count = end - start + 1
      const elapsed = samples[end].timestampMs - samples[start].timestampMs
      if (count >= minLeadInFrames && elapsed >= protocol.calibrationMinDurationMs) {
        bestEnd = end
        bestEval = evaluated
        break
      }
    }

    if (bestEnd >= 0 && bestEval) {
      if (hasPlantedSitupBefore(samples, start, bestEval.baseline, protocol)) {
        return null
      }
      return { baseline: bestEval.baseline, startIndex: start }
    }
  }
  return null
}

function findRecoveredSupineHold(
  samples: readonly ScannedSitupSample[],
  protocol: SitupProtocolConfig,
): SupineBaseline | null {
  const minFrames = 8
  const minMs = 400
  let best: { baseline: SupineBaseline; instability: number } | null = null

  for (let start = 0; start <= samples.length - minFrames; start += 1) {
    if (!isSupineCandidate(samples[start], protocol)) continue
    for (let end = start + minFrames - 1; end < samples.length; end += 1) {
      if (!isSupineCandidate(samples[end], protocol)) break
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

function findInterRepSupinePlateaus(
  samples: readonly ScannedSitupSample[],
  protocol: SitupProtocolConfig,
): SupineBaseline | null {
  const plateaus: ScannedSitupSample[][] = []
  let i = 0
  while (i < samples.length) {
    if (!isSupineCandidate(samples[i], protocol)) {
      i += 1
      continue
    }
    const run: ScannedSitupSample[] = []
    while (i < samples.length && isSupineCandidate(samples[i], protocol)) {
      run.push(samples[i])
      i += 1
    }
    if (run.length >= 3) {
      plateaus.push(run)
    }
  }

  if (plateaus.length < 2) return null

  const separated: ScannedSitupSample[][] = [plateaus[0]]
  for (let p = 1; p < plateaus.length; p += 1) {
    const prev = separated[separated.length - 1]
    const curr = plateaus[p]
    const prevEnd = prev[prev.length - 1].index
    const currStart = curr[0].index
    const baseAngle = median(prev.map((s) => s.instTrunkAngleDeg!))
    let maxBetween = baseAngle
    for (let k = prevEnd + 1; k < currStart; k += 1) {
      const sk = samples[k]
      if (sk.usable && sk.instTrunkAngleDeg !== null && sk.instTrunkAngleDeg > maxBetween) {
        maxBetween = sk.instTrunkAngleDeg
      }
    }
    if (maxBetween - baseAngle >= protocol.microCrunchMaxElevationDeg) {
      separated.push(curr)
    }
  }

  if (separated.length < 2) return null
  const combined = separated.flat()
  const trunks = combined.map((s) => s.instTrunkAngleDeg!)
  if (Math.max(...trunks) - Math.min(...trunks) > 14) return null

  return buildSupineBaselineFromSamples(
    combined.map(toCalibSample),
    combined[combined.length - 1].timestampMs,
  )
}

function diagnoseCalibrationFailure(
  samples: readonly ScannedSitupSample[],
): VideoFailureReason {
  const withPose = samples.filter((s) => s.hasPose)
  if (withPose.length === 0) return 'NO_POSE_DETECTED'

  const frontalCount = withPose.filter((s) => s.viewpoint === ViewpointKind.FRONTAL).length
  if (frontalCount / withPose.length >= 0.45) {
    return 'FRONTAL_VIEW_UNSUITABLE'
  }

  const gateCounts = new Map<ReadinessGateId, number>()
  let lowLightCount = 0
  for (const s of withPose) {
    if (s.lightingLow) lowLightCount += 1
    if (s.primaryBlockingGate) {
      gateCounts.set(s.primaryBlockingGate, (gateCounts.get(s.primaryBlockingGate) ?? 0) + 1)
    }
  }

  const ratio = (g: ReadinessGateId) => (gateCounts.get(g) ?? 0) / withPose.length
  if (ratio(ReadinessGateId.SINGLE_ATHLETE_FOREGROUND) >= 0.35) return 'MULTIPLE_ATHLETES'
  if (ratio(ReadinessGateId.FULL_BODY_FRAMED) >= 0.45) return 'FULL_BODY_NOT_VISIBLE'
  if (ratio(ReadinessGateId.DISTANCE_OK) >= 0.45) return 'DISTANCE_UNSUITABLE'
  if (lowLightCount / withPose.length >= 0.45 || ratio(ReadinessGateId.CONFIDENCE_AND_LIGHTING_OK) >= 0.45) {
    return 'LOW_LIGHT_OR_CONFIDENCE'
  }
  return 'NO_STABLE_SUPINE_POSE'
}

/**
 * Deterministic uploaded-video analyzer for sit-ups.
 * Uses the exact same SitupFeatureExtractor and SitupStateMachine as live webcam mode,
 * adding 3-tier supine baseline discovery and initial positioning exclusion.
 */
export function analyzeUploadedSitupSequence(
  frames: readonly PoseFrameInput[],
  meta: ExerciseSequenceMeta,
  protocol: SitupProtocolConfig = DEFAULT_SITUP_PROTOCOL,
): SitupUploadedSequenceAnalysis {
  // Deduplicate non-monotonic timestamps before analysis so live & uploaded match cleanly.
  const uniqueFrames: PoseFrameInput[] = []
  let lastTs = Number.NEGATIVE_INFINITY
  for (const f of frames) {
    if (f.timestampMs > lastTs) {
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

  const scanExtractor = new SitupFeatureExtractor({
    minVisibility: protocol.minVisibility,
    frontalRatioMaxPreCalib: protocol.frontalRatioMaxPreCalib,
    diagonalRatioMin: protocol.diagonalRatioMin,
  })
  const samples: ScannedSitupSample[] = uniqueFrames.map((frame, index) => {
    const f = scanExtractor.update(frame, null)
    const readiness = evaluateSitupCameraReadiness(frame, f.viewpoint)
    return {
      index,
      timestampMs: frame.timestampMs,
      allPassed: readiness.allPassed,
      usable: f.usable,
      hasPose: readiness.gates[ReadinessGateId.PERSON_DETECTED],
      viewpoint: f.viewpoint,
      primaryBlockingGate: readiness.primaryBlockingGate,
      lightingLow: readiness.lightingLow,
      bodyTiltDeg: f.bodyTiltDeg,
      hipAnkleTiltDeg: f.hipAnkleTiltDeg,
      instTrunkAngleDeg: f.instTrunkAngleDeg,
      rawKneeAngleDeg: f.rawKneeAngleDeg,
      instKneeLiftRatio: f.instKneeLiftRatio,
      rawHipAngleDeg: f.rawHipAngleDeg,
      shoulderX: f.shoulderX,
      shoulderY: f.shoulderY,
      hipX: f.hipX,
      hipY: f.hipY,
      kneeX: f.kneeX,
      kneeY: f.kneeY,
      ankleX: f.ankleX,
      ankleY: f.ankleY,
      frontalRatio: f.frontalRatio,
    }
  })

  // Guard: refuse to calibrate or score a frontal-view clip.
  const withPose = samples.filter((s) => s.hasPose)
  const frontalRatioShare =
    withPose.length > 0
      ? withPose.filter((s) => s.viewpoint === ViewpointKind.FRONTAL).length / withPose.length
      : 0

  let calibrationMode: VideoCalibrationMode = 'NONE'
  let baseline: SupineBaseline | null = null
  let scoringStartTimestampMs: number | undefined
  let awaitInitialSupine = false
  let openingPartialSkipped = false

  if (frontalRatioShare < 0.8) {
    const leadIn = findLeadInBaseline(samples, protocol)
    if (leadIn) {
      calibrationMode = 'SUPINE_LEAD_IN'
      baseline = leadIn.baseline
      scoringStartTimestampMs = samples[leadIn.startIndex].timestampMs
    } else {
      const recoveredHold = findRecoveredSupineHold(samples, protocol)
      const recovered = recoveredHold ?? findInterRepSupinePlateaus(samples, protocol)
      if (recovered) {
        calibrationMode = recoveredHold ? 'RECOVERED_SUPINE_HOLD' : 'INTER_REP_SUPINE_PLATEAUS'
        baseline = recovered

        const firstFloor = samples.find(
          (s) => s.allPassed && isFloorPlantedNear(s, recovered),
        )
        if (firstFloor) {
          scoringStartTimestampMs = firstFloor.timestampMs
          const openingElev = sampleElevationFromBaseline(firstFloor, recovered)
          if (openingElev !== null && openingElev > protocol.risingEntryElevationDeg + 2) {
            awaitInitialSupine = true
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

  const fsm = new SitupStateMachine(protocol)
  fsm.seedVerifiedBaseline(baseline, {
    awaitInitialSupine,
    scoringStartTimestampMs,
    timestampOriginMs: uniqueFrames[0].timestampMs,
    evidenceAvailability: EvidenceAvailability.VIDEO_SEEKABLE,
  })

  for (const frame of uniqueFrames) {
    fsm.update(frame)
  }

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
