import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { Point3D, RuntimeTelemetry } from '../exercises/types'

export interface PoseDetectionOutput {
  allPosesLandmarks: readonly (readonly Point3D[])[]
  allPosesWorldLandmarks: readonly (readonly Point3D[])[]
  frameLuma: number | undefined
  inferenceMs: number
}

const INFERENCE_WINDOW = 120
const LUMA_SAMPLE_INTERVAL = 15

/**
 * Maps each logical video/webcam stream onto a strictly monotonic MediaPipe
 * timestamp axis while preserving genuine inter-frame media-time intervals.
 */
export class MonotonicStreamClock {
  private lastEmittedMpTs: number
  private streamOriginInputTs: number | null
  private streamBaseMpTs: number

  constructor() {
    this.lastEmittedMpTs = -1
    this.streamOriginInputTs = null
    this.streamBaseMpTs = 0
  }

  startNewStream(gapMs = 1000): void {
    const safeGap = Number.isFinite(gapMs) && gapMs > 0 ? Math.floor(gapMs) : 1000
    this.streamOriginInputTs = null
    this.streamBaseMpTs = this.lastEmittedMpTs < 0 ? 0 : this.lastEmittedMpTs + safeGap
  }

  toMediaPipeTimestamp(inputTimestampMs: number): number {
    const safeInput = Number.isFinite(inputTimestampMs) ? inputTimestampMs : 0
    if (this.streamOriginInputTs === null) {
      this.streamOriginInputTs = safeInput
    }
    const relativeMs = Math.max(0, Math.round(safeInput - this.streamOriginInputTs))
    const candidate = this.streamBaseMpTs + relativeMs
    const next = candidate > this.lastEmittedMpTs ? candidate : this.lastEmittedMpTs + 1
    this.lastEmittedMpTs = next
    return next
  }
}

/**
 * Self-hosted browser-local MediaPipe PoseLandmarker provider.
 * Tries GPU delegate first and falls back cleanly to CPU if WebGL init fails.
 * Zero network calls occur once public/mediapipe/ assets are served locally.
 */
export class MediaPipePoseProvider {
  private landmarker: PoseLandmarker | null
  private activeDelegate: 'GPU' | 'CPU' | 'NONE'
  private readonly clock: MonotonicStreamClock
  private processedFrames: number
  private poseDetectedFrames: number
  private readonly inferenceSamples: Float64Array
  private sampleIndex: number
  private sampleCount: number
  private firstFrameAtMs: number | null
  private lastFrameAtMs: number | null
  private lumaCanvas: HTMLCanvasElement | null
  private lumaCtx: CanvasRenderingContext2D | null
  private lastLuma: number | undefined

  constructor() {
    this.landmarker = null
    this.activeDelegate = 'NONE'
    this.clock = new MonotonicStreamClock()
    this.processedFrames = 0
    this.poseDetectedFrames = 0
    this.inferenceSamples = new Float64Array(INFERENCE_WINDOW)
    this.sampleIndex = 0
    this.sampleCount = 0
    this.firstFrameAtMs = null
    this.lastFrameAtMs = null
    this.lumaCanvas = null
    this.lumaCtx = null
    this.lastLuma = undefined
  }

  async initialize(): Promise<'GPU' | 'CPU'> {
    if (this.landmarker && this.activeDelegate !== 'NONE') {
      return this.activeDelegate
    }

    const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm')
    const modelAssetPath = '/mediapipe/pose_landmarker_lite.task'

    try {
      this.landmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numPoses: 2,
        minPoseDetectionConfidence: 0.55,
        minPosePresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
      })
      this.activeDelegate = 'GPU'
    } catch {
      this.landmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numPoses: 2,
        minPoseDetectionConfidence: 0.55,
        minPosePresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
      })
      this.activeDelegate = 'CPU'
    }

    return this.activeDelegate
  }

  startNewStream(gapMs = 1000): void {
    this.clock.startNewStream(gapMs)
  }

  private sampleFrameLuma(source: HTMLVideoElement | HTMLCanvasElement): number | undefined {
    if (typeof document === 'undefined') return undefined
    if (!this.lumaCanvas) {
      this.lumaCanvas = document.createElement('canvas')
      this.lumaCanvas.width = 32
      this.lumaCanvas.height = 24
      this.lumaCtx = this.lumaCanvas.getContext('2d', { willReadFrequently: true })
    }
    if (!this.lumaCtx) return undefined
    try {
      this.lumaCtx.drawImage(source, 0, 0, 32, 24)
      const pixels = this.lumaCtx.getImageData(0, 0, 32, 24).data
      let sum = 0
      const count = pixels.length / 4
      for (let i = 0; i < pixels.length; i += 4) {
        sum += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]
      }
      return count > 0 ? sum / count : undefined
    } catch {
      return undefined
    }
  }

  detectFrame(source: HTMLVideoElement | HTMLCanvasElement, timestampMs: number): PoseDetectionOutput {
    if (!this.landmarker) {
      throw new Error('MediaPipePoseProvider is not initialized.')
    }

    const nextMpTs = this.clock.toMediaPipeTimestamp(timestampMs)

    if (this.processedFrames % LUMA_SAMPLE_INTERVAL === 0) {
      this.lastLuma = this.sampleFrameLuma(source)
    }

    const t0 = performance.now()
    const result = this.landmarker.detectForVideo(source, nextMpTs)
    const inferenceMs = performance.now() - t0

    this.processedFrames += 1
    if (result.landmarks.length > 0) {
      this.poseDetectedFrames += 1
    }

    this.inferenceSamples[this.sampleIndex] = inferenceMs
    this.sampleIndex = (this.sampleIndex + 1) % INFERENCE_WINDOW
    if (this.sampleCount < INFERENCE_WINDOW) this.sampleCount += 1

    const nowMs = performance.now()
    if (this.firstFrameAtMs === null) this.firstFrameAtMs = nowMs
    this.lastFrameAtMs = nowMs

    return {
      allPosesLandmarks: result.landmarks,
      allPosesWorldLandmarks: result.worldLandmarks,
      frameLuma: this.lastLuma,
      inferenceMs,
    }
  }

  resetTelemetry(): void {
    this.clock.startNewStream()
    this.processedFrames = 0
    this.poseDetectedFrames = 0
    this.sampleIndex = 0
    this.sampleCount = 0
    this.firstFrameAtMs = null
    this.lastFrameAtMs = null
    this.lastLuma = undefined
  }

  getTelemetry(): RuntimeTelemetry {
    let meanInferenceMs = 0
    let p95InferenceMs = 0

    if (this.sampleCount > 0) {
      const active = Array.from(this.inferenceSamples.slice(0, this.sampleCount))
      meanInferenceMs = active.reduce((a, b) => a + b, 0) / active.length
      active.sort((a, b) => a - b)
      const p95Idx = Math.min(active.length - 1, Math.floor(active.length * 0.95))
      p95InferenceMs = active[p95Idx]
    }

    const elapsedSec =
      this.firstFrameAtMs !== null && this.lastFrameAtMs !== null
        ? Math.max(0.001, (this.lastFrameAtMs - this.firstFrameAtMs) / 1000)
        : 0
    const measuredFps =
      elapsedSec > 0 && this.processedFrames > 1
        ? (this.processedFrames - 1) / elapsedSec
        : 0

    const trackingAvailabilityPct =
      this.processedFrames > 0
        ? (this.poseDetectedFrames / this.processedFrames) * 100
        : 0

    return {
      activeDelegate: this.activeDelegate,
      measuredFps,
      meanInferenceMs,
      p95InferenceMs,
      processedFrames: this.processedFrames,
      poseDetectedFrames: this.poseDetectedFrames,
      trackingAvailabilityPct,
    }
  }

  dispose(): void {
    if (this.landmarker) {
      try {
        this.landmarker.close()
      } catch {
        // Ignore close errors during teardown.
      }
      this.landmarker = null
    }
    this.activeDelegate = 'NONE'
    this.lumaCanvas = null
    this.lumaCtx = null
  }
}
