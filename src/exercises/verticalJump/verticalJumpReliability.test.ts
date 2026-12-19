import { describe, expect, it } from 'vitest'
import {
  BLAZEPOSE,
  RepOutcome,
  ViewpointKind,
  type Point3D,
  type PoseFrameInput,
} from '../types'
import { STANDARD_GRAVITY_M_S2, computeJumpHeightCmFromFlightMs } from './jumpPhysics'
import { verticalJumpExerciseModule } from './verticalJumpExerciseModule'
import { VerticalJumpFeatureExtractor } from './verticalJumpFeatureExtractor'
import { DEFAULT_VERTICAL_JUMP_PROTOCOL } from './verticalJumpProtocol'
import {
  classifyVerticalJumpViewpoint,
  evaluateVerticalJumpReadinessDetailed,
} from './verticalJumpReadiness'
import { VerticalJumpStateMachine } from './verticalJumpStateMachine'
import {
  BilateralTakeoffQuality,
  VerticalJumpPhase,
  VerticalJumpReasonCode,
  type VerticalJumpAttemptRecord,
} from './verticalJumpTypes'
import { analyzeUploadedVerticalJumpSequence } from './verticalJumpUploadedAnalyzer'

interface Vec3 {
  x: number
  y: number
  z: number
}

interface Real3DJumpPoseParams {
  timestampMs: number
  /** Camera yaw relative to pure sagittal side view: 0 = side, 35-45 = diagonal, 90 = frontal. */
  yawDeg?: number
  frameWidth?: number
  frameHeight?: number
  standingBodyHeightNorm?: number
  floorY?: number
  /** Bilateral stance width (m). */
  stanceWidthM?: number
  shoulderWidthM?: number
  kneeAngleDeg?: number
  trunkLeanDeg?: number
  /** Foot plantarflexion angle (0 = flat foot, 55 = pointed toes during takeoff/flight). */
  plantarflexDeg?: number
  leftFootLiftM?: number
  rightFootLiftM?: number
  heelOnlyLiftM?: number
  tuckFraction?: number
  dxBodyHeights?: number
  coreVis?: number
  noseVis?: number
  shoulderVis?: number
  hipVis?: number
  leftKneeVis?: number
  rightKneeVis?: number
  leftAnkleVis?: number
  rightAnkleVis?: number
  footVis?: number
  clipUpperAtTop?: boolean
  markerShiftX?: number
}

const ATHLETE_HEIGHT_M = 1.61
const THIGH_LEN_M = 0.43
const SHIN_LEN_M = 0.43
const TORSO_LEN_M = 0.50
const HEAD_OFFSET_M = 0.19
const ANKLE_HEIGHT_M = 0.06
const HEEL_OFFSET_M = -0.05
const TOE_OFFSET_M = 0.17

function degToRad(d: number): number {
  return (d * Math.PI) / 180
}

function emptyTelemetry() {
  return {
    activeDelegate: 'CPU' as const,
    measuredFps: 30,
    meanInferenceMs: 25,
    p95InferenceMs: 32,
    processedFrames: 0,
    poseDetectedFrames: 0,
    trackingAvailabilityPct: 100,
  }
}

/**
 * Projects an articulated 3D vertical-jump skeleton at arbitrary camera yaw (0° side .. 90° frontal)
 * with realistic crouch shortening, forward trunk lean, and ankle plantarflexion.
 */
function build3DJumpPoseFrame(params: Real3DJumpPoseParams): PoseFrameInput {
  const {
    timestampMs,
    yawDeg = 40,
    frameWidth = 1280,
    frameHeight = 720,
    standingBodyHeightNorm = 0.52,
    floorY = 0.86,
    stanceWidthM = 0.34,
    shoulderWidthM = 0.42,
    kneeAngleDeg = 176,
    trunkLeanDeg = 0,
    plantarflexDeg = 0,
    leftFootLiftM = 0,
    rightFootLiftM = 0,
    heelOnlyLiftM = 0,
    tuckFraction = 0,
    dxBodyHeights = 0,
    coreVis = 0.97,
    noseVis = coreVis,
    shoulderVis = coreVis,
    hipVis = coreVis,
    leftKneeVis = coreVis,
    rightKneeVis = coreVis,
    leftAnkleVis = coreVis,
    rightAnkleVis = coreVis,
    footVis = coreVis,
    clipUpperAtTop = false,
    markerShiftX = 0,
  } = params

  const aspect = frameWidth / frameHeight
  const mToNormY = standingBodyHeightNorm / ATHLETE_HEIGHT_M
  const yaw = degToRad(yawDeg)
  const cosYaw = Math.cos(yaw)
  const sinYaw = Math.sin(yaw)

  const project = (v: Vec3, visibility: number): Point3D => {
    const rx = v.x * cosYaw + v.z * sinYaw
    const x = 0.5 + ((rx * mToNormY) / aspect) + dxBodyHeights * (standingBodyHeightNorm / aspect) + markerShiftX
    const y = floorY - v.y * mToNormY
    const z = (-v.x * sinYaw + v.z * cosYaw) * mToNormY
    return { x, y, z, visibility }
  }

  const bendRad = Math.max(0, degToRad(180 - kneeAngleDeg))
  const shinTilt = bendRad * 0.44
  const thighTilt = bendRad * 0.56 + tuckFraction * 0.42
  const pfRad = degToRad(plantarflexDeg)

  const buildLeg = (sideSign: -1 | 1, liftM: number) => {
    const z = sideSign * stanceWidthM * 0.5
    const soleY = liftM
    const ankleY = soleY + ANKLE_HEIGHT_M + heelOnlyLiftM
    const toeX = TOE_OFFSET_M * Math.cos(pfRad)
    const toeY = soleY + (plantarflexDeg > 0 ? Math.max(0, ANKLE_HEIGHT_M - TOE_OFFSET_M * Math.sin(pfRad)) : 0)
    const heelX = HEEL_OFFSET_M * Math.cos(pfRad)
    const heelY = soleY + heelOnlyLiftM + Math.max(0, -HEEL_OFFSET_M * Math.sin(pfRad))

    const ankle: Vec3 = { x: 0, y: ankleY, z }
    const toe: Vec3 = { x: toeX, y: plantarflexDeg > 0 ? soleY : toeY, z }
    const heel: Vec3 = { x: heelX, y: heelY, z }
    const knee: Vec3 = {
      x: ankle.x + Math.sin(shinTilt) * SHIN_LEN_M,
      y: ankle.y + Math.cos(shinTilt) * SHIN_LEN_M,
      z,
    }
    const hip: Vec3 = {
      x: knee.x - Math.sin(thighTilt) * THIGH_LEN_M,
      y: knee.y + Math.cos(thighTilt) * THIGH_LEN_M,
      z,
    }
    return { ankle, toe, heel, knee, hip }
  }

  const left = buildLeg(-1, leftFootLiftM)
  const right = buildLeg(1, rightFootLiftM)
  const hipMid: Vec3 = {
    x: (left.hip.x + right.hip.x) * 0.5,
    y: Math.min(left.hip.y, right.hip.y),
    z: 0,
  }

  const torsoRad = degToRad(trunkLeanDeg)
  const shoulderMid: Vec3 = {
    x: hipMid.x + Math.sin(torsoRad) * TORSO_LEN_M,
    y: hipMid.y + Math.cos(torsoRad) * TORSO_LEN_M,
    z: 0,
  }
  const ls: Vec3 = { ...shoulderMid, z: -shoulderWidthM * 0.5 }
  const rs: Vec3 = { ...shoulderMid, z: shoulderWidthM * 0.5 }
  const nose: Vec3 = {
    x: shoulderMid.x + Math.sin(torsoRad) * HEAD_OFFSET_M + 0.03,
    y: shoulderMid.y + Math.cos(torsoRad) * HEAD_OFFSET_M,
    z: 0,
  }

  const landmarks: Point3D[] = Array.from({ length: 33 }, () => project(hipMid, 0.1))
  const rawNose = project(nose, noseVis)
  const rawLs = project(ls, shoulderVis)
  const rawRs = project(rs, shoulderVis)

  landmarks[BLAZEPOSE.NOSE] =
    clipUpperAtTop && rawNose.y <= 0.02 ? { ...rawNose, visibility: 0.05 } : rawNose
  landmarks[BLAZEPOSE.LEFT_SHOULDER] =
    clipUpperAtTop && rawLs.y <= 0.04 ? { ...rawLs, visibility: 0.06 } : rawLs
  landmarks[BLAZEPOSE.RIGHT_SHOULDER] =
    clipUpperAtTop && rawRs.y <= 0.04 ? { ...rawRs, visibility: 0.06 } : rawRs
  landmarks[BLAZEPOSE.LEFT_HIP] = project({ ...left.hip, y: hipMid.y }, hipVis)
  landmarks[BLAZEPOSE.RIGHT_HIP] = project({ ...right.hip, y: hipMid.y }, hipVis)
  landmarks[BLAZEPOSE.LEFT_KNEE] = project(left.knee, leftKneeVis)
  landmarks[BLAZEPOSE.RIGHT_KNEE] = project(right.knee, rightKneeVis)
  landmarks[BLAZEPOSE.LEFT_ANKLE] = project(left.ankle, leftAnkleVis)
  landmarks[BLAZEPOSE.RIGHT_ANKLE] = project(right.ankle, rightAnkleVis)
  landmarks[29] = project(left.heel, footVis)
  landmarks[30] = project(right.heel, footVis)
  landmarks[31] = project(left.toe, footVis)
  landmarks[32] = project(right.toe, footVis)

  return {
    timestampMs,
    landmarks,
    allPosesLandmarks: [landmarks],
    frameWidth,
    frameHeight,
    frameLuma: 132,
  }
}

class Real3DJumpTimeline {
  readonly frames: PoseFrameInput[] = []
  private currentMs = 0
  private readonly dtMs: number
  private readonly base: Partial<Real3DJumpPoseParams>

  constructor(fps = 30, base: Partial<Real3DJumpPoseParams> = {}) {
    this.dtMs = 1000 / fps
    this.base = base
  }

  push(overrides: Partial<Real3DJumpPoseParams> = {}, dtMs = this.dtMs): this {
    this.frames.push(
      build3DJumpPoseFrame({
        ...this.base,
        ...overrides,
        timestampMs: Math.round(this.currentMs * 100) / 100,
      }),
    )
    this.currentMs += dtMs
    return this
  }

  stand(durationMs: number, overrides: Partial<Real3DJumpPoseParams> = {}): this {
    const end = this.currentMs + durationMs
    while (this.currentMs < end - 0.1) {
      this.push(overrides)
    }
    return this
  }

  jump(opts: {
    heightCm: number
    countermoveMs?: number
    countermoveKneeDeg?: number
    countermoveTrunkLeanDeg?: number
    takeoffPlantarflexDeg?: number
    landingAbsorbMs?: number
    yawOverrideFn?: (stage: 'prep' | 'flight' | 'landing', p: number) => number
    frameOverrideFn?: (
      stage: 'prep' | 'flight' | 'landing',
      p: number,
      elapsedInStageMs: number,
    ) => Partial<Real3DJumpPoseParams>
    takeoffStaggerMs?: number
    tuckKneeDeg?: number
    horizontalDriftRatio?: number
    touchdownKneeDeg?: number
  }): this {
    const {
      heightCm,
      countermoveMs = 460,
      countermoveKneeDeg = 92,
      countermoveTrunkLeanDeg = 38,
      takeoffPlantarflexDeg = 50,
      landingAbsorbMs = 340,
      yawOverrideFn,
      frameOverrideFn,
      takeoffStaggerMs = 0,
      tuckKneeDeg = 172,
      horizontalDriftRatio = 0,
      touchdownKneeDeg = 172,
    } = opts

    const hM = heightCm / 100
    const v0 = Math.sqrt(2 * STANDARD_GRAVITY_M_S2 * hM)
    const flightSec = (2 * v0) / STANDARD_GRAVITY_M_S2
    const flightMs = flightSec * 1000

    const prepStart = this.currentMs
    while (this.currentMs < prepStart + countermoveMs - 0.1) {
      const elapsed = this.currentMs - prepStart
      const p = elapsed / countermoveMs
      const dip = Math.sin(p * Math.PI)
      const knee = 176 - (176 - countermoveKneeDeg) * dip
      const lean = countermoveTrunkLeanDeg * dip
      const pf = p > 0.78 ? ((p - 0.78) / 0.22) * takeoffPlantarflexDeg : 0
      this.push({
        kneeAngleDeg: knee,
        trunkLeanDeg: lean,
        plantarflexDeg: pf,
        ...(yawOverrideFn ? { yawDeg: yawOverrideFn('prep', p) } : {}),
        ...(frameOverrideFn ? frameOverrideFn('prep', p, elapsed) : {}),
      })
    }

    const flightStart = this.currentMs
    const totalFlightMs = flightMs + takeoffStaggerMs
    while (this.currentMs < flightStart + totalFlightMs - 0.1) {
      const elapsed = this.currentMs - flightStart
      const tL = elapsed / 1000
      const tR = (elapsed - takeoffStaggerMs) / 1000
      const yL =
        tL >= 0 && tL <= flightSec
          ? Math.max(0, v0 * tL - 0.5 * STANDARD_GRAVITY_M_S2 * tL * tL)
          : 0
      const yR =
        tR >= 0 && tR <= flightSec
          ? Math.max(0, v0 * tR - 0.5 * STANDARD_GRAVITY_M_S2 * tR * tR)
          : 0
      const p = elapsed / Math.max(1, totalFlightMs)
      const knee =
        p < 0.7
          ? 176 - (176 - tuckKneeDeg) * Math.sin((p / 0.7) * Math.PI)
          : 176 - (176 - touchdownKneeDeg) * ((p - 0.7) / 0.3)
      this.push({
        leftFootLiftM: yL,
        rightFootLiftM: yR,
        kneeAngleDeg: knee,
        trunkLeanDeg: 4 * Math.sin(p * Math.PI),
        plantarflexDeg: takeoffPlantarflexDeg * Math.sin(p * Math.PI),
        tuckFraction: tuckKneeDeg < 130 ? Math.sin(p * Math.PI) : 0,
        dxBodyHeights: horizontalDriftRatio * p,
        ...(yawOverrideFn ? { yawDeg: yawOverrideFn('flight', p) } : {}),
        ...(frameOverrideFn ? frameOverrideFn('flight', p, elapsed) : {}),
      })
    }

    const landStart = this.currentMs
    while (this.currentMs < landStart + landingAbsorbMs - 0.1) {
      const elapsed = this.currentMs - landStart
      const p = elapsed / landingAbsorbMs
      const effKnee =
        p < 0.35
          ? touchdownKneeDeg + (134 - touchdownKneeDeg) * (p / 0.35)
          : 134 + (176 - 134) * ((p - 0.35) / 0.65)
      this.push({
        kneeAngleDeg: effKnee,
        trunkLeanDeg: 18 * Math.sin(p * Math.PI),
        dxBodyHeights: horizontalDriftRatio,
        ...(yawOverrideFn ? { yawDeg: yawOverrideFn('landing', p) } : {}),
        ...(frameOverrideFn ? frameOverrideFn('landing', p, elapsed) : {}),
      })
    }
    return this
  }

  calfRaise(durationMs = 950, peakHeelLiftM = 0.09): this {
    const start = this.currentMs
    while (this.currentMs < start + durationMs - 0.1) {
      const p = (this.currentMs - start) / durationMs
      this.push({ heelOnlyLiftM: peakHeelLiftM * Math.sin(p * Math.PI), kneeAngleDeg: 176 })
    }
    return this
  }

  kneeBendNoTakeoff(durationMs = 1100, minKneeDeg = 108): this {
    const start = this.currentMs
    while (this.currentMs < start + durationMs - 0.1) {
      const p = (this.currentMs - start) / durationMs
      this.push({
        kneeAngleDeg: 176 - (176 - minKneeDeg) * Math.sin(p * Math.PI),
        trunkLeanDeg: 26 * Math.sin(p * Math.PI),
      })
    }
    return this
  }

  singleFootHop(durationMs = 600, liftM = 0.25): this {
    const start = this.currentMs
    while (this.currentMs < start + durationMs - 0.1) {
      const p = (this.currentMs - start) / durationMs
      this.push({ leftFootLiftM: liftM * Math.sin(p * Math.PI), rightFootLiftM: 0, kneeAngleDeg: 162 })
    }
    return this
  }
}

function runLive(frames: readonly PoseFrameInput[]) {
  const fsm = new VerticalJumpStateMachine(DEFAULT_VERTICAL_JUMP_PROTOCOL)
  const events: VerticalJumpAttemptRecord[] = []
  const pausedReasons: (string | null)[] = []
  const viewpoints: ViewpointKind[] = []
  for (const frame of frames) {
    const step = fsm.update(frame)
    pausedReasons.push(step.trackingPausedReason)
    viewpoints.push(step.measurements.viewpoint)
    if (step.event) events.push(step.event)
  }
  return { fsm, events, pausedReasons, viewpoints }
}

describe('Phase 5.1 — Vertical Jump real-world reliability regressions', () => {
  it('1. keeps 35° and 45° diagonal views stable through deep crouch, lean, and plantarflexion takeoff', () => {
    for (const yawDeg of [35, 45]) {
      // Wider realistic athletic stance + deep crouch (92° knee, 38° lean, 50° plantarflexion).
      const tl = new Real3DJumpTimeline(30, {
        yawDeg,
        stanceWidthM: 0.46,
        shoulderWidthM: 0.44,
      })
        .stand(1100)
        .jump({
          heightCm: 42,
          countermoveMs: 500,
          countermoveKneeDeg: 92,
          countermoveTrunkLeanDeg: 38,
          takeoffPlantarflexDeg: 50,
        })
        .stand(900)

      // Confirm at 45° deep crouch + lean + plantarflexion the uncalibrated instantaneous
      // classifier WOULD falsely flip to FRONTAL due to compressed refSpan.
      if (yawDeg === 45) {
        const crouchFrame = build3DJumpPoseFrame({
          timestampMs: 1350,
          yawDeg,
          stanceWidthM: 0.46,
          shoulderWidthM: 0.44,
          kneeAngleDeg: 85,
          trunkLeanDeg: 42,
          plantarflexDeg: 50,
        })
        const uncalibratedVp = classifyVerticalJumpViewpoint(
          crouchFrame.landmarks,
          1280 / 720,
          DEFAULT_VERTICAL_JUMP_PROTOCOL,
        )
        expect(uncalibratedVp.viewpoint).toBe(ViewpointKind.FRONTAL)
      }

      const live = runLive(tl.frames)
      expect(live.fsm.getBaseline()?.viewpoint).toBe(ViewpointKind.DIAGONAL)
      expect(live.viewpoints.slice(33)).not.toContain(ViewpointKind.FRONTAL)
      expect(live.pausedReasons).not.toContain('LOW_CONFIDENCE')
      expect(live.events).toHaveLength(1)
      const ev = live.events[0]
      expect(ev.outcome).toBe(RepOutcome.ACCEPTED_REP)
      expect(ev.reasonCode).toBe(VerticalJumpReasonCode.VALID_VERTICAL_JUMP)
      expect(ev.bilateralTakeoff).toBe(BilateralTakeoffQuality.BILATERAL_SYNC)
      expect(ev.limitingFactors).toContain('DIAGONAL_VIEW')
      expect(ev.takeoffTimestampMs).not.toBeNull()
      expect(ev.landingTimestampMs).not.toBeNull()
      const expectedCm = computeJumpHeightCmFromFlightMs(ev.flightDurationMs!)!
      expect(ev.estimatedHeightCm!).toBeCloseTo(expectedCm, 0)
      expect(Math.abs(ev.estimatedHeightCm! - 42)).toBeLessThanOrEqual(6)

      // Uploaded-video analyzer (STANDING_LEAD_IN) must match live exactly.
      const upload = analyzeUploadedVerticalJumpSequence(
        tl.frames,
        {
          fileName: `diag-${yawDeg}.mp4`,
          videoDurationMs: tl.frames[tl.frames.length - 1].timestampMs,
          telemetry: emptyTelemetry(),
        },
        DEFAULT_VERTICAL_JUMP_PROTOCOL,
      )
      expect(upload.report.analysisStatus).toBe('COMPLETED')
      expect(upload.report.calibrationMode).toBe('STANDING_LEAD_IN')
      expect(upload.attempts).toHaveLength(1)
      expect(upload.attempts[0].outcome).toBe(RepOutcome.ACCEPTED_REP)
      expect(upload.attempts[0].reasonCode).toBe(VerticalJumpReasonCode.VALID_VERTICAL_JUMP)
      expect(upload.attempts[0].estimatedHeightCm).toBe(ev.estimatedHeightCm)
    }
  })

  it('2. accepts a high jump when nose and shoulders clip the top edge while lower body stays reliable', () => {
    // Standing noseY = 0.86 - 0.66 = 0.20 (>= 0.18 strict pre-calibration headroom!).
    // During a 68 cm jump, liftNorm = 0.279 => noseY ≈ -0.079, shoulderY ≈ -0.001, vis = 0.05..0.06.
    const tl = new Real3DJumpTimeline(30, {
      yawDeg: 10,
      standingBodyHeightNorm: 0.66,
      floorY: 0.86,
      stanceWidthM: 0.26,
      shoulderWidthM: 0.40,
    })
      .stand(1100)
      .jump({
        heightCm: 68,
        countermoveMs: 420,
        countermoveKneeDeg: 112,
        countermoveTrunkLeanDeg: 24,
        frameOverrideFn: (stage) =>
          stage === 'flight' ? { clipUpperAtTop: true } : {},
      })
      .stand(900)

    const clippedFrames = tl.frames.filter(
      (f) => f.landmarks[BLAZEPOSE.NOSE].y < 0 && f.landmarks[BLAZEPOSE.LEFT_SHOULDER].visibility! < 0.2,
    )
    expect(clippedFrames.length).toBeGreaterThanOrEqual(6)

    // Pre-calibration strict headroom gate MUST still reject tight standing headroom.
    const tightStanding = build3DJumpPoseFrame({
      timestampMs: 0,
      yawDeg: 10,
      standingBodyHeightNorm: 0.66,
      floorY: 0.78, // noseY = 0.12 < 0.18
    })
    const tightDetail = evaluateVerticalJumpReadinessDetailed(
      tightStanding,
      DEFAULT_VERTICAL_JUMP_PROTOCOL,
    )
    expect(tightDetail.readiness.allPassed).toBe(false)
    expect(tightDetail.calibrationBlockReason).toBe('INSUFFICIENT_HEADROOM')

    const live = runLive(tl.frames)
    expect(live.events).toHaveLength(1)
    const ev = live.events[0]
    expect(ev.outcome).toBe(RepOutcome.ACCEPTED_REP)
    expect(ev.reasonCode).toBe(VerticalJumpReasonCode.VALID_VERTICAL_JUMP)
    expect(ev.takeoffTimestampMs).not.toBeNull()
    expect(ev.landingTimestampMs).not.toBeNull()
    expect(ev.evidence?.takeoffPose?.length).toBeGreaterThanOrEqual(9)
    expect(ev.evidence?.landingPose?.length).toBeGreaterThanOrEqual(9)
    expect(Math.abs(ev.estimatedHeightCm! - 68)).toBeLessThanOrEqual(7)
  })

  it('3. keeps genuine ankle, knee, or upper-clip + lower-body occlusion unscored', () => {
    const cases: { name: string; override: Partial<Real3DJumpPoseParams> }[] = [
      { name: 'unilateral ankle occlusion', override: { leftAnkleVis: 0.12 } },
      { name: 'unilateral knee occlusion', override: { rightKneeVis: 0.12 } },
      { name: 'bilateral foot/ankle occlusion', override: { leftAnkleVis: 0.1, rightAnkleVis: 0.1, footVis: 0.1 } },
      {
        name: 'upper clip combined with ankle occlusion',
        override: { clipUpperAtTop: true, leftAnkleVis: 0.14 },
      },
    ]

    for (const tc of cases) {
      const tl = new Real3DJumpTimeline(30, {
        yawDeg: 10,
        standingBodyHeightNorm: 0.66,
        floorY: 0.86,
      })
        .stand(1000)
        .jump({
          heightCm: 52,
          countermoveKneeDeg: 118,
          frameOverrideFn: (stage, _p, elapsed) =>
            stage === 'flight' && elapsed >= 120 && elapsed <= 340 ? tc.override : {},
        })
        .stand(800)

      const live = runLive(tl.frames)
      const unscored = live.events.find((e) => e.outcome === RepOutcome.UNSCORED_TRACKING_LOSS)
      expect(unscored, tc.name).toBeDefined()
      expect(unscored!.reasonCode, tc.name).toBe(VerticalJumpReasonCode.TRACKING_LOSS_ABORT)
      expect(unscored!.evidence?.unscoredReason, tc.name).toBe('LOW_CONFIDENCE')
      expect(unscored!.estimatedHeightCm, tc.name).toBeNull()
      expect(unscored!.landingTimestampMs, tc.name).toBeNull()
      expect(unscored!.apexTimestampMs, tc.name).toBeNull()
    }
  })

  it('4. handles genuine camera viewpoint shifts safely without mislabeling as LOW_CONFIDENCE', () => {
    // 4a. Rotate from DIAGONAL (40°) to genuine FRONTAL (90°, wide shoulders & narrow foot profile) mid-attempt.
    const tlToFrontal = new Real3DJumpTimeline(30, {
      yawDeg: 40,
      stanceWidthM: 0.42,
      shoulderWidthM: 0.50,
    })
      .stand(1100)
      .jump({
        heightCm: 40,
        countermoveMs: 560,
        countermoveKneeDeg: 116,
        frameOverrideFn: (stage, p) =>
          stage === 'prep' && p >= 0.2 ? { yawDeg: 90, stanceWidthM: 0.52, shoulderWidthM: 0.52 } : {},
      })
      .stand(800, { yawDeg: 90, stanceWidthM: 0.52, shoulderWidthM: 0.52 })

    const liveFrontal = runLive(tlToFrontal.frames)
    expect(liveFrontal.viewpoints).toContain(ViewpointKind.FRONTAL)
    expect(liveFrontal.pausedReasons).not.toContain('LOW_CONFIDENCE')
    const abortEv = liveFrontal.events.find((e) => e.outcome === RepOutcome.UNSCORED_TRACKING_LOSS)
    expect(abortEv).toBeDefined()
    expect(abortEv!.reasonCode).toBe(VerticalJumpReasonCode.TRACKING_LOSS_ABORT)
    expect(abortEv!.evidence?.unscoredReason).not.toBe('LOW_CONFIDENCE')
    expect(abortEv!.evidence?.unscoredReason).toBe('OUT_OF_FRAME')
    expect(abortEv!.estimatedHeightCm).toBeNull()

    // Also verify standing rotation to FRONTAL updates calibrationBlockReason honestly.
    const standFsm = new VerticalJumpStateMachine(DEFAULT_VERTICAL_JUMP_PROTOCOL)
    const tlStand = new Real3DJumpTimeline(30, {
      yawDeg: 40,
      stanceWidthM: 0.42,
      shoulderWidthM: 0.50,
    })
      .stand(1100)
      .stand(400, { yawDeg: 90, stanceWidthM: 0.52, shoulderWidthM: 0.52 })
    let lastStep = standFsm.update(tlStand.frames[0])
    for (let i = 1; i < tlStand.frames.length; i += 1) {
      lastStep = standFsm.update(tlStand.frames[i])
    }
    expect(lastStep.measurements.viewpoint).toBe(ViewpointKind.FRONTAL)
    expect(lastStep.measurements.calibrationBlockReason).toBe('FRONTAL_VIEW_UNSUITABLE')
    expect(lastStep.trackingPausedReason).toBe('OUT_OF_FRAME')

    // 4b. Genuine SIDE -> DIAGONAL shift mid-attempt updates viewpoint and attaches DIAGONAL_VIEW limiting factor.
    const tlSideToDiag = new Real3DJumpTimeline(30, {
      yawDeg: 5,
      stanceWidthM: 0.36,
      shoulderWidthM: 0.44,
    })
      .stand(1100)
      .jump({
        heightCm: 40,
        countermoveMs: 420,
        countermoveKneeDeg: 112,
        frameOverrideFn: (stage, p) =>
          stage === 'flight' && p >= 0.15 ? { yawDeg: 42 } : {},
      })
      .stand(900, { yawDeg: 42 })

    const liveSideToDiag = runLive(tlSideToDiag.frames)
    expect(liveSideToDiag.fsm.getBaseline()?.viewpoint).toBe(ViewpointKind.SIDE)
    expect(liveSideToDiag.events).toHaveLength(1)
    expect(liveSideToDiag.events[0].outcome).toBe(RepOutcome.ACCEPTED_REP)
    expect(liveSideToDiag.events[0].viewpoint).toBe(ViewpointKind.DIAGONAL)
    expect(liveSideToDiag.events[0].limitingFactors).toContain('DIAGONAL_VIEW')
  })

  it('5. captures exact pause-onset timestamp and matching faultPose (never bridge-expiry pose)', () => {
    const tl = new Real3DJumpTimeline(30, { yawDeg: 15 }).stand(1100)
    // Enter PREPARATION cleanly with knee bend.
    for (let i = 0; i < 4; i += 1) {
      tl.push({ kneeAngleDeg: 120, trunkLeanDeg: 22 })
    }

    const onsetIdx = tl.frames.length
    const onsetFrame = build3DJumpPoseFrame({
      timestampMs: Math.round((tl.frames[tl.frames.length - 1].timestampMs + 33.33) * 100) / 100,
      yawDeg: 15,
      kneeAngleDeg: 120,
      trunkLeanDeg: 22,
      leftAnkleVis: 0.12, // triggers LOW_CONFIDENCE pause onset
      markerShiftX: 0.04,
    })
    const expectedOnsetNoseX = Math.round(onsetFrame.landmarks[BLAZEPOSE.NOSE].x * 1000) / 1000
    const expectedOnsetAnkleVis = Math.round(onsetFrame.landmarks[BLAZEPOSE.LEFT_ANKLE].visibility! * 1000) / 1000

    const fsm = new VerticalJumpStateMachine(DEFAULT_VERTICAL_JUMP_PROTOCOL)
    for (const f of tl.frames) {
      fsm.update(f)
    }
    expect(fsm.getPhase()).toBe(VerticalJumpPhase.PREPARATION)

    const onsetStep = fsm.update(onsetFrame)
    expect(onsetStep.phase).toBe(VerticalJumpPhase.PAUSED_UNCERTAIN)

    // Subsequent bridge frames carry a visibly different markerShiftX so mismatch would be caught immediately.
    let abortEvent: VerticalJumpAttemptRecord | null = null
    let expiryTs = onsetFrame.timestampMs
    let ts = onsetFrame.timestampMs
    for (let i = 1; i <= 12; i += 1) {
      ts = Math.round((ts + 33.33) * 100) / 100
      const bridgeFrame = build3DJumpPoseFrame({
        timestampMs: ts,
        yawDeg: 15,
        kneeAngleDeg: 112,
        trunkLeanDeg: 30,
        leftAnkleVis: 0.12,
        markerShiftX: 0.16,
      })
      const step = fsm.update(bridgeFrame)
      if (step.event) {
        abortEvent = step.event
        expiryTs = ts
        break
      }
    }

    expect(abortEvent).not.toBeNull()
    expect(abortEvent!.outcome).toBe(RepOutcome.UNSCORED_TRACKING_LOSS)
    expect(abortEvent!.evidence?.faultTimestampMs).toBe(onsetFrame.timestampMs)
    expect(abortEvent!.evidence?.trackingLossEndTimestampMs).toBe(expiryTs)
    const faultNose = abortEvent!.evidence?.faultPose?.find((j) => j.idx === BLAZEPOSE.NOSE)
    const faultLeftAnkle = abortEvent!.evidence?.faultPose?.find((j) => j.idx === BLAZEPOSE.LEFT_ANKLE)
    expect(faultNose?.x).toBe(expectedOnsetNoseX)
    expect(faultLeftAnkle?.vis).toBe(expectedOnsetAnkleVis)
    expect(onsetIdx).toBeGreaterThan(0)

    // When pause onset has 0 detected landmarks, faultPose must stay null even if expiry frame has landmarks.
    const emptyOnsetFsm = new VerticalJumpStateMachine(DEFAULT_VERTICAL_JUMP_PROTOCOL)
    for (const f of tl.frames) {
      emptyOnsetFsm.update(f)
    }
    const emptyTs = Math.round((tl.frames[tl.frames.length - 1].timestampMs + 33.33) * 100) / 100
    emptyOnsetFsm.update({
      timestampMs: emptyTs,
      landmarks: [],
      allPosesLandmarks: [],
      frameWidth: 1280,
      frameHeight: 720,
      frameLuma: 132,
    })
    let emptyAbort: VerticalJumpAttemptRecord | null = null
    let t2 = emptyTs
    for (let i = 1; i <= 12; i += 1) {
      t2 = Math.round((t2 + 33.33) * 100) / 100
      const step = emptyOnsetFsm.update(
        build3DJumpPoseFrame({
          timestampMs: t2,
          yawDeg: 15,
          leftAnkleVis: 0.12,
          markerShiftX: 0.18,
        }),
      )
      if (step.event) {
        emptyAbort = step.event
        break
      }
    }
    expect(emptyAbort).not.toBeNull()
    expect(emptyAbort!.evidence?.faultTimestampMs).toBe(emptyTs)
    expect(emptyAbort!.evidence?.faultPose).toBeNull()
  })

  it('6. preserves existing movement-fault rejections and live/uploaded parity across 3D diagonal sequences', () => {
    const calf = runLive(new Real3DJumpTimeline(30, { yawDeg: 35 }).stand(1100).calfRaise().stand(700).frames)
    expect(calf.events).toHaveLength(1)
    expect(calf.events[0].outcome).toBe(RepOutcome.REJECTED_REP)
    expect(calf.events[0].reasonCode).toBe(VerticalJumpReasonCode.CALF_RAISE_NO_TAKEOFF)

    const bend = runLive(new Real3DJumpTimeline(30, { yawDeg: 40 }).stand(1100).kneeBendNoTakeoff().stand(700).frames)
    expect(bend.events).toHaveLength(1)
    expect(bend.events[0].outcome).toBe(RepOutcome.REJECTED_REP)
    expect(bend.events[0].reasonCode).toBe(VerticalJumpReasonCode.KNEE_BEND_NO_TAKEOFF)

    const hop = runLive(new Real3DJumpTimeline(30, { yawDeg: 10 }).stand(1100).singleFootHop().stand(700).frames)
    expect(hop.events).toHaveLength(1)
    expect(hop.events[0].outcome).toBe(RepOutcome.REJECTED_REP)
    expect(hop.events[0].reasonCode).toBe(VerticalJumpReasonCode.SINGLE_FOOT_HOP)

    const tuck = runLive(
      new Real3DJumpTimeline(30, { yawDeg: 20 })
        .stand(1100)
        .jump({ heightCm: 42, countermoveKneeDeg: 120, tuckKneeDeg: 78 })
        .stand(800).frames,
    )
    expect(tuck.events).toHaveLength(1)
    expect(tuck.events[0].reasonCode).toBe(VerticalJumpReasonCode.TUCK_JUMP)

    const uneven = runLive(
      new Real3DJumpTimeline(30, { yawDeg: 20 })
        .stand(1100)
        .jump({ heightCm: 40, countermoveKneeDeg: 120, takeoffStaggerMs: 135 })
        .stand(800).frames,
    )
    expect(uneven.events).toHaveLength(1)
    expect(uneven.events[0].reasonCode).toBe(VerticalJumpReasonCode.UNEVEN_TAKEOFF)

    const drift = runLive(
      new Real3DJumpTimeline(30, { yawDeg: 20 })
        .stand(1100)
        .jump({ heightCm: 40, countermoveKneeDeg: 120, horizontalDriftRatio: 0.42 })
        .stand(800).frames,
    )
    expect(drift.events).toHaveLength(1)
    expect(drift.events[0].reasonCode).toBe(VerticalJumpReasonCode.EXCESSIVE_HORIZONTAL_DRIFT)

    const asym = runLive(
      new Real3DJumpTimeline(30, { yawDeg: 20 })
        .stand(1100)
        .jump({ heightCm: 40, countermoveKneeDeg: 120, touchdownKneeDeg: 110 })
        .stand(800).frames,
    )
    expect(asym.events).toHaveLength(1)
    expect(asym.events[0].reasonCode).toBe(VerticalJumpReasonCode.UNEQUAL_TAKEOFF_LANDING_POSTURE)

    // Direct feature-extractor sanity check confirming bilateral lower-body occlusion sets usable=false.
    const extractor = new VerticalJumpFeatureExtractor(DEFAULT_VERTICAL_JUMP_PROTOCOL)
    const occFrame = build3DJumpPoseFrame({ timestampMs: 100, yawDeg: 40, leftKneeVis: 0.12 })
    const f = extractor.update(occFrame, null, 0)
    expect(f.feetVisible).toBe(false)
    expect(f.usable).toBe(false)

    // Live vs uploaded module parity on a mixed diagonal sequence.
    const mixed = new Real3DJumpTimeline(30, { yawDeg: 40, stanceWidthM: 0.44 })
      .stand(1100)
      .jump({ heightCm: 42, countermoveMs: 480, countermoveKneeDeg: 95, countermoveTrunkLeanDeg: 35 })
      .stand(900)
      .kneeBendNoTakeoff(1000, 110)
      .stand(800)
    const liveMixed = runLive(mixed.frames)
    const upMixed = verticalJumpExerciseModule.analyzeUploadedSequence(mixed.frames, {
      fileName: 'mixed-diag.mp4',
      videoDurationMs: mixed.frames[mixed.frames.length - 1].timestampMs,
      telemetry: emptyTelemetry(),
    })
    expect(upMixed.report.analysisStatus).toBe('COMPLETED')
    expect(upMixed.attempts.map((a) => `${a.outcome}:${a.reasonCode}`)).toEqual(
      liveMixed.events.map((e) => `${e.outcome}:${e.reasonCode}`),
    )
  })
})
