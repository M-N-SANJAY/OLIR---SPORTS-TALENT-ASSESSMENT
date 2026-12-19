import { OneEuroFilter } from '../../cv/oneEuroFilter'
import {
  ActiveLeg,
  BLAZEPOSE,
  type Point3D,
  type PoseFrameInput,
} from '../types'
import { classifySitupViewpoint } from './situpReadiness'
import type { SitupFeatures, SupineBaseline } from './situpTypes'

interface SideCandidate {
  side: 'L' | 'R'
  confidence: number
  inBounds: boolean
  shoulderX: number
  shoulderY: number
  hipX: number
  hipY: number
  kneeX: number
  kneeY: number
  ankleX: number
  ankleY: number
  normChainLength: number
}

interface VelocitySample {
  t: number
  angle: number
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

function inFrame(points: readonly (Point3D | undefined)[], lo = 0.02, hi = 0.98): boolean {
  for (const p of points) {
    if (!p) return false
    if (p.x < lo || p.x > hi || p.y < lo || p.y > hi) return false
  }
  return true
}

function angleBetween2D(ax: number, ay: number, bx: number, by: number): number | null {
  const ma = Math.hypot(ax, ay)
  const mb = Math.hypot(bx, by)
  if (ma < 1e-6 || mb < 1e-6) return null
  const cos = clamp((ax * bx + ay * by) / (ma * mb), -1, 1)
  return (Math.acos(cos) * 180) / Math.PI
}

export function computeSupineBasis(
  hipX: number,
  hipY: number,
  ankleX: number,
  ankleY: number,
): {
  bodyDir: 1 | -1
  groundUnitX: number
  groundUnitY: number
  normalUnitX: number
  normalUnitY: number
} {
  const dx = ankleX - hipX
  const dy = ankleY - hipY
  const len = Math.max(1e-5, Math.hypot(dx, dy))
  const groundUnitX = dx / len
  const groundUnitY = dy / len

  // Two perpendicular candidates; pick the one pointing upward in image coords (y < 0).
  let normalUnitX = -groundUnitY
  let normalUnitY = groundUnitX
  if (normalUnitY > 0) {
    normalUnitX = -normalUnitX
    normalUnitY = -normalUnitY
  }

  return {
    bodyDir: dx >= 0 ? 1 : -1,
    groundUnitX,
    groundUnitY,
    normalUnitX,
    normalUnitY,
  }
}

export function estimateForeshorteningScale(frontalRatio: number | null): number {
  if (frontalRatio === null || !Number.isFinite(frontalRatio) || frontalRatio <= 0) {
    return 1.0
  }
  // Empirical cosine foreshortening compensation across side (~90 deg) -> diagonal (~45 deg).
  return clamp(1 / Math.sqrt(1 + Math.pow(frontalRatio / 0.66, 2)), 0.55, 1.0)
}

export function projectOntoSupineFrame(params: {
  shoulderX: number
  shoulderY: number
  hipX: number
  hipY: number
  kneeX: number
  kneeY: number
  ankleX: number
  ankleY: number
  groundUnitX: number
  groundUnitY: number
  normalUnitX: number
  normalUnitY: number
  foreshorteningScale: number
}): {
  trunkAngleDeg: number
  hipAngleDeg: number
  kneeAngleDeg: number
  shoulderToKneeDist: number
  torsoLength: number
  thighLength: number
  shinLength: number
  kneeLiftRatio: number
} {
  const {
    shoulderX,
    shoulderY,
    hipX,
    hipY,
    kneeX,
    kneeY,
    ankleX,
    ankleY,
    groundUnitX: gx,
    groundUnitY: gy,
    normalUnitX: nx,
    normalUnitY: ny,
    foreshorteningScale: sHat,
  } = params
  const safeS = clamp(sHat, 0.55, 1.0)

  const toDeForeshortened = (px: number, py: number) => ({
    g: (px * gx + py * gy) / safeS,
    n: px * nx + py * ny,
  })

  const shVec = toDeForeshortened(shoulderX - hipX, shoulderY - hipY)
  const thVec = toDeForeshortened(kneeX - hipX, kneeY - hipY)
  const haVec = toDeForeshortened(ankleX - hipX, ankleY - hipY)

  // Continuous signed trunk elevation: 0 deg = torso flat along -ground axis,
  // 90 deg = vertical perpendicular to floor, > 90 deg = curled past vertical toward knees.
  const trunkAngleDeg = (Math.atan2(shVec.n, -shVec.g) * 180) / Math.PI
  const hipAngleDeg = angleBetween2D(shVec.g, shVec.n, thVec.g, thVec.n) ?? 180

  const khG = -thVec.g
  const khN = -thVec.n
  const kaG = haVec.g - thVec.g
  const kaN = haVec.n - thVec.n
  const kneeAngleDeg = angleBetween2D(khG, khN, kaG, kaN) ?? 180

  const torsoLength = Math.max(1e-4, Math.hypot(shVec.g, shVec.n))
  const thighLength = Math.max(1e-4, Math.hypot(thVec.g, thVec.n))
  const shinLength = Math.max(1e-4, Math.hypot(kaG, kaN))
  const shoulderToKneeDist = Math.hypot(thVec.g - shVec.g, thVec.n - shVec.n)
  const kneeLiftRatio = thVec.n / torsoLength

  return {
    trunkAngleDeg,
    hipAngleDeg,
    kneeAngleDeg,
    shoulderToKneeDist,
    torsoLength,
    thighLength,
    shinLength,
    kneeLiftRatio,
  }
}

/**
 * Pure sit-up feature extractor reusing OLIR's causal OneEuroFilter.
 * Operates on isotropic normalized screen coordinates with camera-tilt-invariant
 * floor-axis projection and yaw foreshortening compensation.
 */
export class SitupFeatureExtractor {
  private readonly minVisibility: number
  private readonly sideSwitchMargin: number
  private readonly frontalRatioMaxPreCalib: number
  private readonly diagonalRatioMin: number

  private readonly trunkAngleFilter: OneEuroFilter
  private readonly hipAngleFilter: OneEuroFilter
  private readonly kneeAngleFilter: OneEuroFilter
  private readonly skRatioFilter: OneEuroFilter
  private readonly shLiftFilter: OneEuroFilter
  private readonly hipLiftFilter: OneEuroFilter
  private readonly footLiftFilter: OneEuroFilter

  private lastSide: 'L' | 'R' | null
  private lastMode: 'BOTH' | 'L' | 'R' | null
  private lastTrunkElevationDeg: number
  private velocityHistory: VelocitySample[]
  private lastTimestampMs: number | null

  constructor(options?: {
    minVisibility?: number
    sideSwitchMargin?: number
    frontalRatioMaxPreCalib?: number
    diagonalRatioMin?: number
  }) {
    this.minVisibility = options?.minVisibility ?? 0.5
    this.sideSwitchMargin = options?.sideSwitchMargin ?? 0.15
    this.frontalRatioMaxPreCalib = options?.frontalRatioMaxPreCalib ?? 1.02
    this.diagonalRatioMin = options?.diagonalRatioMin ?? 0.28

    this.trunkAngleFilter = new OneEuroFilter(1.3, 0.04, 1.0)
    this.hipAngleFilter = new OneEuroFilter(1.3, 0.04, 1.0)
    this.kneeAngleFilter = new OneEuroFilter(1.3, 0.04, 1.0)

    // Higher beta matched to [0..1] unit ratio scale prevents fast-rep amplitude lag.
    this.skRatioFilter = new OneEuroFilter(1.4, 12.0, 1.0)
    this.shLiftFilter = new OneEuroFilter(1.4, 12.0, 1.0)
    this.hipLiftFilter = new OneEuroFilter(1.4, 12.0, 1.0)
    this.footLiftFilter = new OneEuroFilter(1.4, 12.0, 1.0)

    this.lastSide = null
    this.lastMode = null
    this.lastTrunkElevationDeg = 0
    this.velocityHistory = []
    this.lastTimestampMs = null
  }

  reset(): void {
    this.trunkAngleFilter.reset()
    this.hipAngleFilter.reset()
    this.kneeAngleFilter.reset()
    this.skRatioFilter.reset()
    this.shLiftFilter.reset()
    this.hipLiftFilter.reset()
    this.footLiftFilter.reset()
    this.lastSide = null
    this.lastMode = null
    this.lastTrunkElevationDeg = 0
    this.velocityHistory = []
    this.lastTimestampMs = null
  }

  private buildSideCandidate(
    side: 'L' | 'R',
    landmarks: readonly Point3D[],
    aspectRatio: number,
  ): SideCandidate | null {
    const s = landmarks[side === 'L' ? BLAZEPOSE.LEFT_SHOULDER : BLAZEPOSE.RIGHT_SHOULDER]
    const h = landmarks[side === 'L' ? BLAZEPOSE.LEFT_HIP : BLAZEPOSE.RIGHT_HIP]
    const k = landmarks[side === 'L' ? BLAZEPOSE.LEFT_KNEE : BLAZEPOSE.RIGHT_KNEE]
    const a = landmarks[side === 'L' ? BLAZEPOSE.LEFT_ANKLE : BLAZEPOSE.RIGHT_ANKLE]
    if (!s || !h || !k || !a) return null

    const confidence = Math.min(visOf(s), visOf(h), visOf(k), visOf(a))
    const normChainLength =
      Math.hypot(s.x - h.x, s.y - h.y) +
      Math.hypot(h.x - k.x, h.y - k.y) +
      Math.hypot(k.x - a.x, k.y - a.y)

    return {
      side,
      confidence,
      inBounds: inFrame([s, h, k, a]),
      shoulderX: s.x * aspectRatio,
      shoulderY: s.y,
      hipX: h.x * aspectRatio,
      hipY: h.y,
      kneeX: k.x * aspectRatio,
      kneeY: k.y,
      ankleX: a.x * aspectRatio,
      ankleY: a.y,
      normChainLength,
    }
  }

  private computeRollingVelocity(timestampMs: number, angleDeg: number): number {
    if (this.lastTimestampMs !== null) {
      const dt = timestampMs - this.lastTimestampMs
      if (dt <= 0 || dt > 500) {
        this.velocityHistory = []
      }
    }
    this.lastTimestampMs = timestampMs
    this.velocityHistory.push({ t: timestampMs, angle: angleDeg })

    // Prune samples older than 280 ms.
    while (
      this.velocityHistory.length > 0 &&
      timestampMs - this.velocityHistory[0].t > 280
    ) {
      this.velocityHistory.shift()
    }

    // Choose the most recent sample spanning at least 45 ms (VFR spike protection).
    for (let i = this.velocityHistory.length - 2; i >= 0; i -= 1) {
      const sample = this.velocityHistory[i]
      const dtMs = timestampMs - sample.t
      if (dtMs >= 45 && dtMs <= 260) {
        return (angleDeg - sample.angle) / (dtMs / 1000)
      }
    }
    return 0
  }

  update(frame: PoseFrameInput, baseline: SupineBaseline | null): SitupFeatures {
    const aspectRatio =
      typeof frame.frameWidth === 'number' &&
      typeof frame.frameHeight === 'number' &&
      frame.frameWidth > 0 &&
      frame.frameHeight > 0
        ? frame.frameWidth / frame.frameHeight
        : 1

    const poses =
      frame.allPosesLandmarks && frame.allPosesLandmarks.length > 0
        ? frame.allPosesLandmarks
        : frame.landmarks.length > 0
          ? [frame.landmarks]
          : []

    let chosenPose: readonly Point3D[] = frame.landmarks
    if (poses.length > 1) {
      let bestSpan = -1
      for (const pose of poses) {
        const lc = this.buildSideCandidate('L', pose, 1)
        const rc = this.buildSideCandidate('R', pose, 1)
        const span = Math.max(lc?.normChainLength ?? 0, rc?.normChainLength ?? 0)
        if (span > bestSpan) {
          bestSpan = span
          chosenPose = pose
        }
      }
    }

    const { viewpoint, frontalRatio } = classifySitupViewpoint(
      chosenPose,
      aspectRatio,
      this.frontalRatioMaxPreCalib,
      this.diagonalRatioMin,
    )

    const left = this.buildSideCandidate('L', chosenPose, aspectRatio)
    const right = this.buildSideCandidate('R', chosenPose, aspectRatio)

    const usableCandidates: SideCandidate[] = []
    if (left && left.confidence >= this.minVisibility) usableCandidates.push(left)
    if (right && right.confidence >= this.minVisibility) usableCandidates.push(right)

    if (usableCandidates.length === 0) {
      const fallbackConf = Math.max(left?.confidence ?? 0, right?.confidence ?? 0)
      return {
        usable: false,
        activeLeg: ActiveLeg.NONE,
        viewpoint,
        frontalRatio,
        confidence: fallbackConf,
        inFrameBounds: Boolean(left?.inBounds || right?.inBounds),
        shoulderX: null,
        shoulderY: null,
        hipX: null,
        hipY: null,
        kneeX: null,
        kneeY: null,
        ankleX: null,
        ankleY: null,
        torsoLength: null,
        thighLength: null,
        shinLength: null,
        chainLengthNorm: null,
        bodyTiltDeg: null,
        hipAnkleTiltDeg: null,
        instTrunkAngleDeg: null,
        instKneeLiftRatio: null,
        rawTrunkAngleDeg: null,
        trunkAngleDeg: null,
        rawTrunkElevationDeg: null,
        trunkElevationDeg: null,
        rawHipAngleDeg: null,
        hipAngleDeg: null,
        hipFlexionClosureDeg: null,
        rawKneeAngleDeg: null,
        kneeAngleDeg: null,
        rawShoulderKneeRatio: null,
        shoulderKneeRatio: null,
        shoulderLiftRatio: null,
        hipLiftRatio: null,
        footLiftRatio: null,
        trunkAngularVelocityDegPerSec: 0,
      }
    }

    let shoulderX: number
    let shoulderY: number
    let hipX: number
    let hipY: number
    let kneeX: number
    let kneeY: number
    let ankleX: number
    let ankleY: number
    let confidence: number
    let inFrameBounds: boolean
    let normChainLength: number
    let activeLeg: ActiveLeg

    const twoUsable = usableCandidates.length === 2
    const keepLockedSingle =
      twoUsable &&
      (this.lastMode === 'L' || this.lastMode === 'R') &&
      this.lastTrunkElevationDeg >= 25

    const allowBoth = twoUsable && !keepLockedSingle
    if (allowBoth) {
      const l = usableCandidates[0]
      const r = usableCandidates[1]
      const wSum = Math.max(0.01, l.confidence + r.confidence)
      const wl = l.confidence / wSum
      const wr = r.confidence / wSum
      shoulderX = l.shoulderX * wl + r.shoulderX * wr
      shoulderY = l.shoulderY * wl + r.shoulderY * wr
      hipX = l.hipX * wl + r.hipX * wr
      hipY = l.hipY * wl + r.hipY * wr
      kneeX = l.kneeX * wl + r.kneeX * wr
      kneeY = l.kneeY * wl + r.kneeY * wr
      ankleX = l.ankleX * wl + r.ankleX * wr
      ankleY = l.ankleY * wl + r.ankleY * wr
      confidence = (l.confidence + r.confidence) / 2
      inFrameBounds = l.inBounds && r.inBounds
      normChainLength = l.normChainLength * wl + r.normChainLength * wr
      activeLeg = ActiveLeg.BOTH
      this.lastMode = 'BOTH'
    } else {
      let chosen: SideCandidate
      if (keepLockedSingle) {
        chosen = usableCandidates.find((c) => c.side === this.lastMode) ?? usableCandidates[0]
      } else {
        chosen =
          usableCandidates.length === 1
            ? usableCandidates[0]
            : usableCandidates[0].confidence >= usableCandidates[1].confidence
              ? usableCandidates[0]
              : usableCandidates[1]
        if (this.lastSide !== null && usableCandidates.length === 2) {
          const prev = usableCandidates.find((c) => c.side === this.lastSide)
          if (prev && prev.confidence >= chosen.confidence - this.sideSwitchMargin) {
            chosen = prev
          }
        }
      }
      this.lastSide = chosen.side
      this.lastMode = chosen.side
      shoulderX = chosen.shoulderX
      shoulderY = chosen.shoulderY
      hipX = chosen.hipX
      hipY = chosen.hipY
      kneeX = chosen.kneeX
      kneeY = chosen.kneeY
      ankleX = chosen.ankleX
      ankleY = chosen.ankleY
      confidence = chosen.confidence
      inFrameBounds = chosen.inBounds
      normChainLength = chosen.normChainLength
      activeLeg = chosen.side === 'L' ? ActiveLeg.LEFT : ActiveLeg.RIGHT
    }

    const instBasis = computeSupineBasis(hipX, hipY, ankleX, ankleY)
    const instScale = estimateForeshorteningScale(frontalRatio)
    const bodyTiltDeg =
      (Math.atan2(Math.abs(ankleY - shoulderY), Math.max(1e-4, Math.abs(ankleX - shoulderX))) *
        180) /
      Math.PI
    const hipAnkleTiltDeg =
      (Math.atan2(Math.abs(ankleY - hipY), Math.max(1e-4, Math.abs(ankleX - hipX))) * 180) /
      Math.PI

    const instProj = projectOntoSupineFrame({
      shoulderX,
      shoulderY,
      hipX,
      hipY,
      kneeX,
      kneeY,
      ankleX,
      ankleY,
      groundUnitX: instBasis.groundUnitX,
      groundUnitY: instBasis.groundUnitY,
      normalUnitX: instBasis.normalUnitX,
      normalUnitY: instBasis.normalUnitY,
      foreshorteningScale: instScale,
    })

    if (!baseline) {
      const trunkAngleDeg = this.trunkAngleFilter.filter(instProj.trunkAngleDeg, frame.timestampMs)
      const hipAngleDeg = this.hipAngleFilter.filter(instProj.hipAngleDeg, frame.timestampMs)
      const kneeAngleDeg = this.kneeAngleFilter.filter(instProj.kneeAngleDeg, frame.timestampMs)
      this.lastTrunkElevationDeg = 0

      return {
        usable: true,
        activeLeg,
        viewpoint,
        frontalRatio,
        confidence,
        inFrameBounds,
        shoulderX,
        shoulderY,
        hipX,
        hipY,
        kneeX,
        kneeY,
        ankleX,
        ankleY,
        torsoLength: instProj.torsoLength,
        thighLength: instProj.thighLength,
        shinLength: instProj.shinLength,
        chainLengthNorm: normChainLength,
        bodyTiltDeg,
        hipAnkleTiltDeg,
        instTrunkAngleDeg: instProj.trunkAngleDeg,
        instKneeLiftRatio: instProj.kneeLiftRatio,
        rawTrunkAngleDeg: instProj.trunkAngleDeg,
        trunkAngleDeg,
        rawTrunkElevationDeg: 0,
        trunkElevationDeg: 0,
        rawHipAngleDeg: instProj.hipAngleDeg,
        hipAngleDeg,
        hipFlexionClosureDeg: 0,
        rawKneeAngleDeg: instProj.kneeAngleDeg,
        kneeAngleDeg,
        rawShoulderKneeRatio: 1,
        shoulderKneeRatio: 1,
        shoulderLiftRatio: 0,
        hipLiftRatio: 0,
        footLiftRatio: 0,
        trunkAngularVelocityDegPerSec: 0,
      }
    }

    const proj = projectOntoSupineFrame({
      shoulderX,
      shoulderY,
      hipX,
      hipY,
      kneeX,
      kneeY,
      ankleX,
      ankleY,
      groundUnitX: baseline.groundUnitX,
      groundUnitY: baseline.groundUnitY,
      normalUnitX: baseline.normalUnitX,
      normalUnitY: baseline.normalUnitY,
      foreshorteningScale: baseline.foreshorteningScale,
    })

    const rawTrunkElevationDeg = proj.trunkAngleDeg - baseline.supineTrunkAngleDeg
    const rawShoulderKneeRatio =
      proj.shoulderToKneeDist / Math.max(0.05, baseline.supineShoulderToKneeDist)
    const baseTorso = Math.max(0.05, baseline.supineTorsoLength)

    const rawShoulderLift =
      ((shoulderX - baseline.supineShoulderX) * baseline.normalUnitX +
        (shoulderY - baseline.supineShoulderY) * baseline.normalUnitY) /
      baseTorso
    const rawHipLift =
      ((hipX - baseline.supineHipX) * baseline.normalUnitX +
        (hipY - baseline.supineHipY) * baseline.normalUnitY) /
      baseTorso
    const rawFootLift =
      ((ankleX - baseline.supineAnkleX) * baseline.normalUnitX +
        (ankleY - baseline.supineAnkleY) * baseline.normalUnitY) /
      baseTorso

    const trunkAngleDeg = this.trunkAngleFilter.filter(proj.trunkAngleDeg, frame.timestampMs)
    const trunkElevationDeg = trunkAngleDeg - baseline.supineTrunkAngleDeg
    const hipAngleDeg = this.hipAngleFilter.filter(proj.hipAngleDeg, frame.timestampMs)
    const hipFlexionClosureDeg = baseline.supineHipAngleDeg - hipAngleDeg
    const kneeAngleDeg = this.kneeAngleFilter.filter(proj.kneeAngleDeg, frame.timestampMs)
    const shoulderKneeRatio = this.skRatioFilter.filter(rawShoulderKneeRatio, frame.timestampMs)
    const shoulderLiftRatio = this.shLiftFilter.filter(rawShoulderLift, frame.timestampMs)
    const hipLiftRatio = this.hipLiftFilter.filter(rawHipLift, frame.timestampMs)
    const footLiftRatio = this.footLiftFilter.filter(rawFootLift, frame.timestampMs)

    const trunkAngularVelocityDegPerSec = this.computeRollingVelocity(
      frame.timestampMs,
      trunkAngleDeg,
    )
    this.lastTrunkElevationDeg = trunkElevationDeg

    return {
      usable: true,
      activeLeg,
      viewpoint,
      frontalRatio,
      confidence,
      inFrameBounds,
      shoulderX,
      shoulderY,
      hipX,
      hipY,
      kneeX,
      kneeY,
      ankleX,
      ankleY,
      torsoLength: proj.torsoLength,
      thighLength: proj.thighLength,
      shinLength: proj.shinLength,
      chainLengthNorm: normChainLength,
      bodyTiltDeg,
      hipAnkleTiltDeg,
      instTrunkAngleDeg: instProj.trunkAngleDeg,
      instKneeLiftRatio: instProj.kneeLiftRatio,
      rawTrunkAngleDeg: proj.trunkAngleDeg,
      trunkAngleDeg,
      rawTrunkElevationDeg,
      trunkElevationDeg,
      rawHipAngleDeg: proj.hipAngleDeg,
      hipAngleDeg,
      hipFlexionClosureDeg,
      rawKneeAngleDeg: proj.kneeAngleDeg,
      kneeAngleDeg,
      rawShoulderKneeRatio,
      shoulderKneeRatio,
      shoulderLiftRatio,
      hipLiftRatio,
      footLiftRatio,
      trunkAngularVelocityDegPerSec,
    }
  }
}
