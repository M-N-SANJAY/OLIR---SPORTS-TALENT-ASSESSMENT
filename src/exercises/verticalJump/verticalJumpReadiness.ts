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
  type VerticalJumpBaseline,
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

export interface VerticalJumpViewpointOptions {
  readonly baseline?: Pick<
    VerticalJumpBaseline,
    | 'standingBodyHeight'
    | 'standingShoulderUp'
    | 'standingLeftFootUp'
    | 'standingRightFootUp'
    | 'viewpoint'
  > | null
  readonly previousViewpoint?: ViewpointKind | null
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
 * When a calibrated baseline is provided, normalizes widths against standing height (preventing
 * countermovement crouch compression from flipping diagonal views to frontal) and applies
 * spatial hysteresis between SIDE, DIAGONAL, and FRONTAL.
 */
export function classifyVerticalJumpViewpoint(
  landmarks: readonly Point3D[],
  aspectRatio: number,
  protocol: VerticalJumpProtocolConfig = DEFAULT_VERTICAL_JUMP_PROTOCOL,
  options: VerticalJumpViewpointOptions = {},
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
  const instRefSpan =
    shoulderY !== null && maxFootY !== null && maxFootY > shoulderY
      ? maxFootY - shoulderY
      : hipY !== null && maxFootY !== null && maxFootY > hipY
        ? (maxFootY - hipY) * 1.9
        : bodyHeight

  const hasCalibratedBaseline = Boolean(
    options.baseline && options.baseline.standingBodyHeight > 0.08,
  )

  let refSpan: number | null = instRefSpan
  if (hasCalibratedBaseline) {
    const baseline = options.baseline!
    const baselineFootUp = Math.min(baseline.standingLeftFootUp, baseline.standingRightFootUp)
    const calibratedRefSpan = Math.max(
      0.88 * baseline.standingBodyHeight,
      baseline.standingShoulderUp - baselineFootUp,
    )
    refSpan = Math.max(0.08, calibratedRefSpan, instRefSpan ?? 0)
  }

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

  if (!hasCalibratedBaseline) {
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

  const prevVp = options.previousViewpoint ?? options.baseline!.viewpoint
  const activeStanceMax = protocol.activeFrontalStanceWidthRatioMax ?? 0.48
  const activeShoulderMax = protocol.activeFrontalShoulderWidthRatioMax ?? 0.82
  const activeFootMin = protocol.activeFrontalFootSagittalRatioMin ?? 0.085
  const margin = protocol.activeViewpointHysteresisMargin ?? 0.025

  const isFrontal =
    prevVp === ViewpointKind.FRONTAL
      ? (stanceWidthRatio !== null && stanceWidthRatio > protocol.frontalStanceWidthRatioMax) ||
        (shoulderWidthRatio !== null &&
          shoulderWidthRatio > protocol.frontalShoulderWidthRatioMax &&
          (footSagittalRatio === null || footSagittalRatio < protocol.frontalFootSagittalRatioMin))
      : (stanceWidthRatio !== null && stanceWidthRatio > activeStanceMax) ||
        (shoulderWidthRatio !== null &&
          shoulderWidthRatio > activeShoulderMax &&
          (footSagittalRatio === null || footSagittalRatio < activeFootMin))

  if (isFrontal) {
    return {
      viewpoint: ViewpointKind.FRONTAL,
      stanceWidthRatio,
      shoulderWidthRatio,
      footSagittalRatio,
    }
  }

  if (prevVp === ViewpointKind.DIAGONAL) {
    const clearlySide = shouldersBoth
      ? stanceWidthRatio !== null &&
        stanceWidthRatio < protocol.diagonalStanceWidthRatioMin - margin &&
        (shoulderWidthRatio === null || shoulderWidthRatio < 0.42 - margin)
      : stanceWidthRatio !== null &&
        stanceWidthRatio < Math.max(0.08, protocol.diagonalStanceWidthRatioMin - margin)
    return {
      viewpoint: clearlySide ? ViewpointKind.SIDE : ViewpointKind.DIAGONAL,
      stanceWidthRatio,
      shoulderWidthRatio,
      footSagittalRatio,
    }
  }

  if (
    (stanceWidthRatio !== null &&
      stanceWidthRatio >= protocol.diagonalStanceWidthRatioMin + margin) ||
    (shoulderWidthRatio !== null && shoulderWidthRatio >= 0.42 + margin)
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
  aspectRatio = 1,
  baseline: VerticalJumpBaseline | null = null,
  isActiveJump = false,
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
  const minHipVis = Math.min(visOf(lh), visOf(rh))
  const minAnkleVis = Math.min(visOf(la), visOf(ra))
  const minKneeVis = Math.min(visOf(lk), visOf(rk))
  const minLowerVis = Math.min(minHipVis, minKneeVis, minAnkleVis)
  const leftSideCore = Math.min(visOf(ls), visOf(lh), visOf(lk), visOf(la))
  const rightSideCore = Math.min(visOf(rs), visOf(rh), visOf(rk), visOf(ra))
  let minCoreVis = Math.max(leftSideCore, rightSideCore)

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

  let coreInFrame: boolean
  let headroomOk: boolean

  if (!isCalibrated) {
    coreInFrame =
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
    headroomOk = noseY >= protocol.minHeadroomNoseY
  } else {
    const footVisThresh = protocol.minFootVisibility * 0.85
    const lHeelOk = Boolean(lHeel && visOf(lHeel) >= footVisThresh)
    const rHeelOk = Boolean(rHeel && visOf(rHeel) >= footVisThresh)
    const lToeOk = Boolean(lToe && visOf(lToe) >= footVisThresh)
    const rToeOk = Boolean(rToe && visOf(rToe) >= footVisThresh)
    const hasFootLandmarks = (lHeelOk && lToeOk) || (rHeelOk && rToeOk)
    const eachFootSupported =
      landmarks.length < 33 || ((lHeelOk || lToeOk) && (rHeelOk || rToeOk))

    const lowerBodyInFrame =
      lh.x >= minBoundX &&
      lh.x <= maxBoundX &&
      rh.x >= minBoundX &&
      rh.x <= maxBoundX &&
      lk.x >= minBoundX &&
      lk.x <= maxBoundX &&
      rk.x >= minBoundX &&
      rk.x <= maxBoundX &&
      la.x >= minBoundX &&
      la.x <= maxBoundX &&
      ra.x >= minBoundX &&
      ra.x <= maxBoundX &&
      lh.y >= minBoundY &&
      lh.y <= maxBoundY &&
      rh.y >= minBoundY &&
      rh.y <= maxBoundY &&
      lk.y >= minBoundY &&
      lk.y <= maxBoundY &&
      rk.y >= minBoundY &&
      rk.y <= maxBoundY &&
      la.y >= minBoundY &&
      la.y <= maxBoundY &&
      ra.y >= minBoundY &&
      ra.y <= maxBoundY &&
      maxFootY <= 0.995

    const lowerBodyReliableForTopClip =
      lowerBodyInFrame &&
      minHipVis >= protocol.minFootVisibility &&
      minKneeVis >= protocol.minFootVisibility &&
      minAnkleVis >= protocol.minFootVisibility &&
      hasFootLandmarks &&
      eachFootSupported

    const hipMidX = (lh.x + rh.x) / 2
    const hipMidY = (lh.y + rh.y) / 2
    let hipUpRatio = 0
    if (baseline && baseline.standingBodyHeight > 0.08) {
      const hipUp =
        (hipMidX - baseline.originX) * aspectRatio * baseline.upUnitX +
        (hipMidY - baseline.originY) * baseline.upUnitY
      hipUpRatio = (hipUp - baseline.standingHipUp) / baseline.standingBodyHeight
    }

    const elevatedJump = Boolean(isActiveJump || (baseline && hipUpRatio >= 0.03))
    const torsoLen = baseline?.standingTorsoLength ?? Math.max(0.12, (maxFootY - hipMidY) * 0.7)
    const estShoulderY = hipMidY - torsoLen
    const estNoseY = hipMidY - torsoLen * 1.35
    const headAtTopEdge =
      (nose && visOf(nose) >= 0.2 ? nose.y <= 0.12 : true) &&
      (estNoseY <= 0.14 || Math.min(ls.y, rs.y) <= 0.18)
    const shouldersAtTopEdge = Math.min(ls.y, rs.y) <= 0.15 || estShoulderY <= 0.15

    const allowHeadTopClip =
      elevatedJump && lowerBodyReliableForTopClip && (headAtTopEdge || shouldersAtTopEdge)
    const allowShoulderTopClip =
      elevatedJump && lowerBodyReliableForTopClip && shouldersAtTopEdge

    const lsOk = allowShoulderTopClip
      ? !(ls.y >= 0.08 && visOf(ls) >= protocol.minVisibility) ||
        (ls.x >= minBoundX && ls.x <= maxBoundX)
      : ls.x >= minBoundX && ls.x <= maxBoundX
    const rsOk = allowShoulderTopClip
      ? !(rs.y >= 0.08 && visOf(rs) >= protocol.minVisibility) ||
        (rs.x >= minBoundX && rs.x <= maxBoundX)
      : rs.x >= minBoundX && rs.x <= maxBoundX

    coreInFrame = lowerBodyInFrame && lsOk && rsOk && (allowHeadTopClip || noseY >= minBoundY)
    headroomOk = allowHeadTopClip || noseY >= 0.01

    if (allowShoulderTopClip) {
      minCoreVis = minLowerVis
    } else {
      minCoreVis = Math.min(minCoreVis, minLowerVis)
    }
  }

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
  readonly baseline?: VerticalJumpBaseline | null
  readonly isActiveJump?: boolean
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

  const baseline = options.baseline ?? null
  const isActiveJump = Boolean(options.isActiveJump)

  let primaryPoseIndex = 0
  let primaryStats = measureAthleteBounds(
    poses[0],
    protocol,
    isCalibrated,
    aspectRatio,
    baseline,
    isActiveJump,
  )

  for (let i = 1; i < poses.length; i += 1) {
    const candidate = measureAthleteBounds(
      poses[i],
      protocol,
      isCalibrated,
      aspectRatio,
      baseline,
      isActiveJump,
    )
    if (candidate.bodyHeightRatio > primaryStats.bodyHeightRatio) {
      primaryPoseIndex = i
      primaryStats = candidate
    }
  }

  let secondPersonConflict = false
  for (let i = 0; i < poses.length; i += 1) {
    if (i === primaryPoseIndex) continue
    const other = measureAthleteBounds(
      poses[i],
      protocol,
      isCalibrated,
      aspectRatio,
      baseline,
      isActiveJump,
    )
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
    classifyVerticalJumpViewpoint(poses[primaryPoseIndex], aspectRatio, protocol, {
      baseline: isCalibrated ? baseline : null,
    }).viewpoint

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
