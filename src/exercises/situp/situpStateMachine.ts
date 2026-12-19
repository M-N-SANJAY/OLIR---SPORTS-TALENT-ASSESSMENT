import {
  ActiveLeg,
  BLAZEPOSE,
  DepthQuality,
  EvidenceAvailability,
  EvidenceSelectionReason,
  RepOutcome,
  ViewpointKind,
  type CompactPoseJoint,
  type Point3D,
  type PoseFrameInput,
  type TempoCoachingNote,
  type UnscoredEvidenceReason,
} from '../types'
import {
  SitupFeatureExtractor,
  computeSupineBasis,
  estimateForeshorteningScale,
  projectOntoSupineFrame,
} from './situpFeatureExtractor'
import { DEFAULT_SITUP_PROTOCOL } from './situpProtocol'
import { evaluateSitupCameraReadiness } from './situpReadiness'
import {
  SitupPhase,
  SitupReasonCode,
  SitupRomTier,
  type SitupAttemptRecord,
  type SitupCalibrationBlockReason,
  type SitupFeatures,
  type SitupProtocolConfig,
  type SitupStepResult,
  type SupineBaseline,
} from './situpTypes'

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

function isInFlightPhase(phase: SitupPhase): boolean {
  return (
    phase === SitupPhase.RISING ||
    phase === SitupPhase.TOP_VALIDATED ||
    phase === SitupPhase.RETURNING ||
    phase === SitupPhase.COMPLETION_CHECK
  )
}

export interface SupineCalibrationSample {
  timestampMs: number
  shoulderX: number
  shoulderY: number
  hipX: number
  hipY: number
  kneeX: number
  kneeY: number
  ankleX: number
  ankleY: number
  frontalRatio: number | null
  instTrunkAngleDeg: number
  instHipAngleDeg: number
}

export function buildSupineBaselineFromSamples(
  samples: readonly SupineCalibrationSample[],
  calibratedAtMs: number,
): SupineBaseline {
  const medShX = median(samples.map((s) => s.shoulderX))
  const medShY = median(samples.map((s) => s.shoulderY))
  const medHipX = median(samples.map((s) => s.hipX))
  const medHipY = median(samples.map((s) => s.hipY))
  const medKneeX = median(samples.map((s) => s.kneeX))
  const medKneeY = median(samples.map((s) => s.kneeY))
  const medAnkX = median(samples.map((s) => s.ankleX))
  const medAnkY = median(samples.map((s) => s.ankleY))

  const ratios = samples
    .map((s) => s.frontalRatio)
    .filter((r): r is number => r !== null && Number.isFinite(r) && r > 0)
  const medFrontal = ratios.length > 0 ? median(ratios) : null

  const basis = computeSupineBasis(medHipX, medHipY, medAnkX, medAnkY)
  const foreshorteningScale = estimateForeshorteningScale(medFrontal)

  const proj = projectOntoSupineFrame({
    shoulderX: medShX,
    shoulderY: medShY,
    hipX: medHipX,
    hipY: medHipY,
    kneeX: medKneeX,
    kneeY: medKneeY,
    ankleX: medAnkX,
    ankleY: medAnkY,
    groundUnitX: basis.groundUnitX,
    groundUnitY: basis.groundUnitY,
    normalUnitX: basis.normalUnitX,
    normalUnitY: basis.normalUnitY,
    foreshorteningScale,
  })

  return {
    bodyDir: basis.bodyDir,
    groundUnitX: basis.groundUnitX,
    groundUnitY: basis.groundUnitY,
    normalUnitX: basis.normalUnitX,
    normalUnitY: basis.normalUnitY,
    foreshorteningScale,
    supineTrunkAngleDeg: proj.trunkAngleDeg,
    supineHipAngleDeg: proj.hipAngleDeg,
    supineKneeAngleDeg: proj.kneeAngleDeg,
    supineShoulderToKneeDist: Math.max(0.05, proj.shoulderToKneeDist),
    supineTorsoLength: Math.max(0.05, proj.torsoLength),
    supineThighLength: Math.max(0.05, proj.thighLength),
    supineHipX: medHipX,
    supineHipY: medHipY,
    supineShoulderX: medShX,
    supineShoulderY: medShY,
    supineAnkleX: medAnkX,
    supineAnkleY: medAnkY,
    calibratedAtMs,
  }
}

interface ActiveCycle {
  startMs: number
  topValidatedMs: number | null
  peakElevationMs: number
  returnStartMs: number | null
  firstFaultMs: number | null
  firstFaultPose: readonly CompactPoseJoint[] | null
  firstFaultConf: number | null
  firstFaultReason: EvidenceSelectionReason | null
  maxTrunkElevationDeg: number
  maxRawTrunkElevationDeg: number
  maxTrunkAngleDeg: number
  minHipAngleDeg: number
  minShoulderKneeRatio: number
  maxShoulderLiftRatio: number
  maxHipLiftRatio: number
  maxFootLiftRatio: number
  maxAngularVelocityDegPerSec: number
  peakPose: readonly CompactPoseJoint[]
  peakConf: number
  topDwellFrames: number
  topDwellStartMs: number | null
  hadTopValidated: boolean
  reversalDwellFrames: number
  reversalDwellStartMs: number | null
  supineDwellFrames: number
  supineDwellStartMs: number | null
  minReturnElevationDeg: number
  lastReturnProgressMs: number
  reRiseDwellFrames: number
  reRiseDwellStartMs: number | null
  gluteBridgeFrames: number
  gluteBridgeStartMs: number | null
  gluteBridgeDetected: boolean
  footLiftFrames: number
  footLiftStartMs: number | null
  footLiftDetected: boolean
  kippingFrames: number
  kippingStartMs: number | null
  kippingDetected: boolean
  confidenceSum: number
  sampleCount: number
  viewpoint: ViewpointKind
}

interface EventEvidenceInput {
  startMs: number
  topValidatedMs: number | null
  peakElevationMs: number
  returnStartMs: number | null
  faultMs: number | null
  tempoNote?: TempoCoachingNote
  repQuality?: DepthQuality
  peakSelectionReason?: EvidenceSelectionReason
  faultSelectionReason?: EvidenceSelectionReason | null
  unscoredReason?: UnscoredEvidenceReason | null
  trackingLossEndMs?: number | null
  peakFrameConf?: number
  faultFrameConf?: number | null
  peakPose?: readonly CompactPoseJoint[]
  faultPose?: readonly CompactPoseJoint[] | null
}

/**
 * Pure deterministic temporal Sit-up state machine.
 * Completely independent from SquatStateMachine — zero DOM/browser dependencies.
 */
export class SitupStateMachine {
  private readonly config: SitupProtocolConfig
  private readonly extractor: SitupFeatureExtractor

  private phase: SitupPhase
  private baseline: SupineBaseline | null
  private calibBuffer: SupineCalibrationSample[]
  private calibrationBlockReason: SitupCalibrationBlockReason
  private validReps: number
  private invalidReps: number
  private unscoredCount: number
  private seqCounter: number
  private lastAcceptedAtMs: number
  private activeCycle: ActiveCycle | null

  private bridgeEntryFrames: number
  private bridgeEntryStartMs: number | null

  private pausedFromPhase: SitupPhase | null
  private pauseStartedAtMs: number | null
  private pauseOnsetPose: readonly CompactPoseJoint[] | null
  private pauseOnsetConf: number | null
  private pausedEmittedAbort: boolean
  private pausedReason:
    | 'LOW_CONFIDENCE'
    | 'OUT_OF_FRAME'
    | 'SECOND_PERSON'
    | 'LOW_LIGHT'
    | null
  private activeFrontalFrames: number

  private awaitingInitialSupine: boolean
  private initialSupineDwell: number
  private initialSupineStartMs: number | null
  private awaitingSupineReArm: boolean
  private reArmSupineDwell: number
  private reArmStartMs: number | null
  private scoringStartTimestampMs: number | null

  private lastFrameTimestampMs: number | null
  private lastStepResult: SitupStepResult | null
  private firstFrameTimestampMs: number | null
  private evidenceAvailability: EvidenceAvailability
  private history: SitupAttemptRecord[]

  constructor(config: SitupProtocolConfig = DEFAULT_SITUP_PROTOCOL) {
    this.config = config
    this.extractor = new SitupFeatureExtractor({
      minVisibility: config.minVisibility,
      frontalRatioMaxPreCalib: config.frontalRatioMaxPreCalib,
      diagonalRatioMin: config.diagonalRatioMin,
    })

    this.phase = SitupPhase.WAITING_READINESS
    this.baseline = null
    this.calibBuffer = []
    this.calibrationBlockReason = null
    this.validReps = 0
    this.invalidReps = 0
    this.unscoredCount = 0
    this.seqCounter = 0
    this.lastAcceptedAtMs = Number.NEGATIVE_INFINITY
    this.activeCycle = null

    this.bridgeEntryFrames = 0
    this.bridgeEntryStartMs = null

    this.pausedFromPhase = null
    this.pauseStartedAtMs = null
    this.pauseOnsetPose = null
    this.pauseOnsetConf = null
    this.pausedEmittedAbort = false
    this.pausedReason = null
    this.activeFrontalFrames = 0

    this.awaitingInitialSupine = false
    this.initialSupineDwell = 0
    this.initialSupineStartMs = null
    this.awaitingSupineReArm = false
    this.reArmSupineDwell = 0
    this.reArmStartMs = null
    this.scoringStartTimestampMs = null

    this.lastFrameTimestampMs = null
    this.lastStepResult = null
    this.firstFrameTimestampMs = null
    this.evidenceAvailability = EvidenceAvailability.TIMESTAMPS_ONLY
    this.history = []
  }

  getHistory(): readonly SitupAttemptRecord[] {
    return this.history
  }

  getCounts(): { validReps: number; invalidReps: number; unscoredCount: number } {
    return {
      validReps: this.validReps,
      invalidReps: this.invalidReps,
      unscoredCount: this.unscoredCount,
    }
  }

  getBaseline(): SupineBaseline | null {
    return this.baseline
  }

  getPhase(): SitupPhase {
    return this.phase
  }

  resetAll(): void {
    this.extractor.reset()
    this.phase = SitupPhase.WAITING_READINESS
    this.baseline = null
    this.calibBuffer = []
    this.calibrationBlockReason = null
    this.validReps = 0
    this.invalidReps = 0
    this.unscoredCount = 0
    this.seqCounter = 0
    this.lastAcceptedAtMs = Number.NEGATIVE_INFINITY
    this.activeCycle = null
    this.bridgeEntryFrames = 0
    this.bridgeEntryStartMs = null
    this.clearPauseState()
    this.awaitingInitialSupine = false
    this.initialSupineDwell = 0
    this.initialSupineStartMs = null
    this.awaitingSupineReArm = false
    this.reArmSupineDwell = 0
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
    this.calibBuffer = []
    this.calibrationBlockReason = null
    this.activeCycle = null
    this.bridgeEntryFrames = 0
    this.bridgeEntryStartMs = null
    this.clearPauseState()
    this.awaitingInitialSupine = false
    this.initialSupineDwell = 0
    this.initialSupineStartMs = null
    this.awaitingSupineReArm = false
    this.reArmSupineDwell = 0
    this.reArmStartMs = null
    this.scoringStartTimestampMs = null
    this.lastFrameTimestampMs = null
    this.lastStepResult = null
    this.phase = SitupPhase.WAITING_READINESS
  }

  seedVerifiedBaseline(
    baseline: SupineBaseline,
    options?: {
      awaitInitialSupine?: boolean
      scoringStartTimestampMs?: number
      timestampOriginMs?: number
      evidenceAvailability?: EvidenceAvailability
    },
  ): void {
    this.extractor.reset()
    this.calibBuffer = []
    this.calibrationBlockReason = null
    this.activeCycle = null
    this.bridgeEntryFrames = 0
    this.bridgeEntryStartMs = null
    this.clearPauseState()
    this.baseline = { ...baseline }
    this.phase = SitupPhase.READY_SUPINE
    this.awaitingInitialSupine = Boolean(options?.awaitInitialSupine)
    this.initialSupineDwell = 0
    this.initialSupineStartMs = null
    this.awaitingSupineReArm = false
    this.reArmSupineDwell = 0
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

  abortInFlightCycleOnPause(): void {
    this.extractor.reset()
    this.activeCycle = null
    this.bridgeEntryFrames = 0
    this.bridgeEntryStartMs = null
    this.clearPauseState()
    this.awaitingInitialSupine = false
    this.initialSupineDwell = 0
    this.initialSupineStartMs = null
    this.awaitingSupineReArm = false
    this.reArmSupineDwell = 0
    this.reArmStartMs = null
    this.scoringStartTimestampMs = null
    this.lastFrameTimestampMs = null
    this.lastStepResult = null
    if (this.baseline !== null) {
      this.phase = SitupPhase.READY_SUPINE
    } else {
      this.calibBuffer = []
      this.calibrationBlockReason = null
      this.phase = SitupPhase.WAITING_READINESS
    }
  }

  private clearPauseState(): void {
    this.pausedFromPhase = null
    this.pauseStartedAtMs = null
    this.pauseOnsetPose = null
    this.pauseOnsetConf = null
    this.pausedEmittedAbort = false
    this.pausedReason = null
    this.activeFrontalFrames = 0
  }

  private buildMeasurements(f: SitupFeatures) {
    return {
      exerciseId: 'situp' as const,
      trunkElevationDeg: f.trunkElevationDeg,
      trunkAngleDeg: f.trunkAngleDeg,
      hipAngleDeg: f.hipAngleDeg,
      kneeAngleDeg: f.kneeAngleDeg,
      shoulderKneeRatio: f.shoulderKneeRatio,
      hipLiftRatio: f.hipLiftRatio,
      footLiftRatio: f.footLiftRatio,
      activeLeg: f.activeLeg,
      viewpoint: f.viewpoint,
      calibrationBlockReason: this.calibrationBlockReason,
    }
  }

  private buildStep(
    readiness: ReturnType<typeof evaluateSitupCameraReadiness>,
    features: SitupFeatures,
    calibrationProgress: number,
    event: SitupAttemptRecord | null,
  ): SitupStepResult {
    const cycleProgress =
      this.baseline !== null && features.trunkElevationDeg !== null
        ? clamp(features.trunkElevationDeg / this.config.topMinTrunkElevationDeg, 0, 1.1)
        : 0

    const step: SitupStepResult = {
      phase: this.phase,
      validReps: this.validReps,
      invalidReps: this.invalidReps,
      unscoredCount: this.unscoredCount,
      calibrationProgress,
      baseline: this.baseline,
      cycleProgress,
      confidence: features.confidence,
      readiness,
      trackingPausedReason: this.phase === SitupPhase.PAUSED_UNCERTAIN ? this.pausedReason : null,
      measurements: this.buildMeasurements(features),
      event,
    }
    this.lastStepResult = step
    return step
  }

  private recordEvent(params: {
    outcome: RepOutcome
    reasonCode: SitupReasonCode
    romTier: SitupRomTier
    durationMs: number
    peakTrunkElevationDeg: number
    peakTrunkAngleDeg: number
    minHipAngleDeg: number
    minShoulderKneeRatio: number
    peakShoulderLiftRatio: number
    maxHipLiftRatio: number
    maxFootLiftRatio: number
    peakAngularVelocityDegPerSec: number
    returnTrunkElevationDeg: number
    meanConfidence: number
    viewpoint: ViewpointKind
    timestampMs: number
    evInput: EventEvidenceInput
  }): SitupAttemptRecord {
    this.seqCounter += 1
    const origin = this.firstFrameTimestampMs ?? 0
    const relTs = (raw: number) => Math.max(0, Math.round(raw - origin))
    const startTs = relTs(params.evInput.startMs)
    const peakCandidateTs = Math.max(startTs, relTs(params.evInput.peakElevationMs))
    const topTs =
      params.evInput.topValidatedMs !== null
        ? Math.min(peakCandidateTs, Math.max(startTs, relTs(params.evInput.topValidatedMs)))
        : null
    const peakTs = Math.max(topTs ?? startTs, peakCandidateTs)
    const completionTs = Math.max(peakTs, relTs(params.timestampMs))
    const returnTs =
      params.evInput.returnStartMs !== null
        ? Math.min(completionTs, Math.max(peakTs, relTs(params.evInput.returnStartMs)))
        : null
    const faultTs =
      params.evInput.faultMs !== null
        ? Math.min(completionTs, Math.max(startTs, relTs(params.evInput.faultMs)))
        : null
    const lossEndTs =
      typeof params.evInput.trackingLossEndMs === 'number'
        ? Math.max(faultTs ?? startTs, relTs(params.evInput.trackingLossEndMs))
        : null

    const safePeakElev = Number.isFinite(params.peakTrunkElevationDeg)
      ? params.peakTrunkElevationDeg
      : 0
    const safeHipAngle = Number.isFinite(params.minHipAngleDeg) ? params.minHipAngleDeg : 180
    const safeSkRatio = Number.isFinite(params.minShoulderKneeRatio)
      ? params.minShoulderKneeRatio
      : 1
    const safeDur = Math.max(0, Math.round(params.durationMs))
    const safeConf = clamp(params.meanConfidence, 0, 1)
    const repQuality = params.evInput.repQuality ?? DepthQuality.NOT_APPLICABLE

    const record: SitupAttemptRecord = {
      exerciseId: 'situp',
      seq: this.seqCounter,
      outcome: params.outcome,
      reasonCode: params.reasonCode,
      romTier: params.romTier,
      durationMs: safeDur,
      peakTrunkElevationDeg: safePeakElev,
      peakTrunkAngleDeg: Number.isFinite(params.peakTrunkAngleDeg) ? params.peakTrunkAngleDeg : 0,
      minHipAngleDeg: safeHipAngle,
      minShoulderKneeRatio: safeSkRatio,
      peakShoulderLiftRatio: Number.isFinite(params.peakShoulderLiftRatio)
        ? params.peakShoulderLiftRatio
        : 0,
      maxHipLiftRatio: Number.isFinite(params.maxHipLiftRatio) ? params.maxHipLiftRatio : 0,
      maxFootLiftRatio: Number.isFinite(params.maxFootLiftRatio) ? params.maxFootLiftRatio : 0,
      peakAngularVelocityDegPerSec: Number.isFinite(params.peakAngularVelocityDegPerSec)
        ? params.peakAngularVelocityDegPerSec
        : 0,
      returnTrunkElevationDeg: Number.isFinite(params.returnTrunkElevationDeg)
        ? params.returnTrunkElevationDeg
        : 0,
      meanConfidence: safeConf,
      viewpoint: params.viewpoint,
      timestampMs: params.timestampMs,
      ...(params.evInput.tempoNote ? { tempoNote: params.evInput.tempoNote } : {}),
      repQuality,
      evidence: {
        attemptId: `situp-${this.seqCounter}`,
        startTimestampMs: startTs,
        topValidatedTimestampMs: topTs,
        peakElevationTimestampMs: peakTs,
        returnStartTimestampMs: returnTs,
        completionTimestampMs: completionTs,
        faultTimestampMs: faultTs,
        durationMs: safeDur,
        landmarkConfidence: safeConf,
        outcome: params.outcome,
        reasonCode: params.reasonCode,
        availability: this.evidenceAvailability,
        peakTrunkElevationDeg: safePeakElev,
        minHipAngleDeg: safeHipAngle,
        minShoulderKneeRatio: safeSkRatio,
        targetTrunkElevationDeg: this.config.topMinTrunkElevationDeg,
        repQuality,
        ...(params.evInput.peakSelectionReason
          ? { peakSelectionReason: params.evInput.peakSelectionReason }
          : {}),
        faultSelectionReason: params.evInput.faultSelectionReason ?? null,
        unscoredReason: params.evInput.unscoredReason ?? null,
        trackingLossEndTimestampMs: lossEndTs,
        peakFrameConfidence: params.evInput.peakFrameConf ?? safeConf,
        faultFrameConfidence: params.evInput.faultFrameConf ?? null,
        maxDepthPose: params.evInput.peakPose ?? [],
        faultPose: params.evInput.faultPose ?? null,
      },
    }

    this.history.push(record)
    return record
  }

  private recordCycleFault(
    cycle: ActiveCycle,
    timestampMs: number,
    pose: readonly CompactPoseJoint[],
    confidence: number,
    reason: EvidenceSelectionReason,
  ): void {
    if (cycle.firstFaultMs === null) {
      cycle.firstFaultMs = timestampMs
      cycle.firstFaultPose = pose
      cycle.firstFaultConf = confidence
      cycle.firstFaultReason = reason
    }
  }

  private isInSupineBand(f: SitupFeatures): boolean {
    if (
      f.trunkElevationDeg === null ||
      f.shoulderLiftRatio === null ||
      f.hipLiftRatio === null
    ) {
      return false
    }
    return (
      f.trunkElevationDeg <= this.config.supineReturnMaxElevationDeg &&
      f.shoulderLiftRatio <= this.config.supineReturnMaxShoulderLiftRatio &&
      f.hipLiftRatio <= this.config.supineReturnMaxHipLiftRatio
    )
  }

  private isTopValidatedSample(f: SitupFeatures): boolean {
    if (
      f.trunkElevationDeg === null ||
      f.hipAngleDeg === null ||
      f.hipFlexionClosureDeg === null ||
      f.shoulderKneeRatio === null ||
      f.shoulderLiftRatio === null ||
      f.hipLiftRatio === null
    ) {
      return false
    }
    const hipOk =
      f.hipFlexionClosureDeg >= this.config.topMinHipClosureDeg ||
      f.hipAngleDeg <= this.config.topMaxHipAngleDeg
    return (
      f.trunkElevationDeg >= this.config.topMinTrunkElevationDeg &&
      hipOk &&
      f.shoulderKneeRatio <= this.config.topMaxShoulderKneeRatio &&
      f.shoulderLiftRatio >= this.config.topMinShoulderLiftRatio &&
      f.hipLiftRatio < this.config.gluteBridgeFaultHipLiftRatio
    )
  }

  private checkCalibrationWindow(sample: SupineCalibrationSample): boolean {
    const buf = this.calibBuffer
    if (buf.length <= 1) return true
    const trunks = buf.map((s) => s.instTrunkAngleDeg)
    const hips = buf.map((s) => s.instHipAngleDeg)
    const hipXs = buf.map((s) => s.hipX)
    const hipYs = buf.map((s) => s.hipY)
    const ankXs = buf.map((s) => s.ankleX)
    const ankYs = buf.map((s) => s.ankleY)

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

    void sample
    return (
      trunkSpread <= this.config.maxCalibWindowTrunkSpreadDeg &&
      hipSpread <= this.config.maxCalibWindowHipSpreadDeg &&
      hipDrift <= this.config.maxCalibJointDriftNorm &&
      ankDrift <= this.config.maxCalibJointDriftNorm
    )
  }

  private handleCalibration(
    frame: PoseFrameInput,
    readiness: ReturnType<typeof evaluateSitupCameraReadiness>,
    features: SitupFeatures,
  ): SitupStepResult {
    if (!readiness.allPassed || !features.usable) {
      this.calibBuffer = []
      this.phase = SitupPhase.WAITING_READINESS
      this.calibrationBlockReason =
        readiness.viewpoint === ViewpointKind.FRONTAL ? 'FRONTAL_VIEW_UNSUITABLE' : null
      return this.buildStep(readiness, features, 0, null)
    }

    this.phase = SitupPhase.SUPINE_CALIBRATING

    if (
      features.bodyTiltDeg === null ||
      features.instTrunkAngleDeg === null ||
      Math.abs(features.bodyTiltDeg) > this.config.maxBodyTiltDeg ||
      features.instTrunkAngleDeg < this.config.minSupineTrunkAngleDeg ||
      features.instTrunkAngleDeg > this.config.maxSupineTrunkAngleDeg
    ) {
      this.calibBuffer = []
      this.calibrationBlockReason = 'NOT_SUPINE'
      return this.buildStep(readiness, features, 0, null)
    }

    if (
      features.hipAnkleTiltDeg === null ||
      Math.abs(features.hipAnkleTiltDeg) > this.config.maxHipAnkleTiltDeg
    ) {
      this.calibBuffer = []
      this.calibrationBlockReason = 'FEET_NOT_GROUNDED'
      return this.buildStep(readiness, features, 0, null)
    }

    if (
      features.rawKneeAngleDeg === null ||
      features.instKneeLiftRatio === null ||
      features.rawKneeAngleDeg < this.config.minBentKneeAngleDeg ||
      features.rawKneeAngleDeg > this.config.maxBentKneeAngleDeg ||
      features.instKneeLiftRatio < this.config.minKneeLiftRatio
    ) {
      this.calibBuffer = []
      this.calibrationBlockReason = 'KNEES_NOT_BENT'
      return this.buildStep(readiness, features, 0, null)
    }

    const sample: SupineCalibrationSample = {
      timestampMs: frame.timestampMs,
      shoulderX: features.shoulderX!,
      shoulderY: features.shoulderY!,
      hipX: features.hipX!,
      hipY: features.hipY!,
      kneeX: features.kneeX!,
      kneeY: features.kneeY!,
      ankleX: features.ankleX!,
      ankleY: features.ankleY!,
      frontalRatio: features.frontalRatio,
      instTrunkAngleDeg: features.instTrunkAngleDeg,
      instHipAngleDeg: features.rawHipAngleDeg ?? 180,
    }

    if (this.calibBuffer.length > 0) {
      const prev = this.calibBuffer[this.calibBuffer.length - 1]
      const trunkJump = Math.abs(sample.instTrunkAngleDeg - prev.instTrunkAngleDeg)
      const hipJump = Math.hypot(sample.hipX - prev.hipX, sample.hipY - prev.hipY)
      const ankJump = Math.hypot(sample.ankleX - prev.ankleX, sample.ankleY - prev.ankleY)
      if (
        trunkJump > this.config.maxCalibStepTrunkDeltaDeg ||
        hipJump > 0.03 ||
        ankJump > 0.03
      ) {
        this.calibBuffer = [sample]
        this.calibrationBlockReason = 'MOVING_INTO_POSITION'
        return this.buildStep(readiness, features, 0, null)
      }
    }

    this.calibBuffer.push(sample)
    while (this.calibBuffer.length > 1 && !this.checkCalibrationWindow(sample)) {
      this.calibBuffer.shift()
      this.calibrationBlockReason = 'MOVING_INTO_POSITION'
    }

    const elapsed = sample.timestampMs - this.calibBuffer[0].timestampMs
    const minRequiredFrames =
      elapsed >= this.config.calibrationMinDurationMs
        ? Math.min(this.config.calibrationFrames, 10)
        : this.config.calibrationFrames

    if (
      this.calibBuffer.length >= minRequiredFrames &&
      elapsed >= this.config.calibrationMinDurationMs
    ) {
      this.baseline = buildSupineBaselineFromSamples(this.calibBuffer, frame.timestampMs)
      this.calibBuffer = []
      this.calibrationBlockReason = null
      this.extractor.reset()
      this.phase = SitupPhase.READY_SUPINE
      const postFeatures = this.extractor.update(frame, this.baseline)
      return this.buildStep(readiness, postFeatures, 1, null)
    }

    if (this.calibBuffer.length > 1) {
      this.calibrationBlockReason = null
    }
    const frameProgress = this.calibBuffer.length / this.config.calibrationFrames
    const durationProgress = elapsed / this.config.calibrationMinDurationMs
    const progress = clamp(Math.min(frameProgress, durationProgress), 0, 0.99)
    return this.buildStep(readiness, features, progress, null)
  }

  private createActiveCycle(
    timestampMs: number,
    features: SitupFeatures,
    pose: readonly CompactPoseJoint[],
    viewpoint: ViewpointKind,
  ): ActiveCycle {
    const elev = features.trunkElevationDeg ?? 0
    const rawElev = features.rawTrunkElevationDeg ?? elev
    return {
      startMs: timestampMs,
      topValidatedMs: null,
      peakElevationMs: timestampMs,
      returnStartMs: null,
      firstFaultMs: null,
      firstFaultPose: null,
      firstFaultConf: null,
      firstFaultReason: null,
      maxTrunkElevationDeg: elev,
      maxRawTrunkElevationDeg: rawElev,
      maxTrunkAngleDeg: features.trunkAngleDeg ?? 0,
      minHipAngleDeg: features.hipAngleDeg ?? 180,
      minShoulderKneeRatio: features.shoulderKneeRatio ?? 1,
      maxShoulderLiftRatio: features.shoulderLiftRatio ?? 0,
      maxHipLiftRatio: features.hipLiftRatio ?? 0,
      maxFootLiftRatio: features.footLiftRatio ?? 0,
      maxAngularVelocityDegPerSec: Math.max(0, features.trunkAngularVelocityDegPerSec),
      peakPose: pose,
      peakConf: features.confidence,
      topDwellFrames: 0,
      topDwellStartMs: null,
      hadTopValidated: false,
      reversalDwellFrames: 0,
      reversalDwellStartMs: null,
      supineDwellFrames: 0,
      supineDwellStartMs: null,
      minReturnElevationDeg: elev,
      lastReturnProgressMs: timestampMs,
      reRiseDwellFrames: 0,
      reRiseDwellStartMs: null,
      gluteBridgeFrames: 0,
      gluteBridgeStartMs: null,
      gluteBridgeDetected: false,
      footLiftFrames: 0,
      footLiftStartMs: null,
      footLiftDetected: false,
      kippingFrames: 0,
      kippingStartMs: null,
      kippingDetected: false,
      confidenceSum: features.confidence,
      sampleCount: 1,
      viewpoint,
    }
  }

  private updateCycleMetricsAndFaults(
    cycle: ActiveCycle,
    timestampMs: number,
    features: SitupFeatures,
    pose: readonly CompactPoseJoint[],
  ): void {
    const elev = features.trunkElevationDeg ?? 0
    const rawElev = features.rawTrunkElevationDeg ?? elev
    const hipAngle = features.hipAngleDeg ?? 180
    const skRatio = features.shoulderKneeRatio ?? 1
    const shLift = features.shoulderLiftRatio ?? 0
    const hipLift = features.hipLiftRatio ?? 0
    const footLift = features.footLiftRatio ?? 0
    const vel = features.trunkAngularVelocityDegPerSec
    const kneeAngle = features.kneeAngleDeg ?? this.baseline?.supineKneeAngleDeg ?? 90
    const baseKnee = this.baseline?.supineKneeAngleDeg ?? 90

    cycle.confidenceSum += features.confidence
    cycle.sampleCount += 1

    const isPureBridgeRising =
      !cycle.hadTopValidated &&
      cycle.maxTrunkElevationDeg < this.config.risingEntryElevationDeg &&
      hipLift > cycle.maxHipLiftRatio

    if (rawElev > cycle.maxRawTrunkElevationDeg || isPureBridgeRising) {
      if (rawElev > cycle.maxRawTrunkElevationDeg) {
        cycle.maxRawTrunkElevationDeg = rawElev
      }
      cycle.peakElevationMs = timestampMs
      cycle.peakPose = pose
      cycle.peakConf = features.confidence
    }

    if (elev > cycle.maxTrunkElevationDeg) cycle.maxTrunkElevationDeg = elev
    if ((features.trunkAngleDeg ?? 0) > cycle.maxTrunkAngleDeg) {
      cycle.maxTrunkAngleDeg = features.trunkAngleDeg ?? 0
    }
    if (hipAngle < cycle.minHipAngleDeg) cycle.minHipAngleDeg = hipAngle
    if (skRatio < cycle.minShoulderKneeRatio) cycle.minShoulderKneeRatio = skRatio
    if (shLift > cycle.maxShoulderLiftRatio) cycle.maxShoulderLiftRatio = shLift
    if (hipLift > cycle.maxHipLiftRatio) cycle.maxHipLiftRatio = hipLift
    if (footLift > cycle.maxFootLiftRatio) cycle.maxFootLiftRatio = footLift
    if (vel > cycle.maxAngularVelocityDegPerSec) cycle.maxAngularVelocityDegPerSec = vel

    // Glute bridge dwell check.
    if (hipLift >= this.config.gluteBridgeFaultHipLiftRatio) {
      if (cycle.gluteBridgeFrames === 0) cycle.gluteBridgeStartMs = timestampMs
      cycle.gluteBridgeFrames += 1
      const dwellMs = timestampMs - (cycle.gluteBridgeStartMs ?? timestampMs)
      if (cycle.gluteBridgeFrames >= this.config.faultDwellFrames && dwellMs >= this.config.minPhaseDwellMs) {
        cycle.gluteBridgeDetected = true
        this.recordCycleFault(
          cycle,
          cycle.gluteBridgeStartMs ?? timestampMs,
          pose,
          features.confidence,
          EvidenceSelectionReason.POSTURE_OR_FOOT_DRIFT_ONSET,
        )
      }
    } else {
      cycle.gluteBridgeFrames = 0
      cycle.gluteBridgeStartMs = null
    }

    // Excessive foot lift dwell check.
    if (footLift >= this.config.excessiveFootLiftRatio) {
      if (cycle.footLiftFrames === 0) cycle.footLiftStartMs = timestampMs
      cycle.footLiftFrames += 1
      const dwellMs = timestampMs - (cycle.footLiftStartMs ?? timestampMs)
      if (cycle.footLiftFrames >= this.config.faultDwellFrames && dwellMs >= this.config.minPhaseDwellMs) {
        cycle.footLiftDetected = true
        this.recordCycleFault(
          cycle,
          cycle.footLiftStartMs ?? timestampMs,
          pose,
          features.confidence,
          EvidenceSelectionReason.POSTURE_OR_FOOT_DRIFT_ONSET,
        )
      }
    } else {
      cycle.footLiftFrames = 0
      cycle.footLiftStartMs = null
    }

    // Kipping / excessive momentum check while rising.
    const risingPhase =
      this.phase === SitupPhase.RISING || this.phase === SitupPhase.TOP_VALIDATED
    const highPureVelocity =
      risingPhase && vel >= this.config.kippingAngularVelocityDegPerSec
    const comboKip =
      risingPhase &&
      vel >= this.config.kippingComboVelocityDegPerSec &&
      (kneeAngle - baseKnee >= this.config.kippingKneeKickDeltaDeg ||
        hipLift >= this.config.kippingHipHeaveRatio)

    if (highPureVelocity || comboKip) {
      if (cycle.kippingFrames === 0) cycle.kippingStartMs = timestampMs
      cycle.kippingFrames += 1
      if (cycle.kippingFrames >= this.config.faultDwellFrames) {
        cycle.kippingDetected = true
        this.recordCycleFault(
          cycle,
          cycle.kippingStartMs ?? timestampMs,
          pose,
          features.confidence,
          EvidenceSelectionReason.POSTURE_OR_FOOT_DRIFT_ONSET,
        )
      }
    } else {
      cycle.kippingFrames = 0
      cycle.kippingStartMs = null
    }
  }

  private finalizeCompletedCycle(
    cycle: ActiveCycle,
    timestampMs: number,
    features: SitupFeatures,
  ): SitupAttemptRecord | null {
    const durationMs = timestampMs - cycle.startMs
    const meanConf = cycle.confidenceSum / Math.max(1, cycle.sampleCount)
    const retElev = features.trunkElevationDeg ?? 0

    // Sub-glitch movement filter (ignore brief sensor noise without penalizing athlete).
    if (durationMs < this.config.minCycleGlitchDurationMs) {
      if (
        !cycle.hadTopValidated &&
        cycle.maxTrunkElevationDeg < 22 &&
        !cycle.gluteBridgeDetected
      ) {
        return null
      }
      this.invalidReps += 1
      return this.recordEvent({
        outcome: RepOutcome.REJECTED_REP,
        reasonCode: SitupReasonCode.AMBIGUOUS_CYCLE,
        romTier: SitupRomTier.NONE,
        durationMs,
        peakTrunkElevationDeg: cycle.maxTrunkElevationDeg,
        peakTrunkAngleDeg: cycle.maxTrunkAngleDeg,
        minHipAngleDeg: cycle.minHipAngleDeg,
        minShoulderKneeRatio: cycle.minShoulderKneeRatio,
        peakShoulderLiftRatio: cycle.maxShoulderLiftRatio,
        maxHipLiftRatio: cycle.maxHipLiftRatio,
        maxFootLiftRatio: cycle.maxFootLiftRatio,
        peakAngularVelocityDegPerSec: cycle.maxAngularVelocityDegPerSec,
        returnTrunkElevationDeg: retElev,
        meanConfidence: meanConf,
        viewpoint: cycle.viewpoint,
        timestampMs,
        evInput: {
          startMs: cycle.startMs,
          topValidatedMs: cycle.topValidatedMs,
          peakElevationMs: cycle.peakElevationMs,
          returnStartMs: cycle.returnStartMs,
          faultMs: cycle.firstFaultMs ?? cycle.peakElevationMs,
          peakSelectionReason: EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST,
          faultSelectionReason: EvidenceSelectionReason.INSUFFICIENT_TEMPORAL_EVIDENCE,
          peakFrameConf: cycle.peakConf,
          faultFrameConf: cycle.firstFaultConf ?? cycle.peakConf,
          peakPose: cycle.peakPose,
          faultPose: cycle.firstFaultPose ?? cycle.peakPose,
        },
      })
    }

    if (cycle.gluteBridgeDetected) {
      this.invalidReps += 1
      return this.recordEvent({
        outcome: RepOutcome.REJECTED_REP,
        reasonCode: SitupReasonCode.GLUTE_BRIDGE,
        romTier: SitupRomTier.NONE,
        durationMs,
        peakTrunkElevationDeg: cycle.maxTrunkElevationDeg,
        peakTrunkAngleDeg: cycle.maxTrunkAngleDeg,
        minHipAngleDeg: cycle.minHipAngleDeg,
        minShoulderKneeRatio: cycle.minShoulderKneeRatio,
        peakShoulderLiftRatio: cycle.maxShoulderLiftRatio,
        maxHipLiftRatio: cycle.maxHipLiftRatio,
        maxFootLiftRatio: cycle.maxFootLiftRatio,
        peakAngularVelocityDegPerSec: cycle.maxAngularVelocityDegPerSec,
        returnTrunkElevationDeg: retElev,
        meanConfidence: meanConf,
        viewpoint: cycle.viewpoint,
        timestampMs,
        evInput: {
          startMs: cycle.startMs,
          topValidatedMs: cycle.topValidatedMs,
          peakElevationMs: cycle.peakElevationMs,
          returnStartMs: cycle.returnStartMs,
          faultMs: cycle.firstFaultMs ?? cycle.peakElevationMs,
          peakSelectionReason: EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST,
          faultSelectionReason: EvidenceSelectionReason.POSTURE_OR_FOOT_DRIFT_ONSET,
          peakFrameConf: cycle.peakConf,
          faultFrameConf: cycle.firstFaultConf ?? cycle.peakConf,
          peakPose: cycle.peakPose,
          faultPose: cycle.firstFaultPose ?? cycle.peakPose,
        },
      })
    }

    if (cycle.footLiftDetected) {
      this.invalidReps += 1
      return this.recordEvent({
        outcome: RepOutcome.REJECTED_REP,
        reasonCode: SitupReasonCode.EXCESSIVE_FOOT_LIFT,
        romTier: cycle.hadTopValidated ? SitupRomTier.STANDARD_SITUP : SitupRomTier.PARTIAL_SITUP,
        durationMs,
        peakTrunkElevationDeg: cycle.maxTrunkElevationDeg,
        peakTrunkAngleDeg: cycle.maxTrunkAngleDeg,
        minHipAngleDeg: cycle.minHipAngleDeg,
        minShoulderKneeRatio: cycle.minShoulderKneeRatio,
        peakShoulderLiftRatio: cycle.maxShoulderLiftRatio,
        maxHipLiftRatio: cycle.maxHipLiftRatio,
        maxFootLiftRatio: cycle.maxFootLiftRatio,
        peakAngularVelocityDegPerSec: cycle.maxAngularVelocityDegPerSec,
        returnTrunkElevationDeg: retElev,
        meanConfidence: meanConf,
        viewpoint: cycle.viewpoint,
        timestampMs,
        evInput: {
          startMs: cycle.startMs,
          topValidatedMs: cycle.topValidatedMs,
          peakElevationMs: cycle.peakElevationMs,
          returnStartMs: cycle.returnStartMs,
          faultMs: cycle.firstFaultMs ?? cycle.peakElevationMs,
          peakSelectionReason: EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST,
          faultSelectionReason: EvidenceSelectionReason.POSTURE_OR_FOOT_DRIFT_ONSET,
          peakFrameConf: cycle.peakConf,
          faultFrameConf: cycle.firstFaultConf ?? cycle.peakConf,
          peakPose: cycle.peakPose,
          faultPose: cycle.firstFaultPose ?? cycle.peakPose,
        },
      })
    }

    if (
      cycle.kippingDetected ||
      (cycle.hadTopValidated && durationMs < this.config.minControlledRepDurationMs)
    ) {
      this.invalidReps += 1
      return this.recordEvent({
        outcome: RepOutcome.REJECTED_REP,
        reasonCode: SitupReasonCode.KIPPING_MOMENTUM,
        romTier: cycle.hadTopValidated ? SitupRomTier.STANDARD_SITUP : SitupRomTier.PARTIAL_SITUP,
        durationMs,
        peakTrunkElevationDeg: cycle.maxTrunkElevationDeg,
        peakTrunkAngleDeg: cycle.maxTrunkAngleDeg,
        minHipAngleDeg: cycle.minHipAngleDeg,
        minShoulderKneeRatio: cycle.minShoulderKneeRatio,
        peakShoulderLiftRatio: cycle.maxShoulderLiftRatio,
        maxHipLiftRatio: cycle.maxHipLiftRatio,
        maxFootLiftRatio: cycle.maxFootLiftRatio,
        peakAngularVelocityDegPerSec: cycle.maxAngularVelocityDegPerSec,
        returnTrunkElevationDeg: retElev,
        meanConfidence: meanConf,
        viewpoint: cycle.viewpoint,
        timestampMs,
        evInput: {
          startMs: cycle.startMs,
          topValidatedMs: cycle.topValidatedMs,
          peakElevationMs: cycle.peakElevationMs,
          returnStartMs: cycle.returnStartMs,
          faultMs: cycle.firstFaultMs ?? cycle.peakElevationMs,
          peakSelectionReason: EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST,
          faultSelectionReason: EvidenceSelectionReason.POSTURE_OR_FOOT_DRIFT_ONSET,
          peakFrameConf: cycle.peakConf,
          faultFrameConf: cycle.firstFaultConf ?? cycle.peakConf,
          peakPose: cycle.peakPose,
          faultPose: cycle.firstFaultPose ?? cycle.peakPose,
        },
      })
    }

    if (!cycle.hadTopValidated) {
      const isMicro = cycle.maxTrunkElevationDeg < this.config.microCrunchMaxElevationDeg
      const borderlineShallow =
        cycle.maxTrunkElevationDeg >= this.config.topMinTrunkElevationDeg - 6
      this.invalidReps += 1
      return this.recordEvent({
        outcome: RepOutcome.REJECTED_REP,
        reasonCode: isMicro ? SitupReasonCode.MICRO_CRUNCH : SitupReasonCode.PARTIAL_SITUP,
        romTier: isMicro ? SitupRomTier.MICRO_CRUNCH : SitupRomTier.PARTIAL_SITUP,
        durationMs,
        peakTrunkElevationDeg: cycle.maxTrunkElevationDeg,
        peakTrunkAngleDeg: cycle.maxTrunkAngleDeg,
        minHipAngleDeg: cycle.minHipAngleDeg,
        minShoulderKneeRatio: cycle.minShoulderKneeRatio,
        peakShoulderLiftRatio: cycle.maxShoulderLiftRatio,
        maxHipLiftRatio: cycle.maxHipLiftRatio,
        maxFootLiftRatio: cycle.maxFootLiftRatio,
        peakAngularVelocityDegPerSec: cycle.maxAngularVelocityDegPerSec,
        returnTrunkElevationDeg: retElev,
        meanConfidence: meanConf,
        viewpoint: cycle.viewpoint,
        timestampMs,
        evInput: {
          startMs: cycle.startMs,
          topValidatedMs: null,
          peakElevationMs: cycle.peakElevationMs,
          returnStartMs: cycle.returnStartMs,
          faultMs: cycle.peakElevationMs,
          repQuality: borderlineShallow
            ? DepthQuality.BORDERLINE_SHALLOW
            : DepthQuality.CLEAR_SHALLOW,
          peakSelectionReason: EvidenceSelectionReason.DEPTH_ABOVE_PARALLEL_BOUNDARY,
          faultSelectionReason: EvidenceSelectionReason.DEPTH_ABOVE_PARALLEL_BOUNDARY,
          peakFrameConf: cycle.peakConf,
          faultFrameConf: cycle.peakConf,
          peakPose: cycle.peakPose,
          faultPose: cycle.peakPose,
        },
      })
    }

    if (durationMs > this.config.maxRepDurationMs) {
      this.invalidReps += 1
      return this.recordEvent({
        outcome: RepOutcome.REJECTED_REP,
        reasonCode: SitupReasonCode.AMBIGUOUS_CYCLE,
        romTier: SitupRomTier.STANDARD_SITUP,
        durationMs,
        peakTrunkElevationDeg: cycle.maxTrunkElevationDeg,
        peakTrunkAngleDeg: cycle.maxTrunkAngleDeg,
        minHipAngleDeg: cycle.minHipAngleDeg,
        minShoulderKneeRatio: cycle.minShoulderKneeRatio,
        peakShoulderLiftRatio: cycle.maxShoulderLiftRatio,
        maxHipLiftRatio: cycle.maxHipLiftRatio,
        maxFootLiftRatio: cycle.maxFootLiftRatio,
        peakAngularVelocityDegPerSec: cycle.maxAngularVelocityDegPerSec,
        returnTrunkElevationDeg: retElev,
        meanConfidence: meanConf,
        viewpoint: cycle.viewpoint,
        timestampMs,
        evInput: {
          startMs: cycle.startMs,
          topValidatedMs: cycle.topValidatedMs,
          peakElevationMs: cycle.peakElevationMs,
          returnStartMs: cycle.returnStartMs,
          faultMs: cycle.peakElevationMs,
          peakSelectionReason: EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST,
          faultSelectionReason: EvidenceSelectionReason.INSUFFICIENT_TEMPORAL_EVIDENCE,
          peakFrameConf: cycle.peakConf,
          faultFrameConf: cycle.peakConf,
          peakPose: cycle.peakPose,
          faultPose: cycle.peakPose,
        },
      })
    }

    // Inter-rep cooldown suppresses duplicate events on fast boundary wobble.
    if (timestampMs - this.lastAcceptedAtMs < this.config.interRepCooldownMs) {
      return null
    }

    const isFull =
      cycle.maxTrunkElevationDeg >= this.config.fullSitupMinElevationDeg &&
      cycle.minShoulderKneeRatio <= this.config.fullSitupMaxShoulderKneeRatio &&
      cycle.minHipAngleDeg <= this.config.fullSitupMaxHipAngleDeg

    const repQuality =
      cycle.maxTrunkElevationDeg <= this.config.topMinTrunkElevationDeg + 5
        ? DepthQuality.BORDERLINE_PARALLEL
        : DepthQuality.CLEAR_PASS

    const tempoNote: TempoCoachingNote =
      durationMs < this.config.fastTempoMaxDurationMs
        ? 'FAST_TEMPO'
        : durationMs > this.config.slowTempoMinDurationMs
          ? 'SLOW_TEMPO'
          : null

    this.validReps += 1
    this.lastAcceptedAtMs = timestampMs

    return this.recordEvent({
      outcome: RepOutcome.ACCEPTED_REP,
      reasonCode: isFull ? SitupReasonCode.VALID_FULL_SITUP : SitupReasonCode.VALID_SITUP,
      romTier: isFull ? SitupRomTier.FULL_SITUP : SitupRomTier.STANDARD_SITUP,
      durationMs,
      peakTrunkElevationDeg: cycle.maxTrunkElevationDeg,
      peakTrunkAngleDeg: cycle.maxTrunkAngleDeg,
      minHipAngleDeg: cycle.minHipAngleDeg,
      minShoulderKneeRatio: cycle.minShoulderKneeRatio,
      peakShoulderLiftRatio: cycle.maxShoulderLiftRatio,
      maxHipLiftRatio: cycle.maxHipLiftRatio,
      maxFootLiftRatio: cycle.maxFootLiftRatio,
      peakAngularVelocityDegPerSec: cycle.maxAngularVelocityDegPerSec,
      returnTrunkElevationDeg: retElev,
      meanConfidence: meanConf,
      viewpoint: cycle.viewpoint,
      timestampMs,
      evInput: {
        startMs: cycle.startMs,
        topValidatedMs: cycle.topValidatedMs,
        peakElevationMs: cycle.peakElevationMs,
        returnStartMs: cycle.returnStartMs,
        faultMs: null,
        tempoNote,
        repQuality,
        peakSelectionReason: EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST,
        faultSelectionReason: null,
        peakFrameConf: cycle.peakConf,
        faultFrameConf: null,
        peakPose: cycle.peakPose,
        faultPose: null,
      },
    })
  }

  private emitIncompleteReturn(
    cycle: ActiveCycle,
    timestampMs: number,
    features: SitupFeatures,
    pose: readonly CompactPoseJoint[],
  ): SitupAttemptRecord {
    this.invalidReps += 1
    return this.recordEvent({
      outcome: RepOutcome.REJECTED_REP,
      reasonCode: SitupReasonCode.INCOMPLETE_RETURN,
      romTier: cycle.hadTopValidated ? SitupRomTier.STANDARD_SITUP : SitupRomTier.PARTIAL_SITUP,
      durationMs: timestampMs - cycle.startMs,
      peakTrunkElevationDeg: cycle.maxTrunkElevationDeg,
      peakTrunkAngleDeg: cycle.maxTrunkAngleDeg,
      minHipAngleDeg: cycle.minHipAngleDeg,
      minShoulderKneeRatio: cycle.minShoulderKneeRatio,
      peakShoulderLiftRatio: cycle.maxShoulderLiftRatio,
      maxHipLiftRatio: cycle.maxHipLiftRatio,
      maxFootLiftRatio: cycle.maxFootLiftRatio,
      peakAngularVelocityDegPerSec: cycle.maxAngularVelocityDegPerSec,
      returnTrunkElevationDeg: cycle.minReturnElevationDeg,
      meanConfidence: cycle.confidenceSum / Math.max(1, cycle.sampleCount),
      viewpoint: cycle.viewpoint,
      timestampMs,
      evInput: {
        startMs: cycle.startMs,
        topValidatedMs: cycle.topValidatedMs,
        peakElevationMs: cycle.peakElevationMs,
        returnStartMs: cycle.returnStartMs,
        faultMs: timestampMs,
        peakSelectionReason: EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST,
        faultSelectionReason: EvidenceSelectionReason.ASCENT_REVERSAL_PEAK,
        peakFrameConf: cycle.peakConf,
        faultFrameConf: features.confidence,
        peakPose: cycle.peakPose,
        faultPose: pose,
      },
    })
  }

  update(frame: PoseFrameInput): SitupStepResult {
    // Duplicate / non-monotonic frame guard (never mutates filters or counts).
    if (
      this.lastFrameTimestampMs !== null &&
      frame.timestampMs <= this.lastFrameTimestampMs &&
      this.lastStepResult !== null
    ) {
      return {
        ...this.lastStepResult,
        event: null,
      }
    }
    if (this.firstFrameTimestampMs === null) {
      this.firstFrameTimestampMs = frame.timestampMs
    }
    this.lastFrameTimestampMs = frame.timestampMs

    const features = this.extractor.update(frame, this.baseline)
    const readiness = evaluateSitupCameraReadiness(frame, features.viewpoint)

    if (this.baseline === null) {
      return this.handleCalibration(frame, readiness, features)
    }

    const activePoseLandmarks =
      readiness.primaryPoseIndex >= 0 && frame.allPosesLandmarks?.[readiness.primaryPoseIndex]
        ? frame.allPosesLandmarks[readiness.primaryPoseIndex]
        : frame.landmarks
    const compactPose = extractCompactPose(activePoseLandmarks)

    // Pre-scoring warm-up window (used by uploaded-video analyzer to exclude lead-in positioning).
    if (
      this.scoringStartTimestampMs !== null &&
      frame.timestampMs < this.scoringStartTimestampMs
    ) {
      this.phase = SitupPhase.READY_SUPINE
      return this.buildStep(readiness, features, 1, null)
    }

    // Active frontal-drift dwell guard.
    const isActiveFrontal =
      features.frontalRatio !== null && features.frontalRatio > this.config.frontalRatioMaxActive
    if (isActiveFrontal) {
      this.activeFrontalFrames += 1
    } else {
      this.activeFrontalFrames = 0
    }

    // Tracking uncertainty & unscored separation.
    const pauseReason:
      | 'LOW_CONFIDENCE'
      | 'OUT_OF_FRAME'
      | 'SECOND_PERSON'
      | 'LOW_LIGHT'
      | null = readiness.secondPersonConflict
      ? 'SECOND_PERSON'
      : readiness.lightingLow
        ? 'LOW_LIGHT'
        : !features.inFrameBounds || this.activeFrontalFrames >= 4
          ? 'OUT_OF_FRAME'
          : !features.usable || features.confidence <= this.config.pauseVisibility
            ? 'LOW_CONFIDENCE'
            : null

    if (this.phase === SitupPhase.PAUSED_UNCERTAIN) {
      let event: SitupAttemptRecord | null = null
      const lossElapsed = frame.timestampMs - (this.pauseStartedAtMs ?? frame.timestampMs)

      if (
        !this.pausedEmittedAbort &&
        this.activeCycle !== null &&
        this.pausedFromPhase !== null &&
        isInFlightPhase(this.pausedFromPhase) &&
        lossElapsed > this.config.maxTrackingBridgeMs
      ) {
        const cycle = this.activeCycle
        this.unscoredCount += 1
        event = this.recordEvent({
          outcome: RepOutcome.UNSCORED_TRACKING_LOSS,
          reasonCode: SitupReasonCode.TRACKING_LOSS_ABORT,
          romTier: SitupRomTier.NONE,
          durationMs: frame.timestampMs - cycle.startMs,
          peakTrunkElevationDeg: cycle.maxTrunkElevationDeg,
          peakTrunkAngleDeg: cycle.maxTrunkAngleDeg,
          minHipAngleDeg: cycle.minHipAngleDeg,
          minShoulderKneeRatio: cycle.minShoulderKneeRatio,
          peakShoulderLiftRatio: cycle.maxShoulderLiftRatio,
          maxHipLiftRatio: cycle.maxHipLiftRatio,
          maxFootLiftRatio: cycle.maxFootLiftRatio,
          peakAngularVelocityDegPerSec: cycle.maxAngularVelocityDegPerSec,
          returnTrunkElevationDeg: features.trunkElevationDeg ?? 0,
          meanConfidence: cycle.confidenceSum / Math.max(1, cycle.sampleCount),
          viewpoint: cycle.viewpoint,
          timestampMs: frame.timestampMs,
          evInput: {
            startMs: cycle.startMs,
            topValidatedMs: cycle.topValidatedMs,
            peakElevationMs: cycle.peakElevationMs,
            returnStartMs: cycle.returnStartMs,
            faultMs: this.pauseStartedAtMs ?? frame.timestampMs,
            trackingLossEndMs: frame.timestampMs,
            unscoredReason: this.pausedReason ?? 'LOW_CONFIDENCE',
            peakSelectionReason: EvidenceSelectionReason.TRUE_PHYSICAL_DEEPEST,
            faultSelectionReason: EvidenceSelectionReason.TRACKING_LOSS_ONSET,
            peakFrameConf: cycle.peakConf,
            faultFrameConf: this.pauseOnsetConf ?? features.confidence,
            peakPose: cycle.peakPose,
            faultPose: this.pauseOnsetPose ?? compactPose,
          },
        })
        this.activeCycle = null
        this.pausedEmittedAbort = true
      }

      const recovered =
        pauseReason === null &&
        features.usable &&
        features.confidence >= this.config.resumeVisibility &&
        features.inFrameBounds &&
        !readiness.lightingLow &&
        !readiness.secondPersonConflict &&
        this.activeFrontalFrames === 0

      if (recovered) {
        if (this.activeCycle !== null && !this.pausedEmittedAbort && this.pausedFromPhase !== null) {
          this.phase = this.pausedFromPhase
        } else {
          this.phase = SitupPhase.READY_SUPINE
          this.awaitingSupineReArm = true
          this.reArmSupineDwell = 0
          this.reArmStartMs = null
        }
        this.clearPauseState()
      }

      return this.buildStep(readiness, features, 1, event)
    }

    if (pauseReason !== null) {
      this.pausedFromPhase = this.phase
      this.pauseStartedAtMs = frame.timestampMs
      this.pauseOnsetPose = compactPose
      this.pauseOnsetConf = features.confidence
      this.pausedEmittedAbort = false
      this.pausedReason = pauseReason
      this.phase = SitupPhase.PAUSED_UNCERTAIN
      return this.buildStep(readiness, features, 1, null)
    }

    // Optional opening mid-rep skip gate until athlete settles into supine.
    if (this.awaitingInitialSupine) {
      if (this.isInSupineBand(features)) {
        if (this.initialSupineDwell === 0) this.initialSupineStartMs = frame.timestampMs
        this.initialSupineDwell += 1
        const dwellMs = frame.timestampMs - (this.initialSupineStartMs ?? frame.timestampMs)
        if (this.initialSupineDwell >= this.config.supineDwellFrames && dwellMs >= this.config.minPhaseDwellMs) {
          this.awaitingInitialSupine = false
          this.initialSupineDwell = 0
          this.initialSupineStartMs = null
        }
      } else {
        this.initialSupineDwell = 0
        this.initialSupineStartMs = null
      }
      this.phase = SitupPhase.READY_SUPINE
      return this.buildStep(readiness, features, 1, null)
    }

    // Mandatory supine re-arm gate after incomplete return or unscored abort.
    if (this.awaitingSupineReArm) {
      if (this.isInSupineBand(features)) {
        if (this.reArmSupineDwell === 0) this.reArmStartMs = frame.timestampMs
        this.reArmSupineDwell += 1
        const dwellMs = frame.timestampMs - (this.reArmStartMs ?? frame.timestampMs)
        if (this.reArmSupineDwell >= this.config.supineDwellFrames && dwellMs >= this.config.minPhaseDwellMs) {
          this.awaitingSupineReArm = false
          this.reArmSupineDwell = 0
          this.reArmStartMs = null
        }
      } else {
        this.reArmSupineDwell = 0
        this.reArmStartMs = null
      }
      this.phase = SitupPhase.READY_SUPINE
      return this.buildStep(readiness, features, 1, null)
    }

    const elev = features.trunkElevationDeg ?? 0
    const shLift = features.shoulderLiftRatio ?? 0
    const hipClosure = features.hipFlexionClosureDeg ?? 0
    const hipLift = features.hipLiftRatio ?? 0

    let event: SitupAttemptRecord | null = null

    if (this.phase === SitupPhase.READY_SUPINE) {
      const trunkRiseStart =
        elev >= this.config.risingEntryElevationDeg &&
        (shLift >= this.config.risingEntryShoulderLiftRatio ||
          hipClosure >= this.config.risingEntryHipClosureDeg)

      let bridgeStart = false
      if (hipLift >= this.config.gluteBridgeEntryHipLiftRatio) {
        if (this.bridgeEntryFrames === 0) this.bridgeEntryStartMs = frame.timestampMs
        this.bridgeEntryFrames += 1
        const dwellMs = frame.timestampMs - (this.bridgeEntryStartMs ?? frame.timestampMs)
        if (this.bridgeEntryFrames >= this.config.faultDwellFrames && dwellMs >= this.config.minPhaseDwellMs) {
          bridgeStart = true
        }
      } else {
        this.bridgeEntryFrames = 0
        this.bridgeEntryStartMs = null
      }

      if (trunkRiseStart || bridgeStart) {
        this.bridgeEntryFrames = 0
        this.bridgeEntryStartMs = null
        this.activeCycle = this.createActiveCycle(
          frame.timestampMs,
          features,
          compactPose,
          readiness.viewpoint,
        )
        this.phase = SitupPhase.RISING
      }
      return this.buildStep(readiness, features, 1, null)
    }

    const cycle = this.activeCycle
    if (!cycle) {
      this.phase = SitupPhase.READY_SUPINE
      return this.buildStep(readiness, features, 1, null)
    }

    this.updateCycleMetricsAndFaults(cycle, frame.timestampMs, features, compactPose)

    if (this.phase === SitupPhase.RISING) {
      if (this.isTopValidatedSample(features)) {
        if (cycle.topDwellFrames === 0) cycle.topDwellStartMs = frame.timestampMs
        cycle.topDwellFrames += 1
        const dwellMs = frame.timestampMs - (cycle.topDwellStartMs ?? frame.timestampMs)
        if (cycle.topDwellFrames >= this.config.topDwellFrames && dwellMs >= this.config.minPhaseDwellMs) {
          cycle.hadTopValidated = true
          cycle.topValidatedMs = cycle.topDwellStartMs ?? frame.timestampMs
          cycle.reversalDwellFrames = 0
          cycle.reversalDwellStartMs = null
          this.phase = SitupPhase.TOP_VALIDATED
          return this.buildStep(readiness, features, 1, null)
        }
      } else {
        cycle.topDwellFrames = 0
        cycle.topDwellStartMs = null
      }

      const trunkReversing = cycle.maxTrunkElevationDeg - elev >= this.config.reversalDropDeg
      const bridgeReversing =
        cycle.maxTrunkElevationDeg < this.config.risingEntryElevationDeg &&
        cycle.maxHipLiftRatio - hipLift >= 0.06
      const directReturn =
        this.isInSupineBand(features) &&
        frame.timestampMs - cycle.startMs >= this.config.minPhaseDwellMs

      if (trunkReversing || bridgeReversing || directReturn) {
        if (cycle.reversalDwellFrames === 0) cycle.reversalDwellStartMs = frame.timestampMs
        cycle.reversalDwellFrames += 1
        const dwellMs = frame.timestampMs - (cycle.reversalDwellStartMs ?? frame.timestampMs)
        if (
          directReturn ||
          (cycle.reversalDwellFrames >= 2 && dwellMs >= this.config.minPhaseDwellMs)
        ) {
          cycle.returnStartMs = cycle.reversalDwellStartMs ?? frame.timestampMs
          cycle.minReturnElevationDeg = elev
          cycle.lastReturnProgressMs = frame.timestampMs
          cycle.reRiseDwellFrames = 0
          cycle.reRiseDwellStartMs = null
          cycle.supineDwellFrames = 0
          cycle.supineDwellStartMs = null
          this.phase = SitupPhase.RETURNING
        }
      } else {
        cycle.reversalDwellFrames = 0
        cycle.reversalDwellStartMs = null
      }
      return this.buildStep(readiness, features, 1, null)
    }

    if (this.phase === SitupPhase.TOP_VALIDATED) {
      if (cycle.maxTrunkElevationDeg - elev >= this.config.reversalDropDeg) {
        if (cycle.reversalDwellFrames === 0) cycle.reversalDwellStartMs = frame.timestampMs
        cycle.reversalDwellFrames += 1
        const dwellMs = frame.timestampMs - (cycle.reversalDwellStartMs ?? frame.timestampMs)
        if (cycle.reversalDwellFrames >= 2 && dwellMs >= this.config.minPhaseDwellMs) {
          cycle.returnStartMs = cycle.reversalDwellStartMs ?? frame.timestampMs
          cycle.minReturnElevationDeg = elev
          cycle.lastReturnProgressMs = frame.timestampMs
          cycle.reRiseDwellFrames = 0
          cycle.reRiseDwellStartMs = null
          cycle.supineDwellFrames = 0
          cycle.supineDwellStartMs = null
          this.phase = SitupPhase.RETURNING
        }
      } else {
        cycle.reversalDwellFrames = 0
        cycle.reversalDwellStartMs = null
      }
      return this.buildStep(readiness, features, 1, null)
    }

    if (this.phase === SitupPhase.RETURNING) {
      if (this.isInSupineBand(features)) {
        if (cycle.supineDwellFrames === 0) cycle.supineDwellStartMs = frame.timestampMs
        cycle.supineDwellFrames += 1
        cycle.reRiseDwellFrames = 0
        cycle.reRiseDwellStartMs = null
        const dwellMs = frame.timestampMs - (cycle.supineDwellStartMs ?? frame.timestampMs)
        if (
          cycle.supineDwellFrames >= this.config.supineDwellFrames &&
          dwellMs >= this.config.minPhaseDwellMs
        ) {
          this.phase = SitupPhase.COMPLETION_CHECK
          event = this.finalizeCompletedCycle(cycle, frame.timestampMs, features)
          this.activeCycle = null
          this.phase = SitupPhase.READY_SUPINE
        }
        return this.buildStep(readiness, features, 1, event)
      }

      cycle.supineDwellFrames = 0
      cycle.supineDwellStartMs = null

      if (elev <= cycle.minReturnElevationDeg - 1.5) {
        cycle.minReturnElevationDeg = elev
        cycle.lastReturnProgressMs = frame.timestampMs
        cycle.reRiseDwellFrames = 0
        cycle.reRiseDwellStartMs = null
      } else if (elev < cycle.minReturnElevationDeg) {
        cycle.minReturnElevationDeg = elev
      }

      const significantAttempt =
        cycle.hadTopValidated || cycle.maxTrunkElevationDeg >= this.config.microCrunchMaxElevationDeg

      // Re-rising before reaching supine band -> INCOMPLETE_RETURN (prevents pumping oscillation counts).
      if (
        significantAttempt &&
        cycle.minReturnElevationDeg > this.config.supineReturnMaxElevationDeg &&
        elev - cycle.minReturnElevationDeg >= this.config.incompleteReturnReRiseDeg
      ) {
        if (cycle.reRiseDwellFrames === 0) cycle.reRiseDwellStartMs = frame.timestampMs
        cycle.reRiseDwellFrames += 1
        const dwellMs = frame.timestampMs - (cycle.reRiseDwellStartMs ?? frame.timestampMs)
        if (cycle.reRiseDwellFrames >= 2 && dwellMs >= this.config.minPhaseDwellMs) {
          event = this.emitIncompleteReturn(cycle, frame.timestampMs, features, compactPose)
          this.activeCycle = null
          this.awaitingSupineReArm = true
          this.reArmSupineDwell = 0
          this.reArmStartMs = null
          this.phase = SitupPhase.READY_SUPINE
          return this.buildStep(readiness, features, 1, event)
        }
      } else {
        cycle.reRiseDwellFrames = 0
        cycle.reRiseDwellStartMs = null
      }

      // Propped-up return stall -> INCOMPLETE_RETURN.
      if (
        significantAttempt &&
        cycle.minReturnElevationDeg > this.config.supineReturnMaxElevationDeg &&
        frame.timestampMs - cycle.lastReturnProgressMs >= this.config.incompleteReturnStallMs
      ) {
        event = this.emitIncompleteReturn(cycle, frame.timestampMs, features, compactPose)
        this.activeCycle = null
        this.awaitingSupineReArm = true
        this.reArmSupineDwell = 0
        this.reArmStartMs = null
        this.phase = SitupPhase.READY_SUPINE
      }

      return this.buildStep(readiness, features, 1, event)
    }

    this.phase = SitupPhase.READY_SUPINE
    return this.buildStep(readiness, features, 1, null)
  }
}

export function createEmptySitupReadiness(viewpoint = ViewpointKind.UNKNOWN) {
  return evaluateSitupCameraReadiness(
    { timestampMs: 0, landmarks: [], allPosesLandmarks: [] },
    viewpoint,
  )
}

export function makeDefaultActiveLeg(): ActiveLeg {
  return ActiveLeg.NONE
}
