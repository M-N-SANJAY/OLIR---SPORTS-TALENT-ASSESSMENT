import { evaluateCameraReadiness } from '../../cv/cameraReadiness'
import { SquatFeatureExtractor } from '../../cv/featureExtractor'
import {
  ActiveLeg,
  BLAZEPOSE,
  DepthQuality,
  DepthTier,
  EvidenceAvailability,
  EvidenceSelectionReason,
  RepOutcome,
  RepReasonCode,
  SquatPhase,
  ViewpointKind,
  type CompactPoseJoint,
  type ExerciseProtocolConfig,
  type Point3D,
  type PoseFrameInput,
  type RepAttemptRecord,
  type SquatStepResult,
  type StandingBaseline,
  type TempoCoachingNote,
  type UnscoredEvidenceReason,
} from '../types'
import { DEFAULT_SQUAT_PROTOCOL } from './squatProtocol'

const CORE_POSE_INDICES: readonly number[] = [
  BLAZEPOSE.NOSE,
  BLAZEPOSE.LEFT_SHOULDER,
  BLAZEPOSE.RIGHT_SHOULDER,
  BLAZEPOSE.LEFT_HIP,
  BLAZEPOSE.RIGHT_HIP,
  BLAZEPOSE.LEFT_KNEE,
  BLAZEPOSE.RIGHT_KNEE,
  BLAZEPOSE.LEFT_ANKLE,
  BLAZEPOSE.RIGHT_ANKLE,
]

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function secondSmallest(values: readonly number[]): number {
  if (values.length === 0) return 1
  const sorted = [...values].sort((a, b) => a - b)
  return sorted.length >= 2 ? sorted[1] : sorted[0]
}

function extractCompactPose(landmarks: readonly Point3D[]): CompactPoseJoint[] {
  if (landmarks.length <= BLAZEPOSE.RIGHT_ANKLE) return []
  const joints: CompactPoseJoint[] = []
  for (const idx of CORE_POSE_INDICES) {
    const p = landmarks[idx]
    if (!p) continue
    joints.push({
      idx,
      x: Math.round(p.x * 10_000) / 10_000,
      y: Math.round(p.y * 10_000) / 10_000,
      vis: Math.round(clamp(p.visibility ?? 1, 0, 1) * 1000) / 1000,
    })
  }
  return joints
}

interface ActiveCycle {
  startMs: number
  startAnkleY: number
  bottomValidatedMs: number | null
  maxDepthMs: number
  ascentStartMs: number | null
  firstFaultMs: number | null
  minAngleDeg: number
  minDescentRatio: number
  minRawRatio2d: number
  minRawAngleDeg: number
  angleSamples: number[]
  ratio2dSamples: number[]
  effRatioSamples: number[]
  maxDepthPose: readonly CompactPoseJoint[]
  maxDepthConf: number
  maxAscentMs: number | null
  maxAscentPose: readonly CompactPoseJoint[]
  maxAscentConf: number
  firstFaultPose: readonly CompactPoseJoint[] | null
  firstFaultConf: number | null
  bottomDwellFrames: number
  bottomDwellStartMs: number | null
  hadBottomValidated: boolean
  isBelowParallel: boolean
  shallowReversalFrames: number
  shallowReversalStartMs: number | null
  ascentConfirmFrames: number
  ascentConfirmStartMs: number | null
  reDescentDwellFrames: number
  reDescentStartMs: number | null
  postureBrokenFrames: number
  ankleDriftFrames: number
  confidenceSum: number
  sampleCount: number
  maxAscentAngleDeg: number
  maxAscentRatio: number
  standingDwellFrames: number
  standingDwellStartMs: number | null
  viewpoint: ViewpointKind
  prevDescentRatio: number
}

interface EventEvidenceInput {
  startMs: number
  bottomValidatedMs: number | null
  maxDepthMs: number
  ascentStartMs: number | null
  faultMs: number | null
  tempoNote?: TempoCoachingNote
  depthQuality?: DepthQuality
  effectiveMinDescentRatio?: number
  targetDepthRatio?: number
  maxDepthSelectionReason?: EvidenceSelectionReason
  faultSelectionReason?: EvidenceSelectionReason | null
  unscoredReason?: UnscoredEvidenceReason | null
  trackingLossEndMs?: number | null
  maxDepthFrameConf?: number
  faultFrameConf?: number | null
  maxDepthPose?: readonly CompactPoseJoint[]
  faultPose?: readonly CompactPoseJoint[] | null
  calibratedSpan?: number
}

function isInFlightPhase(phase: SquatPhase): boolean {
  return (
    phase === SquatPhase.DESCENDING ||
    phase === SquatPhase.BOTTOM_VALIDATED ||
    phase === SquatPhase.ASCENDING ||
    phase === SquatPhase.COMPLETION_VALIDATION
  )
}

/**
 * Pure deterministic temporal Squat state machine.
 * Zero DOM/browser/network dependencies — directly unit-testable in Vitest.
 */
export class SquatStateMachine {
  private readonly config: ExerciseProtocolConfig
  private readonly extractor: SquatFeatureExtractor
  private phase: SquatPhase
  private baseline: StandingBaseline | null
  private calibAngles: number[]
  private calibSpans: number[]
  private calibWorldSpans: number[]
  private calibShins: number[]
  private calibAnkleYs: number[]
  private calibStartMs: number | null
  private validReps: number
  private invalidReps: number
  private unscoredCount: number
  private seqCounter: number
  private lastAcceptedAtMs: number
  private activeCycle: ActiveCycle | null
  private pausedFromPhase: SquatPhase | null
  private pauseStartedAtMs: number | null
  private pauseOnsetPose: readonly CompactPoseJoint[] | null
  private pauseOnsetConf: number | null
  private pausedEmittedAbort: boolean
  private pausedReason: 'LOW_CONFIDENCE' | 'OUT_OF_FRAME' | 'SECOND_PERSON' | 'LOW_LIGHT' | null
  private awaitingInitialStanding: boolean
  private initialStandingDwell: number
  private initialStandingStartMs: number | null
  private awaitingStandingReArm: boolean
  private reArmStandingDwell: number
  private reArmStartMs: number | null
  private scoringStartTimestampMs: number | null
  private lastFrameTimestampMs: number | null
  private lastStepResult: SquatStepResult | null
  private firstFrameTimestampMs: number | null
  private evidenceAvailability: EvidenceAvailability
  private history: RepAttemptRecord[]

  constructor(config: ExerciseProtocolConfig = DEFAULT_SQUAT_PROTOCOL) {
    this.config = config
    this.extractor = new SquatFeatureExtractor({ minVisibility: config.minVisibility })
    this.phase = SquatPhase.UNREADY
    this.baseline = null
    this.calibAngles = []
    this.calibSpans = []
    this.calibWorldSpans = []
    this.calibShins = []
    this.calibAnkleYs = []
    this.calibStartMs = null
    this.validReps = 0
    this.invalidReps = 0
    this.unscoredCount = 0
    this.seqCounter = 0
    this.lastAcceptedAtMs = Number.NEGATIVE_INFINITY
    this.activeCycle = null
    this.pausedFromPhase = null
    this.pauseStartedAtMs = null
    this.pauseOnsetPose = null
    this.pauseOnsetConf = null
    this.pausedEmittedAbort = false
    this.pausedReason = null
    this.awaitingInitialStanding = false
    this.initialStandingDwell = 0
    this.initialStandingStartMs = null
    this.awaitingStandingReArm = false
    this.reArmStandingDwell = 0
    this.reArmStartMs = null
    this.scoringStartTimestampMs = null
    this.lastFrameTimestampMs = null
    this.lastStepResult = null
    this.firstFrameTimestampMs = null
    this.evidenceAvailability = EvidenceAvailability.TIMESTAMPS_ONLY
    this.history = []
  }

  getHistory(): readonly RepAttemptRecord[] {
    return this.history
  }

  getCounts(): { validReps: number; invalidReps: number; unscoredCount: number } {
    return {
      validReps: this.validReps,
      invalidReps: this.invalidReps,
      unscoredCount: this.unscoredCount,
    }
  }

  getBaseline(): StandingBaseline | null {
    return this.baseline
  }

  getPhase(): SquatPhase {
    return this.phase
  }

  resetAll(): void {
    this.extractor.reset()
    this.phase = SquatPhase.UNREADY
    this.baseline = null
    this.clearCalibration()
    this.validReps = 0
    this.invalidReps = 0
    this.unscoredCount = 0
    this.seqCounter = 0
    this.lastAcceptedAtMs = Number.NEGATIVE_INFINITY
    this.activeCycle = null
    this.pausedFromPhase = null
    this.pauseStartedAtMs = null
    this.pauseOnsetPose = null
    this.pauseOnsetConf = null
    this.pausedEmittedAbort = false
    this.pausedReason = null
    this.awaitingInitialStanding = false
    this.initialStandingDwell = 0
    this.initialStandingStartMs = null
    this.awaitingStandingReArm = false
    this.reArmStandingDwell = 0
    this.reArmStartMs = null
    this.scoringStartTimestampMs = null
    this.lastFrameTimestampMs = null
    this.lastStepResult = null
    this.firstFrameTimestampMs = null
    this.evidenceAvailability = EvidenceAvailability.TIMESTAMPS_ONLY
    this.history = []
  }

  recalibrate(): void {
    this.extractor.reset()
    this.baseline = null
    this.clearCalibration()
    this.activeCycle = null
    this.pausedFromPhase = null
    this.pauseStartedAtMs = null
    this.pauseOnsetPose = null
    this.pauseOnsetConf = null
    this.pausedEmittedAbort = false
    this.pausedReason = null
    this.awaitingInitialStanding = false
    this.initialStandingDwell = 0
    this.initialStandingStartMs = null
    this.awaitingStandingReArm = false
    this.reArmStandingDwell = 0
    this.reArmStartMs = null
    this.scoringStartTimestampMs = null
    this.lastFrameTimestampMs = null
    this.lastStepResult = null
    this.phase = SquatPhase.UNREADY
  }

  /**
   * Seeds an externally verified standing baseline (used for deterministic
   * uploaded-video replay) without altering any live-webcam validation rules.
   * When awaitInitialStanding is true, partial opening movement is ignored
   * until the athlete holds the standing band for standingDwellFrames.
   * When scoringStartTimestampMs is set, frames earlier than that timestamp
   * warm up the feature filter in READY_STANDING without creating attempts.
   */
  seedVerifiedBaseline(
    baseline: StandingBaseline,
    options?: {
      awaitInitialStanding?: boolean
      scoringStartTimestampMs?: number
      timestampOriginMs?: number
      evidenceAvailability?: EvidenceAvailability
    },
  ): void {
    this.extractor.reset()
    this.clearCalibration()
    this.activeCycle = null
    this.pausedFromPhase = null
    this.pauseStartedAtMs = null
    this.pauseOnsetPose = null
    this.pauseOnsetConf = null
    this.pausedEmittedAbort = false
    this.pausedReason = null
    this.baseline = { ...baseline }
    this.phase = SquatPhase.READY_STANDING
    this.awaitingInitialStanding = Boolean(options?.awaitInitialStanding)
    this.initialStandingDwell = 0
    this.initialStandingStartMs = null
    this.awaitingStandingReArm = false
    this.reArmStandingDwell = 0
    this.reArmStartMs = null
    this.scoringStartTimestampMs =
      typeof options?.scoringStartTimestampMs === 'number' &&
      Number.isFinite(options.scoringStartTimestampMs)
        ? options.scoringStartTimestampMs
        : null
    this.lastFrameTimestampMs = null
    this.lastStepResult = null
    this.firstFrameTimestampMs =
      typeof options?.timestampOriginMs === 'number' && Number.isFinite(options.timestampOriginMs)
        ? options.timestampOriginMs
        : null
    this.evidenceAvailability =
      options?.evidenceAvailability ?? EvidenceAvailability.TIMESTAMPS_ONLY
  }

  /**
   * Called on manual or visibility pause so a half-completed squat or stale
   * 1-Euro filter timestamp cannot produce a phantom rep after resuming.
   * Preserves baseline, counts, sequence numbers, and recorded history.
   */
  abortInFlightCycleOnPause(): void {
    this.extractor.reset()
    this.activeCycle = null
    this.pausedFromPhase = null
    this.pauseStartedAtMs = null
    this.pauseOnsetPose = null
    this.pauseOnsetConf = null
    this.pausedEmittedAbort = false
    this.pausedReason = null
    this.awaitingInitialStanding = false
    this.initialStandingDwell = 0
    this.initialStandingStartMs = null
    this.awaitingStandingReArm = false
    this.reArmStandingDwell = 0
    this.reArmStartMs = null
    this.scoringStartTimestampMs = null
    this.lastFrameTimestampMs = null
    this.lastStepResult = null
    if (this.baseline !== null) {
      this.phase = SquatPhase.READY_STANDING
    } else {
      this.clearCalibration()
      this.phase = SquatPhase.UNREADY
    }
  }

  private clearCalibration(): void {
    this.calibAngles = []
    this.calibSpans = []
    this.calibWorldSpans = []
    this.calibShins = []
    this.calibAnkleYs = []
    this.calibStartMs = null
  }

  private recordEvent(
    outcome: RepOutcome,
    reasonCode: RepReasonCode,
    depthTier: DepthTier,
    durationMs: number,
    minKneeAngleDeg: number,
    minDescentRatio: number,
    returnAngleDeg: number,
    meanConfidence: number,
    viewpoint: ViewpointKind,
    timestampMs: number,
    evInput: EventEvidenceInput,
  ): RepAttemptRecord {
    this.seqCounter += 1
    const origin = this.firstFrameTimestampMs ?? 0
    const relTs = (raw: number) => Math.max(0, Math.round(raw - origin))
    const safeMinAngle = Number.isFinite(minKneeAngleDeg) ? minKneeAngleDeg : 0
    const safeMinRatio = Number.isFinite(minDescentRatio) ? minDescentRatio : 1
    const safeDur = Math.max(0, Math.round(durationMs))
    const safeConf = clamp(meanConfidence, 0, 1)

    const startTs = relTs(evInput.startMs)
    const maxDepthCandidateTs = Math.max(startTs, relTs(evInput.maxDepthMs))
    const bottomTs =
      evInput.bottomValidatedMs !== null
        ? Math.min(maxDepthCandidateTs, Math.max(startTs, relTs(evInput.bottomValidatedMs)))
        : null
    const maxDepthTs = Math.max(bottomTs ?? startTs, maxDepthCandidateTs)
    const completionTs = Math.max(maxDepthTs, relTs(timestampMs))
    const ascentTs =
      evInput.ascentStartMs !== null
        ? Math.min(completionTs, Math.max(maxDepthTs, relTs(evInput.ascentStartMs)))
        : null
    const faultTs =
      evInput.faultMs !== null
        ? Math.min(completionTs, Math.max(startTs, relTs(evInput.faultMs)))
        : null
    const lossEndTs =
      typeof evInput.trackingLossEndMs === 'number'
        ? Math.max(faultTs ?? startTs, relTs(evInput.trackingLossEndMs))
        : null
    const depthQuality = evInput.depthQuality ?? DepthQuality.NOT_APPLICABLE

    const record: RepAttemptRecord = {
      seq: this.seqCounter,
      outcome,
      reasonCode,
      depthTier,
      durationMs: safeDur,
      minKneeAngleDeg: safeMinAngle,
      minDescentRatio: safeMinRatio,
      returnAngleDeg: Number.isFinite(returnAngleDeg) ? returnAngleDeg : 0,
      meanConfidence: safeConf,
      viewpoint,
      timestampMs,
      ...(evInput.tempoNote ? { tempoNote: evInput.tempoNote } : {}),
      depthQuality,
      evidence: {
        attemptId: `rep-${this.seqCounter}`,
        startTimestampMs: startTs,
        bottomTimestampMs: bottomTs,
        maxDepthTimestampMs: maxDepthTs,
        ascentTimestampMs: ascentTs,
        completionTimestampMs: completionTs,
        faultTimestampMs: faultTs,
        minKneeAngleDeg: safeMinAngle,
        minDescentRatio: safeMinRatio,
        durationMs: safeDur,
        landmarkConfidence: safeConf,
        outcome,
        reasonCode,
        availability: this.evidenceAvailability,
        depthQuality,
        ...(typeof evInput.effectiveMinDescentRatio === 'number'
          ? { effectiveMinDescentRatio: evInput.effectiveMinDescentRatio }
          : {}),
        ...(typeof evInput.targetDepthRatio === 'number'
          ? { targetDepthRatio: evInput.targetDepthRatio }
          : {}),
        ...(evInput.maxDepthSelectionReason
          ? { maxDepthSelectionReason: evInput.maxDepthSelectionReason }
          : {}),
        ...(evInput.faultSelectionReason !== undefined
          ? { faultSelectionReason: evInput.faultSelectionReason }
          : {}),
        ...(evInput.unscoredReason !== undefined
          ? { unscoredReason: evInput.unscoredReason }
          : {}),
        ...(lossEndTs !== null ? { trackingLossEndTimestampMs: lossEndTs } : {}),
        ...(typeof evInput.maxDepthFrameConf === 'number'
          ? { maxDepthFrameConfidence: clamp(evInput.maxDepthFrameConf, 0, 1) }
          : {}),
        ...(evInput.faultFrameConf !== undefined
          ? {
              faultFrameConfidence:
                evInput.faultFrameConf === null ? null : clamp(evInput.faultFrameConf, 0, 1),
            }
          : {}),
        ...(evInput.maxDepthPose && evInput.maxDepthPose.length > 0
          ? { maxDepthPose: evInput.maxDepthPose }
          : {}),
        ...(evInput.faultPose !== undefined ? { faultPose: evInput.faultPose } : {}),
        ...(typeof evInput.calibratedSpan === 'number'
          ? { calibratedSpan: evInput.calibratedSpan }
          : {}),
      },
    }
    this.history.push(record)

    if (outcome === RepOutcome.ACCEPTED_REP) {
      this.validReps += 1
      this.lastAcceptedAtMs = timestampMs
    } else if (outcome === RepOutcome.REJECTED_REP) {
      this.invalidReps += 1
    } else {
      this.unscoredCount += 1
    }
    return record
  }

  private startNewCycle(
    timestampMs: number,
    ankleY: number,
    kneeAngleDeg: number,
    descentRatio: number,
    effectiveRatio: number,
    rawRatio2d: number,
    rawAngleDeg: number,
    confidence: number,
    viewpoint: ViewpointKind,
    pose: readonly CompactPoseJoint[],
  ): ActiveCycle {
    return {
      startMs: timestampMs,
      startAnkleY: ankleY,
      bottomValidatedMs: null,
      maxDepthMs: timestampMs,
      ascentStartMs: null,
      firstFaultMs: null,
      minAngleDeg: kneeAngleDeg,
      minDescentRatio: descentRatio,
      minRawRatio2d: rawRatio2d,
      minRawAngleDeg: rawAngleDeg,
      angleSamples: [kneeAngleDeg],
      ratio2dSamples: [descentRatio],
      effRatioSamples: [effectiveRatio],
      maxDepthPose: pose,
      maxDepthConf: confidence,
      maxAscentMs: null,
      maxAscentPose: pose,
      maxAscentConf: confidence,
      firstFaultPose: null,
      firstFaultConf: null,
      bottomDwellFrames: 0,
      bottomDwellStartMs: null,
      hadBottomValidated: false,
      isBelowParallel: false,
      shallowReversalFrames: 0,
      shallowReversalStartMs: null,
      ascentConfirmFrames: 0,
      ascentConfirmStartMs: null,
      reDescentDwellFrames: 0,
      reDescentStartMs: null,
      postureBrokenFrames: 0,
      ankleDriftFrames: 0,
      confidenceSum: confidence,
      sampleCount: 1,
      maxAscentAngleDeg: kneeAngleDeg,
      maxAscentRatio: descentRatio,
      standingDwellFrames: 0,
      standingDwellStartMs: null,
      viewpoint,
      prevDescentRatio: descentRatio,
    }
  }

  private updateDeepestMetrics(
    cyc: ActiveCycle,
    kneeAngle: number,
    descentRatio: number,
    effectiveRatio: number,
    rawRatio2d: number,
    rawAngleDeg: number,
    isPosturePlausible: boolean,
    confidence: number,
    pose: readonly CompactPoseJoint[],
    timestampMs: number,
  ): void {
    cyc.angleSamples.push(kneeAngle)
    cyc.ratio2dSamples.push(descentRatio)
    cyc.effRatioSamples.push(effectiveRatio)

    if (descentRatio < cyc.minDescentRatio) {
      cyc.minDescentRatio = descentRatio
    }
    if (kneeAngle < cyc.minAngleDeg) {
      cyc.minAngleDeg = kneeAngle
    }

    const angleRatioTolerance = rawRatio2d >= 0.65 ? 0.06 : 0.025
    if (
      isPosturePlausible &&
      confidence >= this.config.minVisibility &&
      (rawRatio2d < cyc.minRawRatio2d - 0.002 ||
        (rawAngleDeg < cyc.minRawAngleDeg &&
          rawRatio2d <= cyc.minRawRatio2d + angleRatioTolerance))
    ) {
      if (rawRatio2d < cyc.minRawRatio2d) cyc.minRawRatio2d = rawRatio2d
      if (rawAngleDeg < cyc.minRawAngleDeg) cyc.minRawAngleDeg = rawAngleDeg
      cyc.maxDepthMs = timestampMs
      cyc.maxDepthConf = confidence
      cyc.maxDepthPose = pose
    }

    if (cyc.ascentStartMs !== null && cyc.maxDepthMs > cyc.ascentStartMs) {
      cyc.ascentStartMs = cyc.maxDepthMs
    }
  }

  private accumulatePostureFaults(
    cyc: ActiveCycle,
    isPosturePlausible: boolean,
    ankleDrifted: boolean,
    confidence: number,
    pose: readonly CompactPoseJoint[],
    timestampMs: number,
  ): void {
    if (!isPosturePlausible) {
      cyc.postureBrokenFrames += 1
      if (cyc.postureBrokenFrames >= 2 && cyc.firstFaultMs === null) {
        cyc.firstFaultMs = timestampMs
        cyc.firstFaultPose = pose
        cyc.firstFaultConf = confidence
      }
    }
    if (ankleDrifted) {
      cyc.ankleDriftFrames += 1
      if (cyc.ankleDriftFrames >= 2 && cyc.firstFaultMs === null) {
        cyc.firstFaultMs = timestampMs
        cyc.firstFaultPose = pose
        cyc.firstFaultConf = confidence
      }
    }
  }

  private targetDepthRatioFor(viewpoint: ViewpointKind): number {
    return viewpoint === ViewpointKind.FRONTAL
      ? this.config.bottomRatioFrontal
      : this.config.bottomRatioDiagonalSide
  }

  private angleCapFor(viewpoint: ViewpointKind, baseline: StandingBaseline): number {
    return viewpoint === ViewpointKind.FRONTAL
      ? Math.min(
          this.config.bottomAngleCapFrontal,
          baseline.standingAngleDeg - this.config.bottomAngleDropFrontal,
        )
      : Math.min(
          this.config.bottomAngleCapDiagonalSide,
          baseline.standingAngleDeg - this.config.bottomAngleDropDiagonalSide,
        )
  }

  private computeDescentRatio(
    hipToKneeSpan: number,
    shinLength: number,
    baseline: StandingBaseline,
  ): number {
    const shinScale = clamp(shinLength / Math.max(0.05, baseline.standingShinLength), 0.78, 1.25)
    return hipToKneeSpan / Math.max(0.04, baseline.standingHipToKneeSpan * shinScale)
  }

  private computeEffectiveDescentRatio(
    ratio2d: number,
    worldHipToKneeSpan: number | null,
    viewpoint: ViewpointKind,
    kneeAngleDeg: number,
    confidence: number,
    baseline: StandingBaseline,
  ): number {
    const angleCap = this.angleCapFor(viewpoint, baseline)
    if (
      worldHipToKneeSpan !== null &&
      typeof baseline.standingWorldHipToKneeSpan === 'number' &&
      baseline.standingWorldHipToKneeSpan >= 0.15 &&
      confidence >= 0.65 &&
      kneeAngleDeg <= angleCap - 8
    ) {
      const worldRatio = worldHipToKneeSpan / baseline.standingWorldHipToKneeSpan
      const relief = ratio2d > worldRatio ? Math.min(0.035, 0.35 * (ratio2d - worldRatio)) : 0
      return ratio2d - relief
    }
    return ratio2d
  }

  private calibratedSpanFor(shinLength: number, baseline: StandingBaseline): number {
    const shinScale = clamp(shinLength / Math.max(0.05, baseline.standingShinLength), 0.78, 1.25)
    return Math.max(0.04, baseline.standingHipToKneeSpan * shinScale)
  }

  private depthGateMet(
    viewpoint: ViewpointKind,
    effectiveDescentRatio: number,
    kneeAngleDeg: number,
    baseline: StandingBaseline,
  ): boolean {
    const cap = this.angleCapFor(viewpoint, baseline)
    return effectiveDescentRatio <= this.targetDepthRatioFor(viewpoint) && kneeAngleDeg <= cap
  }

  private buildResult(
    readiness: ReturnType<typeof evaluateCameraReadiness>,
    descentRatio: number | null,
    kneeAngleDeg: number | null,
    confidence: number,
    viewpoint: ViewpointKind,
    activeLeg: ActiveLeg,
    event: RepAttemptRecord | null,
  ): SquatStepResult {
    const minCalibUniqueFrames = Math.min(this.config.calibrationFrames, 10)
    const calibElapsed =
      this.calibStartMs !== null && this.lastFrameTimestampMs !== null
        ? Math.max(0, this.lastFrameTimestampMs - this.calibStartMs)
        : 0
    const progress =
      this.baseline !== null
        ? 1
        : clamp(
            Math.min(
              this.calibAngles.length / minCalibUniqueFrames,
              calibElapsed / Math.max(1, this.config.calibrationMinDurationMs),
            ),
            0,
            1,
          )

    const bottomTarget =
      viewpoint === ViewpointKind.FRONTAL
        ? this.config.bottomRatioFrontal
        : this.config.bottomRatioDiagonalSide
    const romProgress =
      descentRatio === null ? 0 : clamp((1 - descentRatio) / Math.max(0.2, 1 - bottomTarget), 0, 1.1)

    const result: SquatStepResult = {
      phase: this.phase,
      validReps: this.validReps,
      invalidReps: this.invalidReps,
      unscoredCount: this.unscoredCount,
      calibrationProgress: progress,
      baseline: this.baseline,
      descentRatio,
      romProgress,
      kneeAngleDeg,
      confidence,
      viewpoint,
      activeLeg,
      readiness,
      event,
      trackingPausedReason: this.pausedReason,
    }
    this.lastStepResult = result
    return result
  }

  update(frame: PoseFrameInput): SquatStepResult {
    if (this.firstFrameTimestampMs === null) {
      this.firstFrameTimestampMs = frame.timestampMs
    }
    if (
      this.lastFrameTimestampMs !== null &&
      frame.timestampMs <= this.lastFrameTimestampMs &&
      this.lastStepResult !== null
    ) {
      return { ...this.lastStepResult, event: null }
    }
    this.lastFrameTimestampMs = frame.timestampMs

    const features = this.extractor.update(frame)
    const readiness = evaluateCameraReadiness(frame, features.viewpoint)

    // Pre-baseline states: UNREADY and CALIBRATING.
    if (this.baseline === null) {
      if (!readiness.allPassed || !features.usable || features.kneeAngleDeg === null || features.hipToKneeSpan === null || features.shinLength === null || features.ankleY === null) {
        this.clearCalibration()
        this.phase = SquatPhase.UNREADY
        this.pausedReason = readiness.secondPersonConflict
          ? 'SECOND_PERSON'
          : readiness.lightingLow
            ? 'LOW_LIGHT'
            : !readiness.inFrameBounds
              ? 'OUT_OF_FRAME'
              : null
        return this.buildResult(
          readiness,
          null,
          features.kneeAngleDeg,
          features.confidence,
          features.viewpoint,
          features.activeLeg,
          null,
        )
      }

      this.pausedReason = null
      if (
        features.kneeAngleDeg < this.config.calibrationMinAngleDeg ||
        features.hipToKneeSpan < this.config.calibrationMinHipKneeSpan ||
        !features.isPosturePlausible
      ) {
        this.clearCalibration()
        this.phase = SquatPhase.UNREADY
        return this.buildResult(
          readiness,
          1,
          features.kneeAngleDeg,
          features.confidence,
          features.viewpoint,
          features.activeLeg,
          null,
        )
      }

      this.phase = SquatPhase.CALIBRATING
      if (this.calibStartMs === null) this.calibStartMs = frame.timestampMs
      this.calibAngles.push(features.kneeAngleDeg)
      this.calibSpans.push(features.hipToKneeSpan)
      if (features.worldHipToKneeSpan !== null && features.worldHipToKneeSpan >= 0.15) {
        this.calibWorldSpans.push(features.worldHipToKneeSpan)
      }
      this.calibShins.push(features.shinLength)
      this.calibAnkleYs.push(features.ankleY)

      const minA = Math.min(...this.calibAngles)
      const maxA = Math.max(...this.calibAngles)
      if (maxA - minA > this.config.calibrationMaxSpreadDeg) {
        this.clearCalibration()
        return this.buildResult(
          readiness,
          1,
          features.kneeAngleDeg,
          features.confidence,
          features.viewpoint,
          features.activeLeg,
          null,
        )
      }

      const elapsedMs = frame.timestampMs - this.calibStartMs
      const minCalibUniqueFrames = Math.min(this.config.calibrationFrames, 10)
      if (
        this.calibAngles.length >= minCalibUniqueFrames &&
        elapsedMs >= this.config.calibrationMinDurationMs
      ) {
        const standingWorldSpan =
          this.calibWorldSpans.length >= Math.min(5, minCalibUniqueFrames)
            ? Math.max(0.15, median(this.calibWorldSpans))
            : undefined
        this.baseline = {
          standingAngleDeg: median(this.calibAngles),
          standingHipToKneeSpan: Math.max(0.06, median(this.calibSpans)),
          standingShinLength: Math.max(0.05, median(this.calibShins)),
          standingAnkleY: median(this.calibAnkleYs),
          calibratedAtMs: frame.timestampMs,
          ...(standingWorldSpan !== undefined
            ? { standingWorldHipToKneeSpan: standingWorldSpan }
            : {}),
        }
        this.phase = SquatPhase.READY_STANDING
        this.clearCalibration()
      }

      return this.buildResult(
        readiness,
        1,
        features.kneeAngleDeg,
        features.confidence,
        features.viewpoint,
        features.activeLeg,
        null,
      )
    }

    // Active assessment states (baseline is locked).
    const baseline = this.baseline
    if (
      this.scoringStartTimestampMs !== null &&
      frame.timestampMs < this.scoringStartTimestampMs
    ) {
      this.activeCycle = null
      this.pausedFromPhase = null
      this.pauseStartedAtMs = null
      this.pausedEmittedAbort = false
      this.pausedReason = null
      this.phase = SquatPhase.READY_STANDING
      const preRatio =
        features.hipToKneeSpan !== null && features.shinLength !== null
          ? this.computeDescentRatio(features.hipToKneeSpan, features.shinLength, baseline)
          : 1
      return this.buildResult(
        readiness,
        preRatio,
        features.kneeAngleDeg,
        features.confidence,
        features.viewpoint,
        features.activeLeg,
        null,
      )
    }

    let emittedEvent: RepAttemptRecord | null = null

    const pauseReason: 'LOW_CONFIDENCE' | 'OUT_OF_FRAME' | 'SECOND_PERSON' | 'LOW_LIGHT' | null =
      readiness.secondPersonConflict
        ? 'SECOND_PERSON'
        : readiness.lightingLow
          ? 'LOW_LIGHT'
          : !readiness.gates.PERSON_DETECTED || !features.inFrameBounds
            ? 'OUT_OF_FRAME'
            : !features.usable || features.confidence <= this.config.pauseVisibility
              ? 'LOW_CONFIDENCE'
              : null

    const canResume =
      !readiness.secondPersonConflict &&
      !readiness.lightingLow &&
      readiness.gates.PERSON_DETECTED &&
      features.usable &&
      features.inFrameBounds &&
      features.confidence >= this.config.resumeVisibility

    if (this.phase === SquatPhase.PAUSED_UNCERTAIN) {
      const pauseDuration =
        this.pauseStartedAtMs === null ? 0 : frame.timestampMs - this.pauseStartedAtMs

      if (
        !this.pausedEmittedAbort &&
        pauseDuration > this.config.maxTrackingBridgeMs &&
        this.pausedFromPhase !== null &&
        isInFlightPhase(this.pausedFromPhase)
      ) {
        const cyc = this.activeCycle
        emittedEvent = this.recordEvent(
          RepOutcome.UNSCORED_TRACKING_LOSS,
          RepReasonCode.TRACKING_LOSS_ABORT,
          DepthTier.NONE,
          cyc ? frame.timestampMs - cyc.startMs : 0,
          cyc ? secondSmallest(cyc.angleSamples) : baseline.standingAngleDeg,
          cyc ? secondSmallest(cyc.ratio2dSamples) : 1,
          features.kneeAngleDeg ?? baseline.standingAngleDeg,
          cyc && cyc.sampleCount > 0 ? cyc.confidenceSum / cyc.sampleCount : features.confidence,
          cyc ? cyc.viewpoint : features.viewpoint,
          frame.timestampMs,
          {
            startMs: cyc ? cyc.startMs : frame.timestampMs,
            bottomValidatedMs: cyc ? cyc.bottomValidatedMs : null,
            maxDepthMs: cyc ? cyc.maxDepthMs : frame.timestampMs,
            ascentStartMs: cyc ? cyc.ascentStartMs : null,
            faultMs: this.pauseStartedAtMs ?? frame.timestampMs,
            trackingLossEndMs: frame.timestampMs,
            depthQuality: DepthQuality.NOT_APPLICABLE,
            unscoredReason: this.pausedReason ?? 'LOW_CONFIDENCE',
            maxDepthSelectionReason: EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST,
            faultSelectionReason: EvidenceSelectionReason.TRACKING_LOSS_ONSET,
            maxDepthFrameConf: cyc ? cyc.maxDepthConf : features.confidence,
            faultFrameConf: this.pauseOnsetConf,
            maxDepthPose: cyc ? cyc.maxDepthPose : undefined,
            faultPose: this.pauseOnsetPose,
            targetDepthRatio: this.targetDepthRatioFor(cyc ? cyc.viewpoint : features.viewpoint),
            effectiveMinDescentRatio: cyc ? secondSmallest(cyc.effRatioSamples) : 1,
            calibratedSpan: baseline.standingHipToKneeSpan,
          },
        )
        this.activeCycle = null
        this.pausedEmittedAbort = true
        this.awaitingStandingReArm = true
        this.reArmStandingDwell = 0
        this.reArmStartMs = null
      }

      if (canResume) {
        const resumePhase =
          this.pausedEmittedAbort || this.pausedFromPhase === null
            ? SquatPhase.READY_STANDING
            : this.pausedFromPhase
        this.phase = resumePhase
        this.pausedFromPhase = null
        this.pauseStartedAtMs = null
        this.pauseOnsetPose = null
        this.pauseOnsetConf = null
        this.pausedEmittedAbort = false
        this.pausedReason = null
      } else {
        this.pausedReason = pauseReason ?? 'LOW_CONFIDENCE'
        return this.buildResult(
          readiness,
          null,
          features.kneeAngleDeg,
          features.confidence,
          features.viewpoint,
          features.activeLeg,
          emittedEvent,
        )
      }
    } else if (pauseReason !== null) {
      this.pausedFromPhase = this.phase
      this.pauseStartedAtMs = frame.timestampMs
      this.pauseOnsetPose = extractCompactPose(frame.landmarks)
      this.pauseOnsetConf = features.confidence
      this.pausedEmittedAbort = false
      this.pausedReason = pauseReason
      this.phase = SquatPhase.PAUSED_UNCERTAIN
      return this.buildResult(
        readiness,
        null,
        features.kneeAngleDeg,
        features.confidence,
        features.viewpoint,
        features.activeLeg,
        null,
      )
    }

    if (
      features.kneeAngleDeg === null ||
      features.hipToKneeSpan === null ||
      features.shinLength === null ||
      features.ankleY === null
    ) {
      return this.buildResult(
        readiness,
        null,
        features.kneeAngleDeg,
        features.confidence,
        features.viewpoint,
        features.activeLeg,
        emittedEvent,
      )
    }

    const kneeAngle = features.kneeAngleDeg
    const rawKneeAngle = features.rawKneeAngleDeg ?? kneeAngle
    const descentRatio = this.computeDescentRatio(
      features.hipToKneeSpan,
      features.shinLength,
      baseline,
    )
    const rawDescentRatio = this.computeDescentRatio(
      features.rawHipToKneeSpan ?? features.hipToKneeSpan,
      features.shinLength,
      baseline,
    )
    const effectiveRatio = this.computeEffectiveDescentRatio(
      descentRatio,
      features.worldHipToKneeSpan,
      features.viewpoint,
      kneeAngle,
      features.confidence,
      baseline,
    )
    const currentPose = extractCompactPose(frame.landmarks)
    const currentCalibratedSpan = this.calibratedSpanFor(features.shinLength, baseline)
    const flexionDrop = baseline.standingAngleDeg - kneeAngle
    const ankleDrifted = Math.abs(features.ankleY - baseline.standingAnkleY) > this.config.maxAnkleDrift

    if (this.awaitingInitialStanding) {
      const inStandingBand =
        descentRatio >= this.config.standingReturnRatioMin &&
        kneeAngle >= baseline.standingAngleDeg - this.config.standingReturnAngleMarginDeg &&
        features.isPosturePlausible &&
        !ankleDrifted
      if (inStandingBand) {
        if (this.initialStandingDwell === 0) {
          this.initialStandingStartMs = frame.timestampMs
        }
        this.initialStandingDwell += 1
        if (
          this.initialStandingDwell >= this.config.standingDwellFrames &&
          frame.timestampMs - (this.initialStandingStartMs ?? frame.timestampMs) >= 30
        ) {
          this.awaitingInitialStanding = false
          this.initialStandingDwell = 0
          this.initialStandingStartMs = null
        }
      } else {
        this.initialStandingDwell = 0
        this.initialStandingStartMs = null
      }
      return this.buildResult(
        readiness,
        descentRatio,
        kneeAngle,
        features.confidence,
        features.viewpoint,
        features.activeLeg,
        emittedEvent,
      )
    }

    if (this.awaitingStandingReArm) {
      const inStandingBand =
        descentRatio >= this.config.standingReturnRatioMin &&
        kneeAngle >= baseline.standingAngleDeg - this.config.standingReturnAngleMarginDeg &&
        features.isPosturePlausible &&
        !ankleDrifted
      if (inStandingBand) {
        if (this.reArmStandingDwell === 0) {
          this.reArmStartMs = frame.timestampMs
        }
        this.reArmStandingDwell += 1
        if (
          this.reArmStandingDwell >= this.config.standingDwellFrames &&
          frame.timestampMs - (this.reArmStartMs ?? frame.timestampMs) >= 30
        ) {
          this.awaitingStandingReArm = false
          this.reArmStandingDwell = 0
          this.reArmStartMs = null
        }
      } else {
        this.reArmStandingDwell = 0
        this.reArmStartMs = null
      }
      this.phase = SquatPhase.READY_STANDING
      return this.buildResult(
        readiness,
        descentRatio,
        kneeAngle,
        features.confidence,
        features.viewpoint,
        features.activeLeg,
        emittedEvent,
      )
    }

    switch (this.phase) {
      case SquatPhase.READY_STANDING: {
        const startPrimary =
          flexionDrop >= this.config.descentStartAngleDropDeg &&
          descentRatio <= this.config.descentStartRatioMax
        const startAlt =
          descentRatio <= this.config.descentAltRatioMax &&
          flexionDrop >= this.config.descentAltAngleDropDeg

        if (startPrimary || startAlt) {
          this.activeCycle = this.startNewCycle(
            frame.timestampMs,
            features.ankleY,
            kneeAngle,
            descentRatio,
            effectiveRatio,
            rawDescentRatio,
            rawKneeAngle,
            features.confidence,
            features.viewpoint,
            currentPose,
          )
          this.accumulatePostureFaults(
            this.activeCycle,
            features.isPosturePlausible,
            false,
            features.confidence,
            currentPose,
            frame.timestampMs,
          )
          this.phase = SquatPhase.DESCENDING
        }
        break
      }

      case SquatPhase.DESCENDING: {
        const cyc =
          this.activeCycle ??
          this.startNewCycle(
            frame.timestampMs,
            features.ankleY,
            kneeAngle,
            descentRatio,
            effectiveRatio,
            rawDescentRatio,
            rawKneeAngle,
            features.confidence,
            features.viewpoint,
            currentPose,
          )
        this.activeCycle = cyc
        cyc.confidenceSum += features.confidence
        cyc.sampleCount += 1
        const cycleAnkleDrifted =
          Math.abs(features.ankleY - cyc.startAnkleY) > this.config.maxAnkleDrift
        this.accumulatePostureFaults(
          cyc,
          features.isPosturePlausible,
          cycleAnkleDrifted,
          features.confidence,
          currentPose,
          frame.timestampMs,
        )
        this.updateDeepestMetrics(
          cyc,
          kneeAngle,
          descentRatio,
          effectiveRatio,
          rawDescentRatio,
          rawKneeAngle,
          features.isPosturePlausible,
          features.confidence,
          currentPose,
          frame.timestampMs,
        )

        const atDepth = this.depthGateMet(features.viewpoint, effectiveRatio, kneeAngle, baseline)
        if (atDepth && features.isPosturePlausible && !cycleAnkleDrifted) {
          cyc.shallowReversalFrames = 0
          cyc.shallowReversalStartMs = null
          if (cyc.bottomDwellFrames === 0) {
            cyc.bottomDwellStartMs = frame.timestampMs
          }
          cyc.bottomDwellFrames += 1
          if (
            cyc.bottomDwellFrames >= this.config.bottomDwellFrames &&
            frame.timestampMs - (cyc.bottomDwellStartMs ?? frame.timestampMs) >= 30
          ) {
            cyc.hadBottomValidated = true
            cyc.bottomValidatedMs = cyc.bottomDwellStartMs ?? frame.timestampMs
            cyc.maxAscentAngleDeg = kneeAngle
            cyc.maxAscentRatio = descentRatio
            cyc.maxAscentMs = frame.timestampMs
            cyc.maxAscentPose = currentPose
            cyc.maxAscentConf = features.confidence
            this.phase = SquatPhase.BOTTOM_VALIDATED
          }
        } else {
          cyc.bottomDwellFrames = 0
          cyc.bottomDwellStartMs = null
          const risingFromShallow =
            descentRatio >= cyc.prevDescentRatio - 0.005 &&
            (descentRatio >= cyc.minDescentRatio + this.config.shallowReversalRatio ||
              (kneeAngle >= cyc.minAngleDeg + this.config.shallowReversalAngleDeg &&
                descentRatio >= cyc.minDescentRatio + 0.04))
          if (risingFromShallow) {
            if (cyc.shallowReversalFrames === 0) {
              cyc.shallowReversalStartMs = frame.timestampMs
            }
            cyc.shallowReversalFrames += 1
            if (
              cyc.shallowReversalFrames >= 2 &&
              frame.timestampMs - (cyc.shallowReversalStartMs ?? frame.timestampMs) >= 30
            ) {
              cyc.ascentStartMs = Math.max(
                cyc.maxDepthMs,
                cyc.shallowReversalStartMs ?? frame.timestampMs,
              )
              cyc.maxAscentAngleDeg = kneeAngle
              cyc.maxAscentRatio = descentRatio
              cyc.maxAscentMs = frame.timestampMs
              cyc.maxAscentPose = currentPose
              cyc.maxAscentConf = features.confidence
              this.phase = SquatPhase.ASCENDING
            }
          } else {
            cyc.shallowReversalFrames = 0
            cyc.shallowReversalStartMs = null
          }
        }
        cyc.prevDescentRatio = descentRatio
        break
      }

      case SquatPhase.BOTTOM_VALIDATED: {
        const cyc = this.activeCycle!
        cyc.confidenceSum += features.confidence
        cyc.sampleCount += 1
        const cycleAnkleDrifted =
          Math.abs(features.ankleY - cyc.startAnkleY) > this.config.maxAnkleDrift
        this.accumulatePostureFaults(
          cyc,
          features.isPosturePlausible,
          cycleAnkleDrifted,
          features.confidence,
          currentPose,
          frame.timestampMs,
        )
        this.updateDeepestMetrics(
          cyc,
          kneeAngle,
          descentRatio,
          effectiveRatio,
          rawDescentRatio,
          rawKneeAngle,
          features.isPosturePlausible,
          features.confidence,
          currentPose,
          frame.timestampMs,
        )

        const hipRising =
          descentRatio >= cyc.minDescentRatio + this.config.bottomReversalRatio &&
          descentRatio >= cyc.prevDescentRatio - 0.015
        const kneeExtending = kneeAngle >= cyc.minAngleDeg + this.config.bottomReversalAngleDeg

        if (hipRising && kneeExtending) {
          if (cyc.ascentConfirmFrames === 0) {
            cyc.ascentConfirmStartMs = frame.timestampMs
          }
          cyc.ascentConfirmFrames += 1
          if (
            cyc.ascentConfirmFrames >= 2 &&
            frame.timestampMs - (cyc.ascentConfirmStartMs ?? frame.timestampMs) >= 30
          ) {
            cyc.ascentStartMs = Math.max(
              cyc.maxDepthMs,
              cyc.ascentConfirmStartMs ?? frame.timestampMs,
            )
            cyc.maxAscentAngleDeg = kneeAngle
            cyc.maxAscentRatio = descentRatio
            cyc.maxAscentMs = frame.timestampMs
            cyc.maxAscentPose = currentPose
            cyc.maxAscentConf = features.confidence
            const inStandingBand =
              descentRatio >= this.config.standingReturnRatioMin &&
              kneeAngle >= baseline.standingAngleDeg - this.config.standingReturnAngleMarginDeg
            if (inStandingBand) {
              cyc.standingDwellFrames = 1
              cyc.standingDwellStartMs = frame.timestampMs
              this.phase = SquatPhase.COMPLETION_VALIDATION
            } else {
              this.phase = SquatPhase.ASCENDING
            }
          }
        } else {
          cyc.ascentConfirmFrames = 0
          cyc.ascentConfirmStartMs = null
        }
        cyc.prevDescentRatio = descentRatio
        break
      }

      case SquatPhase.ASCENDING: {
        const cyc = this.activeCycle!
        cyc.confidenceSum += features.confidence
        cyc.sampleCount += 1
        const cycleAnkleDrifted =
          Math.abs(features.ankleY - cyc.startAnkleY) > this.config.maxAnkleDrift
        this.accumulatePostureFaults(
          cyc,
          features.isPosturePlausible,
          cycleAnkleDrifted,
          features.confidence,
          currentPose,
          frame.timestampMs,
        )

        const bottomTarget = this.targetDepthRatioFor(features.viewpoint)
        if (
          descentRatio <= bottomTarget + 0.08 ||
          (!cyc.hadBottomValidated && descentRatio <= cyc.minDescentRatio + 0.05)
        ) {
          this.updateDeepestMetrics(
            cyc,
            kneeAngle,
            descentRatio,
            effectiveRatio,
            rawDescentRatio,
            rawKneeAngle,
            features.isPosturePlausible,
            features.confidence,
            currentPose,
            frame.timestampMs,
          )
        }

        // Allow hesitation recovery back into BOTTOM_VALIDATED when depth was not yet reached.
        if (!cyc.hadBottomValidated) {
          const atDepthNow = this.depthGateMet(
            features.viewpoint,
            effectiveRatio,
            kneeAngle,
            baseline,
          )
          if (atDepthNow && features.isPosturePlausible && !cycleAnkleDrifted) {
            if (cyc.bottomDwellFrames === 0) {
              cyc.bottomDwellStartMs = frame.timestampMs
            }
            cyc.bottomDwellFrames += 1
            if (
              cyc.bottomDwellFrames >= this.config.bottomDwellFrames &&
              frame.timestampMs - (cyc.bottomDwellStartMs ?? frame.timestampMs) >= 30
            ) {
              cyc.hadBottomValidated = true
              cyc.bottomValidatedMs = cyc.bottomDwellStartMs ?? frame.timestampMs
              cyc.maxAscentAngleDeg = kneeAngle
              cyc.maxAscentRatio = descentRatio
              cyc.maxAscentMs = frame.timestampMs
              cyc.maxAscentPose = currentPose
              cyc.maxAscentConf = features.confidence
              cyc.prevDescentRatio = descentRatio
              this.phase = SquatPhase.BOTTOM_VALIDATED
              break
            }
          } else {
            cyc.bottomDwellFrames = 0
            cyc.bottomDwellStartMs = null
          }
        }

        if (
          descentRatio > cyc.maxAscentRatio ||
          (kneeAngle > cyc.maxAscentAngleDeg && descentRatio >= cyc.maxAscentRatio - 0.02)
        ) {
          cyc.maxAscentMs = frame.timestampMs
          cyc.maxAscentPose = currentPose
          cyc.maxAscentConf = features.confidence
        }
        if (kneeAngle > cyc.maxAscentAngleDeg) cyc.maxAscentAngleDeg = kneeAngle
        if (descentRatio > cyc.maxAscentRatio) cyc.maxAscentRatio = descentRatio

        // Only declare INCOMPLETE_ASCENT after leaving the bottom zone and sustaining re-descent.
        const leftBottomZone =
          cyc.maxAscentRatio >= Math.max(0.38, bottomTarget + 0.12) &&
          cyc.maxAscentAngleDeg >= cyc.minAngleDeg + 25
        const reversingDown =
          leftBottomZone &&
          descentRatio < this.config.incompleteAscentRatioCeiling &&
          kneeAngle <= cyc.maxAscentAngleDeg - this.config.incompleteAscentAngleDropDeg &&
          descentRatio <= cyc.maxAscentRatio - this.config.incompleteAscentRatioDrop &&
          descentRatio <= cyc.prevDescentRatio + 0.005

        if (reversingDown) {
          if (cyc.reDescentDwellFrames === 0) {
            cyc.reDescentStartMs = frame.timestampMs
          }
          cyc.reDescentDwellFrames += 1
          if (
            cyc.reDescentDwellFrames >= 2 &&
            frame.timestampMs - (cyc.reDescentStartMs ?? frame.timestampMs) >= 30
          ) {
            const vAngle = secondSmallest(cyc.angleSamples)
            const vRatio2d = secondSmallest(cyc.ratio2dSamples)
            const vEffRatio = secondSmallest(cyc.effRatioSamples)
            const belowPar =
              cyc.hadBottomValidated &&
              vEffRatio <= this.config.belowParallelRatioMax &&
              vAngle <= this.config.belowParallelAngleMax
            const tier = cyc.hadBottomValidated
              ? belowPar
                ? DepthTier.BELOW_PARALLEL
                : DepthTier.PARALLEL
              : vRatio2d <= this.config.halfRepRatioMax
                ? DepthTier.HALF
                : DepthTier.QUARTER
            emittedEvent = this.recordEvent(
              RepOutcome.REJECTED_REP,
              RepReasonCode.INCOMPLETE_ASCENT,
              tier,
              frame.timestampMs - cyc.startMs,
              vAngle,
              vRatio2d,
              kneeAngle,
              cyc.confidenceSum / cyc.sampleCount,
              cyc.viewpoint,
              frame.timestampMs,
              {
                startMs: cyc.startMs,
                bottomValidatedMs: cyc.bottomValidatedMs,
                maxDepthMs: cyc.maxDepthMs,
                ascentStartMs: cyc.ascentStartMs,
                faultMs: cyc.maxAscentMs ?? cyc.reDescentStartMs ?? frame.timestampMs,
                depthQuality: DepthQuality.NOT_APPLICABLE,
                effectiveMinDescentRatio: vEffRatio,
                targetDepthRatio: this.targetDepthRatioFor(cyc.viewpoint),
                maxDepthSelectionReason: EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST,
                faultSelectionReason: EvidenceSelectionReason.ASCENT_REVERSAL_PEAK,
                maxDepthFrameConf: cyc.maxDepthConf,
                faultFrameConf: cyc.maxAscentConf,
                maxDepthPose: cyc.maxDepthPose,
                faultPose: cyc.maxAscentPose,
                calibratedSpan: currentCalibratedSpan,
              },
            )
            this.activeCycle = null
            this.phase = SquatPhase.READY_STANDING
            this.awaitingStandingReArm = true
            this.reArmStandingDwell = 0
            this.reArmStartMs = null
            break
          }
        } else {
          cyc.reDescentDwellFrames = 0
          cyc.reDescentStartMs = null
        }

        const inStandingBand =
          descentRatio >= this.config.standingReturnRatioMin &&
          kneeAngle >= baseline.standingAngleDeg - this.config.standingReturnAngleMarginDeg

        if (inStandingBand) {
          cyc.standingDwellFrames = 1
          cyc.standingDwellStartMs = frame.timestampMs
          this.phase = SquatPhase.COMPLETION_VALIDATION
        }
        cyc.prevDescentRatio = descentRatio
        break
      }

      case SquatPhase.COMPLETION_VALIDATION: {
        const cyc = this.activeCycle!
        cyc.confidenceSum += features.confidence
        cyc.sampleCount += 1

        const inStandingBand =
          descentRatio >= this.config.standingReturnRatioMin &&
          kneeAngle >= baseline.standingAngleDeg - this.config.standingReturnAngleMarginDeg

        if (!inStandingBand) {
          cyc.standingDwellFrames = 0
          cyc.standingDwellStartMs = null
          cyc.prevDescentRatio = descentRatio
          this.phase = SquatPhase.ASCENDING
          break
        }

        cyc.standingDwellFrames += 1
        cyc.prevDescentRatio = descentRatio
        if (
          cyc.standingDwellFrames >= this.config.standingDwellFrames &&
          frame.timestampMs - (cyc.standingDwellStartMs ?? frame.timestampMs) >= 30
        ) {
          const durationMs = frame.timestampMs - cyc.startMs
          const meanConf = cyc.confidenceSum / cyc.sampleCount
          const vAngle = secondSmallest(cyc.angleSamples)
          const vRatio2d = secondSmallest(cyc.ratio2dSamples)
          const vEffRatio = secondSmallest(cyc.effRatioSamples)
          const targetRatio = this.targetDepthRatioFor(cyc.viewpoint)

          if (cyc.postureBrokenFrames >= 2 || cyc.ankleDriftFrames >= 2) {
            emittedEvent = this.recordEvent(
              RepOutcome.REJECTED_REP,
              RepReasonCode.POSTURE_COLLAPSE,
              DepthTier.NONE,
              durationMs,
              vAngle,
              vRatio2d,
              kneeAngle,
              meanConf,
              cyc.viewpoint,
              frame.timestampMs,
              {
                startMs: cyc.startMs,
                bottomValidatedMs: cyc.bottomValidatedMs,
                maxDepthMs: cyc.maxDepthMs,
                ascentStartMs: cyc.ascentStartMs,
                faultMs: cyc.firstFaultMs ?? frame.timestampMs,
                depthQuality: DepthQuality.NOT_APPLICABLE,
                effectiveMinDescentRatio: vEffRatio,
                targetDepthRatio: targetRatio,
                maxDepthSelectionReason: EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST,
                faultSelectionReason: EvidenceSelectionReason.POSTURE_OR_FOOT_DRIFT_ONSET,
                maxDepthFrameConf: cyc.maxDepthConf,
                faultFrameConf: cyc.firstFaultConf ?? meanConf,
                maxDepthPose: cyc.maxDepthPose,
                faultPose: cyc.firstFaultPose ?? currentPose,
                calibratedSpan: currentCalibratedSpan,
              },
            )
          } else if (durationMs < 250 || cyc.sampleCount < 5 || durationMs > 25_000) {
            emittedEvent = this.recordEvent(
              RepOutcome.UNSCORED_TRACKING_LOSS,
              RepReasonCode.TRACKING_LOSS_ABORT,
              DepthTier.NONE,
              durationMs,
              vAngle,
              vRatio2d,
              kneeAngle,
              meanConf,
              cyc.viewpoint,
              frame.timestampMs,
              {
                startMs: cyc.startMs,
                bottomValidatedMs: cyc.bottomValidatedMs,
                maxDepthMs: cyc.maxDepthMs,
                ascentStartMs: cyc.ascentStartMs,
                faultMs: frame.timestampMs,
                depthQuality: DepthQuality.NOT_APPLICABLE,
                effectiveMinDescentRatio: vEffRatio,
                targetDepthRatio: targetRatio,
                maxDepthSelectionReason: EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST,
                faultSelectionReason: EvidenceSelectionReason.INSUFFICIENT_TEMPORAL_EVIDENCE,
                unscoredReason: 'INSUFFICIENT_TEMPORAL_EVIDENCE',
                maxDepthFrameConf: cyc.maxDepthConf,
                faultFrameConf: features.confidence,
                maxDepthPose: cyc.maxDepthPose,
                faultPose: currentPose,
                calibratedSpan: currentCalibratedSpan,
              },
            )
          } else if (cyc.hadBottomValidated) {
            if (frame.timestampMs - this.lastAcceptedAtMs < this.config.interRepCooldownMs) {
              emittedEvent = this.recordEvent(
                RepOutcome.UNSCORED_TRACKING_LOSS,
                RepReasonCode.TRACKING_LOSS_ABORT,
                DepthTier.NONE,
                durationMs,
                vAngle,
                vRatio2d,
                kneeAngle,
                meanConf,
                cyc.viewpoint,
                frame.timestampMs,
                {
                  startMs: cyc.startMs,
                  bottomValidatedMs: cyc.bottomValidatedMs,
                  maxDepthMs: cyc.maxDepthMs,
                  ascentStartMs: cyc.ascentStartMs,
                  faultMs: frame.timestampMs,
                  depthQuality: DepthQuality.NOT_APPLICABLE,
                  effectiveMinDescentRatio: vEffRatio,
                  targetDepthRatio: targetRatio,
                  maxDepthSelectionReason: EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST,
                  faultSelectionReason: EvidenceSelectionReason.INSUFFICIENT_TEMPORAL_EVIDENCE,
                  unscoredReason: 'INSUFFICIENT_TEMPORAL_EVIDENCE',
                  maxDepthFrameConf: cyc.maxDepthConf,
                  faultFrameConf: features.confidence,
                  maxDepthPose: cyc.maxDepthPose,
                  faultPose: currentPose,
                  calibratedSpan: currentCalibratedSpan,
                },
              )
            } else {
              const tempoNote: TempoCoachingNote =
                durationMs < this.config.minRepDurationMs
                  ? 'FAST_TEMPO'
                  : durationMs > this.config.maxRepDurationMs
                    ? 'SLOW_TEMPO'
                    : null
              const isBelowParallel =
                vEffRatio <= this.config.belowParallelRatioMax &&
                vAngle <= this.config.belowParallelAngleMax
              const depthQuality: DepthQuality =
                vRatio2d <= targetRatio - 0.025 && vEffRatio <= targetRatio - 0.025
                  ? DepthQuality.CLEAR_PASS
                  : DepthQuality.BORDERLINE_PARALLEL
              emittedEvent = this.recordEvent(
                RepOutcome.ACCEPTED_REP,
                isBelowParallel
                  ? RepReasonCode.VALID_BELOW_PARALLEL
                  : RepReasonCode.VALID_PARALLEL,
                isBelowParallel ? DepthTier.BELOW_PARALLEL : DepthTier.PARALLEL,
                durationMs,
                vAngle,
                vRatio2d,
                kneeAngle,
                meanConf,
                cyc.viewpoint,
                frame.timestampMs,
                {
                  startMs: cyc.startMs,
                  bottomValidatedMs: cyc.bottomValidatedMs,
                  maxDepthMs: cyc.maxDepthMs,
                  ascentStartMs: cyc.ascentStartMs,
                  faultMs: null,
                  tempoNote,
                  depthQuality,
                  effectiveMinDescentRatio: vEffRatio,
                  targetDepthRatio: targetRatio,
                  maxDepthSelectionReason: EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST,
                  faultSelectionReason: null,
                  maxDepthFrameConf: cyc.maxDepthConf,
                  faultFrameConf: null,
                  maxDepthPose: cyc.maxDepthPose,
                  faultPose: null,
                  calibratedSpan: currentCalibratedSpan,
                },
              )
            }
          } else {
            const isHalf =
              vRatio2d <= this.config.halfRepRatioMax ||
              (vAngle <= this.config.halfRepAngleMax && vRatio2d <= 0.78)
            const isQuarter =
              vRatio2d <= this.config.quarterRepRatioMax ||
              baseline.standingAngleDeg - vAngle >= this.config.quarterRepAngleDropDeg
            const depthQuality: DepthQuality =
              vEffRatio <= targetRatio + 0.06
                ? DepthQuality.BORDERLINE_SHALLOW
                : DepthQuality.CLEAR_SHALLOW

            if (isHalf) {
              emittedEvent = this.recordEvent(
                RepOutcome.REJECTED_REP,
                RepReasonCode.INSUFFICIENT_DEPTH_HALF,
                DepthTier.HALF,
                durationMs,
                vAngle,
                vRatio2d,
                kneeAngle,
                meanConf,
                cyc.viewpoint,
                frame.timestampMs,
                {
                  startMs: cyc.startMs,
                  bottomValidatedMs: cyc.bottomValidatedMs,
                  maxDepthMs: cyc.maxDepthMs,
                  ascentStartMs: cyc.ascentStartMs,
                  faultMs: cyc.maxDepthMs,
                  depthQuality,
                  effectiveMinDescentRatio: vEffRatio,
                  targetDepthRatio: targetRatio,
                  maxDepthSelectionReason: EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST,
                  faultSelectionReason: EvidenceSelectionReason.DEPTH_ABOVE_PARALLEL_BOUNDARY,
                  maxDepthFrameConf: cyc.maxDepthConf,
                  faultFrameConf: cyc.maxDepthConf,
                  maxDepthPose: cyc.maxDepthPose,
                  faultPose: cyc.maxDepthPose,
                  calibratedSpan: currentCalibratedSpan,
                },
              )
            } else if (isQuarter) {
              emittedEvent = this.recordEvent(
                RepOutcome.REJECTED_REP,
                RepReasonCode.INSUFFICIENT_DEPTH_QUARTER,
                DepthTier.QUARTER,
                durationMs,
                vAngle,
                vRatio2d,
                kneeAngle,
                meanConf,
                cyc.viewpoint,
                frame.timestampMs,
                {
                  startMs: cyc.startMs,
                  bottomValidatedMs: cyc.bottomValidatedMs,
                  maxDepthMs: cyc.maxDepthMs,
                  ascentStartMs: cyc.ascentStartMs,
                  faultMs: cyc.maxDepthMs,
                  depthQuality,
                  effectiveMinDescentRatio: vEffRatio,
                  targetDepthRatio: targetRatio,
                  maxDepthSelectionReason: EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST,
                  faultSelectionReason: EvidenceSelectionReason.DEPTH_ABOVE_PARALLEL_BOUNDARY,
                  maxDepthFrameConf: cyc.maxDepthConf,
                  faultFrameConf: cyc.maxDepthConf,
                  maxDepthPose: cyc.maxDepthPose,
                  faultPose: cyc.maxDepthPose,
                  calibratedSpan: currentCalibratedSpan,
                },
              )
            }
            // Tiny micro-shift below quarter threshold returns silently without spam.
          }

          this.activeCycle = null
          this.phase = SquatPhase.READY_STANDING
        }
        break
      }

      default:
        break
    }

    return this.buildResult(
      readiness,
      descentRatio,
      kneeAngle,
      features.confidence,
      features.viewpoint,
      features.activeLeg,
      emittedEvent,
    )
  }
}
