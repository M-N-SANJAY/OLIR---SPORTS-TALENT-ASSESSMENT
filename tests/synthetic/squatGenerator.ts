import { BLAZEPOSE, type Point3D, type PoseFrameInput } from '../../src/exercises/types'

export type SyntheticView = 'diagonal' | 'frontal' | 'side'

export interface SyntheticFrameOptions {
  timestampMs: number
  /** 0 = standing upright, 1 = parallel (thigh horizontal), 1.15 = below parallel, 0.5 = half, 0.25 = quarter */
  depthFraction: number
  view?: SyntheticView
  scale?: number
  offsetX?: number
  offsetY?: number
  leftVis?: number
  rightVis?: number
  shoulderVis?: number
  frameLuma?: number
  frameWidth?: number
  frameHeight?: number
  extraPoses?: readonly (readonly Point3D[])[]
}

function emptyLandmarks(): Point3D[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }))
}

export function buildPoseFrame(opts: SyntheticFrameOptions): PoseFrameInput {
  const view = opts.view ?? 'diagonal'
  const scale = opts.scale ?? 1.0
  const offsetX = opts.offsetX ?? 0.5
  const offsetY = opts.offsetY ?? 0.85 // ankle Y position
  const leftVis = opts.leftVis ?? 0.95
  const rightVis = opts.rightVis ?? 0.95
  const shoulderVis = opts.shoulderVis ?? 0.95
  const d = Math.max(0, Math.min(1.25, opts.depthFraction))

  const shinLen = 0.19 * scale
  const thighLen = 0.21 * scale
  const torsoLen = 0.24 * scale

  // World-space metric coordinates (meters, Y down).
  const wShin = 0.42
  const wThigh = 0.44
  const wTorso = 0.5

  // Smooth ankle dorsiflexion + hip hinge matching realistic squat kinematics.
  // At d = 0: shin angle ~ 0 deg from vertical, thigh angle ~ 0 deg -> knee ~ 176 deg.
  // At d = 1.0: thigh reaches horizontal (~88 deg), shin leans forward (~28 deg) -> knee ~ 90 deg (with forward lean).
  const shinLeanRad = 0.48 * d
  const thighTiltRad = 1.56 * d
  const torsoLeanRad = 0.45 * d

  // Construct side/sagittal coordinates first.
  const ankleZ = 0
  const kneeX_sag = Math.sin(shinLeanRad) * wShin
  const kneeY_sag = -Math.cos(shinLeanRad) * wShin
  const hipX_sag = kneeX_sag - Math.sin(thighTiltRad) * wThigh
  const hipY_sag = kneeY_sag - Math.cos(thighTiltRad) * wThigh
  const shoulderX_sag = hipX_sag + Math.sin(torsoLeanRad) * wTorso
  const shoulderY_sag = hipY_sag - Math.cos(torsoLeanRad) * wTorso

  // Image 2D projection scaled to normalized viewport coordinates.
  const hasFrameDims =
    typeof opts.frameWidth === 'number' &&
    typeof opts.frameHeight === 'number' &&
    opts.frameWidth > 0 &&
    opts.frameHeight > 0
  const aspect = hasFrameDims ? opts.frameWidth! / opts.frameHeight! : 1
  const pxScaleX = (view === 'frontal' ? 0.15 : view === 'diagonal' ? 0.65 : 1.0) / aspect
  const hipHalfWidthImg = hasFrameDims
    ? ((view === 'frontal' ? 0.052 : view === 'diagonal' ? 0.034 : 0.01) * scale) / aspect
    : (view === 'frontal' ? 0.085 : view === 'diagonal' ? 0.032 : 0.01) * scale
  const hipHalfWidthWorld = 0.11

  const imgAnkleY = offsetY
  const imgKneeX_delta = Math.sin(shinLeanRad) * shinLen * pxScaleX
  const imgKneeY = imgAnkleY - Math.cos(shinLeanRad) * shinLen
  const imgHipX_delta = imgKneeX_delta - Math.sin(thighTiltRad) * thighLen * pxScaleX
  const imgHipY = imgKneeY - Math.cos(thighTiltRad) * thighLen
  const imgShoulderX_delta = imgHipX_delta + Math.sin(torsoLeanRad) * torsoLen * pxScaleX
  const imgShoulderY = imgHipY - Math.cos(torsoLeanRad) * torsoLen

  const landmarks = emptyLandmarks()
  const worldLandmarks = emptyLandmarks()

  // Left and right sides
  const sides = [
    {
      sign: -1,
      vis: leftVis,
      s: BLAZEPOSE.LEFT_SHOULDER,
      h: BLAZEPOSE.LEFT_HIP,
      k: BLAZEPOSE.LEFT_KNEE,
      a: BLAZEPOSE.LEFT_ANKLE,
    },
    {
      sign: 1,
      vis: rightVis,
      s: BLAZEPOSE.RIGHT_SHOULDER,
      h: BLAZEPOSE.RIGHT_HIP,
      k: BLAZEPOSE.RIGHT_KNEE,
      a: BLAZEPOSE.RIGHT_ANKLE,
    },
  ]

  for (const side of sides) {
    const xBase = offsetX + side.sign * hipHalfWidthImg
    landmarks[side.a] = { x: xBase, y: imgAnkleY, z: 0, visibility: side.vis }
    landmarks[side.k] = {
      x: xBase + imgKneeX_delta + (view === 'frontal' ? side.sign * 0.012 * d * scale : 0),
      y: imgKneeY,
      z: 0,
      visibility: side.vis,
    }
    landmarks[side.h] = { x: xBase + imgHipX_delta, y: imgHipY, z: 0, visibility: side.vis }
    landmarks[side.s] = {
      x: xBase + imgShoulderX_delta,
      y: imgShoulderY,
      z: 0,
      visibility: shoulderVis,
    }

    const wx = side.sign * hipHalfWidthWorld
    if (view === 'frontal') {
      // Depth goes into Z axis in frontal view; knee tracks forward, hip travels backward.
      worldLandmarks[side.a] = { x: wx, y: 0, z: ankleZ, visibility: side.vis }
      worldLandmarks[side.k] = { x: wx, y: kneeY_sag, z: -kneeX_sag, visibility: side.vis }
      worldLandmarks[side.h] = { x: wx, y: hipY_sag, z: -hipX_sag, visibility: side.vis }
      worldLandmarks[side.s] = { x: wx, y: shoulderY_sag, z: -shoulderX_sag, visibility: shoulderVis }
    } else {
      worldLandmarks[side.a] = { x: 0, y: 0, z: wx, visibility: side.vis }
      worldLandmarks[side.k] = { x: kneeX_sag, y: kneeY_sag, z: wx, visibility: side.vis }
      worldLandmarks[side.h] = { x: hipX_sag, y: hipY_sag, z: wx, visibility: side.vis }
      worldLandmarks[side.s] = { x: shoulderX_sag, y: shoulderY_sag, z: wx, visibility: shoulderVis }
    }
  }

  landmarks[BLAZEPOSE.NOSE] = {
    x: offsetX + imgShoulderX_delta,
    y: imgShoulderY - 0.08 * scale,
    z: 0,
    visibility: shoulderVis,
  }

  return {
    timestampMs: opts.timestampMs,
    landmarks,
    worldLandmarks,
    allPosesLandmarks: opts.extraPoses ? [landmarks, ...opts.extraPoses] : [landmarks],
    frameLuma: opts.frameLuma ?? 120,
    ...(hasFrameDims ? { frameWidth: opts.frameWidth, frameHeight: opts.frameHeight } : {}),
  }
}

export class SyntheticTimeline {
  public frames: PoseFrameInput[] = []
  private t = 0
  private readonly dtMs: number

  constructor(fps = 30) {
    this.dtMs = 1000 / fps
  }

  stand(durationMs: number, opts?: Partial<SyntheticFrameOptions>): this {
    const count = Math.max(1, Math.round(durationMs / this.dtMs))
    for (let i = 0; i < count; i += 1) {
      this.frames.push(
        buildPoseFrame({
          ...opts,
          timestampMs: Math.round(this.t),
          depthFraction: 0,
        }),
      )
      this.t += this.dtMs
    }
    return this
  }

  /** Smooth cosine down-and-up movement cycle. */
  squat(
    peakDepth: number,
    durationMs: number,
    opts?: Partial<SyntheticFrameOptions> & { holdBottomMs?: number },
  ): this {
    const holdMs = opts?.holdBottomMs ?? 120
    const moveMs = Math.max(200, durationMs - holdMs)
    const downCount = Math.max(2, Math.round(moveMs / 2 / this.dtMs))
    const holdCount = Math.max(1, Math.round(holdMs / this.dtMs))
    const upCount = Math.max(2, Math.round(moveMs / 2 / this.dtMs))

    for (let i = 1; i <= downCount; i += 1) {
      const p = i / downCount
      const depth = peakDepth * 0.5 * (1 - Math.cos(Math.PI * p))
      this.frames.push(buildPoseFrame({ ...opts, timestampMs: Math.round(this.t), depthFraction: depth }))
      this.t += this.dtMs
    }
    for (let i = 0; i < holdCount; i += 1) {
      this.frames.push(buildPoseFrame({ ...opts, timestampMs: Math.round(this.t), depthFraction: peakDepth }))
      this.t += this.dtMs
    }
    for (let i = 1; i <= upCount; i += 1) {
      const p = i / upCount
      const depth = peakDepth * 0.5 * (1 + Math.cos(Math.PI * p))
      this.frames.push(buildPoseFrame({ ...opts, timestampMs: Math.round(this.t), depthFraction: depth }))
      this.t += this.dtMs
    }
    return this
  }

  segment(
    fromDepth: number,
    toDepth: number,
    durationMs: number,
    opts?: Partial<SyntheticFrameOptions>,
  ): this {
    const count = Math.max(1, Math.round(durationMs / this.dtMs))
    for (let i = 1; i <= count; i += 1) {
      const p = i / count
      const depth = fromDepth + (toDepth - fromDepth) * p
      this.frames.push(buildPoseFrame({ ...opts, timestampMs: Math.round(this.t), depthFraction: depth }))
      this.t += this.dtMs
    }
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
