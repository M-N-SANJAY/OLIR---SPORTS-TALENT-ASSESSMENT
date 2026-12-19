import { ViewpointKind } from '../types'
import {
  JumpHeightConfidence,
  type JumpLimitingFactor,
} from './verticalJumpTypes'

/** Standard acceleration due to gravity (ISO 80000-3). */
export const STANDARD_GRAVITY_M_S2 = 9.80665

/**
 * Flight-time vertical displacement equation:
 *   h = g * t^2 / 8
 * Valid only when centre-of-mass height at takeoff and landing are approximately equal.
 */
export function computeJumpHeightMetersFromFlightSeconds(
  flightSeconds: number,
): number | null {
  if (!Number.isFinite(flightSeconds) || flightSeconds <= 0) {
    return null
  }
  return (STANDARD_GRAVITY_M_S2 * flightSeconds * flightSeconds) / 8
}

export function computeJumpHeightCmFromFlightMs(flightMs: number): number | null {
  if (!Number.isFinite(flightMs) || flightMs <= 0) {
    return null
  }
  const meters = computeJumpHeightMetersFromFlightSeconds(flightMs / 1000)
  return meters === null ? null : meters * 100
}

/**
 * Linear sub-frame threshold crossing interpolation bounded strictly to [prevTsMs, currTsMs].
 */
export function interpolateThresholdCrossingMs(
  prevTsMs: number,
  prevValue: number,
  currTsMs: number,
  currValue: number,
  threshold: number,
  direction: 'rising' | 'falling',
): number {
  if (
    !Number.isFinite(prevTsMs) ||
    !Number.isFinite(currTsMs) ||
    !Number.isFinite(prevValue) ||
    !Number.isFinite(currValue) ||
    !Number.isFinite(threshold) ||
    currTsMs <= prevTsMs
  ) {
    return currTsMs
  }

  const validCrossing =
    direction === 'rising'
      ? prevValue < threshold && currValue >= threshold
      : prevValue > threshold && currValue <= threshold

  if (!validCrossing) {
    return currTsMs
  }

  const delta = currValue - prevValue
  if (Math.abs(delta) < 1e-6) {
    return (prevTsMs + currTsMs) / 2
  }
  const alpha = (threshold - prevValue) / delta
  const clamped = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha
  return prevTsMs + clamped * (currTsMs - prevTsMs)
}

function roundToHalf(value: number): number {
  return Math.round(value * 2) / 2
}

export interface JumpUncertaintyInput {
  readonly flightDurationMs: number
  readonly flightFrameCount: number
  readonly maxFlightGapMs: number
  readonly takeoffFrameStepMs: number
  readonly landingFrameStepMs: number
  readonly takeoffKneeAngleDeg: number
  readonly landingKneeAngleDeg: number
  readonly takeoffHipAngleDeg: number
  readonly landingHipAngleDeg: number
  readonly takeoffComUpRatio: number
  readonly landingComUpRatio: number
  readonly cameraTiltDeg: number
  readonly viewpoint: ViewpointKind
  readonly minFlightFootVis: number
  readonly horizontalDriftRatio: number
  readonly slightStaggerTakeoff: boolean
  readonly hadTrackingBridge: boolean
  readonly minFlightFrames: number
  readonly maxAllowedFlightGapMs: number
  readonly lowFpsFrameGapMs: number
  readonly postureWarnKneeDiffDeg: number
  readonly postureWarnHipDiffDeg: number
  readonly postureWarnComDiffRatio: number
  readonly minPlausibleFlightMs: number
  readonly maxPlausibleFlightMs: number
}

export interface JumpUncertaintyEstimate {
  readonly estimatedHeightCm: number | null
  readonly uncertaintyCm: number | null
  readonly confidenceTier: JumpHeightConfidence
  readonly equalHeightAssumed: boolean
  readonly limitingFactors: readonly JumpLimitingFactor[]
  readonly timingUncertaintyMs: number
  readonly postureHeightBiasCm: number
}

/**
 * Transparent uncertainty and confidence tier estimator.
 * Avoids arbitrary confidence percentages and degrades honesty whenever
 * timing granularity or equal-CoM-height assumptions are weakened.
 */
export function estimateJumpUncertaintyAndConfidence(
  input: JumpUncertaintyInput,
): JumpUncertaintyEstimate {
  const rawHeightCm = computeJumpHeightCmFromFlightMs(input.flightDurationMs)
  const limitingFactors: JumpLimitingFactor[] = []

  const kneeDiffDeg = Math.abs(input.takeoffKneeAngleDeg - input.landingKneeAngleDeg)
  const hipDiffDeg = Math.abs(input.takeoffHipAngleDeg - input.landingHipAngleDeg)
  const comDiffRatio = Math.abs(input.landingComUpRatio - input.takeoffComUpRatio)

  const postureAsymmetric =
    kneeDiffDeg > input.postureWarnKneeDiffDeg ||
    hipDiffDeg > input.postureWarnHipDiffDeg ||
    comDiffRatio > input.postureWarnComDiffRatio

  const equalHeightAssumed = !postureAsymmetric

  if (
    rawHeightCm === null ||
    input.flightFrameCount < input.minFlightFrames ||
    input.maxFlightGapMs > input.maxAllowedFlightGapMs
  ) {
    if (input.maxFlightGapMs > input.maxAllowedFlightGapMs) {
      limitingFactors.push('LARGE_FRAME_GAP')
    }
    if (input.flightFrameCount < input.minFlightFrames) {
      limitingFactors.push('LOW_FRAME_RATE')
    }
    if (postureAsymmetric) {
      limitingFactors.push('POSTURE_ASYMMETRY')
    }
    if (input.hadTrackingBridge) {
      limitingFactors.push('TRACKING_DROP')
    }
    return {
      estimatedHeightCm: null,
      uncertaintyCm: null,
      confidenceTier: JumpHeightConfidence.UNSCORED,
      equalHeightAssumed,
      limitingFactors,
      timingUncertaintyMs: 0,
      postureHeightBiasCm: 0,
    }
  }

  // Timing half-width error combining takeoff and landing sampling intervals (RSS).
  const safeToStep = Math.max(8, Math.min(200, input.takeoffFrameStepMs))
  const safeLaStep = Math.max(8, Math.min(200, input.landingFrameStepMs))
  const baseTimingErrMs = 0.5 * Math.hypot(safeToStep, safeLaStep)
  const gapExtraMs = Math.max(0, input.maxFlightGapMs - 55) * 0.25
  const timingErrMs = baseTimingErrMs + gapExtraMs + (input.hadTrackingBridge ? 12 : 0)

  // First-order error propagation of h = g * t^2 / 8 => dh/dt = g * t / 4.
  const tSec = input.flightDurationMs / 1000
  const timingHeightErrCm =
    ((STANDARD_GRAVITY_M_S2 * tSec) / 4) * (timingErrMs / 1000) * 100

  // Equal-CoM-height violation penalty in cm (conservative, monotonic).
  const kneeBiasCm = Math.max(0, kneeDiffDeg - 12) * 0.14
  const hipBiasCm = Math.max(0, hipDiffDeg - 16) * 0.08
  const comBiasCm = Math.max(0, comDiffRatio - 0.03) * 55
  const postureHeightBiasCm = Math.max(comBiasCm, kneeBiasCm + hipBiasCm)

  if (input.maxFlightGapMs > input.lowFpsFrameGapMs || Math.max(safeToStep, safeLaStep) > input.lowFpsFrameGapMs) {
    limitingFactors.push('LOW_FRAME_RATE')
  }
  if (input.maxFlightGapMs > 75) {
    limitingFactors.push('LARGE_FRAME_GAP')
  }
  if (postureAsymmetric) {
    limitingFactors.push('POSTURE_ASYMMETRY')
  }
  if (input.flightDurationMs < input.minPlausibleFlightMs + 60 || input.flightDurationMs > input.maxPlausibleFlightMs - 100) {
    limitingFactors.push('BORDERLINE_FLIGHT_TIME')
  }
  if (Math.abs(input.cameraTiltDeg) >= 8) {
    limitingFactors.push('HIGH_CAMERA_TILT')
  }
  if (input.viewpoint === ViewpointKind.DIAGONAL) {
    limitingFactors.push('DIAGONAL_VIEW')
  }
  if (input.minFlightFootVis < 0.55) {
    limitingFactors.push('FOOT_OCCLUSION')
  }
  if (input.horizontalDriftRatio > 0.16) {
    limitingFactors.push('HORIZONTAL_DRIFT')
  }
  if (input.slightStaggerTakeoff) {
    limitingFactors.push('SLIGHT_TAKEOFF_STAGGER')
  }
  if (input.hadTrackingBridge) {
    limitingFactors.push('TRACKING_DROP')
  }

  // Add small floor for camera landmark localization uncertainty (~1.0 cm).
  const totalUncertaintyCm = Math.hypot(timingHeightErrCm, postureHeightBiasCm) + 1.0

  let tier: JumpHeightConfidence = JumpHeightConfidence.HIGH
  const hasLowTrigger =
    postureAsymmetric ||
    input.hadTrackingBridge ||
    input.maxFlightGapMs > 75 ||
    Math.abs(input.cameraTiltDeg) >= 12 ||
    totalUncertaintyCm > 6.5
  const hasModerateTrigger =
    input.viewpoint === ViewpointKind.DIAGONAL ||
    limitingFactors.includes('LOW_FRAME_RATE') ||
    input.minFlightFootVis < 0.55 ||
    input.horizontalDriftRatio > 0.16 ||
    input.slightStaggerTakeoff ||
    Math.abs(input.cameraTiltDeg) >= 8 ||
    limitingFactors.includes('BORDERLINE_FLIGHT_TIME') ||
    totalUncertaintyCm > 3.8

  if (hasLowTrigger) {
    tier = JumpHeightConfidence.LOW
  } else if (hasModerateTrigger) {
    tier = JumpHeightConfidence.MODERATE
  }

  const estimatedHeightCm =
    tier === JumpHeightConfidence.LOW ? Math.round(rawHeightCm) : roundToHalf(rawHeightCm)
  const uncertaintyCm = Math.max(
    tier === JumpHeightConfidence.LOW ? 2 : 1.5,
    tier === JumpHeightConfidence.LOW
      ? Math.ceil(totalUncertaintyCm)
      : Math.ceil(totalUncertaintyCm * 2) / 2,
  )

  return {
    estimatedHeightCm,
    uncertaintyCm,
    confidenceTier: tier,
    equalHeightAssumed,
    limitingFactors,
    timingUncertaintyMs: Math.round(timingErrMs),
    postureHeightBiasCm: Math.round(postureHeightBiasCm * 10) / 10,
  }
}
