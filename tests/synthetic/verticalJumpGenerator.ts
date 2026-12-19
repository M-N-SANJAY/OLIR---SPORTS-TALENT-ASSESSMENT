import { BLAZEPOSE, type Point3D, type PoseFrameInput } from '../../src/exercises/types'
import { BLAZEPOSE_FOOT } from '../../src/exercises/verticalJump/verticalJumpTypes'
import { STANDARD_GRAVITY_M_S2 } from '../../src/exercises/verticalJump/jumpPhysics'

export type SyntheticJumpView = 'side' | 'diagonal' | 'frontal'

export interface JumpPoseParams {
  timestampMs: number
  view?: SyntheticJumpView
  facingDir?: 1 | -1
  cameraTiltDeg?: number
  frameWidth?: number
  frameHeight?: number
  frameLuma?: number
  headroomTight?: boolean
  /** Vertical airborne lift in meters for both feet (or overridden individually). */
  leftFootLiftM?: number
  rightFootLiftM?: number
  /** Extra heel-only lift (ankle+heel up, toe stays on floor -> calf raise!). */
  heelOnlyLiftM?: number
  /** Knee flexion in degrees (176 = straight standing, 110 = bent, 75 = tucked). */
  kneeAngleDeg?: number
  /** Landing/takeoff asymmetry applied only at landing/flight override. */
  hipBendDeg?: number
  /** Horizontal CoM shift in standing body heights. */
  dxBodyHeights?: number
  /** Extra sagittal separation between left & right ankles (walking stride) in body heights. */
  footStrideBodyHeights?: number
  /** Visibility overrides. */
  coreVis?: number
  leftFootVis?: number
  rightFootVis?: number
  /** Tuck jump raises knees tightly toward chest while airborne. */
  tuckFraction?: number
}

const ATHLETE_HEIGHT_M = 1.72
const STANDING_BODY_HEIGHT_NORM = 0.50 // nose y=0.36 to sole y=0.86
const M_TO_NORM = STANDING_BODY_HEIGHT_NORM / ATHLETE_HEIGHT_M
const FLOOR_Y = 0.86
const CENTER_X = 0.5

function degToRad(d: number): number {
  return (d * Math.PI) / 180
}

/**
 * Generates a 33-landmark pose frame using realistic segment proportions
 * and exact aspect-corrected camera rotation.
 */
export function buildJumpPoseFrame(params: JumpPoseParams): PoseFrameInput {
  const {
    timestampMs,
    view = 'side',
    facingDir = 1,
    cameraTiltDeg = 0,
    frameWidth = 1280,
    frameHeight = 720,
    frameLuma = 128,
    headroomTight = false,
    leftFootLiftM = 0,
    rightFootLiftM = 0,
    heelOnlyLiftM = 0,
    kneeAngleDeg = 176,
    hipBendDeg = 0,
    dxBodyHeights = 0,
    footStrideBodyHeights = 0,
    coreVis = 0.96,
    leftFootVis = 0.96,
    rightFootVis = 0.96,
    tuckFraction = 0,
  } = params

  const aspect = frameWidth / frameHeight
  const shiftY = headroomTight ? -0.26 : 0
  const baseFloorY = FLOOR_Y + shiftY
  const baseCenterX = CENTER_X + (dxBodyHeights * STANDING_BODY_HEIGHT_NORM) / aspect

  const leftLiftNorm = leftFootLiftM * M_TO_NORM
  const rightLiftNorm = rightFootLiftM * M_TO_NORM
  const heelLiftNorm = heelOnlyLiftM * M_TO_NORM
  const minLiftNorm = Math.min(leftLiftNorm, rightLiftNorm)

  // Segment lengths in normalized vertical coordinates (aspect-invariant lengths).
  const shinLen = 0.125
  const thighLen = 0.125
  const torsoLen = 0.175
  const headOffset = 0.055
  const ankleAboveSole = 0.020
  const footLenNorm = 0.082

  // Bilateral spacing depends on view angle.
  const lateralOffset =
    view === 'frontal'
      ? 0.12
      : view === 'diagonal'
        ? 0.042
        : 0.008
  const shoulderLateral =
    view === 'frontal'
      ? 0.145
      : view === 'diagonal'
        ? 0.052
        : 0.012
  const sagittalFootX =
    view === 'frontal'
      ? 0.008
      : view === 'diagonal'
        ? footLenNorm * 0.72
        : footLenNorm

  const strideHalfX = (footStrideBodyHeights * STANDING_BODY_HEIGHT_NORM * 0.5) / aspect

  // Compute knee bend trigonometry: interior angle at knee = kneeAngleDeg.
  // Split flexion symmetrically between shin tilt and thigh tilt.
  const bendRad = Math.max(0, degToRad(180 - kneeAngleDeg))
  const shinTilt = bendRad * 0.42
  const thighTilt = bendRad * 0.58

  // Place ankles relative to lifted sole positions.
  const buildLeg = (sideSign: -1 | 1, footLiftNorm: number, vis: number) => {
    const xBase =
      baseCenterX +
      (sideSign * lateralOffset) / aspect +
      sideSign * strideHalfX

    // During tuck jump, pull foot up under the bent knee slightly.
    const soleY = baseFloorY - footLiftNorm
    const toeY = soleY
    const heelY = soleY - heelLiftNorm
    const ankleY = soleY - ankleAboveSole - heelLiftNorm

    // Keep toe pinned forward on calf raises; whole foot lifts during jumps.
    const toeX = xBase + (facingDir * sagittalFootX * 0.75) / aspect
    const heelX = xBase - (facingDir * sagittalFootX * 0.25) / aspect
    const ankleX = xBase

    const kneeX = ankleX + (facingDir * Math.sin(shinTilt) * shinLen) / aspect
    const kneeY = ankleY - Math.cos(shinTilt) * shinLen

    // Apply tuck upward thigh swing while airborne if tuckFraction > 0.
    const effThighTilt = thighTilt + tuckFraction * 0.4
    const hipX = kneeX - (facingDir * Math.sin(effThighTilt) * thighLen) / aspect
    const hipY = kneeY - Math.cos(effThighTilt) * thighLen

    return {
      hip: { x: hipX, y: hipY, z: 0, visibility: coreVis },
      knee: { x: kneeX, y: kneeY, z: 0, visibility: vis },
      ankle: { x: ankleX, y: ankleY, z: 0, visibility: vis },
      heel: { x: heelX, y: heelY, z: 0, visibility: vis },
      toe: { x: toeX, y: toeY, z: 0, visibility: vis },
    }
  }

  const left = buildLeg(-1, leftLiftNorm, leftFootVis)
  const right = buildLeg(1, rightLiftNorm, rightFootVis)

  // Pelvis midpoint height follows the lower (support/primary) hip to preserve segment realism.
  const hipMidX = (left.hip.x + right.hip.x) / 2
  const hipMidY =
    minLiftNorm < Math.max(leftLiftNorm, rightLiftNorm) - 0.005
      ? Math.max(left.hip.y, right.hip.y)
      : (left.hip.y + right.hip.y) / 2

  // Re-anchor hip Y smoothly so single-foot hop doesn't stretch torso artificially.
  const torsoTiltRad = degToRad(hipBendDeg + (176 - Math.min(176, kneeAngleDeg)) * 0.25)
  const shoulderMidX = hipMidX + (facingDir * Math.sin(torsoTiltRad) * torsoLen) / aspect
  const shoulderMidY = hipMidY - Math.cos(torsoTiltRad) * torsoLen

  const ls: Point3D = {
    x: shoulderMidX - shoulderLateral / aspect,
    y: shoulderMidY,
    z: 0,
    visibility: coreVis,
  }
  const rs: Point3D = {
    x: shoulderMidX + shoulderLateral / aspect,
    y: shoulderMidY,
    z: 0,
    visibility: coreVis,
  }
  const nose: Point3D = {
    x: shoulderMidX + (facingDir * 0.015 * (view === 'frontal' ? 0 : 1)) / aspect,
    y: shoulderMidY - headOffset,
    z: 0,
    visibility: coreVis,
  }

  const landmarks: Point3D[] = Array.from({ length: 33 }, () => ({
    x: hipMidX,
    y: hipMidY,
    z: 0,
    visibility: 0.1,
  }))

  landmarks[BLAZEPOSE.NOSE] = nose
  landmarks[BLAZEPOSE.LEFT_SHOULDER] = ls
  landmarks[BLAZEPOSE.RIGHT_SHOULDER] = rs
  landmarks[BLAZEPOSE.LEFT_HIP] = { ...left.hip, y: hipMidY }
  landmarks[BLAZEPOSE.RIGHT_HIP] = { ...right.hip, y: hipMidY }
  landmarks[BLAZEPOSE.LEFT_KNEE] = left.knee
  landmarks[BLAZEPOSE.RIGHT_KNEE] = right.knee
  landmarks[BLAZEPOSE.LEFT_ANKLE] = left.ankle
  landmarks[BLAZEPOSE.RIGHT_ANKLE] = right.ankle
  landmarks[BLAZEPOSE_FOOT.LEFT_HEEL] = left.heel
  landmarks[BLAZEPOSE_FOOT.RIGHT_HEEL] = right.heel
  landmarks[BLAZEPOSE_FOOT.LEFT_FOOT_INDEX] = left.toe
  landmarks[BLAZEPOSE_FOOT.RIGHT_FOOT_INDEX] = right.toe

  // Apply exact camera roll rotation in aspect-corrected space around (0.5, baseFloorY).
  if (Math.abs(cameraTiltDeg) > 0.01) {
    const rad = degToRad(cameraTiltDeg)
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    const pivotX = CENTER_X * aspect
    const pivotY = baseFloorY
    for (let i = 0; i < landmarks.length; i += 1) {
      const p = landmarks[i]
      const rx = p.x * aspect - pivotX
      const ry = p.y - pivotY
      const nx = rx * cos - ry * sin + pivotX
      const ny = rx * sin + ry * cos + pivotY
      landmarks[i] = { ...p, x: nx / aspect, y: ny }
    }
  }

  return {
    timestampMs,
    landmarks,
    allPosesLandmarks: [landmarks],
    frameWidth,
    frameHeight,
    frameLuma,
  }
}

export interface JumpActionOptions {
  heightCm: number
  countermoveMs?: number
  countermoveKneeDeg?: number
  landingAbsorbMs?: number
  landingBendDeg?: number
  takeoffStaggerMs?: number
  tuckKneeDeg?: number
  horizontalDriftRatio?: number
  /** Bend knees right at touchdown to violate equal-CoM-height assumption. */
  touchdownKneeDeg?: number
  /** Drift further during stabilization after touchdown -> UNSTABLE_LANDING. */
  unstablePostLandingDriftRatio?: number
  /** Collapse knees deeply after touchdown -> UNSTABLE_LANDING. */
  unstablePostLandingKneeDeg?: number
  /** Re-hop bounce during stabilization -> INCOMPLETE_LANDING. */
  reHopAfterLanding?: boolean
  /** Stay crouched after landing without standing up -> INCOMPLETE_LANDING. */
  stallCrouchedAfterLandingMs?: number
  /** Tracking dropout window. */
  dropStage?: 'prep' | 'flight' | 'landing' | null
  dropDurationMs?: number
  /** Foot visibility override during flight. */
  flightFootVis?: number
  /** Clip ends mid-flight before landing. */
  truncateInFlight?: boolean
}

export class VerticalJumpTimeline {
  public readonly frames: PoseFrameInput[] = []
  private currentMs = 0
  private readonly defaultDtMs: number
  private readonly baseOpts: Partial<JumpPoseParams>

  constructor(fps = 30, baseOpts: Partial<JumpPoseParams> = {}) {
    this.defaultDtMs = 1000 / fps
    this.baseOpts = baseOpts
  }

  private push(dtMs: number, overrides: Partial<JumpPoseParams>): void {
    this.frames.push(
      buildJumpPoseFrame({
        ...this.baseOpts,
        ...overrides,
        timestampMs: Math.round(this.currentMs * 100) / 100,
      }),
    )
    this.currentMs += dtMs
  }

  stand(durationMs: number, overrides: Partial<JumpPoseParams> = {}): this {
    const end = this.currentMs + durationMs
    while (this.currentMs < end - 0.1) {
      this.push(this.defaultDtMs, overrides)
    }
    return this
  }

  /**
   * Simulates a ballistic vertical jump with exact Newtonian flight time:
   *   t = sqrt(8 * h / g)
   */
  jump(opts: JumpActionOptions): this {
    const {
      heightCm,
      countermoveMs = 360,
      countermoveKneeDeg = 122,
      landingAbsorbMs = 320,
      landingBendDeg = 135,
      takeoffStaggerMs = 0,
      tuckKneeDeg = 172,
      horizontalDriftRatio = 0,
      touchdownKneeDeg = 172,
      unstablePostLandingDriftRatio = 0,
      unstablePostLandingKneeDeg = 172,
      reHopAfterLanding = false,
      stallCrouchedAfterLandingMs = 0,
      dropStage = null,
      dropDurationMs = 180,
      flightFootVis = 0.96,
      truncateInFlight = false,
    } = opts

    const heightM = heightCm / 100
    const v0 = Math.sqrt(2 * STANDARD_GRAVITY_M_S2 * heightM)
    const flightSec = (2 * v0) / STANDARD_GRAVITY_M_S2
    const flightMs = flightSec * 1000

    // 1. Countermovement preparation (dip -> extend to takeoff).
    const prepEnd = this.currentMs + countermoveMs
    const prepStart = this.currentMs
    while (this.currentMs < prepEnd - 0.1) {
      const p = (this.currentMs - prepStart) / Math.max(1, countermoveMs)
      const dip = Math.sin(p * Math.PI)
      const knee = 176 - (176 - countermoveKneeDeg) * dip
      const isDrop = dropStage === 'prep' && p >= 0.35 && this.currentMs - (prepStart + 0.35 * countermoveMs) <= dropDurationMs
      this.push(this.defaultDtMs, {
        kneeAngleDeg: knee,
        coreVis: isDrop ? 0.12 : 0.96,
        leftFootVis: isDrop ? 0.1 : 0.96,
        rightFootVis: isDrop ? 0.1 : 0.96,
      })
    }

    // 2. Ballistic flight phase.
    const flightStart = this.currentMs
    const flightTotalMs = flightMs + takeoffStaggerMs
    const flightStop = truncateInFlight ? flightStart + flightTotalMs * 0.55 : flightStart + flightTotalMs

    while (this.currentMs < flightStop - 0.1) {
      const elapsedMs = this.currentMs - flightStart
      const tLeftSec = elapsedMs / 1000
      const tRightSec = (elapsedMs - takeoffStaggerMs) / 1000

      const yLeft =
        tLeftSec >= 0 && tLeftSec <= flightSec
          ? Math.max(0, v0 * tLeftSec - 0.5 * STANDARD_GRAVITY_M_S2 * tLeftSec * tLeftSec)
          : 0
      const yRight =
        tRightSec >= 0 && tRightSec <= flightSec
          ? Math.max(0, v0 * tRightSec - 0.5 * STANDARD_GRAVITY_M_S2 * tRightSec * tRightSec)
          : 0

      const frac = elapsedMs / Math.max(1, flightTotalMs)
      const kneeFlight =
        frac < 0.7
          ? 176 - (176 - tuckKneeDeg) * Math.sin((frac / 0.7) * Math.PI)
          : 176 - (176 - touchdownKneeDeg) * ((frac - 0.7) / 0.3)
      const tuckFrac = tuckKneeDeg < 130 ? Math.sin(frac * Math.PI) : 0
      const isDrop =
        dropStage === 'flight' &&
        elapsedMs >= flightTotalMs * 0.35 &&
        elapsedMs <= flightTotalMs * 0.35 + dropDurationMs

      this.push(this.defaultDtMs, {
        leftFootLiftM: yLeft,
        rightFootLiftM: yRight,
        kneeAngleDeg: kneeFlight,
        dxBodyHeights: horizontalDriftRatio * frac,
        tuckFraction: tuckFrac,
        coreVis: isDrop ? 0.12 : 0.96,
        leftFootVis: isDrop ? 0.1 : flightFootVis,
        rightFootVis: isDrop ? 0.1 : flightFootVis,
      })
    }

    if (truncateInFlight) return this

    // 3. Landing stabilization.
    const landStart = this.currentMs
    const landTotal = stallCrouchedAfterLandingMs > 0 ? stallCrouchedAfterLandingMs : landingAbsorbMs
    while (this.currentMs < landStart + landTotal - 0.1) {
      const elapsed = this.currentMs - landStart
      const p = elapsed / Math.max(1, landTotal)
      const isDrop =
        dropStage === 'landing' && elapsed >= 60 && elapsed <= 60 + dropDurationMs
      const isReHop = reHopAfterLanding && elapsed >= 100 && elapsed <= 260
      const reHopLift = isReHop ? 0.16 * Math.sin(((elapsed - 100) / 160) * Math.PI) : 0
      const effKnee =
        stallCrouchedAfterLandingMs > 0
          ? 115
          : unstablePostLandingKneeDeg < 120
            ? unstablePostLandingKneeDeg
            : p < 0.35
              ? touchdownKneeDeg + (landingBendDeg - touchdownKneeDeg) * (p / 0.35)
              : landingBendDeg + (176 - landingBendDeg) * ((p - 0.35) / 0.65)
      this.push(this.defaultDtMs, {
        leftFootLiftM: reHopLift,
        rightFootLiftM: reHopLift,
        kneeAngleDeg: effKnee,
        dxBodyHeights: horizontalDriftRatio + unstablePostLandingDriftRatio * p,
        coreVis: isDrop ? 0.12 : 0.96,
        leftFootVis: isDrop ? 0.1 : 0.96,
        rightFootVis: isDrop ? 0.1 : 0.96,
      })
    }

    return this
  }

  kneeBendNoTakeoff(durationMs = 1100, minKneeDeg = 108): this {
    const start = this.currentMs
    while (this.currentMs < start + durationMs - 0.1) {
      const p = (this.currentMs - start) / durationMs
      const knee = 176 - (176 - minKneeDeg) * Math.sin(p * Math.PI)
      this.push(this.defaultDtMs, { kneeAngleDeg: knee })
    }
    return this
  }

  calfRaise(durationMs = 950, peakHeelLiftM = 0.09): this {
    const start = this.currentMs
    while (this.currentMs < start + durationMs - 0.1) {
      const p = (this.currentMs - start) / durationMs
      this.push(this.defaultDtMs, {
        heelOnlyLiftM: peakHeelLiftM * Math.sin(p * Math.PI),
        kneeAngleDeg: 176,
      })
    }
    return this
  }

  singleFootHop(durationMs = 600, liftM = 0.25): this {
    const start = this.currentMs
    while (this.currentMs < start + durationMs - 0.1) {
      const p = (this.currentMs - start) / durationMs
      this.push(this.defaultDtMs, {
        leftFootLiftM: liftM * Math.sin(p * Math.PI),
        rightFootLiftM: 0,
        kneeAngleDeg: 162,
      })
    }
    return this
  }

  walkAcross(durationMs = 1200, distanceBodyHeights = 0.48): this {
    const start = this.currentMs
    while (this.currentMs < start + durationMs - 0.1) {
      const p = (this.currentMs - start) / durationMs
      const stepWave = Math.sin(p * Math.PI * 3)
      const leftLift = stepWave > 0 ? 0.14 * stepWave : 0
      const rightLift = stepWave < 0 ? 0.14 * -stepWave : 0
      this.push(this.defaultDtMs, {
        dxBodyHeights: distanceBodyHeights * p,
        footStrideBodyHeights: Math.abs(stepWave) * 0.28,
        leftFootLiftM: leftLift,
        rightFootLiftM: rightLift,
        kneeAngleDeg: 165,
      })
    }
    return this
  }

  duplicateLastFrames(count: number): this {
    if (this.frames.length === 0) return this
    const last = this.frames[this.frames.length - 1]
    for (let i = 0; i < count; i += 1) {
      this.frames.push(last)
    }
    return this
  }

  /** Returns frames with VFR jittered timestamps (strictly monotonic). */
  withVfrJitter(deltasMs: readonly number[]): PoseFrameInput[] {
    let t = 0
    return this.frames.map((f, i) => {
      const out = { ...f, timestampMs: Math.round(t * 100) / 100 }
      t += deltasMs[i % deltasMs.length]
      return out
    })
  }
}
