import {
  BLAZEPOSE,
  EvidenceAvailability,
  EvidenceSelectionReason,
  ReadinessGateId,
  RepOutcome,
  ViewpointKind,
  type CompactPoseJoint,
  type Point3D,
  type PoseFrameInput,
  type UnscoredEvidenceReason,
} from '../types'
import {
  estimateJumpUncertaintyAndConfidence,
  interpolateThresholdCrossingMs,
} from './jumpPhysics'
import {
  VerticalJumpFeatureExtractor,
  projectPointOntoBasis,
} from './verticalJumpFeatureExtractor'
import { DEFAULT_VERTICAL_JUMP_PROTOCOL } from './verticalJumpProtocol'
import { evaluateVerticalJumpReadinessDetailed } from './verticalJumpReadiness'
import {
  BLAZEPOSE_FOOT,
  BilateralTakeoffQuality,
  JumpHeightConfidence,
  VerticalJumpPhase,
  VerticalJumpReasonCode,
  type JumpPostureSnapshot,
  type VerticalJumpAttemptRecord,
  type VerticalJumpBaseline,
  type VerticalJumpCalibrationBlockReason,
  type VerticalJumpFeatures,
  type VerticalJumpProtocolConfig,
  type VerticalJumpStepResult,
} from './verticalJumpTypes'

const COMPACT_INDICES = [
  BLAZEPOSE.NOSE,
  BLAZEPOSE.LEFT_SHOULDER,
  BLAZEPOSE.RIGHT_SHOULDER,
  BLAZEPOSE.LEFT_HIP,
  BLAZEPOSE.RIGHT_HIP,
  BLAZEPOSE.LEFT_KNEE,
  BLAZEPOSE.RIGHT_KNEE,
  BLAZEPOSE.LEFT_ANKLE,
  BLAZEPOSE.RIGHT_ANKLE,
  BLAZEPOSE_FOOT.LEFT_HEEL,
  BLAZEPOSE_FOOT.RIGHT_HEEL,
  BLAZEPOSE_FOOT.LEFT_FOOT_INDEX,
  BLAZEPOSE_FOOT.RIGHT_FOOT_INDEX,
] as const

function round3(v: number): number {
  return Math.round(v * 1000) / 1000
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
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

function extractCompactPose(landmarks: readonly Point3D[]): CompactPoseJoint[] {
  const out: CompactPoseJoint[] = []
  for (const idx of COMPACT_INDICES) {
    const p = landmarks[idx]
    if (!p) continue
    const vis = typeof p.visibility === 'number' && Number.isFinite(p.visibility) ? p.visibility : 1
    out.push({ idx, x: round3(p.x), y: round3(p.y), vis: round3(vis) })
  }
  return out
}

export interface VerticalJumpCalibrationSample {
  readonly timestampMs: number
  readonly aspectRatio: number
  readonly noseY: number
  readonly hipMidX: number
  readonly hipMidY: number
  readonly shoulderMidX: number
  readonly shoulderMidY: number
  readonly kneeMidX: number
  readonly kneeMidY: number
  readonly leftFootX: number
  readonly leftFootY: number
  readonly rightFootX: number
  readonly rightFootY: number
  readonly leftAnkleX: number
  readonly leftAnkleY: number
  readonly rightAnkleX: number
  readonly rightAnkleY: number
  readonly bodyHeightRatio: number
  readonly torsoLength: number
  readonly legLength: number
  readonly kneeAngleDeg: number
  readonly hipAngleDeg: number
  readonly cameraTiltDeg: number
  readonly facingDir: 1 | -1
  readonly viewpoint: ViewpointKind
}

export function buildVerticalJumpBaselineFromSamples(
  samples: readonly VerticalJumpCalibrationSample[],
  calibratedAtMs: number,
  maxTiltDeg = 20,
): VerticalJumpBaseline {
  const rawTilt = median(samples.map((s) => s.cameraTiltDeg))
  const cameraTiltDeg = Math.max(-maxTiltDeg, Math.min(maxTiltDeg, rawTilt))
  const rad = (cameraTiltDeg * Math.PI) / 180
  const upUnitX = Math.sin(rad)
  const upUnitY = -Math.cos(rad)
  const groundUnitX = Math.cos(rad)
  const groundUnitY = Math.sin(rad)

  const originX = median(samples.map((s) => (s.leftFootX + s.rightFootX) / 2))
  const originY = median(samples.map((s) => (s.leftFootY + s.rightFootY) / 2))
  const aspectRatio = median(samples.map((s) => s.aspectRatio)) || 1

  const partialBasis = {
    originX,
    originY,
    groundUnitX,
    groundUnitY,
    upUnitX,
    upUnitY,
  }

  const comUps: number[] = []
  const comGrounds: number[] = []
  const hipUps: number[] = []
  const shoulderUps: number[] = []
  const lFootUps: number[] = []
  const rFootUps: number[] = []
  const lAnkleUps: number[] = []
  const rAnkleUps: number[] = []
  const footSpans: number[] = []

  for (const s of samples) {
    const comX = 0.55 * s.hipMidX + 0.3 * s.shoulderMidX + 0.15 * s.kneeMidX
    const comY = 0.55 * s.hipMidY + 0.3 * s.shoulderMidY + 0.15 * s.kneeMidY
    const comP = projectPointOntoBasis(comX, comY, aspectRatio, partialBasis)
    const hipP = projectPointOntoBasis(s.hipMidX, s.hipMidY, aspectRatio, partialBasis)
    const shP = projectPointOntoBasis(s.shoulderMidX, s.shoulderMidY, aspectRatio, partialBasis)
    const lfP = projectPointOntoBasis(s.leftFootX, s.leftFootY, aspectRatio, partialBasis)
    const rfP = projectPointOntoBasis(s.rightFootX, s.rightFootY, aspectRatio, partialBasis)
    const laP = projectPointOntoBasis(s.leftAnkleX, s.leftAnkleY, aspectRatio, partialBasis)
    const raP = projectPointOntoBasis(s.rightAnkleX, s.rightAnkleY, aspectRatio, partialBasis)
    comUps.push(comP.up)
    comGrounds.push(comP.ground)
    hipUps.push(hipP.up)
    shoulderUps.push(shP.up)
    lFootUps.push(lfP.up)
    rFootUps.push(rfP.up)
    lAnkleUps.push(laP.up)
    rAnkleUps.push(raP.up)
    footSpans.push(Math.abs(laP.ground - raP.ground))
  }

  const standingBodyHeight = Math.max(0.15, median(samples.map((s) => s.bodyHeightRatio)))
  const sideCount = samples.filter((s) => s.viewpoint === ViewpointKind.SIDE).length
  const viewpoint =
    sideCount * 2 >= samples.length ? ViewpointKind.SIDE : ViewpointKind.DIAGONAL
  const rightFacing = samples.filter((s) => s.facingDir === 1).length

  return {
    groundUnitX,
    groundUnitY,
    upUnitX,
    upUnitY,
    cameraTiltDeg: Math.round(cameraTiltDeg * 10) / 10,
    originX,
    originY,
    standingBodyHeight,
    standingLegLength: median(samples.map((s) => s.legLength)),
    standingTorsoLength: median(samples.map((s) => s.torsoLength)),
    standingKneeAngleDeg: median(samples.map((s) => s.kneeAngleDeg)),
    standingHipAngleDeg: median(samples.map((s) => s.hipAngleDeg)),
    standingComUp: median(comUps),
    standingComGround: median(comGrounds),
    standingHipUp: median(hipUps),
    standingShoulderUp: median(shoulderUps),
    standingLeftFootUp: median(lFootUps),
    standingRightFootUp: median(rFootUps),
    standingLeftAnkleUp: median(lAnkleUps),
    standingRightAnkleUp: median(rAnkleUps),
    standingFootSpanRatio: median(footSpans) / standingBodyHeight,
    standingNoseY: median(samples.map((s) => s.noseY)),
    facingDir: rightFacing * 2 >= samples.length ? 1 : -1,
    viewpoint,
    calibratedAtMs,
  }
}

interface ActiveJumpCycle {
  startTimestampMs: number
  startComGroundRatio: number
  startFootSpanRatio: number
  enteredFromKneeBend: boolean
  minPrepComUpRatio: number
  minPrepKneeAngleDeg: number
  sawCalfRaisePeak: boolean
  sawWalkingPattern: boolean
  maxFootSpanDeltaRatio: number
  leftTakeoffTsMs: number | null
  rightTakeoffTsMs: number | null
  takeoffFrameStepMs: number
  takeoffConfirmCount: number
  singleFootFrames: number
  singleFootReturnFrames: number
  prepReturnSinceMs: number | null
  takeoffTimestampMs: number | null
  bilateralTakeoff: BilateralTakeoffQuality
  takeoffStaggerMs: number | null
  takeoffSnapshot: JumpPostureSnapshot | null
  takeoffPose: CompactPoseJoint[] | null
  flightFrameCount: number
  maxFlightGapMs: number
  peakComUpRatio: number
  peakFootClearanceRatio: number
  apexTimestampMs: number
  peakPose: CompactPoseJoint[] | null
  minFlightKneeAngleDeg: number
  minFlightFootVis: number
  maxHorizontalDriftRatio: number
  candidateLandingTsMs: number | null
  landingFrameStepMs: number
  landingConfirmCount: number
  landingTimestampMs: number | null
  landingSnapshot: JumpPostureSnapshot | null
  landingPose: CompactPoseJoint[] | null
  landingValidatedAtMs: number | null
  landingCollapsedUnstable: boolean
  landingDriftUnstable: boolean
  hadTrackingBridge: boolean
  confidenceSum: number
  confidenceCount: number
  viewpoint: ViewpointKind
  faultTimestampMs: number | null
  faultPose: CompactPoseJoint[] | null
  trackingLossEndTimestampMs: number | null
  unscoredReason: UnscoredEvidenceReason | null
}

export interface SeedBaselineOptions {
  readonly awaitingStandingReArm?: boolean
  readonly scoringStartTimestampMs?: number
  readonly evidenceAvailability?: EvidenceAvailability
}

type PauseReason = 'LOW_CONFIDENCE' | 'OUT_OF_FRAME' | 'SECOND_PERSON' | 'LOW_LIGHT'

/**
 * Independent deterministic state machine for bilateral vertical jump assessment.
 * Separates rejected movement faults from unscored tracking loss and enforces
 * flight-time physics with explicit equal-CoM-height assumption checks.
 */
export class VerticalJumpStateMachine {
  private readonly protocol: VerticalJumpProtocolConfig
  private readonly extractor: VerticalJumpFeatureExtractor

  private phase: VerticalJumpPhase = VerticalJumpPhase.WAITING_READINESS
  private resumePhase: VerticalJumpPhase = VerticalJumpPhase.READY_STANDING
  private baseline: VerticalJumpBaseline | null = null
  private calibrationBuffer: VerticalJumpCalibrationSample[] = []
  private calibrationProgress = 0
  private lastBlockReason: VerticalJumpCalibrationBlockReason = null

  private validReps = 0
  private invalidReps = 0
  private unscoredCount = 0
  private history: VerticalJumpAttemptRecord[] = []
  private lastAttempt: VerticalJumpAttemptRecord | null = null
  private bestHeightCm: number | null = null

  private activeCycle: ActiveJumpCycle | null = null
  private trackingPausedReason: PauseReason | null = null
  private pausedAtMs: number | null = null
  private pausedOnsetPose: CompactPoseJoint[] | null = null
  private pausedOnsetReason: PauseReason | null = null
  private confirmedViewpoint: ViewpointKind | null = null
  private frontalDwellFrames = 0
  private nonFrontalRecoveryFrames = 0
  private awaitingStandingReArm = false
  private standingReArmCount = 0
  private cooldownUntilMs = Number.NEGATIVE_INFINITY
  private scoringStartTimestampMs = Number.NEGATIVE_INFINITY
  private evidenceAvailability: EvidenceAvailability = EvidenceAvailability.TIMESTAMPS_ONLY

  private lastTimestampMs: number | null = null
  private lastFeatures: VerticalJumpFeatures | null = null
  private lastStepCache: VerticalJumpStepResult | null = null
  private lastLandmarks: readonly Point3D[] = []

  constructor(protocol: VerticalJumpProtocolConfig = DEFAULT_VERTICAL_JUMP_PROTOCOL) {
    this.protocol = protocol
    this.extractor = new VerticalJumpFeatureExtractor(protocol)
  }

  getPhase(): VerticalJumpPhase {
    return this.phase
  }

  getBaseline(): VerticalJumpBaseline | null {
    return this.baseline
  }

  getCounts(): { validReps: number; invalidReps: number; unscoredCount: number } {
    return {
      validReps: this.validReps,
      invalidReps: this.invalidReps,
      unscoredCount: this.unscoredCount,
    }
  }

  getHistory(): readonly VerticalJumpAttemptRecord[] {
    return this.history
  }

  resetAll(): void {
    this.extractor.reset()
    this.phase = VerticalJumpPhase.WAITING_READINESS
    this.resumePhase = VerticalJumpPhase.READY_STANDING
    this.baseline = null
    this.calibrationBuffer = []
    this.calibrationProgress = 0
    this.lastBlockReason = null
    this.validReps = 0
    this.invalidReps = 0
    this.unscoredCount = 0
    this.history = []
    this.lastAttempt = null
    this.bestHeightCm = null
    this.activeCycle = null
    this.trackingPausedReason = null
    this.pausedAtMs = null
    this.pausedOnsetPose = null
    this.pausedOnsetReason = null
    this.confirmedViewpoint = null
    this.frontalDwellFrames = 0
    this.nonFrontalRecoveryFrames = 0
    this.awaitingStandingReArm = false
    this.standingReArmCount = 0
    this.cooldownUntilMs = Number.NEGATIVE_INFINITY
    this.scoringStartTimestampMs = Number.NEGATIVE_INFINITY
    this.lastTimestampMs = null
    this.lastFeatures = null
    this.lastStepCache = null
    this.lastLandmarks = []
  }

  recalibrate(): void {
    this.extractor.reset()
    this.baseline = null
    this.calibrationBuffer = []
    this.calibrationProgress = 0
    this.lastBlockReason = null
    this.phase = VerticalJumpPhase.WAITING_READINESS
    this.resumePhase = VerticalJumpPhase.READY_STANDING
    this.activeCycle = null
    this.trackingPausedReason = null
    this.pausedAtMs = null
    this.pausedOnsetPose = null
    this.pausedOnsetReason = null
    this.confirmedViewpoint = null
    this.frontalDwellFrames = 0
    this.nonFrontalRecoveryFrames = 0
    this.awaitingStandingReArm = false
    this.standingReArmCount = 0
    this.lastFeatures = null
    this.lastTimestampMs = null
    this.lastStepCache = null
  }

  abortInFlightCycleOnPause(): void {
    if (
      this.activeCycle &&
      (this.phase === VerticalJumpPhase.PREPARATION ||
        this.phase === VerticalJumpPhase.TAKEOFF_CANDIDATE ||
        this.phase === VerticalJumpPhase.FLIGHT ||
        this.phase === VerticalJumpPhase.LANDING_CANDIDATE ||
        this.phase === VerticalJumpPhase.LANDING_VALIDATED)
    ) {
      this.activeCycle = null
      this.phase = this.baseline
        ? VerticalJumpPhase.READY_STANDING
        : VerticalJumpPhase.WAITING_READINESS
      this.awaitingStandingReArm = this.baseline !== null
      this.standingReArmCount = 0
    }
    this.trackingPausedReason = null
    this.pausedAtMs = null
    this.pausedOnsetPose = null
    this.pausedOnsetReason = null
  }

  seedVerifiedBaseline(
    baseline: VerticalJumpBaseline,
    options: SeedBaselineOptions = {},
  ): void {
    this.extractor.reset()
    this.baseline = baseline
    this.calibrationBuffer = []
    this.calibrationProgress = 1
    this.lastBlockReason = null
    this.phase = VerticalJumpPhase.READY_STANDING
    this.resumePhase = VerticalJumpPhase.READY_STANDING
    this.activeCycle = null
    this.trackingPausedReason = null
    this.pausedAtMs = null
    this.pausedOnsetPose = null
    this.pausedOnsetReason = null
    this.confirmedViewpoint = baseline.viewpoint
    this.frontalDwellFrames = 0
    this.nonFrontalRecoveryFrames = 0
    this.awaitingStandingReArm = Boolean(options.awaitingStandingReArm)
    this.standingReArmCount = 0
    this.scoringStartTimestampMs = options.scoringStartTimestampMs ?? Number.NEGATIVE_INFINITY
    this.evidenceAvailability =
      options.evidenceAvailability ?? EvidenceAvailability.TIMESTAMPS_ONLY
    this.lastFeatures = null
    this.lastTimestampMs = null
    this.lastStepCache = null
  }

  /**
   * Cleanly closes an in-progress attempt when an uploaded clip ends mid-flight or pre-stabilization.
   */
  finalizeClipEnd(endTimestampMs: number): VerticalJumpAttemptRecord | null {
    const cycle = this.activeCycle
    if (!cycle) return null
    if (
      this.phase === VerticalJumpPhase.FLIGHT ||
      this.phase === VerticalJumpPhase.LANDING_CANDIDATE ||
      this.phase === VerticalJumpPhase.LANDING_VALIDATED
    ) {
      cycle.faultTimestampMs = endTimestampMs
      cycle.faultPose = this.lastLandmarks.length > 0 ? extractCompactPose(this.lastLandmarks) : null
      const event = this.emitAttempt(
        cycle,
        RepOutcome.UNSCORED_TRACKING_LOSS,
        VerticalJumpReasonCode.INCOMPLETE_LANDING,
        endTimestampMs,
        'INSUFFICIENT_TEMPORAL_EVIDENCE',
      )
      this.activeCycle = null
      this.phase = VerticalJumpPhase.READY_STANDING
      this.awaitingStandingReArm = true
      this.standingReArmCount = 0
      return event
    }
    this.activeCycle = null
    this.phase = this.baseline
      ? VerticalJumpPhase.READY_STANDING
      : VerticalJumpPhase.WAITING_READINESS
    return null
  }

  update(frame: PoseFrameInput): VerticalJumpStepResult {
    // Reject duplicate or non-monotonic timestamps cleanly (VFR safety).
    if (!Number.isFinite(frame.timestampMs)) {
      return this.lastStepCache ?? this.makeIdleStep(frame)
    }
    if (this.lastTimestampMs !== null && frame.timestampMs <= this.lastTimestampMs) {
      if (this.lastStepCache) {
        return { ...this.lastStepCache, event: null }
      }
      return this.makeIdleStep(frame)
    }

    const frameStepMs =
      this.lastTimestampMs !== null ? frame.timestampMs - this.lastTimestampMs : 33.3
    const prevTimestampMs = this.lastTimestampMs ?? frame.timestampMs
    const prevFeatures = this.lastFeatures
    this.lastTimestampMs = frame.timestampMs

    const isActiveJump =
      this.activeCycle !== null &&
      (this.phase === VerticalJumpPhase.TAKEOFF_CANDIDATE ||
        this.phase === VerticalJumpPhase.FLIGHT ||
        this.phase === VerticalJumpPhase.LANDING_CANDIDATE ||
        this.resumePhase === VerticalJumpPhase.TAKEOFF_CANDIDATE ||
        this.resumePhase === VerticalJumpPhase.FLIGHT ||
        this.resumePhase === VerticalJumpPhase.LANDING_CANDIDATE)

    let detail = evaluateVerticalJumpReadinessDetailed(frame, this.protocol, {
      isCalibrated: this.baseline !== null,
      baseline: this.baseline,
      isActiveJump,
    })
    const primaryIdx = detail.readiness.primaryPoseIndex >= 0 ? detail.readiness.primaryPoseIndex : 0
    const activeLandmarks =
      frame.allPosesLandmarks && frame.allPosesLandmarks.length > 0
        ? frame.allPosesLandmarks[primaryIdx] ?? frame.landmarks
        : frame.landmarks
    const rawFeatures = this.extractor.update(frame, this.baseline, primaryIdx, {
      previousViewpoint: this.confirmedViewpoint,
      isActiveJump,
    })
    let features = rawFeatures
    if (this.baseline !== null) {
      let effectiveViewpoint: ViewpointKind
      if (frame.timestampMs < this.scoringStartTimestampMs) {
        effectiveViewpoint = this.baseline.viewpoint
        this.confirmedViewpoint = this.baseline.viewpoint
        this.frontalDwellFrames = 0
        this.nonFrontalRecoveryFrames = 0
        this.trackingPausedReason = null
        this.pausedAtMs = null
        this.pausedOnsetPose = null
        this.pausedOnsetReason = null
        this.phase = VerticalJumpPhase.READY_STANDING
      } else {
        effectiveViewpoint = this.updatePostCalibrationViewpoint(rawFeatures.viewpoint)
      }
      features =
        rawFeatures.viewpoint === effectiveViewpoint
          ? rawFeatures
          : { ...rawFeatures, viewpoint: effectiveViewpoint }
      detail = evaluateVerticalJumpReadinessDetailed(frame, this.protocol, {
        isCalibrated: true,
        baseline: this.baseline,
        isActiveJump,
        classifiedViewpoint: effectiveViewpoint,
      })
    }
    const { readiness } = detail
    this.lastLandmarks = activeLandmarks

    let event: VerticalJumpAttemptRecord | null = null

    if (!this.baseline) {
      this.handleCalibration(frame, activeLandmarks, readiness, features, detail.calibrationBlockReason)
    } else {
      event = this.handlePostCalibration(
        frame,
        frameStepMs,
        prevTimestampMs,
        prevFeatures,
        activeLandmarks,
        readiness,
        features,
      )
    }

    this.lastFeatures = features
    const step = this.buildStepResult(readiness, features, event)
    this.lastStepCache = step
    return step
  }

  private makeIdleStep(frame: PoseFrameInput): VerticalJumpStepResult {
    const detail = evaluateVerticalJumpReadinessDetailed(frame, this.protocol, {
      isCalibrated: this.baseline !== null,
    })
    return {
      phase: this.phase,
      validReps: this.validReps,
      invalidReps: this.invalidReps,
      unscoredCount: this.unscoredCount,
      calibrationProgress: this.calibrationProgress,
      baseline: this.baseline,
      cycleProgress: 0,
      confidence: 0,
      readiness: detail.readiness,
      trackingPausedReason: this.trackingPausedReason,
      measurements: {
        exerciseId: 'vertical_jump',
        comUpRatio: null,
        leftFootClearanceRatio: null,
        rightFootClearanceRatio: null,
        kneeAngleDeg: null,
        hipAngleDeg: null,
        comVerticalVelocityRatioPerSec: 0,
        liveFlightDurationMs: null,
        lastEstimatedHeightCm: this.lastAttempt?.estimatedHeightCm ?? null,
        lastUncertaintyCm: this.lastAttempt?.uncertaintyCm ?? null,
        lastConfidenceTier: this.lastAttempt?.confidenceTier ?? null,
        bestEstimatedHeightCm: this.bestHeightCm,
        cameraTiltDeg: this.baseline?.cameraTiltDeg ?? null,
        viewpoint: detail.readiness.viewpoint,
        calibrationBlockReason: detail.calibrationBlockReason,
      },
      event: null,
    }
  }

  private handleCalibration(
    frame: PoseFrameInput,
    landmarks: readonly Point3D[],
    readiness: ReturnType<typeof evaluateVerticalJumpReadinessDetailed>['readiness'],
    features: VerticalJumpFeatures,
    readinessBlock: VerticalJumpCalibrationBlockReason,
  ): void {
    this.trackingPausedReason = null

    if (!readiness.allPassed || !features.usable || !features.bothFeetConfident) {
      this.calibrationBuffer = []
      this.calibrationProgress = 0
      this.phase = VerticalJumpPhase.WAITING_READINESS
      this.lastBlockReason = readinessBlock
      return
    }

    const tiltOk =
      features.cameraTiltDeg !== null &&
      Math.abs(features.cameraTiltDeg) <= this.protocol.calibrationMaxTiltDeg
    const uprightOk =
      features.rawKneeAngleDeg !== null &&
      features.rawKneeAngleDeg >= this.protocol.calibrationMinKneeAngleDeg &&
      features.rawHipAngleDeg !== null &&
      features.rawHipAngleDeg >= this.protocol.calibrationMinHipAngleDeg &&
      tiltOk

    if (
      !uprightOk ||
      features.hipMidX === null ||
      features.hipMidY === null ||
      features.shoulderMidX === null ||
      features.shoulderMidY === null ||
      features.kneeMidX === null ||
      features.kneeMidY === null ||
      features.leftFootX === null ||
      features.leftFootY === null ||
      features.rightFootX === null ||
      features.rightFootY === null ||
      features.leftAnkleX === null ||
      features.leftAnkleY === null ||
      features.rightAnkleX === null ||
      features.rightAnkleY === null ||
      features.noseY === null ||
      features.bodyHeightRatio === null ||
      features.torsoLength === null ||
      features.legLength === null ||
      features.cameraTiltDeg === null
    ) {
      this.calibrationBuffer = []
      this.calibrationProgress = 0
      this.phase = VerticalJumpPhase.WAITING_READINESS
      this.lastBlockReason = 'NOT_STANDING_UPRIGHT'
      return
    }

    const aspectRatio = frameAspectRatio(frame)
    const nose = landmarks[BLAZEPOSE.NOSE]
    const facingDir: 1 | -1 =
      nose && features.shoulderMidX !== null && nose.x < features.shoulderMidX ? -1 : 1

    const sample: VerticalJumpCalibrationSample = {
      timestampMs: frame.timestampMs,
      aspectRatio,
      noseY: features.noseY,
      hipMidX: features.hipMidX,
      hipMidY: features.hipMidY,
      shoulderMidX: features.shoulderMidX,
      shoulderMidY: features.shoulderMidY,
      kneeMidX: features.kneeMidX,
      kneeMidY: features.kneeMidY,
      leftFootX: features.leftFootX,
      leftFootY: features.leftFootY,
      rightFootX: features.rightFootX,
      rightFootY: features.rightFootY,
      leftAnkleX: features.leftAnkleX,
      leftAnkleY: features.leftAnkleY,
      rightAnkleX: features.rightAnkleX,
      rightAnkleY: features.rightAnkleY,
      bodyHeightRatio: features.bodyHeightRatio,
      torsoLength: features.torsoLength,
      legLength: features.legLength,
      kneeAngleDeg: features.rawKneeAngleDeg!,
      hipAngleDeg: features.rawHipAngleDeg!,
      cameraTiltDeg: features.cameraTiltDeg,
      facingDir,
      viewpoint: features.viewpoint,
    }

    this.calibrationBuffer.push(sample)

    // Trim stability violations cleanly rather than throwing away a calm new stance.
    const comYs = this.calibrationBuffer.map(
      (s) => 0.55 * s.hipMidY + 0.3 * s.shoulderMidY + 0.15 * s.kneeMidY,
    )
    const knees = this.calibrationBuffer.map((s) => s.kneeAngleDeg)
    const meanH = Math.max(0.15, sample.bodyHeightRatio)
    const comSpreadRatio = (Math.max(...comYs) - Math.min(...comYs)) / meanH
    const kneeSpreadDeg = Math.max(...knees) - Math.min(...knees)
    const lAnkleXs = this.calibrationBuffer.map((s) => s.leftAnkleX * s.aspectRatio)
    const lAnkleYs = this.calibrationBuffer.map((s) => s.leftAnkleY)
    const rAnkleXs = this.calibrationBuffer.map((s) => s.rightAnkleX * s.aspectRatio)
    const rAnkleYs = this.calibrationBuffer.map((s) => s.rightAnkleY)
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
      comSpreadRatio > this.protocol.calibrationMaxComSpreadRatio ||
      kneeSpreadDeg > this.protocol.calibrationMaxKneeSpreadDeg ||
      footDrift > this.protocol.calibrationMaxFootDriftRatio
    ) {
      this.calibrationBuffer = [sample]
      this.phase = VerticalJumpPhase.STANDING_CALIBRATION
      this.calibrationProgress = Math.min(0.15, 1 / this.protocol.calibrationFrames)
      this.lastBlockReason = 'MOVING_BEFORE_CALIBRATION'
      return
    }

    const elapsedMs =
      this.calibrationBuffer.length > 1
        ? frame.timestampMs - this.calibrationBuffer[0].timestampMs
        : 0
    const avgStepMs =
      this.calibrationBuffer.length > 1
        ? elapsedMs / (this.calibrationBuffer.length - 1)
        : 33.3
    const requiredFrames =
      avgStepMs > 45
        ? this.protocol.calibrationMinFramesLowFps
        : this.protocol.calibrationFrames

    this.phase = VerticalJumpPhase.STANDING_CALIBRATION
    this.lastBlockReason = null
    this.calibrationProgress = Math.min(
      0.99,
      Math.min(
        this.calibrationBuffer.length / requiredFrames,
        elapsedMs / this.protocol.calibrationMinDurationMs,
      ),
    )

    if (
      this.calibrationBuffer.length >= requiredFrames &&
      elapsedMs >= this.protocol.calibrationMinDurationMs
    ) {
      this.baseline = buildVerticalJumpBaselineFromSamples(
        this.calibrationBuffer,
        frame.timestampMs,
        this.protocol.calibrationMaxTiltDeg,
      )
      this.confirmedViewpoint = this.baseline.viewpoint
      this.frontalDwellFrames = 0
      this.nonFrontalRecoveryFrames = 0
      this.calibrationProgress = 1
      this.calibrationBuffer = []
      this.phase = VerticalJumpPhase.READY_STANDING
    }
  }

  private updatePostCalibrationViewpoint(rawViewpoint: ViewpointKind): ViewpointKind {
    const current = this.confirmedViewpoint ?? this.baseline?.viewpoint ?? ViewpointKind.SIDE
    if (rawViewpoint === ViewpointKind.UNKNOWN) {
      return current
    }

    const confirmFrames = this.protocol.activeFrontalConfirmFrames ?? 3
    const exitFrames = this.protocol.activeFrontalExitFrames ?? 2

    if (current === ViewpointKind.FRONTAL) {
      if (rawViewpoint === ViewpointKind.SIDE || rawViewpoint === ViewpointKind.DIAGONAL) {
        this.nonFrontalRecoveryFrames += 1
        this.frontalDwellFrames = 0
        if (this.nonFrontalRecoveryFrames >= exitFrames) {
          this.confirmedViewpoint = rawViewpoint
          this.nonFrontalRecoveryFrames = 0
          return rawViewpoint
        }
      } else {
        this.nonFrontalRecoveryFrames = 0
      }
      return ViewpointKind.FRONTAL
    }

    if (rawViewpoint === ViewpointKind.FRONTAL) {
      this.frontalDwellFrames += 1
      this.nonFrontalRecoveryFrames = 0
      if (this.frontalDwellFrames >= confirmFrames) {
        this.confirmedViewpoint = ViewpointKind.FRONTAL
        this.frontalDwellFrames = 0
        return ViewpointKind.FRONTAL
      }
      return current
    }

    this.frontalDwellFrames = 0
    this.nonFrontalRecoveryFrames = 0
    this.confirmedViewpoint = rawViewpoint
    return rawViewpoint
  }

  private pauseReasonForFrame(
    readiness: ReturnType<typeof evaluateVerticalJumpReadinessDetailed>['readiness'],
    features: VerticalJumpFeatures,
  ): PauseReason | null {
    if (!readiness.gates[ReadinessGateId.SINGLE_ATHLETE_FOREGROUND]) {
      return 'SECOND_PERSON'
    }
    if (readiness.lightingLow) {
      return 'LOW_LIGHT'
    }
    if (!readiness.gates[ReadinessGateId.PERSON_DETECTED] || !features.usable) {
      return 'LOW_CONFIDENCE'
    }
    if (!features.inFrameBounds) {
      return 'OUT_OF_FRAME'
    }
    if (features.viewpoint === ViewpointKind.FRONTAL) {
      // Viewpoint suitability failure is NOT a landmark confidence failure.
      return 'OUT_OF_FRAME'
    }
    if (features.confidence < this.protocol.pauseVisibility || !features.feetVisible) {
      return 'LOW_CONFIDENCE'
    }
    return null
  }

  private bridgeBudgetMs(phase: VerticalJumpPhase): number {
    if (phase === VerticalJumpPhase.PREPARATION) return this.protocol.maxPrepTrackingBridgeMs
    if (
      phase === VerticalJumpPhase.TAKEOFF_CANDIDATE ||
      phase === VerticalJumpPhase.FLIGHT
    ) {
      return this.protocol.maxFlightTrackingBridgeMs
    }
    if (phase === VerticalJumpPhase.LANDING_CANDIDATE) {
      return this.protocol.maxLandingTrackingBridgeMs
    }
    return 0
  }

  private handlePostCalibration(
    frame: PoseFrameInput,
    frameStepMs: number,
    prevTimestampMs: number,
    prevFeatures: VerticalJumpFeatures | null,
    landmarks: readonly Point3D[],
    readiness: ReturnType<typeof evaluateVerticalJumpReadinessDetailed>['readiness'],
    features: VerticalJumpFeatures,
  ): VerticalJumpAttemptRecord | null {
    const baseline = this.baseline!
    this.lastBlockReason =
      features.viewpoint === ViewpointKind.FRONTAL ? 'FRONTAL_VIEW_UNSUITABLE' : null

    if (frame.timestampMs < this.scoringStartTimestampMs) {
      return null
    }

    const pauseReason = this.pauseReasonForFrame(readiness, features)
    if (pauseReason !== null) {
      if (this.phase !== VerticalJumpPhase.PAUSED_UNCERTAIN) {
        this.resumePhase = this.phase
        this.pausedAtMs = frame.timestampMs
        this.pausedOnsetPose = landmarks.length > 0 ? extractCompactPose(landmarks) : null
        this.pausedOnsetReason = pauseReason
        this.phase = VerticalJumpPhase.PAUSED_UNCERTAIN
      }
      this.trackingPausedReason = pauseReason

      if (this.activeCycle) {
        const pausedDuration = frame.timestampMs - (this.pausedAtMs ?? frame.timestampMs)
        const budget = this.bridgeBudgetMs(this.resumePhase)
        if (pausedDuration > budget) {
          this.activeCycle.faultTimestampMs = this.pausedAtMs ?? frame.timestampMs
          this.activeCycle.trackingLossEndTimestampMs = frame.timestampMs
          this.activeCycle.faultPose = this.pausedOnsetPose
          const event = this.emitAttempt(
            this.activeCycle,
            RepOutcome.UNSCORED_TRACKING_LOSS,
            VerticalJumpReasonCode.TRACKING_LOSS_ABORT,
            frame.timestampMs,
            this.pausedOnsetReason ?? pauseReason,
          )
          this.activeCycle = null
          this.resumePhase = VerticalJumpPhase.READY_STANDING
          this.pausedOnsetPose = null
          this.pausedOnsetReason = null
          this.awaitingStandingReArm = true
          this.standingReArmCount = 0
          return event
        }
      }
      return null
    }

    // Resume cleanly from PAUSED_UNCERTAIN once confidence recovers.
    if (this.phase === VerticalJumpPhase.PAUSED_UNCERTAIN) {
      if (features.confidence < this.protocol.resumeVisibility) {
        return null
      }
      if (this.activeCycle) {
        this.activeCycle.hadTrackingBridge = true
      }
      this.trackingPausedReason = null
      this.pausedAtMs = null
      this.pausedOnsetPose = null
      this.pausedOnsetReason = null
      this.phase = this.resumePhase
    }

    const lClear = features.rawLeftFootClearanceRatio ?? 0
    const rClear = features.rawRightFootClearanceRatio ?? 0
    const prevLClear = prevFeatures?.rawLeftFootClearanceRatio ?? lClear
    const prevRClear = prevFeatures?.rawRightFootClearanceRatio ?? rClear
    const minClear = Math.min(lClear, rClear)
    const maxClear = Math.max(lClear, rClear)
    const prevMinClear = prevFeatures
      ? Math.min(
          prevFeatures.rawLeftFootClearanceRatio ?? lClear,
          prevFeatures.rawRightFootClearanceRatio ?? rClear,
        )
      : minClear

    const lAnkleLift = features.rawLeftAnkleLiftRatio ?? 0
    const rAnkleLift = features.rawRightAnkleLiftRatio ?? 0
    const lToeLift = features.rawLeftToeLiftRatio ?? 0
    const rToeLift = features.rawRightToeLiftRatio ?? 0

    const comUp = features.rawComUpRatio ?? 0
    const comGround = features.rawComGroundRatio ?? 0
    const comVy = features.comVerticalVelocityRatioPerSec
    const comVx = Math.abs(features.comHorizontalVelocityRatioPerSec)
    const knee = features.rawKneeAngleDeg ?? baseline.standingKneeAngleDeg
    const hip = features.rawHipAngleDeg ?? baseline.standingHipAngleDeg
    const footSpanDelta = Math.abs(
      (features.footSpanRatio ?? baseline.standingFootSpanRatio) - baseline.standingFootSpanRatio,
    )

    if (this.activeCycle) {
      this.activeCycle.confidenceSum += features.confidence
      this.activeCycle.confidenceCount += 1
      if (features.viewpoint === ViewpointKind.DIAGONAL) {
        this.activeCycle.viewpoint = ViewpointKind.DIAGONAL
      }
      this.activeCycle.maxFootSpanDeltaRatio = Math.max(
        this.activeCycle.maxFootSpanDeltaRatio,
        footSpanDelta,
      )
      if (
        comVx >= this.protocol.walkHorizontalSpeedRatioPerSec &&
        footSpanDelta >= this.protocol.walkFootSpanDeltaRatio
      ) {
        this.activeCycle.sawWalkingPattern = true
      }
      if (
        this.activeCycle.takeoffSnapshot &&
        this.phase !== VerticalJumpPhase.READY_STANDING
      ) {
        const drift = Math.abs(comGround - this.activeCycle.takeoffSnapshot.comGroundRatio)
        this.activeCycle.maxHorizontalDriftRatio = Math.max(
          this.activeCycle.maxHorizontalDriftRatio,
          drift,
        )
      }
    }

    // Wait for calm standing re-arm after completing/rejecting an attempt or tracking loss.
    if (this.phase === VerticalJumpPhase.READY_STANDING && this.awaitingStandingReArm) {
      const calmStanding =
        Math.abs(comUp) <= this.protocol.standingReArmComToleranceRatio &&
        maxClear <= this.protocol.standingReArmFootMaxRatio &&
        knee >= this.protocol.standingReArmKneeAngleDeg &&
        comVx < this.protocol.walkHorizontalSpeedRatioPerSec
      if (calmStanding) {
        this.standingReArmCount += 1
        if (this.standingReArmCount >= this.protocol.standingReArmDwellFrames) {
          this.awaitingStandingReArm = false
          this.standingReArmCount = 0
        }
      } else {
        this.standingReArmCount = 0
      }
      return null
    }

    if (
      this.phase === VerticalJumpPhase.READY_STANDING &&
      frame.timestampMs < this.cooldownUntilMs
    ) {
      return null
    }

    switch (this.phase) {
      case VerticalJumpPhase.READY_STANDING: {
        const kneeBent = knee <= baseline.standingKneeAngleDeg - this.protocol.prepKneeAngleDropDeg
        const comDropped = comUp <= -this.protocol.prepComDropRatio
        const calfLiftStarted =
          Math.min(lAnkleLift, rAnkleLift) >= this.protocol.calfRaiseAnkleLiftRatio * 0.85 &&
          Math.max(lToeLift, rToeLift) <= this.protocol.calfRaiseToeMaxLiftRatio &&
          minClear < this.protocol.takeoffFootClearanceRatio
        const singleFootStarted =
          maxClear >= this.protocol.singleFootClearanceRatio &&
          minClear <= this.protocol.singleFootPlantedMaxRatio
        const bothFeetLifted = minClear >= this.protocol.takeoffFootClearanceRatio

        if (bothFeetLifted && comUp >= this.protocol.takeoffMinComRiseRatio * 0.6) {
          const cycle = this.createCycle(frame.timestampMs, comGround, features, false)
          cycle.leftTakeoffTsMs = interpolateThresholdCrossingMs(
            prevTimestampMs,
            prevLClear,
            frame.timestampMs,
            lClear,
            this.protocol.takeoffFootClearanceRatio,
            'rising',
          )
          cycle.rightTakeoffTsMs = interpolateThresholdCrossingMs(
            prevTimestampMs,
            prevRClear,
            frame.timestampMs,
            rClear,
            this.protocol.takeoffFootClearanceRatio,
            'rising',
          )
          cycle.takeoffFrameStepMs = frameStepMs
          cycle.takeoffConfirmCount = 1
          cycle.takeoffSnapshot = {
            kneeAngleDeg: knee,
            hipAngleDeg: hip,
            comUpRatio: comUp,
            leftFootUpRatio: lClear,
            rightFootUpRatio: rClear,
            comGroundRatio: comGround,
            minFootVis: features.minFootVis,
          }
          cycle.takeoffPose = extractCompactPose(landmarks)
          this.activeCycle = cycle
          this.phase = VerticalJumpPhase.TAKEOFF_CANDIDATE
          if (frameStepMs > 65 && comUp >= this.protocol.takeoffMinComRiseRatio) {
            this.enterFlight(cycle, frame.timestampMs, landmarks, features, lClear, rClear, comUp, comGround, knee, hip)
          }
          return null
        }

        if (singleFootStarted) {
          const cycle = this.createCycle(frame.timestampMs, comGround, features, false)
          if (lClear >= this.protocol.takeoffFootClearanceRatio) {
            cycle.leftTakeoffTsMs = interpolateThresholdCrossingMs(
              prevTimestampMs,
              prevLClear,
              frame.timestampMs,
              lClear,
              this.protocol.takeoffFootClearanceRatio,
              'rising',
            )
          }
          if (rClear >= this.protocol.takeoffFootClearanceRatio) {
            cycle.rightTakeoffTsMs = interpolateThresholdCrossingMs(
              prevTimestampMs,
              prevRClear,
              frame.timestampMs,
              rClear,
              this.protocol.takeoffFootClearanceRatio,
              'rising',
            )
          }
          cycle.takeoffFrameStepMs = frameStepMs
          cycle.singleFootFrames = 1
          this.activeCycle = cycle
          this.phase = VerticalJumpPhase.TAKEOFF_CANDIDATE
          return null
        }

        if (kneeBent || comDropped || calfLiftStarted) {
          const cycle = this.createCycle(
            frame.timestampMs,
            comGround,
            features,
            kneeBent || comDropped,
          )
          cycle.minPrepComUpRatio = Math.min(0, comUp)
          cycle.minPrepKneeAngleDeg = knee
          if (calfLiftStarted) cycle.sawCalfRaisePeak = true
          this.activeCycle = cycle
          this.phase = VerticalJumpPhase.PREPARATION
        }
        return null
      }

      case VerticalJumpPhase.PREPARATION: {
        const cycle = this.activeCycle!
        cycle.minPrepComUpRatio = Math.min(cycle.minPrepComUpRatio, comUp)
        cycle.minPrepKneeAngleDeg = Math.min(cycle.minPrepKneeAngleDeg, knee)
        if (
          knee <= baseline.standingKneeAngleDeg - this.protocol.prepKneeAngleDropDeg ||
          comUp <= -this.protocol.prepComDropRatio
        ) {
          cycle.enteredFromKneeBend = true
        }

        const isCalfPose =
          Math.min(lAnkleLift, rAnkleLift) >= this.protocol.calfRaiseAnkleLiftRatio &&
          Math.max(lToeLift, rToeLift) <= this.protocol.calfRaiseToeMaxLiftRatio &&
          minClear < this.protocol.takeoffFootClearanceRatio
        if (isCalfPose) {
          cycle.sawCalfRaisePeak = true
        }

        if (cycle.leftTakeoffTsMs === null && lClear >= this.protocol.takeoffFootClearanceRatio) {
          cycle.leftTakeoffTsMs = interpolateThresholdCrossingMs(
            prevTimestampMs,
            prevLClear,
            frame.timestampMs,
            lClear,
            this.protocol.takeoffFootClearanceRatio,
            'rising',
          )
          cycle.takeoffFrameStepMs = frameStepMs
        }
        if (cycle.rightTakeoffTsMs === null && rClear >= this.protocol.takeoffFootClearanceRatio) {
          cycle.rightTakeoffTsMs = interpolateThresholdCrossingMs(
            prevTimestampMs,
            prevRClear,
            frame.timestampMs,
            rClear,
            this.protocol.takeoffFootClearanceRatio,
            'rising',
          )
          cycle.takeoffFrameStepMs = frameStepMs
        }

        const bothFeetCleared =
          cycle.leftTakeoffTsMs !== null &&
          cycle.rightTakeoffTsMs !== null &&
          minClear >= this.protocol.takeoffFootClearanceDropRatio &&
          comUp >= this.protocol.takeoffMinComRiseRatio &&
          (comVy >= this.protocol.takeoffMinComVelocityRatioPerSec ||
            comUp >= this.protocol.takeoffMinComRiseRatio * 1.4)

        const singleFootHop =
          maxClear >= this.protocol.singleFootClearanceRatio &&
          minClear <= this.protocol.singleFootPlantedMaxRatio

        if (bothFeetCleared) {
          cycle.takeoffConfirmCount = 1
          cycle.takeoffSnapshot = {
            kneeAngleDeg: knee,
            hipAngleDeg: hip,
            comUpRatio: comUp,
            leftFootUpRatio: lClear,
            rightFootUpRatio: rClear,
            comGroundRatio: comGround,
            minFootVis: features.minFootVis,
          }
          cycle.takeoffPose = extractCompactPose(landmarks)
          this.phase = VerticalJumpPhase.TAKEOFF_CANDIDATE
          if (frameStepMs > 65) {
            this.enterFlight(cycle, frame.timestampMs, landmarks, features, lClear, rClear, comUp, comGround, knee, hip)
          }
          return null
        }

        if (singleFootHop) {
          cycle.singleFootFrames += 1
          this.phase = VerticalJumpPhase.TAKEOFF_CANDIDATE
          return null
        }

        const backToStanding =
          cycle.leftTakeoffTsMs === null &&
          cycle.rightTakeoffTsMs === null &&
          comVy < 0.12 &&
          knee >= this.protocol.standingReArmKneeAngleDeg &&
          Math.abs(comUp) <= 0.045 &&
          Math.max(lAnkleLift, rAnkleLift) < this.protocol.calfRaiseAnkleLiftRatio * 0.6 &&
          maxClear <= this.protocol.standingReArmFootMaxRatio

        const elapsed = frame.timestampMs - cycle.startTimestampMs
        if (backToStanding) {
          if (cycle.prepReturnSinceMs === null) {
            cycle.prepReturnSinceMs = frame.timestampMs
          }
          if (frame.timestampMs - cycle.prepReturnSinceMs >= 180) {
            return this.resolveNoTakeoffAttempt(cycle, frame.timestampMs, landmarks)
          }
        } else {
          cycle.prepReturnSinceMs = null
          if (elapsed >= this.protocol.maxKneeBendNoTakeoffMs) {
            return this.resolveNoTakeoffAttempt(cycle, frame.timestampMs, landmarks)
          }
        }
        return null
      }

      case VerticalJumpPhase.TAKEOFF_CANDIDATE: {
        const cycle = this.activeCycle!
        if (cycle.leftTakeoffTsMs === null && lClear >= this.protocol.takeoffFootClearanceRatio) {
          cycle.leftTakeoffTsMs = interpolateThresholdCrossingMs(
            prevTimestampMs,
            prevLClear,
            frame.timestampMs,
            lClear,
            this.protocol.takeoffFootClearanceRatio,
            'rising',
          )
          cycle.takeoffFrameStepMs = Math.max(cycle.takeoffFrameStepMs, frameStepMs)
        }
        if (cycle.rightTakeoffTsMs === null && rClear >= this.protocol.takeoffFootClearanceRatio) {
          cycle.rightTakeoffTsMs = interpolateThresholdCrossingMs(
            prevTimestampMs,
            prevRClear,
            frame.timestampMs,
            rClear,
            this.protocol.takeoffFootClearanceRatio,
            'rising',
          )
          cycle.takeoffFrameStepMs = Math.max(cycle.takeoffFrameStepMs, frameStepMs)
        }

        const bothClearedNow =
          cycle.leftTakeoffTsMs !== null &&
          cycle.rightTakeoffTsMs !== null &&
          minClear >= this.protocol.takeoffFootClearanceDropRatio &&
          comUp >= this.protocol.takeoffMinComRiseRatio * 0.65

        if (bothClearedNow) {
          cycle.takeoffConfirmCount += 1
          const needed = frameStepMs > 65 ? 1 : this.protocol.takeoffConfirmFrames
          if (cycle.takeoffConfirmCount >= needed) {
            this.enterFlight(cycle, frame.timestampMs, landmarks, features, lClear, rClear, comUp, comGround, knee, hip)
          }
          return null
        }

        // Track single-foot lift returning to floor without bilateral takeoff.
        const oneFootAirborne =
          maxClear >= this.protocol.singleFootClearanceRatio &&
          minClear <= this.protocol.singleFootPlantedMaxRatio
        if (oneFootAirborne) {
          cycle.singleFootFrames += 1
          cycle.singleFootReturnFrames = 0
          return null
        }

        if (maxClear <= this.protocol.landingFootClearanceRatio) {
          cycle.singleFootReturnFrames += 1
          if (cycle.singleFootReturnFrames >= 2) {
            const elapsed = frame.timestampMs - cycle.startTimestampMs
            if (cycle.sawWalkingPattern || Math.abs(comGround - cycle.startComGroundRatio) >= 0.16) {
              cycle.faultTimestampMs = frame.timestampMs
              cycle.faultPose = extractCompactPose(landmarks)
              const event = this.emitAttempt(
                cycle,
                RepOutcome.REJECTED_REP,
                VerticalJumpReasonCode.STEP_OR_WALK_NOT_JUMP,
                frame.timestampMs,
              )
              this.finishCycleCleanup(frame.timestampMs, true)
              return event
            }
            if (cycle.singleFootFrames >= 2 && elapsed >= 140) {
              cycle.bilateralTakeoff = BilateralTakeoffQuality.SINGLE_FOOT
              cycle.faultTimestampMs = frame.timestampMs
              cycle.faultPose = extractCompactPose(landmarks)
              const event = this.emitAttempt(
                cycle,
                RepOutcome.REJECTED_REP,
                VerticalJumpReasonCode.SINGLE_FOOT_HOP,
                frame.timestampMs,
              )
              this.finishCycleCleanup(frame.timestampMs, true)
              return event
            }
            this.finishCycleCleanup(frame.timestampMs, false)
          }
        }
        return null
      }

      case VerticalJumpPhase.FLIGHT: {
        const cycle = this.activeCycle!
        cycle.flightFrameCount += 1
        cycle.maxFlightGapMs = Math.max(cycle.maxFlightGapMs, frameStepMs)
        cycle.minFlightFootVis = Math.min(cycle.minFlightFootVis, features.minFootVis)
        cycle.minFlightKneeAngleDeg = Math.min(cycle.minFlightKneeAngleDeg, knee)
        cycle.peakFootClearanceRatio = Math.max(cycle.peakFootClearanceRatio, minClear)

        if (comUp > cycle.peakComUpRatio) {
          cycle.peakComUpRatio = comUp
          cycle.apexTimestampMs = frame.timestampMs
          cycle.peakPose = extractCompactPose(landmarks)
        }

        const flightElapsed = frame.timestampMs - (cycle.takeoffTimestampMs ?? cycle.startTimestampMs)
        if (flightElapsed > this.protocol.maxFlightDurationMs + 400) {
          cycle.faultTimestampMs = frame.timestampMs
          cycle.faultPose = extractCompactPose(landmarks)
          const event = this.emitAttempt(
            cycle,
            RepOutcome.REJECTED_REP,
            VerticalJumpReasonCode.IMPLAUSIBLE_FLIGHT_DURATION,
            frame.timestampMs,
          )
          this.finishCycleCleanup(frame.timestampMs, true)
          return event
        }

        if (minClear <= this.protocol.landingFootClearanceRatio) {
          cycle.candidateLandingTsMs = interpolateThresholdCrossingMs(
            prevTimestampMs,
            prevMinClear,
            frame.timestampMs,
            minClear,
            this.protocol.landingFootClearanceRatio,
            'falling',
          )
          cycle.landingFrameStepMs = frameStepMs
          cycle.landingConfirmCount = 1
          cycle.landingSnapshot = {
            kneeAngleDeg: knee,
            hipAngleDeg: hip,
            comUpRatio: comUp,
            leftFootUpRatio: lClear,
            rightFootUpRatio: rClear,
            comGroundRatio: comGround,
            minFootVis: features.minFootVis,
          }
          cycle.landingPose = extractCompactPose(landmarks)
          this.phase = VerticalJumpPhase.LANDING_CANDIDATE
          const needed = frameStepMs > 65 ? 1 : this.protocol.landingConfirmFrames
          if (cycle.landingConfirmCount >= needed) {
            cycle.landingTimestampMs = cycle.candidateLandingTsMs
            cycle.landingValidatedAtMs = frame.timestampMs
            this.phase = VerticalJumpPhase.LANDING_VALIDATED
          }
        }
        return null
      }

      case VerticalJumpPhase.LANDING_CANDIDATE: {
        const cycle = this.activeCycle!
        // Single-frame glitch back into the air returns cleanly to FLIGHT.
        if (minClear > this.protocol.landingReHopClearanceRatio) {
          cycle.candidateLandingTsMs = null
          cycle.landingConfirmCount = 0
          cycle.flightFrameCount += 1
          cycle.maxFlightGapMs = Math.max(cycle.maxFlightGapMs, frameStepMs)
          this.phase = VerticalJumpPhase.FLIGHT
          return null
        }

        cycle.landingConfirmCount += 1
        const needed = frameStepMs > 65 ? 1 : this.protocol.landingConfirmFrames
        if (cycle.landingConfirmCount >= needed) {
          cycle.landingTimestampMs = cycle.candidateLandingTsMs ?? frame.timestampMs
          cycle.landingValidatedAtMs = frame.timestampMs
          this.phase = VerticalJumpPhase.LANDING_VALIDATED
        }
        return null
      }

      case VerticalJumpPhase.LANDING_VALIDATED: {
        const cycle = this.activeCycle!
        const sinceLanding = frame.timestampMs - (cycle.landingValidatedAtMs ?? frame.timestampMs)
        const landingDrift = cycle.landingSnapshot
          ? Math.abs(comGround - cycle.landingSnapshot.comGroundRatio)
          : 0

        // Re-hop bounce before stabilizing -> incomplete landing.
        if (
          sinceLanding >= 60 &&
          minClear > this.protocol.landingReHopClearanceRatio
        ) {
          cycle.faultTimestampMs = frame.timestampMs
          cycle.faultPose = extractCompactPose(landmarks)
          const event = this.emitAttempt(
            cycle,
            RepOutcome.REJECTED_REP,
            VerticalJumpReasonCode.INCOMPLETE_LANDING,
            frame.timestampMs,
          )
          this.finishCycleCleanup(frame.timestampMs, true)
          return event
        }

        if (landingDrift >= this.protocol.landingUnstableDriftRatio) {
          cycle.landingDriftUnstable = true
        }
        if (knee <= this.protocol.landingUnstableKneeCollapseDeg) {
          cycle.landingCollapsedUnstable = true
        }

        const stableReturn =
          sinceLanding >= this.protocol.landingStabilizeMinMs &&
          knee >= this.protocol.landingMinReturnKneeAngleDeg &&
          maxClear <= this.protocol.standingReArmFootMaxRatio * 1.6

        if (cycle.landingDriftUnstable || cycle.landingCollapsedUnstable) {
          if (sinceLanding >= this.protocol.landingStabilizeMinMs) {
            cycle.faultTimestampMs = frame.timestampMs
            cycle.faultPose = extractCompactPose(landmarks)
            const event = this.emitAttempt(
              cycle,
              RepOutcome.REJECTED_REP,
              VerticalJumpReasonCode.UNSTABLE_LANDING,
              frame.timestampMs,
            )
            this.finishCycleCleanup(frame.timestampMs, true)
            return event
          }
          return null
        }

        if (stableReturn) {
          return this.finalizeValidatedJump(cycle, frame.timestampMs, landmarks)
        }

        if (sinceLanding >= this.protocol.landingStallMs) {
          cycle.faultTimestampMs = frame.timestampMs
          cycle.faultPose = extractCompactPose(landmarks)
          const event = this.emitAttempt(
            cycle,
            RepOutcome.REJECTED_REP,
            VerticalJumpReasonCode.INCOMPLETE_LANDING,
            frame.timestampMs,
          )
          this.finishCycleCleanup(frame.timestampMs, true)
          return event
        }
        return null
      }

      default:
        return null
    }
  }

  private createCycle(
    startTimestampMs: number,
    startComGroundRatio: number,
    features: VerticalJumpFeatures,
    enteredFromKneeBend: boolean,
  ): ActiveJumpCycle {
    return {
      startTimestampMs,
      startComGroundRatio,
      startFootSpanRatio: features.footSpanRatio ?? this.baseline?.standingFootSpanRatio ?? 0,
      enteredFromKneeBend,
      minPrepComUpRatio: 0,
      minPrepKneeAngleDeg: features.rawKneeAngleDeg ?? 180,
      sawCalfRaisePeak: false,
      sawWalkingPattern: false,
      maxFootSpanDeltaRatio: 0,
      leftTakeoffTsMs: null,
      rightTakeoffTsMs: null,
      takeoffFrameStepMs: 33.3,
      takeoffConfirmCount: 0,
      singleFootFrames: 0,
      singleFootReturnFrames: 0,
      prepReturnSinceMs: null,
      takeoffTimestampMs: null,
      bilateralTakeoff: BilateralTakeoffQuality.UNKNOWN,
      takeoffStaggerMs: null,
      takeoffSnapshot: null,
      takeoffPose: null,
      flightFrameCount: 0,
      maxFlightGapMs: 0,
      peakComUpRatio: 0,
      peakFootClearanceRatio: 0,
      apexTimestampMs: startTimestampMs,
      peakPose: null,
      minFlightKneeAngleDeg: 180,
      minFlightFootVis: features.minFootVis,
      maxHorizontalDriftRatio: 0,
      candidateLandingTsMs: null,
      landingFrameStepMs: 33.3,
      landingConfirmCount: 0,
      landingTimestampMs: null,
      landingSnapshot: null,
      landingPose: null,
      landingValidatedAtMs: null,
      landingCollapsedUnstable: false,
      landingDriftUnstable: false,
      hadTrackingBridge: false,
      confidenceSum: features.confidence,
      confidenceCount: 1,
      viewpoint: features.viewpoint,
      faultTimestampMs: null,
      faultPose: null,
      trackingLossEndTimestampMs: null,
      unscoredReason: null,
    }
  }

  private enterFlight(
    cycle: ActiveJumpCycle,
    tsMs: number,
    landmarks: readonly Point3D[],
    features: VerticalJumpFeatures,
    lClear: number,
    rClear: number,
    comUp: number,
    comGround: number,
    knee: number,
    hip: number,
  ): void {
    const lTs = cycle.leftTakeoffTsMs ?? tsMs
    const rTs = cycle.rightTakeoffTsMs ?? tsMs
    const staggerMs = Math.abs(lTs - rTs)
    cycle.takeoffStaggerMs = Math.round(staggerMs)
    // True full-body flight begins when the last foot leaves the floor.
    cycle.takeoffTimestampMs = Math.max(lTs, rTs)
    cycle.bilateralTakeoff =
      staggerMs <= this.protocol.slightStaggerTakeoffDeltaMs
        ? BilateralTakeoffQuality.BILATERAL_SYNC
        : staggerMs <= this.protocol.maxUnevenTakeoffDeltaMs
          ? BilateralTakeoffQuality.SLIGHT_STAGGER
          : BilateralTakeoffQuality.UNEVEN

    if (!cycle.takeoffSnapshot) {
      cycle.takeoffSnapshot = {
        kneeAngleDeg: knee,
        hipAngleDeg: hip,
        comUpRatio: comUp,
        leftFootUpRatio: lClear,
        rightFootUpRatio: rClear,
        comGroundRatio: comGround,
        minFootVis: features.minFootVis,
      }
      cycle.takeoffPose = extractCompactPose(landmarks)
    }
    cycle.flightFrameCount = 1
    cycle.maxFlightGapMs = 0
    cycle.peakComUpRatio = Math.max(0, comUp)
    cycle.peakFootClearanceRatio = Math.min(lClear, rClear)
    cycle.apexTimestampMs = tsMs
    cycle.peakPose = extractCompactPose(landmarks)
    cycle.minFlightKneeAngleDeg = knee
    cycle.minFlightFootVis = features.minFootVis
    this.phase = VerticalJumpPhase.FLIGHT
  }

  private resolveNoTakeoffAttempt(
    cycle: ActiveJumpCycle,
    tsMs: number,
    landmarks: readonly Point3D[],
  ): VerticalJumpAttemptRecord | null {
    const elapsed = tsMs - cycle.startTimestampMs
    if (elapsed < this.protocol.minAttemptDurationMs) {
      this.finishCycleCleanup(tsMs, false)
      return null
    }
    cycle.faultTimestampMs = tsMs
    cycle.faultPose = extractCompactPose(landmarks)
    let reason: VerticalJumpReasonCode
    if (cycle.sawCalfRaisePeak && !cycle.enteredFromKneeBend) {
      reason = VerticalJumpReasonCode.CALF_RAISE_NO_TAKEOFF
    } else if (cycle.sawWalkingPattern) {
      reason = VerticalJumpReasonCode.STEP_OR_WALK_NOT_JUMP
    } else if (cycle.enteredFromKneeBend) {
      reason = VerticalJumpReasonCode.KNEE_BEND_NO_TAKEOFF
    } else {
      this.finishCycleCleanup(tsMs, false)
      return null
    }
    const event = this.emitAttempt(cycle, RepOutcome.REJECTED_REP, reason, tsMs)
    this.finishCycleCleanup(tsMs, true)
    return event
  }

  private finalizeValidatedJump(
    cycle: ActiveJumpCycle,
    completionTsMs: number,
    landmarks: readonly Point3D[],
  ): VerticalJumpAttemptRecord {
    const takeoffTs = cycle.takeoffTimestampMs ?? cycle.startTimestampMs
    const landingTs = cycle.landingTimestampMs ?? completionTsMs
    const flightDurationMs = Math.max(0, landingTs - takeoffTs)

    // Strict rejection priority before accepting a flight-time jump height.
    if (
      flightDurationMs < this.protocol.minFlightDurationMs ||
      flightDurationMs > this.protocol.maxFlightDurationMs
    ) {
      cycle.faultTimestampMs = landingTs
      cycle.faultPose = extractCompactPose(landmarks)
      const event = this.emitAttempt(
        cycle,
        RepOutcome.REJECTED_REP,
        VerticalJumpReasonCode.IMPLAUSIBLE_FLIGHT_DURATION,
        completionTsMs,
      )
      this.finishCycleCleanup(completionTsMs, true)
      return event
    }

    if (cycle.bilateralTakeoff === BilateralTakeoffQuality.UNEVEN) {
      cycle.faultTimestampMs = takeoffTs
      cycle.faultPose = cycle.takeoffPose
      const event = this.emitAttempt(
        cycle,
        RepOutcome.REJECTED_REP,
        VerticalJumpReasonCode.UNEVEN_TAKEOFF,
        completionTsMs,
      )
      this.finishCycleCleanup(completionTsMs, true)
      return event
    }

    if (cycle.sawWalkingPattern) {
      cycle.faultTimestampMs = completionTsMs
      cycle.faultPose = extractCompactPose(landmarks)
      const event = this.emitAttempt(
        cycle,
        RepOutcome.REJECTED_REP,
        VerticalJumpReasonCode.STEP_OR_WALK_NOT_JUMP,
        completionTsMs,
      )
      this.finishCycleCleanup(completionTsMs, true)
      return event
    }

    if (cycle.minFlightKneeAngleDeg < this.protocol.tuckJumpKneeAngleDeg) {
      cycle.faultTimestampMs = cycle.apexTimestampMs
      cycle.faultPose = cycle.peakPose
      const event = this.emitAttempt(
        cycle,
        RepOutcome.REJECTED_REP,
        VerticalJumpReasonCode.TUCK_JUMP,
        completionTsMs,
      )
      this.finishCycleCleanup(completionTsMs, true)
      return event
    }

    if (cycle.maxHorizontalDriftRatio > this.protocol.maxHorizontalDriftRatio) {
      cycle.faultTimestampMs = landingTs
      cycle.faultPose = cycle.landingPose
      const event = this.emitAttempt(
        cycle,
        RepOutcome.REJECTED_REP,
        VerticalJumpReasonCode.EXCESSIVE_HORIZONTAL_DRIFT,
        completionTsMs,
      )
      this.finishCycleCleanup(completionTsMs, true)
      return event
    }

    const toSnap = cycle.takeoffSnapshot
    const laSnap = cycle.landingSnapshot
    if (toSnap && laSnap) {
      const kneeDiff = Math.abs(toSnap.kneeAngleDeg - laSnap.kneeAngleDeg)
      const hipDiff = Math.abs(toSnap.hipAngleDeg - laSnap.hipAngleDeg)
      const comDiff = Math.abs(laSnap.comUpRatio - toSnap.comUpRatio)
      if (
        kneeDiff > this.protocol.postureRejectKneeDiffDeg ||
        hipDiff > this.protocol.postureRejectHipDiffDeg ||
        comDiff > this.protocol.postureRejectComDiffRatio
      ) {
        cycle.faultTimestampMs = landingTs
        cycle.faultPose = cycle.landingPose
        const event = this.emitAttempt(
          cycle,
          RepOutcome.REJECTED_REP,
          VerticalJumpReasonCode.UNEQUAL_TAKEOFF_LANDING_POSTURE,
          completionTsMs,
          undefined,
          { equalHeightAssumed: false },
        )
        this.finishCycleCleanup(completionTsMs, true)
        return event
      }
    }

    const estimate = estimateJumpUncertaintyAndConfidence({
      flightDurationMs,
      flightFrameCount: cycle.flightFrameCount,
      maxFlightGapMs: cycle.maxFlightGapMs,
      takeoffFrameStepMs: cycle.takeoffFrameStepMs,
      landingFrameStepMs: cycle.landingFrameStepMs,
      takeoffKneeAngleDeg: toSnap?.kneeAngleDeg ?? 175,
      landingKneeAngleDeg: laSnap?.kneeAngleDeg ?? 175,
      takeoffHipAngleDeg: toSnap?.hipAngleDeg ?? 175,
      landingHipAngleDeg: laSnap?.hipAngleDeg ?? 175,
      takeoffComUpRatio: toSnap?.comUpRatio ?? 0,
      landingComUpRatio: laSnap?.comUpRatio ?? 0,
      cameraTiltDeg: this.baseline?.cameraTiltDeg ?? 0,
      viewpoint: cycle.viewpoint,
      minFlightFootVis: cycle.minFlightFootVis,
      horizontalDriftRatio: cycle.maxHorizontalDriftRatio,
      slightStaggerTakeoff:
        cycle.bilateralTakeoff === BilateralTakeoffQuality.SLIGHT_STAGGER,
      hadTrackingBridge: cycle.hadTrackingBridge,
      minFlightFrames: this.protocol.minFlightFrames,
      maxAllowedFlightGapMs: this.protocol.maxFlightFrameGapMs,
      lowFpsFrameGapMs: this.protocol.lowFpsFrameGapMs,
      postureWarnKneeDiffDeg: this.protocol.postureWarnKneeDiffDeg,
      postureWarnHipDiffDeg: this.protocol.postureWarnHipDiffDeg,
      postureWarnComDiffRatio: this.protocol.postureWarnComDiffRatio,
      minPlausibleFlightMs: this.protocol.minFlightDurationMs,
      maxPlausibleFlightMs: this.protocol.maxFlightDurationMs,
    })

    if (
      estimate.confidenceTier === JumpHeightConfidence.UNSCORED ||
      estimate.estimatedHeightCm === null
    ) {
      cycle.faultTimestampMs = cycle.apexTimestampMs
      cycle.faultPose = cycle.peakPose
      const event = this.emitAttempt(
        cycle,
        RepOutcome.UNSCORED_TRACKING_LOSS,
        VerticalJumpReasonCode.INSUFFICIENT_FRAME_RATE,
        completionTsMs,
        'INSUFFICIENT_TEMPORAL_EVIDENCE',
        {
          limitingFactors: estimate.limitingFactors,
          equalHeightAssumed: estimate.equalHeightAssumed,
        },
      )
      this.finishCycleCleanup(completionTsMs, true)
      return event
    }

    const event = this.emitAttempt(
      cycle,
      RepOutcome.ACCEPTED_REP,
      VerticalJumpReasonCode.VALID_VERTICAL_JUMP,
      completionTsMs,
      undefined,
      {
        estimatedHeightCm: estimate.estimatedHeightCm,
        uncertaintyCm: estimate.uncertaintyCm,
        confidenceTier: estimate.confidenceTier,
        limitingFactors: estimate.limitingFactors,
        equalHeightAssumed: estimate.equalHeightAssumed,
      },
    )
    this.finishCycleCleanup(completionTsMs, true)
    return event
  }

  private emitAttempt(
    cycle: ActiveJumpCycle,
    outcome: RepOutcome,
    reasonCode: VerticalJumpReasonCode,
    completionTsMs: number,
    unscoredReason?: UnscoredEvidenceReason,
    scoredMeta?: {
      estimatedHeightCm?: number | null
      uncertaintyCm?: number | null
      confidenceTier?: JumpHeightConfidence
      limitingFactors?: readonly import('./verticalJumpTypes').JumpLimitingFactor[]
      equalHeightAssumed?: boolean
    },
  ): VerticalJumpAttemptRecord {
    const seq = this.history.length + 1
    const durationMs = Math.max(0, Math.round(completionTsMs - cycle.startTimestampMs))
    const flightDurationMs =
      cycle.takeoffTimestampMs !== null && cycle.landingTimestampMs !== null
        ? Math.max(0, Math.round(cycle.landingTimestampMs - cycle.takeoffTimestampMs))
        : null
    const meanConfidence =
      cycle.confidenceCount > 0 ? round3(cycle.confidenceSum / cycle.confidenceCount) : 0
    const estimatedHeightCm =
      outcome === RepOutcome.ACCEPTED_REP ? (scoredMeta?.estimatedHeightCm ?? null) : null
    const uncertaintyCm =
      outcome === RepOutcome.ACCEPTED_REP ? (scoredMeta?.uncertaintyCm ?? null) : null
    const confidenceTier =
      outcome === RepOutcome.ACCEPTED_REP
        ? (scoredMeta?.confidenceTier ?? JumpHeightConfidence.LOW)
        : JumpHeightConfidence.UNSCORED
    const limitingFactors = scoredMeta?.limitingFactors ?? []
    const equalHeightAssumed = scoredMeta?.equalHeightAssumed ?? false

    const apexTimestampMs =
      cycle.takeoffTimestampMs !== null &&
      !(
        reasonCode === VerticalJumpReasonCode.TRACKING_LOSS_ABORT &&
        cycle.landingTimestampMs === null
      )
        ? cycle.apexTimestampMs
        : null

    const record: VerticalJumpAttemptRecord = {
      exerciseId: 'vertical_jump',
      seq,
      outcome,
      reasonCode,
      durationMs,
      estimatedHeightCm,
      uncertaintyCm,
      flightDurationMs,
      peakComDisplacementRatio: round3(Math.max(0, cycle.peakComUpRatio)),
      peakFootClearanceRatio: round3(Math.max(0, cycle.peakFootClearanceRatio)),
      horizontalDriftRatio: round3(Math.max(0, cycle.maxHorizontalDriftRatio)),
      minFlightKneeAngleDeg:
        cycle.takeoffTimestampMs !== null ? Math.round(cycle.minFlightKneeAngleDeg * 10) / 10 : null,
      takeoffKneeAngleDeg: cycle.takeoffSnapshot
        ? Math.round(cycle.takeoffSnapshot.kneeAngleDeg * 10) / 10
        : null,
      landingKneeAngleDeg: cycle.landingSnapshot
        ? Math.round(cycle.landingSnapshot.kneeAngleDeg * 10) / 10
        : null,
      takeoffHipAngleDeg: cycle.takeoffSnapshot
        ? Math.round(cycle.takeoffSnapshot.hipAngleDeg * 10) / 10
        : null,
      landingHipAngleDeg: cycle.landingSnapshot
        ? Math.round(cycle.landingSnapshot.hipAngleDeg * 10) / 10
        : null,
      takeoffTimestampMs: cycle.takeoffTimestampMs,
      apexTimestampMs,
      landingTimestampMs: cycle.landingTimestampMs,
      bilateralTakeoff: cycle.bilateralTakeoff,
      takeoffStaggerMs: cycle.takeoffStaggerMs,
      confidenceTier,
      limitingFactors,
      equalHeightAssumed,
      meanConfidence,
      viewpoint: cycle.viewpoint,
      timestampMs: completionTsMs,
      evidence: {
        attemptId: `vjump-${seq}-${Math.round(completionTsMs)}`,
        startTimestampMs: cycle.startTimestampMs,
        takeoffTimestampMs: cycle.takeoffTimestampMs,
        apexTimestampMs,
        landingTimestampMs: cycle.landingTimestampMs,
        completionTimestampMs: completionTsMs,
        faultTimestampMs: cycle.faultTimestampMs,
        durationMs,
        flightDurationMs,
        landmarkConfidence: meanConfidence,
        outcome,
        availability: this.evidenceAvailability,
        reasonCode,
        estimatedHeightCm,
        uncertaintyCm,
        confidenceTier,
        limitingFactors,
        equalHeightAssumed,
        peakSelectionReason:
          cycle.takeoffTimestampMs !== null
            ? EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST
            : EvidenceSelectionReason.INSUFFICIENT_TEMPORAL_EVIDENCE,
        faultSelectionReason:
          outcome === RepOutcome.REJECTED_REP
            ? EvidenceSelectionReason.POSTURE_OR_FOOT_DRIFT_ONSET
            : outcome === RepOutcome.UNSCORED_TRACKING_LOSS
              ? EvidenceSelectionReason.TRACKING_LOSS_ONSET
              : null,
        unscoredReason: unscoredReason ?? null,
        trackingLossEndTimestampMs: cycle.trackingLossEndTimestampMs,
        maxDepthPose: cycle.peakPose ?? undefined,
        faultPose: cycle.faultPose,
        takeoffPose: cycle.takeoffPose,
        landingPose: cycle.landingPose,
      },
    }

    this.history.push(record)
    this.lastAttempt = record
    if (outcome === RepOutcome.ACCEPTED_REP) {
      this.validReps += 1
      if (estimatedHeightCm !== null) {
        this.bestHeightCm =
          this.bestHeightCm === null
            ? estimatedHeightCm
            : Math.max(this.bestHeightCm, estimatedHeightCm)
      }
    } else if (outcome === RepOutcome.REJECTED_REP) {
      this.invalidReps += 1
    } else {
      this.unscoredCount += 1
    }
    return record
  }

  private finishCycleCleanup(tsMs: number, requireReArm: boolean): void {
    this.activeCycle = null
    this.phase = VerticalJumpPhase.READY_STANDING
    if (requireReArm) {
      this.awaitingStandingReArm = true
      this.standingReArmCount = 0
      this.cooldownUntilMs = tsMs + this.protocol.interAttemptCooldownMs
    }
  }

  private buildStepResult(
    readiness: ReturnType<typeof evaluateVerticalJumpReadinessDetailed>['readiness'],
    features: VerticalJumpFeatures,
    event: VerticalJumpAttemptRecord | null,
  ): VerticalJumpStepResult {
    const cycleProgress =
      this.phase === VerticalJumpPhase.FLIGHT
        ? 0.75
        : this.phase === VerticalJumpPhase.LANDING_CANDIDATE
          ? 0.9
          : this.phase === VerticalJumpPhase.LANDING_VALIDATED
            ? 1.0
            : this.phase === VerticalJumpPhase.TAKEOFF_CANDIDATE
              ? 0.4
              : this.phase === VerticalJumpPhase.PREPARATION
                ? 0.2
                : 0

    const liveFlightDurationMs =
      this.activeCycle &&
      this.activeCycle.takeoffTimestampMs !== null &&
      this.lastTimestampMs !== null &&
      (this.phase === VerticalJumpPhase.FLIGHT ||
        this.phase === VerticalJumpPhase.LANDING_CANDIDATE)
        ? Math.max(0, Math.round(this.lastTimestampMs - this.activeCycle.takeoffTimestampMs))
        : null

    return {
      phase: this.phase,
      validReps: this.validReps,
      invalidReps: this.invalidReps,
      unscoredCount: this.unscoredCount,
      calibrationProgress: this.calibrationProgress,
      baseline: this.baseline,
      cycleProgress,
      confidence: features.confidence,
      readiness,
      trackingPausedReason: this.trackingPausedReason,
      measurements: {
        exerciseId: 'vertical_jump',
        comUpRatio: features.comUpRatio,
        leftFootClearanceRatio: features.leftFootClearanceRatio,
        rightFootClearanceRatio: features.rightFootClearanceRatio,
        kneeAngleDeg: features.kneeAngleDeg,
        hipAngleDeg: features.hipAngleDeg,
        comVerticalVelocityRatioPerSec: features.comVerticalVelocityRatioPerSec,
        liveFlightDurationMs,
        lastEstimatedHeightCm: this.lastAttempt?.estimatedHeightCm ?? null,
        lastUncertaintyCm: this.lastAttempt?.uncertaintyCm ?? null,
        lastConfidenceTier: this.lastAttempt?.confidenceTier ?? null,
        bestEstimatedHeightCm: this.bestHeightCm,
        cameraTiltDeg: this.baseline?.cameraTiltDeg ?? features.cameraTiltDeg,
        viewpoint: features.viewpoint,
        calibrationBlockReason: this.lastBlockReason,
      },
      event,
    }
  }
}
