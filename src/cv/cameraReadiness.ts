import {
  BLAZEPOSE,
  DistanceFeedback,
  ReadinessGateId,
  ViewpointKind,
  type Point3D,
  type PoseFrameInput,
  type ReadinessEvaluation,
} from '../exercises/types'

function visOf(p: Point3D | undefined): number {
  if (!p) return 0
  return typeof p.visibility === 'number' && Number.isFinite(p.visibility) ? p.visibility : 1
}

function sideBodyMetrics(landmarks: readonly Point3D[], side: 'L' | 'R') {
  const s = landmarks[side === 'L' ? BLAZEPOSE.LEFT_SHOULDER : BLAZEPOSE.RIGHT_SHOULDER]
  const h = landmarks[side === 'L' ? BLAZEPOSE.LEFT_HIP : BLAZEPOSE.RIGHT_HIP]
  const k = landmarks[side === 'L' ? BLAZEPOSE.LEFT_KNEE : BLAZEPOSE.RIGHT_KNEE]
  const a = landmarks[side === 'L' ? BLAZEPOSE.LEFT_ANKLE : BLAZEPOSE.RIGHT_ANKLE]

  if (!s || !h || !k || !a) {
    return {
      valid: false,
      inFrame: false,
      heightSpan: 0,
      minVis: 0,
      centerX: 0.5,
      upright: false,
    }
  }

  const minVis = Math.min(visOf(s), visOf(h), visOf(k), visOf(a))
  const inFrame = [s, h, k, a].every(
    (p) => p.x >= 0.03 && p.x <= 0.97 && p.y >= 0.03 && p.y <= 0.97,
  )
  const heightSpan = Math.max(0, a.y - s.y)
  const centerX = (s.x + h.x + a.x) / 3
  const upright = s.y < h.y - 0.06 && h.y < k.y
  return {
    valid: true,
    inFrame,
    heightSpan,
    minVis,
    centerX,
    upright,
  }
}

function primaryPoseMetrics(landmarks: readonly Point3D[]) {
  const l = sideBodyMetrics(landmarks, 'L')
  const r = sideBodyMetrics(landmarks, 'R')
  const best = l.minVis >= r.minVis ? l : r
  const anyInFrame = l.inFrame || r.inFrame
  const bestSpan = Math.max(l.heightSpan, r.heightSpan)
  return { best, anyInFrame, bestSpan, left: l, right: r }
}

const MIN_LUMA = 28
const MIN_CORE_VIS = 0.58
const MIN_BODY_HEIGHT_RATIO = 0.34
const MAX_BODY_HEIGHT_RATIO = 0.86

/**
 * 6-gate pre-session readiness checker. Counting stays blocked until all pass.
 * Distant hackathon-hall bystanders (< 48% of athlete height) are ignored;
 * only comparable-scale overlapping second figures pause the session.
 */
export function evaluateCameraReadiness(
  frame: PoseFrameInput,
  viewpoint: ViewpointKind,
): ReadinessEvaluation {
  const poses =
    frame.allPosesLandmarks && frame.allPosesLandmarks.length > 0
      ? frame.allPosesLandmarks
      : frame.landmarks.length > 0
        ? [frame.landmarks]
        : []

  if (poses.length === 0) {
    const gates: Record<ReadinessGateId, boolean> = {
      PERSON_DETECTED: false,
      FULL_BODY_FRAMED: false,
      DISTANCE_OK: false,
      CONFIDENCE_AND_LIGHTING_OK: false,
      VIEWPOINT_SUITABLE: false,
      SINGLE_ATHLETE_FOREGROUND: true,
    }
    return {
      allPassed: false,
      gates,
      primaryBlockingGate: ReadinessGateId.PERSON_DETECTED,
      primaryPoseIndex: -1,
      bodyHeightRatio: 0,
      distanceFeedback: DistanceFeedback.UNKNOWN,
      minCoreVisibility: 0,
      viewpoint,
      lightingLow: typeof frame.frameLuma === 'number' && frame.frameLuma < MIN_LUMA,
      secondPersonConflict: false,
      inFrameBounds: false,
    }
  }

  let primaryPoseIndex = 0
  let primaryStats = primaryPoseMetrics(poses[0])

  for (let i = 1; i < poses.length; i += 1) {
    const candidate = primaryPoseMetrics(poses[i])
    if (candidate.bestSpan > primaryStats.bestSpan) {
      primaryPoseIndex = i
      primaryStats = candidate
    }
  }

  let secondPersonConflict = false
  for (let i = 0; i < poses.length; i += 1) {
    if (i === primaryPoseIndex) continue
    const other = primaryPoseMetrics(poses[i])
    const similarScale =
      primaryStats.bestSpan > 0 && other.bestSpan >= 0.48 * primaryStats.bestSpan
    const overlappingRoi =
      Math.abs(other.best.centerX - primaryStats.best.centerX) <=
      Math.max(0.28, 1.15 * primaryStats.bestSpan)
    if (similarScale && overlappingRoi) {
      secondPersonConflict = true
      break
    }
  }

  const lightingLow = typeof frame.frameLuma === 'number' && frame.frameLuma < MIN_LUMA
  const bodyHeightRatio = primaryStats.bestSpan
  const distanceFeedback: DistanceFeedback =
    bodyHeightRatio < MIN_BODY_HEIGHT_RATIO
      ? DistanceFeedback.TOO_FAR
      : bodyHeightRatio > MAX_BODY_HEIGHT_RATIO
        ? DistanceFeedback.TOO_CLOSE
        : DistanceFeedback.OK

  const gates: Record<ReadinessGateId, boolean> = {
    PERSON_DETECTED: true,
    SINGLE_ATHLETE_FOREGROUND: !secondPersonConflict,
    FULL_BODY_FRAMED: primaryStats.anyInFrame,
    DISTANCE_OK: distanceFeedback === DistanceFeedback.OK,
    CONFIDENCE_AND_LIGHTING_OK: primaryStats.best.minVis >= MIN_CORE_VIS && !lightingLow,
    VIEWPOINT_SUITABLE: primaryStats.best.upright,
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
    bodyHeightRatio,
    distanceFeedback,
    minCoreVisibility: primaryStats.best.minVis,
    viewpoint,
    lightingLow,
    secondPersonConflict,
    inFrameBounds: primaryStats.anyInFrame,
  }
}
