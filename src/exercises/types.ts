export interface Point3D {
  x: number
  y: number
  z: number
  visibility?: number
}

export interface PoseFrameInput {
  timestampMs: number
  landmarks: readonly Point3D[]
  worldLandmarks?: readonly Point3D[]
  allPosesLandmarks?: readonly (readonly Point3D[])[]
  frameLuma?: number
  frameWidth?: number
  frameHeight?: number
}

export const ViewpointKind = {
  FRONTAL: 'frontal',
  DIAGONAL: 'diagonal',
  SIDE: 'side',
  UNKNOWN: 'unknown',
} as const
export type ViewpointKind = (typeof ViewpointKind)[keyof typeof ViewpointKind]

export const ActiveLeg = {
  LEFT: 'L',
  RIGHT: 'R',
  BOTH: 'BOTH',
  NONE: 'NONE',
} as const
export type ActiveLeg = (typeof ActiveLeg)[keyof typeof ActiveLeg]

export const ReadinessGateId = {
  PERSON_DETECTED: 'PERSON_DETECTED',
  FULL_BODY_FRAMED: 'FULL_BODY_FRAMED',
  DISTANCE_OK: 'DISTANCE_OK',
  CONFIDENCE_AND_LIGHTING_OK: 'CONFIDENCE_AND_LIGHTING_OK',
  VIEWPOINT_SUITABLE: 'VIEWPOINT_SUITABLE',
  SINGLE_ATHLETE_FOREGROUND: 'SINGLE_ATHLETE_FOREGROUND',
} as const
export type ReadinessGateId = (typeof ReadinessGateId)[keyof typeof ReadinessGateId]

export const DistanceFeedback = {
  OK: 'OK',
  TOO_CLOSE: 'TOO_CLOSE',
  TOO_FAR: 'TOO_FAR',
  UNKNOWN: 'UNKNOWN',
} as const
export type DistanceFeedback = (typeof DistanceFeedback)[keyof typeof DistanceFeedback]

export interface ReadinessEvaluation {
  allPassed: boolean
  gates: Record<ReadinessGateId, boolean>
  primaryBlockingGate: ReadinessGateId | null
  primaryPoseIndex: number
  bodyHeightRatio: number
  distanceFeedback: DistanceFeedback
  minCoreVisibility: number
  viewpoint: ViewpointKind
  lightingLow: boolean
  secondPersonConflict: boolean
  inFrameBounds: boolean
}

export interface SquatFeatures {
  usable: boolean
  activeLeg: ActiveLeg
  viewpoint: ViewpointKind
  confidence: number
  rawKneeAngleDeg: number | null
  kneeAngleDeg: number | null
  rawHipToKneeSpan: number | null
  hipToKneeSpan: number | null
  rawWorldHipToKneeSpan: number | null
  worldHipToKneeSpan: number | null
  shinLength: number | null
  ankleY: number | null
  ankleX: number | null
  isPosturePlausible: boolean
  inFrameBounds: boolean
  torsoLength: number | null
  stanceWidthRatio: number | null
}

export const SquatPhase = {
  UNREADY: 'UNREADY',
  CALIBRATING: 'CALIBRATING',
  READY_STANDING: 'READY_STANDING',
  DESCENDING: 'DESCENDING',
  BOTTOM_VALIDATED: 'BOTTOM_VALIDATED',
  ASCENDING: 'ASCENDING',
  COMPLETION_VALIDATION: 'COMPLETION_VALIDATION',
  PAUSED_UNCERTAIN: 'PAUSED_UNCERTAIN',
} as const
export type SquatPhase = (typeof SquatPhase)[keyof typeof SquatPhase]

export const RepOutcome = {
  ACCEPTED_REP: 'ACCEPTED_REP',
  REJECTED_REP: 'REJECTED_REP',
  UNSCORED_TRACKING_LOSS: 'UNSCORED_TRACKING_LOSS',
} as const
export type RepOutcome = (typeof RepOutcome)[keyof typeof RepOutcome]

export const RepReasonCode = {
  VALID_PARALLEL: 'VALID_PARALLEL',
  VALID_BELOW_PARALLEL: 'VALID_BELOW_PARALLEL',
  INSUFFICIENT_DEPTH_QUARTER: 'INSUFFICIENT_DEPTH_QUARTER',
  INSUFFICIENT_DEPTH_HALF: 'INSUFFICIENT_DEPTH_HALF',
  INCOMPLETE_ASCENT: 'INCOMPLETE_ASCENT',
  TOO_FAST_OSCILLATION: 'TOO_FAST_OSCILLATION',
  POSTURE_COLLAPSE: 'POSTURE_COLLAPSE',
  TRACKING_LOSS_ABORT: 'TRACKING_LOSS_ABORT',
} as const
export type RepReasonCode = (typeof RepReasonCode)[keyof typeof RepReasonCode]

export const DepthTier = {
  BELOW_PARALLEL: 'below_parallel',
  PARALLEL: 'parallel',
  HALF: 'half',
  QUARTER: 'quarter',
  NONE: 'none',
} as const
export type DepthTier = (typeof DepthTier)[keyof typeof DepthTier]

export const DepthQuality = {
  CLEAR_PASS: 'CLEAR_PASS',
  BORDERLINE_PARALLEL: 'BORDERLINE_PARALLEL',
  BORDERLINE_SHALLOW: 'BORDERLINE_SHALLOW',
  CLEAR_SHALLOW: 'CLEAR_SHALLOW',
  NOT_APPLICABLE: 'NOT_APPLICABLE',
} as const
export type DepthQuality = (typeof DepthQuality)[keyof typeof DepthQuality]

export const EvidenceSelectionReason = {
  TRUE_PHYSICAL_DEEPEST: 'TRUE_PHYSICAL_DEEPEST',
  DEPTH_ABOVE_PARALLEL_BOUNDARY: 'DEPTH_ABOVE_PARALLEL_BOUNDARY',
  ASCENT_REVERSAL_PEAK: 'ASCENT_REVERSAL_PEAK',
  POSTURE_OR_FOOT_DRIFT_ONSET: 'POSTURE_OR_FOOT_DRIFT_ONSET',
  TRACKING_LOSS_ONSET: 'TRACKING_LOSS_ONSET',
  INSUFFICIENT_TEMPORAL_EVIDENCE: 'INSUFFICIENT_TEMPORAL_EVIDENCE',
} as const
export type EvidenceSelectionReason =
  (typeof EvidenceSelectionReason)[keyof typeof EvidenceSelectionReason]

export type UnscoredEvidenceReason =
  | 'LOW_CONFIDENCE'
  | 'OUT_OF_FRAME'
  | 'SECOND_PERSON'
  | 'LOW_LIGHT'
  | 'INSUFFICIENT_TEMPORAL_EVIDENCE'

export interface CompactPoseJoint {
  idx: number
  x: number
  y: number
  vis: number
}

export interface StandingBaseline {
  standingAngleDeg: number
  standingHipToKneeSpan: number
  standingShinLength: number
  standingAnkleY: number
  calibratedAtMs: number
  standingWorldHipToKneeSpan?: number
}

export const EvidenceAvailability = {
  VIDEO_SEEKABLE: 'VIDEO_SEEKABLE',
  TIMESTAMPS_ONLY: 'TIMESTAMPS_ONLY',
} as const
export type EvidenceAvailability =
  (typeof EvidenceAvailability)[keyof typeof EvidenceAvailability]

export type TempoCoachingNote = 'FAST_TEMPO' | 'SLOW_TEMPO' | null

export interface RepAttemptEvidence {
  attemptId: string
  startTimestampMs: number
  bottomTimestampMs: number | null
  maxDepthTimestampMs: number
  ascentTimestampMs: number | null
  completionTimestampMs: number
  faultTimestampMs: number | null
  minKneeAngleDeg: number
  minDescentRatio: number
  durationMs: number
  landmarkConfidence: number
  outcome: RepOutcome
  reasonCode: RepReasonCode
  availability: EvidenceAvailability
  depthQuality?: DepthQuality
  effectiveMinDescentRatio?: number
  targetDepthRatio?: number
  maxDepthSelectionReason?: EvidenceSelectionReason
  faultSelectionReason?: EvidenceSelectionReason | null
  unscoredReason?: UnscoredEvidenceReason | null
  trackingLossEndTimestampMs?: number | null
  maxDepthFrameConfidence?: number
  faultFrameConfidence?: number | null
  maxDepthPose?: readonly CompactPoseJoint[]
  faultPose?: readonly CompactPoseJoint[] | null
  calibratedSpan?: number
}

export interface RepAttemptRecord {
  seq: number
  outcome: RepOutcome
  reasonCode: RepReasonCode
  depthTier: DepthTier
  durationMs: number
  minKneeAngleDeg: number
  minDescentRatio: number
  returnAngleDeg: number
  meanConfidence: number
  viewpoint: ViewpointKind
  timestampMs: number
  tempoNote?: TempoCoachingNote
  depthQuality?: DepthQuality
  evidence?: RepAttemptEvidence
}

export interface SquatStepResult {
  phase: SquatPhase
  validReps: number
  invalidReps: number
  unscoredCount: number
  calibrationProgress: number
  baseline: StandingBaseline | null
  descentRatio: number | null
  romProgress: number
  kneeAngleDeg: number | null
  confidence: number
  viewpoint: ViewpointKind
  activeLeg: ActiveLeg
  readiness: ReadinessEvaluation
  event: RepAttemptRecord | null
  trackingPausedReason: 'LOW_CONFIDENCE' | 'OUT_OF_FRAME' | 'SECOND_PERSON' | 'LOW_LIGHT' | null
}

export interface ExerciseProtocolConfig {
  readonly id: 'squat'
  readonly version: string
  readonly minVisibility: number
  readonly pauseVisibility: number
  readonly resumeVisibility: number
  readonly calibrationFrames: number
  readonly calibrationMinDurationMs: number
  readonly calibrationMinAngleDeg: number
  readonly calibrationMaxSpreadDeg: number
  readonly calibrationMinHipKneeSpan: number
  readonly maxTrackingBridgeMs: number
  readonly descentStartAngleDropDeg: number
  readonly descentStartRatioMax: number
  readonly descentAltRatioMax: number
  readonly descentAltAngleDropDeg: number
  readonly bottomRatioDiagonalSide: number
  readonly bottomAngleCapDiagonalSide: number
  readonly bottomAngleDropDiagonalSide: number
  readonly bottomRatioFrontal: number
  readonly bottomAngleCapFrontal: number
  readonly bottomAngleDropFrontal: number
  readonly belowParallelRatioMax: number
  readonly belowParallelAngleMax: number
  readonly bottomDwellFrames: number
  readonly maxAnkleDrift: number
  readonly shallowReversalAngleDeg: number
  readonly shallowReversalRatio: number
  readonly bottomReversalAngleDeg: number
  readonly bottomReversalRatio: number
  readonly incompleteAscentRatioCeiling: number
  readonly incompleteAscentAngleDropDeg: number
  readonly incompleteAscentRatioDrop: number
  readonly standingReturnRatioMin: number
  readonly standingReturnAngleMarginDeg: number
  readonly standingDwellFrames: number
  readonly minRepDurationMs: number
  readonly maxRepDurationMs: number
  readonly interRepCooldownMs: number
  readonly halfRepRatioMax: number
  readonly halfRepAngleMax: number
  readonly quarterRepRatioMax: number
  readonly quarterRepAngleDropDeg: number
}

export const WorkoutMode = {
  UNLIMITED: 'unlimited',
  TIMED_30: 'timed_30',
  TIMED_60: 'timed_60',
} as const
export type WorkoutMode = (typeof WorkoutMode)[keyof typeof WorkoutMode]

export const VerificationStatus = {
  LIVE_VERIFIED: 'LIVE_VERIFIED',
  LOCAL_RECORDED_AWAITING_SYNC: 'LOCAL_RECORDED_AWAITING_SYNC',
  TRAINER_REVIEWED: 'TRAINER_REVIEWED',
  UNVERIFIED_UPLOAD: 'UNVERIFIED_UPLOAD',
  FLAGGED_FOR_REVIEW: 'FLAGGED_FOR_REVIEW',
} as const
export type VerificationStatus = (typeof VerificationStatus)[keyof typeof VerificationStatus]

export interface RuntimeTelemetry {
  activeDelegate: 'GPU' | 'CPU' | 'NONE'
  measuredFps: number
  meanInferenceMs: number
  p95InferenceMs: number
  processedFrames: number
  poseDetectedFrames: number
  trackingAvailabilityPct: number
}

export const BLAZEPOSE = {
  NOSE: 0,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
} as const
