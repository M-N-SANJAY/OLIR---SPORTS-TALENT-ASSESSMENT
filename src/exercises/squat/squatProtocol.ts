import type { ExerciseProtocolConfig } from '../types'

/**
 * Default declarative Squat assessment parameters.
 * NOTE: These are Phase 1 starting engineering hypotheses verified on synthetic
 * landmarks. Validate and tune empirically against consented real videos in Phase 1B
 * before making any accuracy claims (AGENTS.md Rule 3).
 * Zero gender or disability modifiers are included (REQ-033).
 */
export const DEFAULT_SQUAT_PROTOCOL: ExerciseProtocolConfig = {
  id: 'squat',
  version: 'squat-v1.0-hypothesis',
  minVisibility: 0.5,
  pauseVisibility: 0.45,
  resumeVisibility: 0.58,
  calibrationFrames: 24,
  calibrationMinDurationMs: 750,
  calibrationMinAngleDeg: 152,
  calibrationMaxSpreadDeg: 16,
  calibrationMinHipKneeSpan: 0.06,
  maxTrackingBridgeMs: 450,
  descentStartAngleDropDeg: 18,
  descentStartRatioMax: 0.93,
  descentAltRatioMax: 0.78,
  descentAltAngleDropDeg: 8,
  bottomRatioDiagonalSide: 0.28,
  bottomAngleCapDiagonalSide: 106,
  bottomAngleDropDiagonalSide: 55,
  bottomRatioFrontal: 0.25,
  bottomAngleCapFrontal: 114,
  bottomAngleDropFrontal: 48,
  belowParallelRatioMax: 0.06,
  belowParallelAngleMax: 90,
  bottomDwellFrames: 2,
  maxAnkleDrift: 0.14,
  shallowReversalAngleDeg: 9,
  shallowReversalRatio: 0.12,
  bottomReversalAngleDeg: 8,
  bottomReversalRatio: 0.1,
  incompleteAscentRatioCeiling: 0.84,
  incompleteAscentAngleDropDeg: 12,
  incompleteAscentRatioDrop: 0.12,
  standingReturnRatioMin: 0.87,
  standingReturnAngleMarginDeg: 14,
  standingDwellFrames: 2,
  minRepDurationMs: 800,
  maxRepDurationMs: 12_000,
  interRepCooldownMs: 250,
  halfRepRatioMax: 0.58,
  halfRepAngleMax: 132,
  quarterRepRatioMax: 0.92,
  quarterRepAngleDropDeg: 22,
} as const
