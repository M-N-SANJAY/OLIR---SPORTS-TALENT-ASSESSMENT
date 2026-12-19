import type { VerticalJumpProtocolConfig } from './verticalJumpTypes'

/**
 * Science-grounded default protocol for bilateral vertical jumps.
 * All thresholds are dimensionless body-height ratios, angles, or time windows.
 * Zero gender or disability modifiers are applied.
 */
export const DEFAULT_VERTICAL_JUMP_PROTOCOL: VerticalJumpProtocolConfig = {
  id: 'vertical_jump',
  version: 'vjump-v1.0-hypothesis',
  minVisibility: 0.5,
  minFootVisibility: 0.42,
  pauseVisibility: 0.34,
  resumeVisibility: 0.46,

  // Pre-calibration standing & headroom gates.
  minHeadroomNoseY: 0.18,
  maxFloorFootY: 0.97,
  minBodyHeightRatio: 0.30,
  maxBodyHeightRatio: 0.74,
  frontalStanceWidthRatioMax: 0.39,
  frontalShoulderWidthRatioMax: 0.66,
  frontalFootSagittalRatioMin: 0.14,
  diagonalStanceWidthRatioMin: 0.14,

  // Post-calibration viewpoint hysteresis & confirmation counts.
  activeFrontalStanceWidthRatioMax: 0.48,
  activeFrontalShoulderWidthRatioMax: 0.82,
  activeFrontalFootSagittalRatioMin: 0.085,
  activeViewpointHysteresisMargin: 0.025,
  activeFrontalConfirmFrames: 3,
  activeFrontalExitFrames: 2,

  // Standing calibration window.
  calibrationFrames: 20,
  calibrationMinFramesLowFps: 8,
  calibrationMinDurationMs: 750,
  calibrationMinKneeAngleDeg: 156,
  calibrationMinHipAngleDeg: 155,
  calibrationMaxTiltDeg: 20,
  calibrationMaxComSpreadRatio: 0.032,
  calibrationMaxKneeSpreadDeg: 12,
  calibrationMaxFootDriftRatio: 0.04,

  // Phase-scoped tracking bridge budgets (ms).
  maxPrepTrackingBridgeMs: 260,
  maxFlightTrackingBridgeMs: 75,
  maxLandingTrackingBridgeMs: 140,

  // Preparation and bilateral takeoff.
  prepKneeAngleDropDeg: 14,
  prepComDropRatio: 0.035,
  takeoffFootClearanceRatio: 0.028,
  takeoffFootClearanceDropRatio: 0.018,
  singleFootClearanceRatio: 0.03,
  singleFootPlantedMaxRatio: 0.015,
  calfRaiseAnkleLiftRatio: 0.024,
  calfRaiseToeMaxLiftRatio: 0.016,
  takeoffMinComRiseRatio: 0.042,
  takeoffMinComVelocityRatioPerSec: 0.18,
  takeoffConfirmFrames: 2,
  slightStaggerTakeoffDeltaMs: 45,
  maxUnevenTakeoffDeltaMs: 95,

  // Flight-time physics & movement quality validation.
  minFlightDurationMs: 180,
  maxFlightDurationMs: 1150,
  maxFlightFrameGapMs: 110,
  minFlightFrames: 2,
  lowFpsFrameGapMs: 52,
  tuckJumpKneeAngleDeg: 105,
  maxHorizontalDriftRatio: 0.28,
  walkHorizontalSpeedRatioPerSec: 0.34,
  walkFootSpanDeltaRatio: 0.16,
  maxKneeBendNoTakeoffMs: 2400,

  // Equal-CoM-height assumption checks (takeoff vs landing posture).
  postureWarnKneeDiffDeg: 22,
  postureRejectKneeDiffDeg: 45,
  postureWarnHipDiffDeg: 26,
  postureRejectHipDiffDeg: 48,
  postureWarnComDiffRatio: 0.085,
  postureRejectComDiffRatio: 0.18,

  // Landing & post-landing stabilization.
  landingFootClearanceRatio: 0.024,
  landingConfirmFrames: 2,
  landingStabilizeMinMs: 220,
  landingStabilizeWindowMs: 1200,
  landingUnstableDriftRatio: 0.24,
  landingUnstableKneeCollapseDeg: 92,
  landingReHopClearanceRatio: 0.042,
  landingMinReturnKneeAngleDeg: 138,
  landingStallMs: 1800,
  standingReArmComToleranceRatio: 0.055,
  standingReArmFootMaxRatio: 0.024,
  standingReArmKneeAngleDeg: 150,
  standingReArmDwellFrames: 4,
  minAttemptDurationMs: 320,
  maxAttemptDurationMs: 5500,
  interAttemptCooldownMs: 350,
}
