import {
  BLAZEPOSE,
  DistanceFeedback,
  ReadinessGateId,
  ViewpointKind,
  type Point3D,
  type PoseFrameInput,
  type ReadinessEvaluation,
} from '../types'
import { DEFAULT_VERTICAL_JUMP_PROTOCOL } from './verticalJumpProtocol'
import {
  BLAZEPOSE_FOOT,
  type VerticalJumpCalibrationBlockReason,
  type VerticalJumpProtocolConfig,
} from './verticalJumpTypes'

const MIN_LUMA = 28

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

function visOf(p: Point3D | undefined): number {
  if (!p) return 0
  return typeof p.visibility === 'number' && Number.isFinite(p.visibility)
    ? clamp(p.visibility, 0, 1)
    : 1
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

export interface VerticalJumpViewpointMetrics {
  readonly viewpoint: ViewpointKind
  readonly stanceWidthRatio: number | null
  readonly shoulderWidthRatio: number | null
  readonly footSagittalRatio: number | null
}

/**
 * Classifies camera viewpoint for vertical jump assessment.
 * Rejects frontal views where both shoulders/feet span broadly without sagittal foot profile,
 * because bilateral takeoff and floor clearance cannot be judged reliably head-on.
 */
export function classifyVerticalJumpViewpoint(
  landmarks: readonly Point3D[],
  aspectRatio: number,
  protocol: VerticalJumpProtocolConfig = DEFAULT_VERTICAL_JUMP_PROTOCOL,
): VerticalJumpViewpointMetrics {
  const ls = landmarks[BLAZEPOSE.LEFT_SHOULDER]
  const rs = landmarks[BLAZEPOSE.RIGHT_SHOULDER]
  const lh = landmarks[BLAZEPOSE.LEFT_HIP]
  const rh = landmarks[BLAZEPOSE.RIGHT_HIP]
  const la = landmarks[BLAZEPOSE.LEFT_ANKLE]
  const ra = landmarks[BLAZEPOSE.RIGHT_ANKLE]
  const lHeel = landmarks[BLAZEPOSE_FOOT.LEFT_HEEL]
  const rHeel = landmarks[BLAZEPOSE_FOOT.RIGHT_HEEL]
  const lToe = landmarks[BLAZEPOSE_FOOT.LEFT_FOOT_INDEX]
  const rToe = landmarks[BLAZEPOSE_FOOT.RIGHT_FOOT_INDEX]

  const nose = landmarks[BLAZEPOSE.NOSE]
  const feetY = [la, ra, lHeel, rHeel, lToe, rToe]
    .filter((p): p is Point3D => Boolean(p && visOf(p) >= 0.35))
    .map((p) => p.y)
  const shoulderY =
    ls && rs && visOf(ls) >= 0.35 && visOf(rs) >= 0.35
      ? (ls.y + rs.y) / 2
      : ls && visOf(ls) >= 0.35
        ? ls.y
        : rs && visOf(rs) >= 0.35
          ? rs.y
          : null

  const hipY =
    lh && rh && visOf(lh) >= 0.35 && visOf(rh) >= 0.35
      ? (lh.y + rh.y) / 2
      : lh && visOf(lh) >= 0.35
        ? lh.y
        : rh && visOf(rh) >= 0.35
          ? rh.y
          : null

  const topY = nose && visOf(nose) >= 0.3 ? nose.y : shoulderY
  const maxFootY = feetY.length > 0 ? Math.max(...feetY) : null
  const bodyHeight =
    topY !== null && maxFootY !== null && maxFootY > topY ? maxFootY - topY : null
  const refSpan =
    shoulderY !== null && maxFootY !== null && maxFootY > shoulderY
      ? maxFootY - shoulderY
      : hipY !== null && maxFootY !== null && maxFootY > hipY
        ? (maxFootY - hipY) * 1.9
        : bodyHeight

  if (refSpan === null || refSpan < 0.08) {
    return {
      viewpoint: ViewpointKind.UNKNOWN,
      stanceWidthRatio: null,
      shoulderWidthRatio: null,
      footSagittalRatio: null,
    }
  }

  const shouldersBoth = Boolean(ls && rs && visOf(ls) >= 0.4 && visOf(rs) >= 0.4)
  const anklesBoth = Boolean(la && ra && visOf(la) >= 0.38 && visOf(ra) >= 0.38)
  const hipsBoth = Boolean(lh && rh && visOf(lh) >= 0.4 && visOf(rh) >= 0.4)

  const shoulderWidthRatio = shouldersBoth
    ? (Math.abs(ls!.x - rs!.x) * aspectRatio) / Math.max(0.08, refSpan * 0.42)
    : null

  // Stance width ratio normalized to torso/leg reference (matches frontal squat cue intuition).
  const hipWidth = hipsBoth ? Math.abs(lh!.x - rh!.x) * aspectRatio : 0
  const ankleWidth = anklesBoth ? Math.abs(la!.x - ra!.x) * aspectRatio : 0
  const stanceWidthRatio =
    anklesBoth || hipsBoth
      ? Math.max(ankleWidth, hipWidth) / Math.max(0.08, refSpan)
      : null

  // Check foot sagittal length (heel -> toe X span relative to refSpan).
  const leftFootOk = Boolean(lHeel && lToe && visOf(lHeel) >= 0.35 && visOf(lToe) >= 0.35)
  const rightFootOk = Boolean(rHeel && rToe && visOf(rHeel) >= 0.35 && visOf(rToe) >= 0.35)
  let footSagittalRatio: number | null = null
  if (leftFootOk || rightFootOk) {
    const lSpan = leftFootOk ? (Math.abs(lToe!.x - lHeel!.x) * aspectRatio) / refSpan : 0
    const rSpan = rightFootOk ? (Math.abs(rToe!.x - rHeel!.x) * aspectRatio) / refSpan : 0
    footSagittalRatio = Math.max(lSpan, rSpan)
  }

  const wideStance =
    stanceWidthRatio !== null && stanceWidthRatio > protocol.frontalStanceWidthRatioMax
  const wideShoulders =
    shoulderWidthRatio !== null && shoulderWidthRatio > protocol.frontalShoulderWidthRatioMax
  const narrowFootProfile =
    footSagittalRatio === null || footSagittalRatio < protocol.frontalFootSagittalRatioMin

  if (wideStance || (wideShoulders && narrowFootProfile)) {
    return {
      viewpoint: ViewpointKind.FRONTAL,
      stanceWidthRatio,
      shoulderWidthRatio,
      footSagittalRatio,
    }
  }

  if (
    (stanceWidthRatio !== null && stanceWidthRatio >= protocol.diagonalStanceWidthRatioMin) ||
    (shoulderWidthRatio !== null && shoulderWidthRatio >= 0.42)
  ) {
    return {
      viewpoint: ViewpointKind.DIAGONAL,
      stanceWidthRatio,
      shoulderWidthRatio,
      footSagittalRatio,
    }
  }

  return {
    viewpoint: ViewpointKind.SIDE,
    stanceWidthRatio,
    shoulderWidthRatio,
    footSagittalRatio,
  }
}

interface AthleteBounds {
  readonly valid: boolean
  readonly bodyHeightRatio: number
  readonly noseY: number
  readonly maxFootY: number
  readonly minCoreVis: number
  readonly bestLegVis: number
  readonly minAnkleVis: number
  readonly bothFeetVisible: boolean
  readonly coreInFrame: boolean
  readonly headroomOk: boolean
  readonly floorOk: boolean
  readonly centerX: number
  readonly centerY: number
  readonly spanX: number
}

function measureAthleteBounds(
  landmarks: readonly Point3D[],
  protocol: VerticalJumpProtocolConfig,
  isCalibrated: boolean,
): AthleteBounds {
  const nose = landmarks[BLAZEPOSE.NOSE]
  const ls = landmarks[BLAZEPOSE.LEFT_SHOULDER]
  const rs = landmarks[BLAZEPOSE.RIGHT_SHOULDER]
  const lh = landmarks[BLAZEPOSE.LEFT_HIP]
  const rh = landmarks[BLAZEPOSE.RIGHT_HIP]
  const lk = landmarks[BLAZEPOSE.LEFT_KNEE]
  const rk = landmarks[BLAZEPOSE.RIGHT_KNEE]
  const la = landmarks[BLAZEPOSE.LEFT_ANKLE]
  const ra = landmarks[BLAZEPOSE.RIGHT_ANKLE]
  const lHeel = landmarks[BLAZEPOSE_FOOT.LEFT_HEEL]
  const rHeel = landmarks[BLAZEPOSE_FOOT.RIGHT_HEEL]
  const lToe = landmarks[BLAZEPOSE_FOOT.LEFT_FOOT_INDEX]
  const rToe = landmarks[BLAZEPOSE_FOOT.RIGHT_FOOT_INDEX]

  if (!ls || !rs || !lh || !rh || !lk || !rk || !la || !ra) {
    return {
      valid: false,
      bodyHeightRatio: 0,
      noseY: 0,
      maxFootY: 1,
      minCoreVis: 0,
      bestLegVis: 0,
      minAnkleVis: 0,
      bothFeetVisible: false,
      coreInFrame: false,
      headroomOk: false,
      floorOk: false,
      centerX: 0.5,
      centerY: 0.5,
      spanX: 0,
    }
  }

  const leftLegMinVis = Math.min(visOf(lh), visOf(lk), visOf(la))
  const rightLegMinVis = Math.min(visOf(rh), visOf(rk), visOf(ra))
  const bestLegVis = Math.max(leftLegMinVis, rightLegMinVis)
  const minAnkleVis = Math.min(visOf(la), visOf(ra))
  const minKneeVis = Math.min(visOf(lk), visOf(rk))
  const leftSideCore = Math.min(visOf(ls), visOf(lh), visOf(lk), visOf(la))
  const rightSideCore = Math.min(visOf(rs), visOf(rh), visOf(rk), visOf(ra))
  const minCoreVis = Math.max(leftSideCore, rightSideCore)

  const bothFeetVisible =
    bestLegVis >= 0.56 &&
    minAnkleVis >= protocol.minFootVisibility &&
    minKneeVis >= protocol.minFootVisibility

  const footPts = [la, ra, lHeel, rHeel, lToe, rToe].filter(
    (p): p is Point3D => Boolean(p && visOf(p) >= 0.35),
  )
  const maxFootY =
    footPts.length > 0 ? Math.max(...footPts.map((p) => p.y)) : Math.max(la.y, ra.y)

  const noseY = nose && visOf(nose) >= 0.3 ? nose.y : Math.min(ls.y, rs.y) - 0.05
  const bodyHeightRatio = Math.max(0, maxFootY - noseY)

  const bodyPts = [ls, rs, lh, rh, la, ra]
  const xs = bodyPts.map((p) => p.x)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const centerX = (minX + maxX) / 2
  const centerY = (noseY + maxFootY) / 2

  const minBoundX = 0.02
  const maxBoundX = 0.98
  const minBoundY = isCalibrated ? 0.01 : 0.02
  const maxBoundY = 0.99
  const coreInFrame =
    ls.x >= minBoundX &&
    ls.x <= maxBoundX &&
    rs.x >= minBoundX &&
    rs.x <= maxBoundX &&
    lh.x >= minBoundX &&
    lh.x <= maxBoundX &&
    rh.x >= minBoundX &&
    rh.x <= maxBoundX &&
    la.y >= minBoundY &&
    la.y <= maxBoundY &&
    ra.y >= minBoundY &&
    ra.y <= maxBoundY &&
    noseY >= minBoundY

  // Pre-calibration enforces explicit headroom above nose for the upcoming jump.
  // Once calibrated, jumping into the headroom region stays valid down to y >= 0.01.
  const headroomOk = isCalibrated
    ? noseY >= 0.01
    : noseY >= protocol.minHeadroomNoseY

  const floorOk = maxFootY <= protocol.maxFloorFootY

  return {
    valid: true,
    bodyHeightRatio,
    noseY,
    maxFootY,
    minCoreVis,
    bestLegVis,
    minAnkleVis,
    bothFeetVisible,
    coreInFrame,
    headroomOk,
    floorOk,
    centerX,
    centerY,
    spanX: maxX - minX,
  }
}

export interface VerticalJumpReadinessOptions {
  readonly isCalibrated?: boolean
  readonly classifiedViewpoint?: ViewpointKind
}

export interface VerticalJumpReadinessResult {
  readonly readiness: ReadinessEvaluation
  readonly calibrationBlockReason: VerticalJumpCalibrationBlockReason
}

/**
 * 6-gate pre-session readiness checker tailored for bilateral vertical jumps.
 * Verifies full body, both feet, floor reference, headroom, distance, lighting, and side/diagonal view.
 */
export function evaluateVerticalJumpReadinessDetailed(
  frame: PoseFrameInput,
  protocol: VerticalJumpProtocolConfig = DEFAULT_VERTICAL_JUMP_PROTOCOL,
  options: VerticalJumpReadinessOptions = {},
): VerticalJumpReadinessResult {
  const isCalibrated = Boolean(options.isCalibrated)
  const poses =
    frame.allPosesLandmarks && frame.allPosesLandmarks.length > 0
      ? frame.allPosesLandmarks
      : frame.landmarks.length > 0
        ? [frame.landmarks]
        : []

  const aspectRatio = frameAspectRatio(frame)
  const lightingLow = typeof frame.frameLuma === 'number' && frame.frameLuma < MIN_LUMA

  if (poses.length === 0) {
    return {
      readiness: {
        allPassed: false,
        gates: {
          [ReadinessGateId.PERSON_DETECTED]: false,
          [ReadinessGateId.FULL_BODY_FRAMED]: false,
          [ReadinessGateId.DISTANCE_OK]: false,
          [ReadinessGateId.CONFIDENCE_AND_LIGHTING_OK]: false,
          [ReadinessGateId.VIEWPOINT_SUITABLE]: false,
          [ReadinessGateId.SINGLE_ATHLETE_FOREGROUND]: true,
        },
        primaryBlockingGate: ReadinessGateId.PERSON_DETECTED,
        primaryPoseIndex: -1,
        bodyHeightRatio: 0,
        distanceFeedback: DistanceFeedback.UNKNOWN,
        minCoreVisibility: 0,
        viewpoint: options.classifiedViewpoint ?? ViewpointKind.UNKNOWN,
        lightingLow,
        secondPersonConflict: false,
        inFrameBounds: false,
      },
      calibrationBlockReason: null,
    }
  }

  let primaryPoseIndex = 0
  let primaryStats = measureAthleteBounds(poses[0], protocol, isCalibrated)

  for (let i = 1; i < poses.length; i += 1) {
    const candidate = measureAthleteBounds(poses[i], protocol, isCalibrated)
    if (candidate.bodyHeightRatio > primaryStats.bodyHeightRatio) {
      primaryPoseIndex = i
      primaryStats = candidate
    }
  }

  let secondPersonConflict = false
  for (let i = 0; i < poses.length; i += 1) {
    if (i === primaryPoseIndex) continue
    const other = measureAthleteBounds(poses[i], protocol, isCalibrated)
    const similarScale =
      primaryStats.bodyHeightRatio > 0 &&
      other.bodyHeightRatio >= 0.48 * primaryStats.bodyHeightRatio
    const overlapX =
      Math.abs(other.centerX - primaryStats.centerX) <=
      Math.max(0.28, 1.15 * primaryStats.spanX)
    const overlapY =
      Math.abs(other.centerY - primaryStats.centerY) <=
      Math.max(0.32, 0.9 * primaryStats.bodyHeightRatio)
    if (similarScale && overlapX && overlapY) {
      secondPersonConflict = true
      break
    }
  }

  const viewpoint =
    options.classifiedViewpoint ??
    classifyVerticalJumpViewpoint(poses[primaryPoseIndex], aspectRatio, protocol).viewpoint

  const distanceFeedback: DistanceFeedback = isCalibrated
    ? DistanceFeedback.OK
    : primaryStats.bodyHeightRatio < protocol.minBodyHeightRatio
      ? DistanceFeedback.TOO_FAR
      : primaryStats.bodyHeightRatio > protocol.maxBodyHeightRatio
        ? DistanceFeedback.TOO_CLOSE
        : DistanceFeedback.OK

  const viewpointSuitable =
    viewpoint === ViewpointKind.SIDE || viewpoint === ViewpointKind.DIAGONAL

  const fullBodyFramed =
    primaryStats.valid &&
    primaryStats.coreInFrame &&
    primaryStats.headroomOk &&
    primaryStats.floorOk

  const confidenceOk =
    primaryStats.valid &&
    primaryStats.minCoreVis >= protocol.minVisibility &&
    primaryStats.bothFeetVisible &&
    !lightingLow

  const gates: Record<ReadinessGateId, boolean> = {
    [ReadinessGateId.PERSON_DETECTED]: true,
    [ReadinessGateId.SINGLE_ATHLETE_FOREGROUND]: !secondPersonConflict,
    [ReadinessGateId.FULL_BODY_FRAMED]: fullBodyFramed,
    [ReadinessGateId.DISTANCE_OK]: distanceFeedback === DistanceFeedback.OK,
    [ReadinessGateId.CONFIDENCE_AND_LIGHTING_OK]: confidenceOk,
    [ReadinessGateId.VIEWPOINT_SUITABLE]: viewpointSuitable,
  }

  const order: readonly ReadinessGateId[] = [
    ReadinessGateId.PERSON_DETECTED,
    ReadinessGateId.SINGLE_ATHLETE_FOREGROUND,
    ReadinessGateId.FULL_BODY_FRAMED,
    ReadinessGateId.DISTANCE_OK,
    ReadinessGateId.CONFIDENCE_AND_LIGHTING_OK,
    ReadinessGateId.VIEWPOINT_SUITABLE,
  ]
  const primaryBlockingGate = order.find((id) => !gates[id]) ?? null

  let calibrationBlockReason: VerticalJumpCalibrationBlockReason = null
  if (!viewpointSuitable && viewpoint === ViewpointKind.FRONTAL) {
    calibrationBlockReason = 'FRONTAL_VIEW_UNSUITABLE'
  } else if (!primaryStats.headroomOk) {
    calibrationBlockReason = 'INSUFFICIENT_HEADROOM'
  } else if (!primaryStats.floorOk) {
    calibrationBlockReason = 'FLOOR_NOT_VISIBLE'
  } else if (!primaryStats.bothFeetVisible) {
    calibrationBlockReason = 'BOTH_FEET_NOT_VISIBLE'
  }

  return {
    readiness: {
      allPassed: primaryBlockingGate === null,
      gates,
      primaryBlockingGate,
      primaryPoseIndex,
      bodyHeightRatio: primaryStats.bodyHeightRatio,
      distanceFeedback,
      minCoreVisibility: Math.min(primaryStats.minCoreVis, primaryStats.minAnkleVis),
      viewpoint,
      lightingLow,
      secondPersonConflict,
      inFrameBounds: primaryStats.coreInFrame,
    },
    calibrationBlockReason,
  }
}

export function evaluateVerticalJumpReadiness(
  frame: PoseFrameInput,
  protocol: VerticalJumpProtocolConfig = DEFAULT_VERTICAL_JUMP_PROTOCOL,
  options: VerticalJumpReadinessOptions = {},
): ReadinessEvaluation {
  return evaluateVerticalJumpReadinessDetailed(frame, protocol, options).readiness
}
