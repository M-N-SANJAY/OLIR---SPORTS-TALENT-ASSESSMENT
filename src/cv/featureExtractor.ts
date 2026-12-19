import {
  ActiveLeg,
  BLAZEPOSE,
  ViewpointKind,
  type Point3D,
  type PoseFrameInput,
  type SquatFeatures,
} from '../exercises/types'
import { OneEuroFilter } from './oneEuroFilter'

interface LegCandidate {
  side: 'L' | 'R'
  confidence: number
  shoulderVisibility: number
  angleDeg: number
  hipToKneeSpan: number
  worldHipToKneeSpan: number | null
  shinLength: number
  ankleY: number
  ankleX: number
  shoulderY: number
  hipY: number
  inBounds: boolean
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

function visOf(p: Point3D | undefined): number {
  if (!p) return 0
  return typeof p.visibility === 'number' && Number.isFinite(p.visibility)
    ? clamp(p.visibility, 0, 1)
    : 1
}

function isInFrameBounds(points: readonly (Point3D | undefined)[], lo = 0.01, hi = 0.99): boolean {
  for (const p of points) {
    if (!p) return false
    if (p.x < lo || p.x > hi || p.y < lo || p.y > hi) return false
  }
  return true
}

/**
 * Interior angle at joint B formed by A-B-C in degrees.
 * Uses dampened Z (0..0.5) only when frontal stance is detected so 0-degree
 * frontal squats avoid 2D projection collapse while limiting monocular Z jitter.
 */
export function computeKneeAngleDeg(
  hip: Point3D,
  knee: Point3D,
  ankle: Point3D,
  zWeight = 0,
): number | null {
  const ux = hip.x - knee.x
  const uy = hip.y - knee.y
  const uz = (hip.z - knee.z) * zWeight
  const vx = ankle.x - knee.x
  const vy = ankle.y - knee.y
  const vz = (ankle.z - knee.z) * zWeight

  const magU = Math.hypot(ux, uy, uz)
  const magV = Math.hypot(vx, vy, vz)
  if (magU < 1e-6 || magV < 1e-6) return null

  const cos = clamp((ux * vx + uy * vy + uz * vz) / (magU * magV), -1, 1)
  return (Math.acos(cos) * 180) / Math.PI
}

export class SquatFeatureExtractor {
  private readonly minVisibility: number
  private readonly maxLegDisagreementDeg: number
  private readonly legSwitchMargin: number
  private readonly angleFilter: OneEuroFilter
  private readonly spanFilter: OneEuroFilter
  private readonly worldSpanFilter: OneEuroFilter
  private readonly shinFilter: OneEuroFilter
  private lastLeg: 'L' | 'R' | null
  private lastMode: 'BOTH' | 'L' | 'R' | null

  constructor(
    options?: Partial<{
      minVisibility: number
      maxLegDisagreementDeg: number
      legSwitchMargin: number
      minCutoff: number
      beta: number
      dCutoff: number
    }>,
  ) {
    this.minVisibility = options?.minVisibility ?? 0.5
    this.maxLegDisagreementDeg = options?.maxLegDisagreementDeg ?? 25
    this.legSwitchMargin = options?.legSwitchMargin ?? 0.15
    const minCutoff = options?.minCutoff ?? 1.3
    const beta = options?.beta ?? 0.035
    const dCutoff = options?.dCutoff ?? 1.0
    this.angleFilter = new OneEuroFilter(minCutoff, beta, dCutoff)
    this.spanFilter = new OneEuroFilter(1.4, 24.0, dCutoff)
    this.worldSpanFilter = new OneEuroFilter(1.4, 6.0, dCutoff)
    this.shinFilter = new OneEuroFilter(0.9, 0.5, dCutoff)
    this.lastLeg = null
    this.lastMode = null
  }

  reset(): void {
    this.angleFilter.reset()
    this.spanFilter.reset()
    this.worldSpanFilter.reset()
    this.shinFilter.reset()
    this.lastLeg = null
    this.lastMode = null
  }

  private classifyViewpoint(
    landmarks: readonly Point3D[],
    aspectRatio: number,
  ): {
    viewpoint: ViewpointKind
    stanceWidthRatio: number | null
    torsoLength: number | null
    zWeight: number
  } {
    const ls = landmarks[BLAZEPOSE.LEFT_SHOULDER]
    const rs = landmarks[BLAZEPOSE.RIGHT_SHOULDER]
    const lh = landmarks[BLAZEPOSE.LEFT_HIP]
    const rh = landmarks[BLAZEPOSE.RIGHT_HIP]

    const torsoCandidates: number[] = []
    if (ls && lh && visOf(ls) >= 0.35 && visOf(lh) >= 0.35) {
      torsoCandidates.push(Math.abs(lh.y - ls.y))
    }
    if (rs && rh && visOf(rs) >= 0.35 && visOf(rh) >= 0.35) {
      torsoCandidates.push(Math.abs(rh.y - rs.y))
    }
    const torsoLength =
      torsoCandidates.length > 0
        ? torsoCandidates.reduce((a, b) => a + b, 0) / torsoCandidates.length
        : null

    if (!lh || !rh || visOf(lh) < 0.45 || visOf(rh) < 0.45 || torsoLength === null) {
      return {
        viewpoint: ViewpointKind.SIDE,
        stanceWidthRatio: null,
        torsoLength,
        zWeight: 0,
      }
    }

    const hipWidth = Math.abs(lh.x - rh.x) * aspectRatio
    const stanceWidthRatio = hipWidth / Math.max(0.08, torsoLength)

    if (stanceWidthRatio > 0.36) {
      const zWeight = clamp((stanceWidthRatio - 0.34) / 0.16, 0, 0.5)
      return {
        viewpoint: ViewpointKind.FRONTAL,
        stanceWidthRatio,
        torsoLength,
        zWeight,
      }
    }
    if (stanceWidthRatio >= 0.16) {
      return {
        viewpoint: ViewpointKind.DIAGONAL,
        stanceWidthRatio,
        torsoLength,
        zWeight: 0,
      }
    }
    return {
      viewpoint: ViewpointKind.SIDE,
      stanceWidthRatio,
      torsoLength,
      zWeight: 0,
    }
  }

  private buildLegCandidate(
    side: 'L' | 'R',
    landmarks: readonly Point3D[],
    worldLandmarks: readonly Point3D[] | undefined,
    zWeight: number,
    aspectRatio: number,
  ): LegCandidate | null {
    const sIdx = side === 'L' ? BLAZEPOSE.LEFT_SHOULDER : BLAZEPOSE.RIGHT_SHOULDER
    const hIdx = side === 'L' ? BLAZEPOSE.LEFT_HIP : BLAZEPOSE.RIGHT_HIP
    const kIdx = side === 'L' ? BLAZEPOSE.LEFT_KNEE : BLAZEPOSE.RIGHT_KNEE
    const aIdx = side === 'L' ? BLAZEPOSE.LEFT_ANKLE : BLAZEPOSE.RIGHT_ANKLE

    const ls = landmarks[sIdx]
    const lh = landmarks[hIdx]
    const lk = landmarks[kIdx]
    const la = landmarks[aIdx]
    if (!ls || !lh || !lk || !la) return null

    const legConf = Math.min(visOf(lh), visOf(lk), visOf(la))
    const shoulderVis = visOf(ls)

    // Prefer metric worldLandmarks for knee flexion angle when available.
    const source =
      worldLandmarks && worldLandmarks[hIdx] && worldLandmarks[kIdx] && worldLandmarks[aIdx]
        ? worldLandmarks
        : landmarks
    const angleDeg = computeKneeAngleDeg(source[hIdx], source[kIdx], source[aIdx], zWeight)
    if (angleDeg === null) return null

    const worldHipToKneeSpan =
      worldLandmarks && worldLandmarks[hIdx] && worldLandmarks[kIdx]
        ? worldLandmarks[kIdx].y - worldLandmarks[hIdx].y
        : null

    return {
      side,
      confidence: legConf,
      shoulderVisibility: shoulderVis,
      angleDeg,
      hipToKneeSpan: lk.y - lh.y,
      worldHipToKneeSpan,
      shinLength: Math.hypot((la.x - lk.x) * aspectRatio, la.y - lk.y),
      ankleY: la.y,
      ankleX: la.x,
      shoulderY: ls.y,
      hipY: lh.y,
      inBounds: isInFrameBounds([ls, lh, lk, la]),
    }
  }

  update(frame: PoseFrameInput): SquatFeatures {
    const { landmarks, worldLandmarks, timestampMs } = frame
    const aspectRatio =
      typeof frame.frameWidth === 'number' &&
      typeof frame.frameHeight === 'number' &&
      frame.frameWidth > 0 &&
      frame.frameHeight > 0
        ? frame.frameWidth / frame.frameHeight
        : 1
    const vp = this.classifyViewpoint(landmarks, aspectRatio)

    const left = this.buildLegCandidate('L', landmarks, worldLandmarks, vp.zWeight, aspectRatio)
    const right = this.buildLegCandidate('R', landmarks, worldLandmarks, vp.zWeight, aspectRatio)

    const usableCandidates: LegCandidate[] = []
    if (left && left.confidence >= this.minVisibility) usableCandidates.push(left)
    if (right && right.confidence >= this.minVisibility) usableCandidates.push(right)

    if (usableCandidates.length === 0) {
      const fallbackConf = Math.max(left?.confidence ?? 0, right?.confidence ?? 0)
      const fallbackInBounds = Boolean(left?.inBounds || right?.inBounds)
      return {
        usable: false,
        activeLeg: ActiveLeg.NONE,
        viewpoint: vp.viewpoint,
        confidence: fallbackConf,
        rawKneeAngleDeg: null,
        kneeAngleDeg: null,
        rawHipToKneeSpan: null,
        hipToKneeSpan: null,
        rawWorldHipToKneeSpan: null,
        worldHipToKneeSpan: null,
        shinLength: null,
        ankleY: null,
        ankleX: null,
        isPosturePlausible: false,
        inFrameBounds: fallbackInBounds,
        torsoLength: vp.torsoLength,
        stanceWidthRatio: vp.stanceWidthRatio,
      }
    }

    let rawAngle: number
    let rawSpan: number
    let rawWorldSpan: number | null
    let rawShin: number
    let ankleY: number
    let ankleX: number
    let shoulderY: number
    let hipY: number
    let confidence: number
    let activeLeg: ActiveLeg
    let inBounds: boolean

    const twoUsable = usableCandidates.length === 2
    const disagreement = twoUsable
      ? Math.abs(usableCandidates[0].angleDeg - usableCandidates[1].angleDeg)
      : 0
    const inDeepFlexion = usableCandidates.some(
      (c) => c.angleDeg < 115 || c.hipToKneeSpan <= 0.35 * Math.max(0.05, c.shinLength),
    )
    const keepLockedSingleLeg =
      twoUsable && (this.lastMode === 'L' || this.lastMode === 'R') && inDeepFlexion
    const allowBoth =
      twoUsable &&
      !keepLockedSingleLeg &&
      (this.lastMode === 'BOTH'
        ? disagreement <= (inDeepFlexion ? 48 : 35)
        : disagreement <= this.maxLegDisagreementDeg)

    if (allowBoth) {
      const l = usableCandidates[0]
      const r = usableCandidates[1]
      const wSum = Math.max(0.01, l.confidence + r.confidence)
      const wl = l.confidence / wSum
      const wr = r.confidence / wSum
      rawAngle = l.angleDeg * wl + r.angleDeg * wr
      rawSpan = l.hipToKneeSpan * wl + r.hipToKneeSpan * wr
      if (l.worldHipToKneeSpan !== null && r.worldHipToKneeSpan !== null) {
        rawWorldSpan = l.worldHipToKneeSpan * wl + r.worldHipToKneeSpan * wr
      } else {
        rawWorldSpan = l.worldHipToKneeSpan ?? r.worldHipToKneeSpan
      }
      rawShin = l.shinLength * wl + r.shinLength * wr
      ankleY = l.ankleY * wl + r.ankleY * wr
      ankleX = l.ankleX * wl + r.ankleX * wr
      shoulderY = l.shoulderY * wl + r.shoulderY * wr
      hipY = l.hipY * wl + r.hipY * wr
      confidence = (l.confidence + r.confidence) / 2
      activeLeg = ActiveLeg.BOTH
      inBounds = l.inBounds && r.inBounds
      this.lastMode = 'BOTH'
    } else {
      let chosen: LegCandidate
      if (keepLockedSingleLeg) {
        chosen = usableCandidates.find((c) => c.side === this.lastMode) ?? usableCandidates[0]
      } else {
        chosen =
          usableCandidates.length === 1
            ? usableCandidates[0]
            : usableCandidates[0].confidence >= usableCandidates[1].confidence
              ? usableCandidates[0]
              : usableCandidates[1]

        if (this.lastLeg !== null && usableCandidates.length === 2) {
          const previous = usableCandidates.find((c) => c.side === this.lastLeg)
          if (previous && previous.confidence >= chosen.confidence - this.legSwitchMargin) {
            chosen = previous
          }
        }
      }

      this.lastLeg = chosen.side
      this.lastMode = chosen.side
      rawAngle = chosen.angleDeg
      rawSpan = chosen.hipToKneeSpan
      rawWorldSpan = chosen.worldHipToKneeSpan
      rawShin = chosen.shinLength
      ankleY = chosen.ankleY
      ankleX = chosen.ankleX
      shoulderY = chosen.shoulderY
      hipY = chosen.hipY
      confidence = chosen.confidence
      activeLeg = chosen.side === 'L' ? ActiveLeg.LEFT : ActiveLeg.RIGHT
      inBounds = chosen.inBounds
    }

    const kneeAngleDeg = this.angleFilter.filter(rawAngle, timestampMs)
    const hipToKneeSpan = this.spanFilter.filter(rawSpan, timestampMs)
    const worldHipToKneeSpan =
      rawWorldSpan !== null ? this.worldSpanFilter.filter(rawWorldSpan, timestampMs) : null
    const shinLength = this.shinFilter.filter(rawShin, timestampMs)
    const isPosturePlausible = shoulderY < hipY + 0.04

    return {
      usable: true,
      activeLeg,
      viewpoint: vp.viewpoint,
      confidence,
      rawKneeAngleDeg: rawAngle,
      kneeAngleDeg,
      rawHipToKneeSpan: rawSpan,
      hipToKneeSpan,
      rawWorldHipToKneeSpan: rawWorldSpan,
      worldHipToKneeSpan,
      shinLength,
      ankleY,
      ankleX,
      isPosturePlausible,
      inFrameBounds: inBounds,
      torsoLength: vp.torsoLength,
      stanceWidthRatio: vp.stanceWidthRatio,
    }
  }
}
