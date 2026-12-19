import { BLAZEPOSE, type Point3D, type PoseFrameInput } from '../../src/exercises/types'

export type SitupSyntheticView = 'side' | 'diagonal' | 'frontal'
export type SitupSyntheticPosture = 'supine' | 'standing' | 'seated_transition'

export interface SitupFrameOptions {
  timestampMs: number
  /** 0 = flat supine, 20 = micro-crunch, 40 = partial, 60-78 = valid sit-up */
  trunkElevationDeg: number
  view?: SitupSyntheticView
  yawDeg?: number
  orientation?: 'head_left' | 'head_right'
  groundTiltDeg?: number
  posture?: SitupSyntheticPosture
  kneeBendDeg?: number
  hipLiftRatio?: number
  footLiftRatio?: number
  kneePullTuck?: number
  scale?: number
  offsetX?: number
  offsetY?: number
  leftVis?: number
  rightVis?: number
  frameLuma?: number
  frameWidth?: number
  frameHeight?: number
  extraPoses?: readonly (readonly Point3D[])[]
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

function emptyLandmarks(): Point3D[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }))
}

export function buildSitupPoseFrame(opts: SitupFrameOptions): PoseFrameInput {
  const view = opts.view ?? 'side'
  const yawDeg =
    opts.yawDeg ?? (view === 'frontal' ? 6 : view === 'diagonal' ? 50 : 88)
  const yawRad = (yawDeg * Math.PI) / 180
  const bodyDir = opts.orientation === 'head_right' ? -1 : 1
  const tiltRad = ((opts.groundTiltDeg ?? 0) * Math.PI) / 180
  const posture = opts.posture ?? 'supine'
  const scale = opts.scale ?? 1.0
  const offsetX = opts.offsetX ?? 0.5
  const offsetY = opts.offsetY ?? 0.68
  const leftVis = opts.leftVis ?? 0.95
  const rightVis = opts.rightVis ?? 0.95

  const hasDims =
    typeof opts.frameWidth === 'number' &&
    typeof opts.frameHeight === 'number' &&
    opts.frameWidth > 0 &&
    opts.frameHeight > 0
  const aspect = hasDims ? opts.frameWidth! / opts.frameHeight! : 1

  const lTorso = 0.24 * scale
  const lThigh = 0.21 * scale
  const lShin = 0.2 * scale
  const halfWidth = 0.085 * scale

  // Sagittal coordinates (x = toward feet, y = upward above floor).
  let sX: number
  let sY: number
  let hX: number
  let hY: number
  let kX: number
  let kY: number
  let aX: number
  let aY: number

  if (posture === 'standing') {
    hX = 0
    hY = lThigh + lShin
    sX = 0
    sY = hY + lTorso
    kX = 0.01 * scale
    kY = lShin
    aX = 0
    aY = 0
  } else if (posture === 'seated_transition') {
    hX = 0
    hY = 0.08 * scale
    sX = -0.05 * scale
    sY = hY + lTorso * 0.92
    kX = lThigh * 0.72
    kY = 0.16 * scale
    aX = lThigh * 0.78 + lShin * 0.6
    aY = 0
  } else {
    const kneeBendRad = (clamp(opts.kneeBendDeg ?? 90, 45, 178) * Math.PI) / 180
    const hipLift = (opts.hipLiftRatio ?? 0) * lTorso
    const footLift = (opts.footLiftRatio ?? 0) * lTorso
    const tuck = clamp(opts.kneePullTuck ?? 0, 0, 1)

    hX = 0
    hY = hipLift

    const rawSpan = Math.sqrt(
      Math.max(
        1e-4,
        lThigh * lThigh + lShin * lShin - 2 * lThigh * lShin * Math.cos(kneeBendRad),
      ),
    )
    const span = rawSpan * (1 - 0.35 * tuck)
    const maxReach = lThigh + lShin - 1e-4
    const safeSpan = clamp(span, Math.abs(lThigh - lShin) + 1e-3, maxReach)

    aX = Math.sqrt(Math.max(1e-4, safeSpan * safeSpan - (footLift - hipLift) * (footLift - hipLift))) * (1 - 0.18 * tuck)
    aY = footLift + tuck * lTorso * 0.32

    const dxHA = aX - hX
    const dyHA = aY - hY
    const dHA = clamp(Math.hypot(dxHA, dyHA), Math.abs(lThigh - lShin) + 1e-3, maxReach)
    const baseAngle = Math.atan2(dyHA, dxHA)
    const alpha = Math.acos(
      clamp((lThigh * lThigh + dHA * dHA - lShin * lShin) / (2 * lThigh * dHA), -1, 1),
    )
    kX = hX + Math.cos(baseAngle + alpha) * lThigh
    kY = hY + Math.sin(baseAngle + alpha) * lThigh

    const elevRad = (opts.trunkElevationDeg * Math.PI) / 180
    if (hipLift > 0.01 * scale && Math.abs(opts.trunkElevationDeg) < 10) {
      // Pure glute bridge: shoulders remain planted on the floor while hips elevate.
      sX = -Math.sqrt(Math.max(1e-4, lTorso * lTorso - hipLift * hipLift))
      sY = 0
    } else {
      sX = hX - Math.cos(elevRad) * lTorso
      sY = hY + Math.sin(elevRad) * lTorso
    }
  }

  const projectPoint = (xSag: number, yUp: number, zSide: number, vis: number): Point3D => {
    const pxIso = bodyDir * Math.sin(yawRad) * xSag + Math.cos(yawRad) * zSide
    const pyIso = -yUp // screen Y down

    const rx = pxIso * Math.cos(tiltRad) - pyIso * Math.sin(tiltRad)
    const ry = pxIso * Math.sin(tiltRad) + pyIso * Math.cos(tiltRad)

    return {
      x: offsetX + rx / aspect,
      y: offsetY + ry,
      z: (Math.cos(yawRad) * xSag - bodyDir * Math.sin(yawRad) * zSide) * 0.5,
      visibility: vis,
    }
  }

  const landmarks = emptyLandmarks()
  const sides = [
    {
      z: -halfWidth,
      vis: leftVis,
      s: BLAZEPOSE.LEFT_SHOULDER,
      h: BLAZEPOSE.LEFT_HIP,
      k: BLAZEPOSE.LEFT_KNEE,
      a: BLAZEPOSE.LEFT_ANKLE,
    },
    {
      z: halfWidth,
      vis: rightVis,
      s: BLAZEPOSE.RIGHT_SHOULDER,
      h: BLAZEPOSE.RIGHT_HIP,
      k: BLAZEPOSE.RIGHT_KNEE,
      a: BLAZEPOSE.RIGHT_ANKLE,
    },
  ]

  for (const side of sides) {
    landmarks[side.s] = projectPoint(sX, sY, side.z, side.vis)
    landmarks[side.h] = projectPoint(hX, hY, side.z, side.vis)
    landmarks[side.k] = projectPoint(kX, kY, side.z, side.vis)
    landmarks[side.a] = projectPoint(aX, aY, side.z, side.vis)
  }

  // Head/nose slightly beyond shoulder along torso direction.
  const tLen = Math.max(1e-4, Math.hypot(sX - hX, sY - hY))
  const noseX = sX + ((sX - hX) / tLen) * 0.07 * scale
  const noseY = sY + ((sY - hY) / tLen) * 0.07 * scale
  landmarks[BLAZEPOSE.NOSE] = projectPoint(noseX, noseY, 0, Math.max(leftVis, rightVis))

  return {
    timestampMs: opts.timestampMs,
    landmarks,
    allPosesLandmarks: opts.extraPoses ? [landmarks, ...opts.extraPoses] : [landmarks],
    frameLuma: opts.frameLuma ?? 120,
    ...(hasDims ? { frameWidth: opts.frameWidth, frameHeight: opts.frameHeight } : {}),
  }
}

export class SitupSyntheticTimeline {
  public frames: PoseFrameInput[] = []
  private t = 0
  private readonly dtMs: number

  constructor(fps = 30) {
    this.dtMs = 1000 / fps
  }

  get currentTimeMs(): number {
    return Math.round(this.t)
  }

  hold(
    durationMs: number,
    elevDeg = 0,
    opts?: Partial<SitupFrameOptions>,
  ): this {
    const count = Math.max(1, Math.round(durationMs / this.dtMs))
    for (let i = 0; i < count; i += 1) {
      this.frames.push(
        buildSitupPoseFrame({
          ...opts,
          timestampMs: Math.round(this.t),
          trunkElevationDeg: elevDeg,
        }),
      )
      this.t += this.dtMs
    }
    return this
  }

  rep(
    peakElevDeg: number,
    durationMs: number,
    opts?: Partial<SitupFrameOptions> & {
      holdTopMs?: number
      peakHipLift?: number
      peakFootLift?: number
      peakKneeKickDeg?: number
      peakKneePullTuck?: number
    },
  ): this {
    const holdTopMs = opts?.holdTopMs ?? 120
    const moveMs = Math.max(160, durationMs - holdTopMs)
    const upCount = Math.max(2, Math.round(moveMs / 2 / this.dtMs))
    const holdCount = Math.max(2, Math.round(holdTopMs / this.dtMs))
    const downCount = Math.max(2, Math.round(moveMs / 2 / this.dtMs))
    const baseKnee = opts?.kneeBendDeg ?? 90

    const pushSample = (p: number) => {
      this.frames.push(
        buildSitupPoseFrame({
          ...opts,
          timestampMs: Math.round(this.t),
          trunkElevationDeg: peakElevDeg * p,
          hipLiftRatio: (opts?.hipLiftRatio ?? 0) + (opts?.peakHipLift ?? 0) * p,
          footLiftRatio: (opts?.footLiftRatio ?? 0) + (opts?.peakFootLift ?? 0) * p,
          kneeBendDeg: baseKnee + (opts?.peakKneeKickDeg ?? 0) * p,
          kneePullTuck: (opts?.kneePullTuck ?? 0) + (opts?.peakKneePullTuck ?? 0) * p,
        }),
      )
      this.t += this.dtMs
    }

    for (let i = 1; i <= upCount; i += 1) {
      pushSample(0.5 * (1 - Math.cos((Math.PI * i) / upCount)))
    }
    for (let i = 0; i < holdCount; i += 1) {
      pushSample(1)
    }
    for (let i = 1; i <= downCount; i += 1) {
      pushSample(0.5 * (1 + Math.cos((Math.PI * i) / downCount)))
    }
    return this
  }

  segment(
    fromElevDeg: number,
    toElevDeg: number,
    durationMs: number,
    opts?: Partial<SitupFrameOptions>,
  ): this {
    const count = Math.max(1, Math.round(durationMs / this.dtMs))
    for (let i = 1; i <= count; i += 1) {
      const p = i / count
      this.frames.push(
        buildSitupPoseFrame({
          ...opts,
          timestampMs: Math.round(this.t),
          trunkElevationDeg: fromElevDeg + (toElevDeg - fromElevDeg) * p,
        }),
      )
      this.t += this.dtMs
    }
    return this
  }

  advanceTime(ms: number): this {
    this.t += ms
    return this
  }

  customFrames(count: number, builder: (idx: number, timestampMs: number) => PoseFrameInput): this {
    for (let i = 0; i < count; i += 1) {
      this.frames.push(builder(i, Math.round(this.t)))
      this.t += this.dtMs
    }
    return this
  }
}
