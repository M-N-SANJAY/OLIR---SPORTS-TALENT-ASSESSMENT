import { OneEuroFilter } from '../../cv/oneEuroFilter'
import {
  BLAZEPOSE,
  type Point3D,
  type PoseFrameInput,
  type ViewpointKind,
} from '../types'
import { DEFAULT_VERTICAL_JUMP_PROTOCOL } from './verticalJumpProtocol'
import { classifyVerticalJumpViewpoint } from './verticalJumpReadiness'
import {
  BLAZEPOSE_FOOT,
  type VerticalJumpBaseline,
  type VerticalJumpFeatures,
  type VerticalJumpProtocolConfig,
} from './verticalJumpTypes'

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

function visOf(p: Point3D | undefined): number {
  if (!p) return 0
  return typeof p.visibility === 'number' && Number.isFinite(p.visibility)
    ? clamp(p.visibility, 0, 1)
    : 1
}

function angleDegAspect(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
  aspectRatio: number,
): number {
  const bax = (a.x - b.x) * aspectRatio
  const bay = a.y - b.y
  const bcx = (c.x - b.x) * aspectRatio
  const bcy = c.y - b.y
  const mag = Math.hypot(bax, bay) * Math.hypot(bcx, bcy)
  if (mag < 1e-6) return 180
  const cos = clamp((bax * bcx + bay * bcy) / mag, -1, 1)
  return (Math.acos(cos) * 180) / Math.PI
}

function midpoint(a: Point3D, b: Point3D): { x: number; y: number } {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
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

export function projectPointOntoBasis(
  x: number,
  y: number,
  aspectRatio: number,
  baseline: Pick<
    VerticalJumpBaseline,
    'originX' | 'originY' | 'groundUnitX' | 'groundUnitY' | 'upUnitX' | 'upUnitY'
  >,
): { ground: number; up: number } {
  const dx = (x - baseline.originX) * aspectRatio
  const dy = y - baseline.originY
  return {
    ground: dx * baseline.groundUnitX + dy * baseline.groundUnitY,
    up: dx * baseline.upUnitX + dy * baseline.upUnitY,
  }
}

interface VelocitySample {
  readonly tsMs: number
  readonly comUpRatio: number
  readonly comGroundRatio: number
}

export interface VerticalJumpFeatureOptions {
  readonly previousViewpoint?: ViewpointKind | null
  readonly isActiveJump?: boolean
}

/**
 * Independent causal feature extractor for vertical jump assessment.
 * Reuses the repository OneEuroFilter and computes aspect-corrected,
 * gravity-aligned projections with both filtered and raw unlagged signals.
 */
export class VerticalJumpFeatureExtractor {
  private readonly protocol: VerticalJumpProtocolConfig
  private readonly kneeAngleFilter = new OneEuroFilter(1.4, 0.05, 1.0)
  private readonly hipAngleFilter = new OneEuroFilter(1.4, 0.05, 1.0)
  private readonly comUpFilter = new OneEuroFilter(1.6, 18.0, 1.0)
  private readonly comGroundFilter = new OneEuroFilter(1.6, 18.0, 1.0)
  private readonly hipUpFilter = new OneEuroFilter(1.6, 18.0, 1.0)
  private readonly shoulderUpFilter = new OneEuroFilter(1.6, 18.0, 1.0)
  private readonly leftFootClearanceFilter = new OneEuroFilter(1.6, 18.0, 1.0)
  private readonly rightFootClearanceFilter = new OneEuroFilter(1.6, 18.0, 1.0)
  private velocityHistory: VelocitySample[] = []

  constructor(protocol: VerticalJumpProtocolConfig = DEFAULT_VERTICAL_JUMP_PROTOCOL) {
    this.protocol = protocol
  }

  reset(): void {
    this.kneeAngleFilter.reset()
    this.hipAngleFilter.reset()
    this.comUpFilter.reset()
    this.comGroundFilter.reset()
    this.hipUpFilter.reset()
    this.shoulderUpFilter.reset()
    this.leftFootClearanceFilter.reset()
    this.rightFootClearanceFilter.reset()
    this.velocityHistory = []
  }

  update(
    frame: PoseFrameInput,
    baseline: VerticalJumpBaseline | null,
    poseIndex = 0,
    options: VerticalJumpFeatureOptions = {},
  ): VerticalJumpFeatures {
    const landmarks =
      frame.allPosesLandmarks && frame.allPosesLandmarks.length > 0
        ? frame.allPosesLandmarks[poseIndex] ?? frame.landmarks
        : frame.landmarks

    const aspectRatio = frameAspectRatio(frame)
    const vpInfo = classifyVerticalJumpViewpoint(landmarks, aspectRatio, this.protocol, {
      baseline,
      previousViewpoint: options.previousViewpoint,
    })

    const empty: VerticalJumpFeatures = {
      usable: false,
      feetVisible: false,
      bothFeetConfident: false,
      hasFootLandmarks: false,
      viewpoint: vpInfo.viewpoint,
      confidence: 0,
      minFootVis: 0,
      inFrameBounds: false,
      stanceWidthRatio: vpInfo.stanceWidthRatio,
      shoulderWidthRatio: vpInfo.shoulderWidthRatio,
      footSagittalRatio: vpInfo.footSagittalRatio,
      bodyHeightRatio: null,
      noseY: null,
      maxFootY: null,
      cameraTiltDeg: null,
      rawKneeAngleDeg: null,
      kneeAngleDeg: null,
      leftKneeAngleDeg: null,
      rightKneeAngleDeg: null,
      rawHipAngleDeg: null,
      hipAngleDeg: null,
      hipMidX: null,
      hipMidY: null,
      shoulderMidX: null,
      shoulderMidY: null,
      kneeMidX: null,
      kneeMidY: null,
      leftFootX: null,
      leftFootY: null,
      rightFootX: null,
      rightFootY: null,
      leftAnkleX: null,
      leftAnkleY: null,
      rightAnkleX: null,
      rightAnkleY: null,
      leftHeelY: null,
      rightHeelY: null,
      leftToeY: null,
      rightToeY: null,
      legLength: null,
      torsoLength: null,
      rawComUpRatio: null,
      comUpRatio: null,
      rawComGroundRatio: null,
      comGroundRatio: null,
      rawHipUpRatio: null,
      hipUpRatio: null,
      rawShoulderUpRatio: null,
      shoulderUpRatio: null,
      rawLeftFootClearanceRatio: null,
      leftFootClearanceRatio: null,
      rawRightFootClearanceRatio: null,
      rightFootClearanceRatio: null,
      rawLeftAnkleLiftRatio: null,
      rawRightAnkleLiftRatio: null,
      rawLeftToeLiftRatio: null,
      rawRightToeLiftRatio: null,
      comVerticalVelocityRatioPerSec: 0,
      comHorizontalVelocityRatioPerSec: 0,
      footSpanRatio: null,
    }

    if (landmarks.length < 29) return empty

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

    if (!ls || !rs || !lh || !rh || !lk || !rk || !la || !ra) return empty

    const minHipVis = Math.min(visOf(lh), visOf(rh))
    const minKneeVis = Math.min(visOf(lk), visOf(rk))
    const minFootVis = Math.min(visOf(la), visOf(ra))
    const minLowerVis = Math.min(minHipVis, minKneeVis, minFootVis)

    const leftVis = Math.min(visOf(ls), visOf(lh), visOf(lk), visOf(la))
    const rightVis = Math.min(visOf(rs), visOf(rh), visOf(rk), visOf(ra))
    const upperCoreConfidence = Math.max(leftVis, rightVis)

    const bothFeetConfident =
      minFootVis >= this.protocol.minFootVisibility &&
      minKneeVis >= this.protocol.minFootVisibility
    const feetVisible =
      minFootVis >= this.protocol.pauseVisibility &&
      minKneeVis >= this.protocol.pauseVisibility &&
      minHipVis >= this.protocol.pauseVisibility

    const footVisThresh = this.protocol.minFootVisibility * 0.85
    const lHeelOk = Boolean(lHeel && visOf(lHeel) >= footVisThresh)
    const rHeelOk = Boolean(rHeel && visOf(rHeel) >= footVisThresh)
    const lToeOk = Boolean(lToe && visOf(lToe) >= footVisThresh)
    const rToeOk = Boolean(rToe && visOf(rToe) >= footVisThresh)
    const hasFootLandmarks = (lHeelOk && lToeOk) || (rHeelOk && rToeOk)
    const eachFootSupported =
      landmarks.length < 33 || ((lHeelOk || lToeOk) && (rHeelOk || rToeOk))

    const rawShoulderMid = midpoint(ls, rs)
    const hipMid = midpoint(lh, rh)
    const kneeMid = midpoint(lk, rk)
    const ankleMid = midpoint(la, ra)

    // Sole contact vertical proxies (max Y = lowest image point = nearest floor).
    const lFootPts = [la, ...(lHeelOk && lHeel ? [lHeel] : []), ...(lToeOk && lToe ? [lToe] : [])]
    const rFootPts = [ra, ...(rHeelOk && rHeel ? [rHeel] : []), ...(rToeOk && rToe ? [rToe] : [])]
    const leftSoleY = Math.max(...lFootPts.map((p) => p.y))
    const rightSoleY = Math.max(...rFootPts.map((p) => p.y))
    const leftSoleX = lToeOk && lHeelOk && lToe && lHeel ? (lToe.x + lHeel.x) / 2 : la.x
    const rightSoleX = rToeOk && rHeelOk && rToe && rHeel ? (rToe.x + rHeel.x) / 2 : ra.x
    const maxFootY = Math.max(leftSoleY, rightSoleY)

    const lowerBodyInFrame =
      lh.x >= 0.02 &&
      lh.x <= 0.98 &&
      rh.x >= 0.02 &&
      rh.x <= 0.98 &&
      lk.x >= 0.02 &&
      lk.x <= 0.98 &&
      rk.x >= 0.02 &&
      rk.x <= 0.98 &&
      la.x >= 0.02 &&
      la.x <= 0.98 &&
      ra.x >= 0.02 &&
      ra.x <= 0.98 &&
      lh.y >= 0.01 &&
      lh.y <= 0.99 &&
      rh.y >= 0.01 &&
      rh.y <= 0.99 &&
      lk.y >= 0.01 &&
      lk.y <= 0.99 &&
      rk.y >= 0.01 &&
      rk.y <= 0.99 &&
      la.y >= 0.01 &&
      la.y <= 0.99 &&
      ra.y >= 0.01 &&
      ra.y <= 0.99 &&
      maxFootY <= 0.995

    const hasValidBaseline = Boolean(baseline && baseline.standingBodyHeight > 0.08)
    const hipProj = hasValidBaseline
      ? projectPointOntoBasis(hipMid.x, hipMid.y, aspectRatio, baseline!)
      : null
    const prelimHipUpRatio =
      hasValidBaseline && hipProj
        ? (hipProj.up - baseline!.standingHipUp) / baseline!.standingBodyHeight
        : 0

    const elevatedJump = Boolean(
      hasValidBaseline && (options.isActiveJump || prelimHipUpRatio >= 0.03),
    )
    const lowerBodyReliableForTopClip =
      lowerBodyInFrame &&
      minLowerVis >= this.protocol.minFootVisibility &&
      hasFootLandmarks &&
      eachFootSupported

    const estTorsoLen = baseline?.standingTorsoLength ?? 0.175
    const estShoulderY = hipMid.y - estTorsoLen
    const estNoseY = hipMid.y - estTorsoLen * 1.35
    const headNearTopEdge =
      (nose && visOf(nose) >= 0.2 ? nose.y : estNoseY) <= 0.12 ||
      estNoseY <= 0.14 ||
      Math.min(ls.y, rs.y) <= 0.18
    const shouldersNearTopEdge = Math.min(ls.y, rs.y) <= 0.15 || estShoulderY <= 0.15

    const allowHeadTopClip =
      elevatedJump && lowerBodyReliableForTopClip && (headNearTopEdge || shouldersNearTopEdge)
    const allowShoulderTopClip =
      elevatedJump && lowerBodyReliableForTopClip && shouldersNearTopEdge

    const shouldersClippedLowVis =
      Boolean(hasValidBaseline && allowShoulderTopClip) &&
      Math.min(visOf(ls), visOf(rs)) < this.protocol.minVisibility

    const coreConfidence = shouldersClippedLowVis
      ? minLowerVis
      : Math.min(upperCoreConfidence, minLowerVis)
    const confidence = Math.min(coreConfidence, Math.max(minLowerVis, 0.01))
    const usable = coreConfidence >= this.protocol.pauseVisibility && feetVisible

    // Reconstruct virtual shoulders along the calibrated upright axis when real shoulders
    // clip off the top boundary with low visibility during an active jump.
    const shoulderMid = shouldersClippedLowVis
      ? {
          x: hipMid.x + (baseline!.upUnitX * baseline!.standingTorsoLength) / aspectRatio,
          y: hipMid.y + baseline!.upUnitY * baseline!.standingTorsoLength,
        }
      : rawShoulderMid
    const effLs =
      shouldersClippedLowVis && visOf(ls) < this.protocol.minVisibility
        ? {
            x: lh.x + (baseline!.upUnitX * baseline!.standingTorsoLength) / aspectRatio,
            y: lh.y + baseline!.upUnitY * baseline!.standingTorsoLength,
          }
        : ls
    const effRs =
      shouldersClippedLowVis && visOf(rs) < this.protocol.minVisibility
        ? {
            x: rh.x + (baseline!.upUnitX * baseline!.standingTorsoLength) / aspectRatio,
            y: rh.y + baseline!.upUnitY * baseline!.standingTorsoLength,
          }
        : rs

    const noseY = nose && visOf(nose) >= 0.3 ? nose.y : shoulderMid.y - 0.05
    const bodyHeightRatio = maxFootY > noseY ? maxFootY - noseY : null

    const leftKneeAngleDeg = angleDegAspect(lh, lk, la, aspectRatio)
    const rightKneeAngleDeg = angleDegAspect(rh, rk, ra, aspectRatio)
    const rawKneeAngleDeg =
      leftVis >= rightVis + 0.12
        ? leftKneeAngleDeg
        : rightVis >= leftVis + 0.12
          ? rightKneeAngleDeg
          : (leftKneeAngleDeg + rightKneeAngleDeg) / 2

    const leftHipAngleDeg = angleDegAspect(effLs, lh, lk, aspectRatio)
    const rightHipAngleDeg = angleDegAspect(effRs, rh, rk, aspectRatio)
    const rawHipAngleDeg =
      leftVis >= rightVis + 0.12
        ? leftHipAngleDeg
        : rightVis >= leftVis + 0.12
          ? rightHipAngleDeg
          : (leftHipAngleDeg + rightHipAngleDeg) / 2

    const kneeAngleDeg = usable
      ? this.kneeAngleFilter.filter(rawKneeAngleDeg, frame.timestampMs)
      : rawKneeAngleDeg
    const hipAngleDeg = usable
      ? this.hipAngleFilter.filter(rawHipAngleDeg, frame.timestampMs)
      : rawHipAngleDeg

    // Estimate upright body roll vs image vertical (-Y) in aspect-corrected space.
    const upVecX = (shoulderMid.x - ankleMid.x) * aspectRatio
    const upVecY = shoulderMid.y - ankleMid.y
    const upMag = Math.hypot(upVecX, upVecY)
    const cameraTiltDeg =
      upMag > 0.05 ? (Math.atan2(upVecX, -upVecY) * 180) / Math.PI : null

    const torsoLength = Math.hypot(
      (shoulderMid.x - hipMid.x) * aspectRatio,
      shoulderMid.y - hipMid.y,
    )
    const legLength =
      Math.hypot((hipMid.x - kneeMid.x) * aspectRatio, hipMid.y - kneeMid.y) +
      Math.hypot((kneeMid.x - ankleMid.x) * aspectRatio, kneeMid.y - ankleMid.y)

    const lsInFrame = allowShoulderTopClip
      ? !(ls.y >= 0.08 && visOf(ls) >= this.protocol.minVisibility) ||
        (ls.x >= 0.02 && ls.x <= 0.98)
      : ls.x >= 0.02 && ls.x <= 0.98 && ls.y >= 0.01
    const rsInFrame = allowShoulderTopClip
      ? !(rs.y >= 0.08 && visOf(rs) >= this.protocol.minVisibility) ||
        (rs.x >= 0.02 && rs.x <= 0.98)
      : rs.x >= 0.02 && rs.x <= 0.98 && rs.y >= 0.01

    const inFrameBounds =
      lowerBodyInFrame && lsInFrame && rsInFrame && (allowHeadTopClip || noseY >= 0.01)

    // Projected baseline-relative signals.
    let rawComUpRatio: number | null = null
    let comUpRatio: number | null = null
    let rawComGroundRatio: number | null = null
    let comGroundRatio: number | null = null
    let rawHipUpRatio: number | null = null
    let hipUpRatio: number | null = null
    let rawShoulderUpRatio: number | null = null
    let shoulderUpRatio: number | null = null
    let rawLeftFootClearanceRatio: number | null = null
    let leftFootClearanceRatio: number | null = null
    let rawRightFootClearanceRatio: number | null = null
    let rightFootClearanceRatio: number | null = null
    let rawLeftAnkleLiftRatio: number | null = null
    let rawRightAnkleLiftRatio: number | null = null
    let rawLeftToeLiftRatio: number | null = null
    let rawRightToeLiftRatio: number | null = null
    let comVerticalVelocityRatioPerSec = 0
    let comHorizontalVelocityRatioPerSec = 0
    let footSpanRatio: number | null = null

    if (baseline && baseline.standingBodyHeight > 0.08 && hipProj) {
      const H = baseline.standingBodyHeight
      const comX = 0.55 * hipMid.x + 0.3 * shoulderMid.x + 0.15 * kneeMid.x
      const comY = 0.55 * hipMid.y + 0.3 * shoulderMid.y + 0.15 * kneeMid.y

      const comProj = projectPointOntoBasis(comX, comY, aspectRatio, baseline)
      const shoulderProj = projectPointOntoBasis(
        shoulderMid.x,
        shoulderMid.y,
        aspectRatio,
        baseline,
      )
      const laProj = projectPointOntoBasis(la.x, la.y, aspectRatio, baseline)
      const raProj = projectPointOntoBasis(ra.x, ra.y, aspectRatio, baseline)

      rawComUpRatio = (comProj.up - baseline.standingComUp) / H
      rawComGroundRatio = (comProj.ground - baseline.standingComGround) / H
      rawHipUpRatio = (hipProj.up - baseline.standingHipUp) / H
      rawShoulderUpRatio = (shoulderProj.up - baseline.standingShoulderUp) / H

      rawLeftAnkleLiftRatio = (laProj.up - baseline.standingLeftAnkleUp) / H
      rawRightAnkleLiftRatio = (raProj.up - baseline.standingRightAnkleUp) / H

      // Compute per-foot clearance as minimum upward lift across visible ankle, heel, and toe.
      // During calf raises, ankle/heel lift while toe remains near 0 -> clearance stays ~0!
      const lCandidates: number[] = [rawLeftAnkleLiftRatio]
      if (lHeelOk && lHeel) {
        const p = projectPointOntoBasis(lHeel.x, lHeel.y, aspectRatio, baseline)
        lCandidates.push((p.up - baseline.standingLeftFootUp) / H)
      }
      if (lToeOk && lToe) {
        const p = projectPointOntoBasis(lToe.x, lToe.y, aspectRatio, baseline)
        rawLeftToeLiftRatio = (p.up - baseline.standingLeftFootUp) / H
        lCandidates.push(rawLeftToeLiftRatio)
      } else {
        rawLeftToeLiftRatio = rawLeftAnkleLiftRatio
      }
      rawLeftFootClearanceRatio = Math.min(...lCandidates)

      const rCandidates: number[] = [rawRightAnkleLiftRatio]
      if (rHeelOk && rHeel) {
        const p = projectPointOntoBasis(rHeel.x, rHeel.y, aspectRatio, baseline)
        rCandidates.push((p.up - baseline.standingRightFootUp) / H)
      }
      if (rToeOk && rToe) {
        const p = projectPointOntoBasis(rToe.x, rToe.y, aspectRatio, baseline)
        rawRightToeLiftRatio = (p.up - baseline.standingRightFootUp) / H
        rCandidates.push(rawRightToeLiftRatio)
      } else {
        rawRightToeLiftRatio = rawRightAnkleLiftRatio
      }
      rawRightFootClearanceRatio = Math.min(...rCandidates)

      footSpanRatio = Math.abs(laProj.ground - raProj.ground) / H

      comUpRatio = usable
        ? this.comUpFilter.filter(rawComUpRatio, frame.timestampMs)
        : rawComUpRatio
      comGroundRatio = usable
        ? this.comGroundFilter.filter(rawComGroundRatio, frame.timestampMs)
        : rawComGroundRatio
      hipUpRatio = usable
        ? this.hipUpFilter.filter(rawHipUpRatio, frame.timestampMs)
        : rawHipUpRatio
      shoulderUpRatio = usable
        ? this.shoulderUpFilter.filter(rawShoulderUpRatio, frame.timestampMs)
        : rawShoulderUpRatio
      leftFootClearanceRatio = usable
        ? this.leftFootClearanceFilter.filter(rawLeftFootClearanceRatio, frame.timestampMs)
        : rawLeftFootClearanceRatio
      rightFootClearanceRatio = usable
        ? this.rightFootClearanceFilter.filter(rawRightFootClearanceRatio, frame.timestampMs)
        : rawRightFootClearanceRatio

      if (usable) {
        this.velocityHistory.push({
          tsMs: frame.timestampMs,
          comUpRatio: rawComUpRatio,
          comGroundRatio: rawComGroundRatio,
        })
        const cutoff = frame.timestampMs - 250
        while (this.velocityHistory.length > 1 && this.velocityHistory[0].tsMs < cutoff) {
          this.velocityHistory.shift()
        }
        // Choose oldest sample inside [35ms, 180ms] ago for VFR-safe velocity estimate.
        let ref: VelocitySample | null = null
        for (const s of this.velocityHistory) {
          const dt = frame.timestampMs - s.tsMs
          if (dt >= 35 && dt <= 180) {
            ref = s
            break
          }
        }
        if (!ref && this.velocityHistory.length >= 2) {
          const prev = this.velocityHistory[this.velocityHistory.length - 2]
          if (frame.timestampMs - prev.tsMs >= 12) {
            ref = prev
          }
        }
        if (ref) {
          const dtSec = (frame.timestampMs - ref.tsMs) / 1000
          if (dtSec > 0) {
            comVerticalVelocityRatioPerSec = (rawComUpRatio - ref.comUpRatio) / dtSec
            comHorizontalVelocityRatioPerSec =
              (rawComGroundRatio - ref.comGroundRatio) / dtSec
          }
        }
      }
    }

    return {
      usable,
      feetVisible,
      bothFeetConfident,
      hasFootLandmarks,
      viewpoint: vpInfo.viewpoint,
      confidence,
      minFootVis,
      inFrameBounds,
      stanceWidthRatio: vpInfo.stanceWidthRatio,
      shoulderWidthRatio: vpInfo.shoulderWidthRatio,
      footSagittalRatio: vpInfo.footSagittalRatio,
      bodyHeightRatio,
      noseY,
      maxFootY,
      cameraTiltDeg,
      rawKneeAngleDeg,
      kneeAngleDeg,
      leftKneeAngleDeg,
      rightKneeAngleDeg,
      rawHipAngleDeg,
      hipAngleDeg,
      hipMidX: hipMid.x,
      hipMidY: hipMid.y,
      shoulderMidX: shoulderMid.x,
      shoulderMidY: shoulderMid.y,
      kneeMidX: kneeMid.x,
      kneeMidY: kneeMid.y,
      leftFootX: leftSoleX,
      leftFootY: leftSoleY,
      rightFootX: rightSoleX,
      rightFootY: rightSoleY,
      leftAnkleX: la.x,
      leftAnkleY: la.y,
      rightAnkleX: ra.x,
      rightAnkleY: ra.y,
      leftHeelY: lHeelOk && lHeel ? lHeel.y : null,
      rightHeelY: rHeelOk && rHeel ? rHeel.y : null,
      leftToeY: lToeOk && lToe ? lToe.y : null,
      rightToeY: rToeOk && rToe ? rToe.y : null,
      legLength,
      torsoLength,
      rawComUpRatio,
      comUpRatio,
      rawComGroundRatio,
      comGroundRatio,
      rawHipUpRatio,
      hipUpRatio,
      rawShoulderUpRatio,
      shoulderUpRatio,
      rawLeftFootClearanceRatio,
      leftFootClearanceRatio,
      rawRightFootClearanceRatio,
      rightFootClearanceRatio,
      rawLeftAnkleLiftRatio,
      rawRightAnkleLiftRatio,
      rawLeftToeLiftRatio,
      rawRightToeLiftRatio,
      comVerticalVelocityRatioPerSec,
      comHorizontalVelocityRatioPerSec,
      footSpanRatio,
    }
  }
}
