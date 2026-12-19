import type {
  ExerciseAttemptBase,
  ExerciseAttemptEvidenceBase,
} from '../contract'
import type {
  CompactPoseJoint,
  EvidenceAvailability,
  EvidenceSelectionReason,
  ReadinessEvaluation,
  RepOutcome,
  UnscoredEvidenceReason,
  ViewpointKind,
} from '../types'

/**
 * Foot landmarks extending the shared BLAZEPOSE map without modifying src/exercises/types.ts.
 */
export const BLAZEPOSE_FOOT = {
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
} as const

export const VerticalJumpPhase = {
  WAITING_READINESS: 'WAITING_READINESS',
  STANDING_CALIBRATION: 'STANDING_CALIBRATION',
  READY_STANDING: 'READY_STANDING',
  PREPARATION: 'PREPARATION',
  TAKEOFF_CANDIDATE: 'TAKEOFF_CANDIDATE',
  FLIGHT: 'FLIGHT',
  LANDING_CANDIDATE: 'LANDING_CANDIDATE',
  LANDING_VALIDATED: 'LANDING_VALIDATED',
  PAUSED_UNCERTAIN: 'PAUSED_UNCERTAIN',
} as const
export type VerticalJumpPhase = (typeof VerticalJumpPhase)[keyof typeof VerticalJumpPhase]

export const VerticalJumpReasonCode = {
  VALID_VERTICAL_JUMP: 'VALID_VERTICAL_JUMP',
  KNEE_BEND_NO_TAKEOFF: 'KNEE_BEND_NO_TAKEOFF',
  CALF_RAISE_NO_TAKEOFF: 'CALF_RAISE_NO_TAKEOFF',
  SINGLE_FOOT_HOP: 'SINGLE_FOOT_HOP',
  STEP_OR_WALK_NOT_JUMP: 'STEP_OR_WALK_NOT_JUMP',
  UNEVEN_TAKEOFF: 'UNEVEN_TAKEOFF',
  TUCK_JUMP: 'TUCK_JUMP',
  EXCESSIVE_HORIZONTAL_DRIFT: 'EXCESSIVE_HORIZONTAL_DRIFT',
  UNEQUAL_TAKEOFF_LANDING_POSTURE: 'UNEQUAL_TAKEOFF_LANDING_POSTURE',
  UNSTABLE_LANDING: 'UNSTABLE_LANDING',
  INCOMPLETE_LANDING: 'INCOMPLETE_LANDING',
  INSUFFICIENT_FRAME_RATE: 'INSUFFICIENT_FRAME_RATE',
  IMPLAUSIBLE_FLIGHT_DURATION: 'IMPLAUSIBLE_FLIGHT_DURATION',
  TRACKING_LOSS_ABORT: 'TRACKING_LOSS_ABORT',
} as const
export type VerticalJumpReasonCode =
  (typeof VerticalJumpReasonCode)[keyof typeof VerticalJumpReasonCode]

export const JumpHeightConfidence = {
  HIGH: 'HIGH',
  MODERATE: 'MODERATE',
  LOW: 'LOW',
  UNSCORED: 'UNSCORED',
} as const
export type JumpHeightConfidence =
  (typeof JumpHeightConfidence)[keyof typeof JumpHeightConfidence]

export type JumpLimitingFactor =
  | 'LOW_FRAME_RATE'
  | 'LARGE_FRAME_GAP'
  | 'POSTURE_ASYMMETRY'
  | 'BORDERLINE_FLIGHT_TIME'
  | 'HIGH_CAMERA_TILT'
  | 'TRACKING_DROP'
  | 'DIAGONAL_VIEW'
  | 'FOOT_OCCLUSION'
  | 'HORIZONTAL_DRIFT'
  | 'SLIGHT_TAKEOFF_STAGGER'

export const BilateralTakeoffQuality = {
  BILATERAL_SYNC: 'BILATERAL_SYNC',
  SLIGHT_STAGGER: 'SLIGHT_STAGGER',
  UNEVEN: 'UNEVEN',
  SINGLE_FOOT: 'SINGLE_FOOT',
  UNKNOWN: 'UNKNOWN',
} as const
export type BilateralTakeoffQuality =
  (typeof BilateralTakeoffQuality)[keyof typeof BilateralTakeoffQuality]

export type VerticalJumpCalibrationBlockReason =
  | 'FRONTAL_VIEW_UNSUITABLE'
  | 'INSUFFICIENT_HEADROOM'
  | 'BOTH_FEET_NOT_VISIBLE'
  | 'FLOOR_NOT_VISIBLE'
  | 'NOT_STANDING_UPRIGHT'
  | 'MOVING_BEFORE_CALIBRATION'
  | null

export interface VerticalJumpBaseline {
  /** Unit vector along the calibrated ground plane (approx. +X right). */
  readonly groundUnitX: number
  readonly groundUnitY: number
  /** Unit vector opposing gravity along the calibrated upright body axis (approx. -Y up). */
  readonly upUnitX: number
  readonly upUnitY: number
  /** Estimated image-plane roll relative to pure vertical (degrees, signed). */
  readonly cameraTiltDeg: number
  /** Origin point on the calibrated ground plane midpoint between feet. */
  readonly originX: number
  readonly originY: number
  /** Normalized body height (ankle-ground to nose + cranial margin proxy). */
  readonly standingBodyHeight: number
  readonly standingLegLength: number
  readonly standingTorsoLength: number
  readonly standingKneeAngleDeg: number
  readonly standingHipAngleDeg: number
  readonly standingComUp: number
  readonly standingComGround: number
  readonly standingHipUp: number
  readonly standingShoulderUp: number
  readonly standingLeftFootUp: number
  readonly standingRightFootUp: number
  readonly standingLeftAnkleUp: number
  readonly standingRightAnkleUp: number
  readonly standingFootSpanRatio: number
  readonly standingNoseY: number
  readonly facingDir: 1 | -1
  readonly viewpoint: ViewpointKind
  readonly calibratedAtMs: number
}

export interface JumpPostureSnapshot {
  readonly kneeAngleDeg: number
  readonly hipAngleDeg: number
  readonly comUpRatio: number
  readonly leftFootUpRatio: number
  readonly rightFootUpRatio: number
  readonly comGroundRatio: number
  readonly minFootVis: number
}

export interface VerticalJumpFeatures {
  readonly usable: boolean
  readonly feetVisible: boolean
  readonly bothFeetConfident: boolean
  readonly hasFootLandmarks: boolean
  readonly viewpoint: ViewpointKind
  readonly confidence: number
  readonly minFootVis: number
  readonly inFrameBounds: boolean
  readonly stanceWidthRatio: number | null
  readonly shoulderWidthRatio: number | null
  readonly footSagittalRatio: number | null
  readonly bodyHeightRatio: number | null
  readonly noseY: number | null
  readonly maxFootY: number | null
  readonly cameraTiltDeg: number | null
  readonly rawKneeAngleDeg: number | null
  readonly kneeAngleDeg: number | null
  readonly leftKneeAngleDeg: number | null
  readonly rightKneeAngleDeg: number | null
  readonly rawHipAngleDeg: number | null
  readonly hipAngleDeg: number | null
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
  readonly leftHeelY: number | null
  readonly rightHeelY: number | null
  readonly leftToeY: number | null
  readonly rightToeY: number | null
  readonly legLength: number | null
  readonly torsoLength: number | null
  /** Baseline-relative vertical quantities (normalized by standingBodyHeight). */
  readonly rawComUpRatio: number | null
  readonly comUpRatio: number | null
  readonly rawComGroundRatio: number | null
  readonly comGroundRatio: number | null
  readonly rawHipUpRatio: number | null
  readonly hipUpRatio: number | null
  readonly rawShoulderUpRatio: number | null
  readonly shoulderUpRatio: number | null
  /** Per-foot minimum clearance across visible ankle/heel/toe (catches calf raises). */
  readonly rawLeftFootClearanceRatio: number | null
  readonly leftFootClearanceRatio: number | null
  readonly rawRightFootClearanceRatio: number | null
  readonly rightFootClearanceRatio: number | null
  /** Ankle-only vertical lift relative to baseline (used to identify calf raises). */
  readonly rawLeftAnkleLiftRatio: number | null
  readonly rawRightAnkleLiftRatio: number | null
  /** Toe-only vertical lift relative to baseline (used to verify forefoot leaves floor). */
  readonly rawLeftToeLiftRatio: number | null
  readonly rawRightToeLiftRatio: number | null
  /** Rolling VFR-safe vertical CoM velocity (standingBodyHeight / s). */
  readonly comVerticalVelocityRatioPerSec: number
  /** Rolling VFR-safe horizontal CoM velocity (standingBodyHeight / s). */
  readonly comHorizontalVelocityRatioPerSec: number
  /** Left-right ankle sagittal spread / standingBodyHeight (catches stepping/walking). */
  readonly footSpanRatio: number | null
}

export interface VerticalJumpAttemptEvidence extends ExerciseAttemptEvidenceBase {
  readonly attemptId: string
  readonly startTimestampMs: number
  readonly takeoffTimestampMs: number | null
  readonly apexTimestampMs: number | null
  readonly landingTimestampMs: number | null
  readonly completionTimestampMs: number
  readonly faultTimestampMs: number | null
  readonly durationMs: number
  readonly flightDurationMs: number | null
  readonly landmarkConfidence: number
  readonly outcome: RepOutcome
  readonly availability: EvidenceAvailability
  readonly reasonCode: VerticalJumpReasonCode
  readonly estimatedHeightCm: number | null
  readonly uncertaintyCm: number | null
  readonly confidenceTier: JumpHeightConfidence
  readonly limitingFactors: readonly JumpLimitingFactor[]
  readonly equalHeightAssumed: boolean
  readonly peakSelectionReason?: EvidenceSelectionReason
  readonly faultSelectionReason?: EvidenceSelectionReason | null
  readonly unscoredReason?: UnscoredEvidenceReason | null
  readonly trackingLossEndTimestampMs?: number | null
  readonly maxDepthPose?: readonly CompactPoseJoint[]
  readonly faultPose?: readonly CompactPoseJoint[] | null
  readonly takeoffPose?: readonly CompactPoseJoint[] | null
  readonly landingPose?: readonly CompactPoseJoint[] | null
}

export interface VerticalJumpAttemptRecord extends ExerciseAttemptBase {
  readonly exerciseId: 'vertical_jump'
  readonly seq: number
  readonly outcome: RepOutcome
  readonly reasonCode: VerticalJumpReasonCode
  readonly durationMs: number
  /** Flight-time estimate h = g * t^2 / 8 in cm, rounded by confidence; null when unscored/invalid. */
  readonly estimatedHeightCm: number | null
  /** Symmetric uncertainty half-width in cm (±); null when unscored/invalid. */
  readonly uncertaintyCm: number | null
  /** Measured airborne duration in ms (sub-frame interpolated); null if no flight occurred. */
  readonly flightDurationMs: number | null
  /** Observed peak CoM displacement in baseline body-height ratio (NOT equal to jump height). */
  readonly peakComDisplacementRatio: number
  /** Observed peak foot clearance in baseline body-height ratio. */
  readonly peakFootClearanceRatio: number
  /** Peak horizontal CoM displacement from takeoff in baseline body-height ratio. */
  readonly horizontalDriftRatio: number
  readonly minFlightKneeAngleDeg: number | null
  readonly takeoffKneeAngleDeg: number | null
  readonly landingKneeAngleDeg: number | null
  readonly takeoffHipAngleDeg: number | null
  readonly landingHipAngleDeg: number | null
  readonly takeoffTimestampMs: number | null
  readonly apexTimestampMs: number | null
  readonly landingTimestampMs: number | null
  readonly bilateralTakeoff: BilateralTakeoffQuality
  readonly takeoffStaggerMs: number | null
  readonly confidenceTier: JumpHeightConfidence
  readonly limitingFactors: readonly JumpLimitingFactor[]
  readonly equalHeightAssumed: boolean
  readonly meanConfidence: number
  readonly viewpoint: ViewpointKind
  readonly timestampMs: number
  readonly evidence?: VerticalJumpAttemptEvidence
}

export interface VerticalJumpMeasurements {
  readonly exerciseId: 'vertical_jump'
  readonly comUpRatio: number | null
  readonly leftFootClearanceRatio: number | null
  readonly rightFootClearanceRatio: number | null
  readonly kneeAngleDeg: number | null
  readonly hipAngleDeg: number | null
  readonly comVerticalVelocityRatioPerSec: number
  readonly liveFlightDurationMs: number | null
  readonly lastEstimatedHeightCm: number | null
  readonly lastUncertaintyCm: number | null
  readonly lastConfidenceTier: JumpHeightConfidence | null
  readonly bestEstimatedHeightCm: number | null
  readonly cameraTiltDeg: number | null
  readonly viewpoint: ViewpointKind
  readonly calibrationBlockReason: VerticalJumpCalibrationBlockReason
}

export interface VerticalJumpSummaryMetrics {
  readonly validJumps: number
  readonly invalidAttempts: number
  readonly unscoredCount: number
  readonly scoredJumps: number
  readonly bestHeightCm: number | null
  readonly meanHeightCm: number | null
  readonly bestFlightDurationMs: number | null
  readonly meanFlightDurationMs: number | null
  readonly highConfidenceCount: number
  readonly moderateConfidenceCount: number
  readonly lowConfidenceCount: number
  readonly reasonBreakdown: Partial<Record<string, number>>
}

export interface VerticalJumpProtocolConfig {
  readonly id: 'vertical_jump'
  readonly version: string
  readonly minVisibility: number
  readonly minFootVisibility: number
  readonly pauseVisibility: number
  readonly resumeVisibility: number
  /** Pre-calibration standing gates. */
  readonly minHeadroomNoseY: number
  readonly maxFloorFootY: number
  readonly minBodyHeightRatio: number
  readonly maxBodyHeightRatio: number
  readonly frontalStanceWidthRatioMax: number
  readonly frontalShoulderWidthRatioMax: number
  readonly frontalFootSagittalRatioMin: number
  readonly diagonalStanceWidthRatioMin: number
  /** Post-calibration viewpoint hysteresis & confirmation counts (optional for compatibility). */
  readonly activeFrontalStanceWidthRatioMax?: number
  readonly activeFrontalShoulderWidthRatioMax?: number
  readonly activeFrontalFootSagittalRatioMin?: number
  readonly activeViewpointHysteresisMargin?: number
  readonly activeFrontalConfirmFrames?: number
  readonly activeFrontalExitFrames?: number
  /** Standing calibration window. */
  readonly calibrationFrames: number
  readonly calibrationMinFramesLowFps: number
  readonly calibrationMinDurationMs: number
  readonly calibrationMinKneeAngleDeg: number
  readonly calibrationMinHipAngleDeg: number
  readonly calibrationMaxTiltDeg: number
  readonly calibrationMaxComSpreadRatio: number
  readonly calibrationMaxKneeSpreadDeg: number
  readonly calibrationMaxFootDriftRatio: number
  /** Tracking bridge budgets (phase-scoped). */
  readonly maxPrepTrackingBridgeMs: number
  readonly maxFlightTrackingBridgeMs: number
  readonly maxLandingTrackingBridgeMs: number
  /** Preparation & takeoff thresholds (ratios of standingBodyHeight). */
  readonly prepKneeAngleDropDeg: number
  readonly prepComDropRatio: number
  readonly takeoffFootClearanceRatio: number
  readonly takeoffFootClearanceDropRatio: number
  readonly singleFootClearanceRatio: number
  readonly singleFootPlantedMaxRatio: number
  readonly calfRaiseAnkleLiftRatio: number
  readonly calfRaiseToeMaxLiftRatio: number
  readonly takeoffMinComRiseRatio: number
  readonly takeoffMinComVelocityRatioPerSec: number
  readonly takeoffConfirmFrames: number
  readonly slightStaggerTakeoffDeltaMs: number
  readonly maxUnevenTakeoffDeltaMs: number
  /** Flight & height physics validation. */
  readonly minFlightDurationMs: number
  readonly maxFlightDurationMs: number
  readonly maxFlightFrameGapMs: number
  readonly minFlightFrames: number
  readonly lowFpsFrameGapMs: number
  readonly tuckJumpKneeAngleDeg: number
  readonly maxHorizontalDriftRatio: number
  readonly walkHorizontalSpeedRatioPerSec: number
  readonly walkFootSpanDeltaRatio: number
  readonly maxKneeBendNoTakeoffMs: number
  /** Equal-height assumption checks. */
  readonly postureWarnKneeDiffDeg: number
  readonly postureRejectKneeDiffDeg: number
  readonly postureWarnHipDiffDeg: number
  readonly postureRejectHipDiffDeg: number
  readonly postureWarnComDiffRatio: number
  readonly postureRejectComDiffRatio: number
  /** Landing & stabilization. */
  readonly landingFootClearanceRatio: number
  readonly landingConfirmFrames: number
  readonly landingStabilizeMinMs: number
  readonly landingStabilizeWindowMs: number
  readonly landingUnstableDriftRatio: number
  readonly landingUnstableKneeCollapseDeg: number
  readonly landingReHopClearanceRatio: number
  readonly landingMinReturnKneeAngleDeg: number
  readonly landingStallMs: number
  readonly standingReArmComToleranceRatio: number
  readonly standingReArmFootMaxRatio: number
  readonly standingReArmKneeAngleDeg: number
  readonly standingReArmDwellFrames: number
  readonly minAttemptDurationMs: number
  readonly maxAttemptDurationMs: number
  readonly interAttemptCooldownMs: number
}

export interface VerticalJumpStepResult {
  readonly phase: VerticalJumpPhase
  readonly validReps: number
  readonly invalidReps: number
  readonly unscoredCount: number
  readonly calibrationProgress: number
  readonly baseline: VerticalJumpBaseline | null
  readonly cycleProgress: number
  readonly confidence: number
  readonly readiness: ReadinessEvaluation
  readonly trackingPausedReason:
    | 'LOW_CONFIDENCE'
    | 'OUT_OF_FRAME'
    | 'SECOND_PERSON'
    | 'LOW_LIGHT'
    | null
  readonly measurements: VerticalJumpMeasurements
  readonly event: VerticalJumpAttemptRecord | null
}

export function isVerticalJumpMeasurements(value: unknown): value is VerticalJumpMeasurements {
  if (!value || typeof value !== 'object') return false
  return (value as { exerciseId?: unknown }).exerciseId === 'vertical_jump'
}

export function isVerticalJumpAttemptRecord(value: unknown): value is VerticalJumpAttemptRecord {
  if (!value || typeof value !== 'object') return false
  return (value as { exerciseId?: unknown }).exerciseId === 'vertical_jump'
}

/**
 * Computes vertical-jump-specific summary statistics.
 * Returns null (never 0 cm) when zero valid scored jumps exist.
 */
export function computeVerticalJumpSummaryStats(
  attempts: readonly ExerciseAttemptBase[],
): VerticalJumpSummaryMetrics {
  let validJumps = 0
  let invalidAttempts = 0
  let unscoredCount = 0
  let highConfidenceCount = 0
  let moderateConfidenceCount = 0
  let lowConfidenceCount = 0
  const heights: number[] = []
  const flights: number[] = []
  const reasonBreakdown: Partial<Record<string, number>> = {}

  for (const raw of attempts) {
    reasonBreakdown[raw.reasonCode] = (reasonBreakdown[raw.reasonCode] ?? 0) + 1
    if (raw.outcome === 'ACCEPTED_REP') {
      validJumps += 1
    } else if (raw.outcome === 'REJECTED_REP') {
      invalidAttempts += 1
    } else {
      unscoredCount += 1
    }

    if (!isVerticalJumpAttemptRecord(raw) || raw.outcome !== 'ACCEPTED_REP') continue

    if (raw.estimatedHeightCm !== null && Number.isFinite(raw.estimatedHeightCm)) {
      heights.push(raw.estimatedHeightCm)
    }
    if (raw.flightDurationMs !== null && Number.isFinite(raw.flightDurationMs)) {
      flights.push(raw.flightDurationMs)
    }
    if (raw.confidenceTier === JumpHeightConfidence.HIGH) highConfidenceCount += 1
    else if (raw.confidenceTier === JumpHeightConfidence.MODERATE) moderateConfidenceCount += 1
    else if (raw.confidenceTier === JumpHeightConfidence.LOW) lowConfidenceCount += 1
  }

  const bestHeightCm = heights.length > 0 ? Math.max(...heights) : null
  const meanHeightCm =
    heights.length > 0
      ? Math.round((heights.reduce((a, b) => a + b, 0) / heights.length) * 10) / 10
      : null
  const bestFlightDurationMs = flights.length > 0 ? Math.max(...flights) : null
  const meanFlightDurationMs =
    flights.length > 0
      ? Math.round(flights.reduce((a, b) => a + b, 0) / flights.length)
      : null

  return {
    validJumps,
    invalidAttempts,
    unscoredCount,
    scoredJumps: heights.length,
    bestHeightCm,
    meanHeightCm,
    bestFlightDurationMs,
    meanFlightDurationMs,
    highConfidenceCount,
    moderateConfidenceCount,
    lowConfidenceCount,
    reasonBreakdown,
  }
}
