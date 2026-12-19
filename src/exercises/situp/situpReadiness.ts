import {
  BLAZEPOSE,
  DistanceFeedback,
  ReadinessGateId,
  ViewpointKind,
  type Point3D,
  type PoseFrameInput,
  type ReadinessEvaluation,
} from '../types'

const MIN_LUMA = 28
const MIN_CORE_VIS = 0.55
const MIN_CHAIN_SPAN = 0.34
const MAX_CHAIN_SPAN = 1.2
const MAX_BOX_SPAN = 0.95

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

function visOf(p: Point3D | undefined): number {
  if (!p) return 0
  return typeof p.visibility === 'number' && Number.isFinite(p.visibility)
    ? clamp(p.visibility, 0, 1)
    : 1
}

function sideMetrics(landmarks: readonly Point3D[], side: 'L' | 'R') {
  const s = landmarks[side === 'L' ? BLAZEPOSE.LEFT_SHOULDER : BLAZEPOSE.RIGHT_SHOULDER]
  const h = landmarks[side === 'L' ? BLAZEPOSE.LEFT_HIP : BLAZEPOSE.RIGHT_HIP]
  const k = landmarks[side === 'L' ? BLAZEPOSE.LEFT_KNEE : BLAZEPOSE.RIGHT_KNEE]
  const a = landmarks[side === 'L' ? BLAZEPOSE.LEFT_ANKLE : BLAZEPOSE.RIGHT_ANKLE]

  if (!s || !h || !k || !a) {
    return {
      valid: false,
      inFrame: false,
      chainSpan: 0,
      boxSpanX: 0,
      boxSpanY: 0,
      boxSpan: 0,
      minVis: 0,
      centerX: 0.5,
      centerY: 0.5,
    }
  }

  const pts = [s, h, k, a]
  const minVis = Math.min(visOf(s), visOf(h), visOf(k), visOf(a))
  const inFrame = pts.every((p) => p.x >= 0.02 && p.x <= 0.98 && p.y >= 0.02 && p.y <= 0.98)

  const chainSpan =
    Math.hypot(s.x - h.x, s.y - h.y) +
    Math.hypot(h.x - k.x, h.y - k.y) +
    Math.hypot(k.x - a.x, k.y - a.y)

  let minX = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  let sumX = 0
  let sumY = 0
  for (const p of pts) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.y < minY) minY = p.y
    if (p.y > maxY) maxY = p.y
    sumX += p.x
    sumY += p.y
  }
  const boxSpanX = maxX - minX
  const boxSpanY = maxY - minY
  return {
    valid: true,
    inFrame,
    chainSpan,
    boxSpanX,
    boxSpanY,
    boxSpan: Math.max(boxSpanX, boxSpanY),
    minVis,
    centerX: sumX / 4,
    centerY: sumY / 4,
  }
}

function primaryMetrics(landmarks: readonly Point3D[]) {
  const l = sideMetrics(landmarks, 'L')
  const r = sideMetrics(landmarks, 'R')
  const best = l.minVis >= r.minVis ? l : r
  const anyInFrame = l.inFrame || r.inFrame
  const bestChainSpan = Math.max(l.chainSpan, r.chainSpan)
  const bestBoxSpan = Math.max(l.boxSpan, r.boxSpan)
  const bestBoxSpanX = Math.max(l.boxSpanX, r.boxSpanX)
  const bestBoxSpanY = Math.max(l.boxSpanY, r.boxSpanY)
  return { best, anyInFrame, bestChainSpan, bestBoxSpan, bestBoxSpanX, bestBoxSpanY }
}

function midPair(a: Point3D | undefined, b: Point3D | undefined): { x: number; y: number } | null {
  const aOk = Boolean(a && visOf(a) >= 0.35)
  const bOk = Boolean(b && visOf(b) >= 0.35)
  if (aOk && bOk && a && b) return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  if (aOk && a) return { x: a.x, y: a.y }
  if (bOk && b) return { x: b.x, y: b.y }
  return null
}

export function classifySitupViewpoint(
  landmarks: readonly Point3D[],
  aspectRatio: number,
  frontalRatioMax = 1.02,
  diagonalRatioMin = 0.28,
): { viewpoint: ViewpointKind; frontalRatio: number | null } {
  const ls = landmarks[BLAZEPOSE.LEFT_SHOULDER]
  const rs = landmarks[BLAZEPOSE.RIGHT_SHOULDER]
  const lh = landmarks[BLAZEPOSE.LEFT_HIP]
  const rh = landmarks[BLAZEPOSE.RIGHT_HIP]
  const lk = landmarks[BLAZEPOSE.LEFT_KNEE]
  const rk = landmarks[BLAZEPOSE.RIGHT_KNEE]
  const la = landmarks[BLAZEPOSE.LEFT_ANKLE]
  const ra = landmarks[BLAZEPOSE.RIGHT_ANKLE]

  const shouldersBoth = Boolean(ls && rs && visOf(ls) >= 0.42 && visOf(rs) >= 0.42)
  const hipsBoth = Boolean(lh && rh && visOf(lh) >= 0.42 && visOf(rh) >= 0.42)

  if (!shouldersBoth && !hipsBoth) {
    return { viewpoint: ViewpointKind.SIDE, frontalRatio: null }
  }

  const wShoulder = shouldersBoth ? Math.abs(ls!.x - rs!.x) * aspectRatio : 0
  const wHip = hipsBoth ? Math.abs(lh!.x - rh!.x) * aspectRatio : 0
  const wBilateralX = Math.max(wShoulder, wHip)

  const shoulderMid = midPair(ls, rs)
  const hipMid = midPair(lh, rh)
  const ankleMid = midPair(la, ra)
  const kneeMid = midPair(lk, rk)

  let sagExtentX = 0
  if (ankleMid && hipMid) {
    sagExtentX = Math.max(sagExtentX, Math.abs(ankleMid.x - hipMid.x) * aspectRatio)
  }
  if (ankleMid && shoulderMid) {
    sagExtentX = Math.max(sagExtentX, 0.5 * Math.abs(ankleMid.x - shoulderMid.x) * aspectRatio)
  }
  if (hipMid && shoulderMid) {
    sagExtentX = Math.max(sagExtentX, 0.45 * Math.abs(hipMid.x - shoulderMid.x) * aspectRatio)
  }
  if (kneeMid && hipMid) {
    sagExtentX = Math.max(sagExtentX, Math.abs(kneeMid.x - hipMid.x) * aspectRatio)
  }

  const frontalRatio = wBilateralX / Math.max(1e-4, sagExtentX)
  if (frontalRatio > frontalRatioMax) {
    return { viewpoint: ViewpointKind.FRONTAL, frontalRatio }
  }
  if (frontalRatio >= diagonalRatioMin) {
    return { viewpoint: ViewpointKind.DIAGONAL, frontalRatio }
  }
  return { viewpoint: ViewpointKind.SIDE, frontalRatio }
}

/**
 * 6-gate pre-session readiness checker tailored for horizontal supine sit-ups.
 * Uses articulated limb-chain length (fold-invariant) instead of upright vertical
 * height, and strictly rejects frontal views unsuitable for trunk elevation tracking.
 */
export function evaluateSitupCameraReadiness(
  frame: PoseFrameInput,
  classifiedViewpoint?: ViewpointKind,
): ReadinessEvaluation {
  const poses =
    frame.allPosesLandmarks && frame.allPosesLandmarks.length > 0
      ? frame.allPosesLandmarks
      : frame.landmarks.length > 0
        ? [frame.landmarks]
        : []

  const aspectRatio =
    typeof frame.frameWidth === 'number' &&
    typeof frame.frameHeight === 'number' &&
    frame.frameWidth > 0 &&
    frame.frameHeight > 0
      ? frame.frameWidth / frame.frameHeight
      : 1

  const lightingLow = typeof frame.frameLuma === 'number' && frame.frameLuma < MIN_LUMA

  if (poses.length === 0) {
    return {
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
      viewpoint: classifiedViewpoint ?? ViewpointKind.UNKNOWN,
      lightingLow,
      secondPersonConflict: false,
      inFrameBounds: false,
    }
  }

  let primaryPoseIndex = 0
  let primaryStats = primaryMetrics(poses[0])

  for (let i = 1; i < poses.length; i += 1) {
    const candidate = primaryMetrics(poses[i])
    if (candidate.bestChainSpan > primaryStats.bestChainSpan) {
      primaryPoseIndex = i
      primaryStats = candidate
    }
  }

  let secondPersonConflict = false
  for (let i = 0; i < poses.length; i += 1) {
    if (i === primaryPoseIndex) continue
    const other = primaryMetrics(poses[i])
    const similarScale =
      primaryStats.bestChainSpan > 0 && other.bestChainSpan >= 0.48 * primaryStats.bestChainSpan
    const overlapX =
      Math.abs(other.best.centerX - primaryStats.best.centerX) <=
      Math.max(0.28, 0.9 * primaryStats.bestBoxSpanX)
    const overlapY =
      Math.abs(other.best.centerY - primaryStats.best.centerY) <=
      Math.max(0.28, 0.9 * primaryStats.bestBoxSpanY)
    if (similarScale && overlapX && overlapY) {
      secondPersonConflict = true
      break
    }
  }

  const viewpoint =
    classifiedViewpoint ?? classifySitupViewpoint(poses[primaryPoseIndex], aspectRatio).viewpoint

  const distanceFeedback: DistanceFeedback =
    primaryStats.bestChainSpan < MIN_CHAIN_SPAN
      ? DistanceFeedback.TOO_FAR
      : primaryStats.bestChainSpan > MAX_CHAIN_SPAN || primaryStats.bestBoxSpan > MAX_BOX_SPAN
        ? DistanceFeedback.TOO_CLOSE
        : DistanceFeedback.OK

  const viewpointSuitable =
    viewpoint === ViewpointKind.SIDE || viewpoint === ViewpointKind.DIAGONAL

  const gates: Record<ReadinessGateId, boolean> = {
    [ReadinessGateId.PERSON_DETECTED]: true,
    [ReadinessGateId.SINGLE_ATHLETE_FOREGROUND]: !secondPersonConflict,
    [ReadinessGateId.FULL_BODY_FRAMED]: primaryStats.anyInFrame,
    [ReadinessGateId.DISTANCE_OK]: distanceFeedback === DistanceFeedback.OK,
    [ReadinessGateId.CONFIDENCE_AND_LIGHTING_OK]:
      primaryStats.best.minVis >= MIN_CORE_VIS && !lightingLow,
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

  return {
    allPassed: primaryBlockingGate === null,
    gates,
    primaryBlockingGate,
    primaryPoseIndex,
    bodyHeightRatio: primaryStats.bestChainSpan,
    distanceFeedback,
    minCoreVisibility: primaryStats.best.minVis,
    viewpoint,
    lightingLow,
    secondPersonConflict,
    inFrameBounds: primaryStats.anyInFrame,
  }
}
