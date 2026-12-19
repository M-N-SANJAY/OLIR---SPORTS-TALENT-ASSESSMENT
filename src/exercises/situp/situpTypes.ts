import type {
  ExerciseAttemptBase,
  ExerciseAttemptEvidenceBase,
} from '../contract'
import type {
  ActiveLeg,
  CompactPoseJoint,
  DepthQuality,
  EvidenceAvailability,
  EvidenceSelectionReason,
  ReadinessEvaluation,
  RepOutcome,
  TempoCoachingNote,
  UnscoredEvidenceReason,
  ViewpointKind,
} from '../types'

export const SitupPhase = {
  WAITING_READINESS: 'WAITING_READINESS',
  SUPINE_CALIBRATING: 'SUPINE_CALIBRATING',
  READY_SUPINE: 'READY_SUPINE',
  RISING: 'RISING',
  TOP_VALIDATED: 'TOP_VALIDATED',
  RETURNING: 'RETURNING',
  COMPLETION_CHECK: 'COMPLETION_CHECK',
  PAUSED_UNCERTAIN: 'PAUSED_UNCERTAIN',
} as const
export type SitupPhase = (typeof SitupPhase)[keyof typeof SitupPhase]

export const SitupReasonCode = {
  VALID_SITUP: 'VALID_SITUP',
  VALID_FULL_SITUP: 'VALID_FULL_SITUP',
  MICRO_CRUNCH: 'MICRO_CRUNCH',
  PARTIAL_SITUP: 'PARTIAL_SITUP',
  GLUTE_BRIDGE: 'GLUTE_BRIDGE',
  EXCESSIVE_FOOT_LIFT: 'EXCESSIVE_FOOT_LIFT',
  KIPPING_MOMENTUM: 'KIPPING_MOMENTUM',
  INCOMPLETE_RETURN: 'INCOMPLETE_RETURN',
  AMBIGUOUS_CYCLE: 'AMBIGUOUS_CYCLE',
  TRACKING_LOSS_ABORT: 'TRACKING_LOSS_ABORT',
} as const
export type SitupReasonCode = (typeof SitupReasonCode)[keyof typeof SitupReasonCode]

export const SitupRomTier = {
  FULL_SITUP: 'full_situp',
  STANDARD_SITUP: 'standard_situp',
  PARTIAL_SITUP: 'partial_situp',
  MICRO_CRUNCH: 'micro_crunch',
  NONE: 'none',
} as const
export type SitupRomTier = (typeof SitupRomTier)[keyof typeof SitupRomTier]

export type SitupCalibrationBlockReason =
  | 'FRONTAL_VIEW_UNSUITABLE'
  | 'NOT_SUPINE'
  | 'KNEES_NOT_BENT'
  | 'FEET_NOT_GROUNDED'
  | 'MOVING_INTO_POSITION'
  | null

export interface SupineBaseline {
  readonly bodyDir: 1 | -1
  readonly groundUnitX: number
  readonly groundUnitY: number
  readonly normalUnitX: number
  readonly normalUnitY: number
  readonly foreshorteningScale: number
  readonly supineTrunkAngleDeg: number
  readonly supineHipAngleDeg: number
  readonly supineKneeAngleDeg: number
  readonly supineShoulderToKneeDist: number
  readonly supineTorsoLength: number
  readonly supineThighLength: number
  readonly supineHipX: number
  readonly supineHipY: number
  readonly supineShoulderX: number
  readonly supineShoulderY: number
  readonly supineAnkleX: number
  readonly supineAnkleY: number
  readonly calibratedAtMs: number
}

export interface SitupFeatures {
  readonly usable: boolean
  readonly activeLeg: ActiveLeg
  readonly viewpoint: ViewpointKind
  readonly frontalRatio: number | null
  readonly confidence: number
  readonly inFrameBounds: boolean
  readonly shoulderX: number | null
  readonly shoulderY: number | null
  readonly hipX: number | null
  readonly hipY: number | null
  readonly kneeX: number | null
  readonly kneeY: number | null
  readonly ankleX: number | null
  readonly ankleY: number | null
  readonly torsoLength: number | null
  readonly thighLength: number | null
  readonly shinLength: number | null
  readonly chainLengthNorm: number | null
  readonly bodyTiltDeg: number | null
  readonly hipAnkleTiltDeg: number | null
  readonly instTrunkAngleDeg: number | null
  readonly instKneeLiftRatio: number | null
  readonly rawTrunkAngleDeg: number | null
  readonly trunkAngleDeg: number | null
  readonly rawTrunkElevationDeg: number | null
  readonly trunkElevationDeg: number | null
  readonly rawHipAngleDeg: number | null
  readonly hipAngleDeg: number | null
  readonly hipFlexionClosureDeg: number | null
  readonly rawKneeAngleDeg: number | null
  readonly kneeAngleDeg: number | null
  readonly rawShoulderKneeRatio: number | null
  readonly shoulderKneeRatio: number | null
  readonly shoulderLiftRatio: number | null
  readonly hipLiftRatio: number | null
  readonly footLiftRatio: number | null
  readonly trunkAngularVelocityDegPerSec: number
}

export interface SitupMeasurements {
  readonly exerciseId: 'situp'
  readonly trunkElevationDeg: number | null
  readonly trunkAngleDeg: number | null
  readonly hipAngleDeg: number | null
  readonly kneeAngleDeg: number | null
  readonly shoulderKneeRatio: number | null
  readonly hipLiftRatio: number | null
  readonly footLiftRatio: number | null
  readonly activeLeg: ActiveLeg
  readonly viewpoint: ViewpointKind
  readonly calibrationBlockReason: SitupCalibrationBlockReason
}

export interface SitupAttemptEvidence extends ExerciseAttemptEvidenceBase {
  readonly attemptId: string
  readonly startTimestampMs: number
  readonly completionTimestampMs: number
  readonly faultTimestampMs: number | null
  readonly durationMs: number
  readonly landmarkConfidence: number
  readonly outcome: RepOutcome
  readonly availability: EvidenceAvailability
  readonly reasonCode: SitupReasonCode
  readonly topValidatedTimestampMs: number | null
  readonly peakElevationTimestampMs: number
  readonly returnStartTimestampMs: number | null
  readonly peakTrunkElevationDeg: number
  readonly minHipAngleDeg: number
  readonly minShoulderKneeRatio: number
  readonly targetTrunkElevationDeg: number
  readonly repQuality: DepthQuality
  readonly peakSelectionReason?: EvidenceSelectionReason
  readonly faultSelectionReason?: EvidenceSelectionReason | null
  readonly unscoredReason?: UnscoredEvidenceReason | null
  readonly trackingLossEndTimestampMs?: number | null
  readonly peakFrameConfidence?: number
  readonly faultFrameConfidence?: number | null
  readonly maxDepthPose?: readonly CompactPoseJoint[]
  readonly faultPose?: readonly CompactPoseJoint[] | null
}

export interface SitupAttemptRecord extends ExerciseAttemptBase {
  readonly exerciseId: 'situp'
  readonly seq: number
  readonly outcome: RepOutcome
  readonly reasonCode: SitupReasonCode
  readonly romTier: SitupRomTier
  readonly durationMs: number
  readonly peakTrunkElevationDeg: number
  readonly peakTrunkAngleDeg: number
  readonly minHipAngleDeg: number
  readonly minShoulderKneeRatio: number
  readonly peakShoulderLiftRatio: number
  readonly maxHipLiftRatio: number
  readonly maxFootLiftRatio: number
  readonly peakAngularVelocityDegPerSec: number
  readonly returnTrunkElevationDeg: number
  readonly meanConfidence: number
  readonly viewpoint: ViewpointKind
  readonly timestampMs: number
  readonly tempoNote?: TempoCoachingNote
  readonly repQuality?: DepthQuality
  readonly evidence?: SitupAttemptEvidence
}

export interface SitupProtocolConfig {
  readonly id: 'situp'
  readonly version: string
  readonly minVisibility: number
  readonly pauseVisibility: number
  readonly resumeVisibility: number
  readonly maxTrackingBridgeMs: number
  readonly frontalRatioMaxPreCalib: number
  readonly frontalRatioMaxActive: number
  readonly diagonalRatioMin: number
  readonly calibrationFrames: number
  readonly calibrationMinDurationMs: number
  readonly maxBodyTiltDeg: number
  readonly maxHipAnkleTiltDeg: number
  readonly minSupineTrunkAngleDeg: number
  readonly maxSupineTrunkAngleDeg: number
  readonly minBentKneeAngleDeg: number
  readonly maxBentKneeAngleDeg: number
  readonly minKneeLiftRatio: number
  readonly maxCalibStepTrunkDeltaDeg: number
  readonly maxCalibWindowTrunkSpreadDeg: number
  readonly maxCalibWindowHipSpreadDeg: number
  readonly maxCalibJointDriftNorm: number
  readonly risingEntryElevationDeg: number
  readonly risingEntryShoulderLiftRatio: number
  readonly risingEntryHipClosureDeg: number
  readonly microCrunchMaxElevationDeg: number
  readonly topMinTrunkElevationDeg: number
  readonly topMinHipClosureDeg: number
  readonly topMaxHipAngleDeg: number
  readonly topMaxShoulderKneeRatio: number
  readonly topMinShoulderLiftRatio: number
  readonly fullSitupMinElevationDeg: number
  readonly fullSitupMaxShoulderKneeRatio: number
  readonly fullSitupMaxHipAngleDeg: number
  readonly topDwellFrames: number
  readonly minPhaseDwellMs: number
  readonly gluteBridgeEntryHipLiftRatio: number
  readonly gluteBridgeFaultHipLiftRatio: number
  readonly excessiveFootLiftRatio: number
  readonly faultDwellFrames: number
  readonly kippingAngularVelocityDegPerSec: number
  readonly kippingComboVelocityDegPerSec: number
  readonly kippingKneeKickDeltaDeg: number
  readonly kippingHipHeaveRatio: number
  readonly minControlledRepDurationMs: number
  readonly reversalDropDeg: number
  readonly supineReturnMaxElevationDeg: number
  readonly supineReturnMaxShoulderLiftRatio: number
  readonly supineReturnMaxHipLiftRatio: number
  readonly supineDwellFrames: number
  readonly incompleteReturnReRiseDeg: number
  readonly incompleteReturnStallMs: number
  readonly minCycleGlitchDurationMs: number
  readonly fastTempoMaxDurationMs: number
  readonly slowTempoMinDurationMs: number
  readonly maxRepDurationMs: number
  readonly interRepCooldownMs: number
}

export interface SitupStepResult {
  readonly phase: SitupPhase
  readonly validReps: number
  readonly invalidReps: number
  readonly unscoredCount: number
  readonly calibrationProgress: number
  readonly baseline: SupineBaseline | null
  readonly cycleProgress: number
  readonly confidence: number
  readonly readiness: ReadinessEvaluation
  readonly trackingPausedReason:
    | 'LOW_CONFIDENCE'
    | 'OUT_OF_FRAME'
    | 'SECOND_PERSON'
    | 'LOW_LIGHT'
    | null
  readonly measurements: SitupMeasurements
  readonly event: SitupAttemptRecord | null
}

export function isSitupMeasurements(value: unknown): value is SitupMeasurements {
  if (!value || typeof value !== 'object') return false
  return (value as { exerciseId?: unknown }).exerciseId === 'situp'
}

export function isSitupAttemptRecord(value: unknown): value is SitupAttemptRecord {
  if (!value || typeof value !== 'object') return false
  return (value as { exerciseId?: unknown }).exerciseId === 'situp'
}
