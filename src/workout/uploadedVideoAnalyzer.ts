import {
  computeSessionMetrics,
  type StoredWorkoutSession,
  type UploadedVideoAnalysisReport,
  type VideoAnalysisStatus,
  type VideoCalibrationMode,
  type VideoFailureReason,
} from '../analytics/sessionMetrics'
import { evaluateCameraReadiness } from '../cv/cameraReadiness'
import { SquatFeatureExtractor } from '../cv/featureExtractor'
import type { MediaPipePoseProvider, PoseDetectionOutput } from '../cv/poseProvider'
import type {
  ExerciseAttemptBase,
  ExerciseId,
  ExerciseUploadedAnalysis,
} from '../exercises/contract'
import { DEFAULT_SQUAT_PROTOCOL } from '../exercises/squat/squatProtocol'
import { SquatStateMachine } from '../exercises/squat/squatStateMachine'
import {
  ReadinessGateId,
  VerificationStatus,
  type WorkoutMode,
  type ExerciseProtocolConfig,
  type Point3D,
  type PoseFrameInput,
  type RepAttemptRecord,
  type RuntimeTelemetry,
  type StandingBaseline,
} from '../exercises/types'
import type { Language } from '../i18n/types'

export const UPLOAD_LIMITS = {
  MAX_FILE_SIZE_BYTES: 150 * 1024 * 1024,
  MIN_CLIP_DURATION_MS: 1_000,
  MAX_CLIP_DURATION_MS: 120_000,
  SAMPLE_FPS: 30,
  MAX_FRAMES: 3600,
  MAX_INFERENCE_DIMENSION: 640,
} as const

export interface FileValidationResult {
  ok: boolean
  status?: VideoAnalysisStatus
  reason?: VideoFailureReason
}

export interface SeekFrameResult {
  frameTimestampMs?: number
  isNewFrame?: boolean
}

export interface SequentialVideoSource {
  getDurationMs(): number
  getDimensions(): { width: number; height: number }
  seekToMs(targetMs: number, signal?: AbortSignal): Promise<void | SeekFrameResult>
  dispose(): void
}

export interface PoseFrameDetector {
  startNewStream(gapMs?: number): void
  detectAt(timestampMs: number): PoseDetectionOutput
  getTelemetry(): RuntimeTelemetry
}

export interface SequentialExtractionProgress {
  phase: 'DECODING' | 'ANALYZING'
  frameIndex: number
  totalFrames: number
  mediaTimeMs: number
  durationMs: number
}

export interface SequentialExtractionSuccess {
  ok: true
  frames: PoseFrameInput[]
  durationMs: number
  telemetry: RuntimeTelemetry
}

export interface SequentialExtractionFailure {
  ok: false
  cancelled: boolean
  status: VideoAnalysisStatus
  reason: VideoFailureReason
  durationMs: number
  processedFrames: number
  poseDetectedFrames: number
  telemetry: RuntimeTelemetry
}

export type SequentialExtractionResult =
  | SequentialExtractionSuccess
  | SequentialExtractionFailure

export interface UploadedSequenceMeta {
  fileName: string
  videoDurationMs: number
  telemetry: RuntimeTelemetry
}

export interface UploadedSequenceAnalysis {
  report: UploadedVideoAnalysisReport
  attempts: RepAttemptRecord[]
  baseline: StandingBaseline | null
}

interface ScannedSample {
  index: number
  timestampMs: number
  allPassed: boolean
  usable: boolean
  isPosturePlausible: boolean
  kneeAngleDeg: number | null
  hipToKneeSpan: number | null
  worldHipToKneeSpan: number | null
  shinLength: number | null
  ankleY: number | null
  ankleX: number | null
  primaryBlockingGate: ReadinessGateId | null
  lightingLow: boolean
}

interface StandingWindowCriteria {
  minAngleDeg: number
  maxAngleSpreadDeg: number
  maxSpanRelSpread: number
  maxAnkleDrift: number
  maxAnkleXDrift: number
}

interface EvaluatedStandingWindow {
  baseline: StandingBaseline
  standingAnkleX: number
  instabilityScore: number
}

interface RecoveredBaselineResult {
  baseline: StandingBaseline
  standingAnkleX: number
}

interface PlateauCandidate {
  start: number
  end: number
  startMs: number
  endMs: number
  medAngle: number
  medSpan: number
  medAnkleY: number
  medAnkleX: number
  baseline: StandingBaseline
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function clonePoint(p: Point3D): Point3D {
  return typeof p.visibility === 'number'
    ? { x: p.x, y: p.y, z: p.z, visibility: p.visibility }
    : { x: p.x, y: p.y, z: p.z }
}

function clonePose(pose: readonly Point3D[]): Point3D[] {
  return pose.map(clonePoint)
}

function yieldMacrotask(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0)
  })
}

export function validateUploadedVideoFile(
  file: Pick<File, 'name' | 'size' | 'type'>,
): FileValidationResult {
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, status: 'VIDEO_DECODE_FAILED', reason: 'DECODE_ERROR' }
  }
  if (file.size > UPLOAD_LIMITS.MAX_FILE_SIZE_BYTES) {
    return { ok: false, status: 'FILE_TOO_LARGE', reason: 'FILE_OVER_MAX_SIZE' }
  }
  return { ok: true }
}

export function createEmptyTelemetry(): RuntimeTelemetry {
  return {
    activeDelegate: 'NONE',
    measuredFps: 0,
    meanInferenceMs: 0,
    p95InferenceMs: 0,
    processedFrames: 0,
    poseDetectedFrames: 0,
    trackingAvailabilityPct: 0,
  }
}

export function buildFailureReport(params: {
  fileName: string
  status: VideoAnalysisStatus
  reason: VideoFailureReason
  videoDurationMs: number
  processedFrames?: number
  poseDetectedFrames?: number
}): UploadedVideoAnalysisReport {
  const processed = params.processedFrames ?? 0
  const detected = params.poseDetectedFrames ?? 0
  const pct = processed > 0 ? Math.round((detected / processed) * 1000) / 10 : 0
  return {
    analysisStatus: params.status,
    failureReason: params.reason,
    calibrationMode: 'NONE',
    videoDurationMs: Math.max(0, Math.round(params.videoDurationMs)),
    processedFrames: processed,
    poseDetectedFrames: detected,
    trackingAvailabilityPct: pct,
    openingPartialSkipped: false,
    fileName: params.fileName,
  }
}

/**
 * Deterministic sequential frame extractor.
 * Never relies on real-time playback: seeks to each media timestamp, awaits
 * seek completion, runs pose inference, stores only compact landmark copies,
 * and yields via macrotask so hidden browser tabs do not drop frames.
 */
export async function extractVideoPoseFramesSequential(params: {
  source: SequentialVideoSource
  detector: PoseFrameDetector
  signal?: AbortSignal
  sampleFps?: number
  maxFrames?: number
  yieldFn?: () => Promise<void>
  onProgress?: (progress: SequentialExtractionProgress) => void
  onFramePreview?: (frame: PoseFrameInput, frameIndex: number, totalFrames: number) => void
}): Promise<SequentialExtractionResult> {
  const {
    source,
    detector,
    signal,
    sampleFps = UPLOAD_LIMITS.SAMPLE_FPS,
    maxFrames = UPLOAD_LIMITS.MAX_FRAMES,
    yieldFn = yieldMacrotask,
    onProgress,
    onFramePreview,
  } = params

  const durationMs = source.getDurationMs()
  const dims = source.getDimensions()

  if (signal?.aborted) {
    return {
      ok: false,
      cancelled: true,
      status: 'VIDEO_DECODE_FAILED',
      reason: 'DECODE_ERROR',
      durationMs: Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0,
      processedFrames: 0,
      poseDetectedFrames: 0,
      telemetry: detector.getTelemetry(),
    }
  }

  if (
    !Number.isFinite(durationMs) ||
    durationMs <= 0 ||
    dims.width <= 0 ||
    dims.height <= 0
  ) {
    return {
      ok: false,
      cancelled: false,
      status: 'VIDEO_DECODE_FAILED',
      reason: 'DECODE_ERROR',
      durationMs: 0,
      processedFrames: 0,
      poseDetectedFrames: 0,
      telemetry: detector.getTelemetry(),
    }
  }

  if (durationMs < UPLOAD_LIMITS.MIN_CLIP_DURATION_MS) {
    return {
      ok: false,
      cancelled: false,
      status: 'CLIP_TOO_SHORT',
      reason: 'CLIP_UNDER_MIN_DURATION',
      durationMs,
      processedFrames: 0,
      poseDetectedFrames: 0,
      telemetry: detector.getTelemetry(),
    }
  }

  if (durationMs > UPLOAD_LIMITS.MAX_CLIP_DURATION_MS) {
    return {
      ok: false,
      cancelled: false,
      status: 'CLIP_TOO_SHORT',
      reason: 'CLIP_OVER_MAX_DURATION',
      durationMs,
      processedFrames: 0,
      poseDetectedFrames: 0,
      telemetry: detector.getTelemetry(),
    }
  }

  const safeFps = sampleFps > 0 ? sampleFps : UPLOAD_LIMITS.SAMPLE_FPS
  const frameIntervalMs = 1000 / safeFps
  const rawFrameCount = Math.floor((durationMs / 1000) * safeFps)
  const totalFrames = Math.min(maxFrames, Math.max(1, rawFrameCount))
  const maxMediaTimeMs = Math.max(0, Math.floor(durationMs) - 1)

  detector.startNewStream()

  const frames: PoseFrameInput[] = []
  let poseDetectedFrames = 0
  let lastPushedTs = Number.NEGATIVE_INFINITY

  for (let i = 0; i < totalFrames; i += 1) {
    if (signal?.aborted) {
      return {
        ok: false,
        cancelled: true,
        status: 'VIDEO_DECODE_FAILED',
        reason: 'DECODE_ERROR',
        durationMs,
        processedFrames: frames.length,
        poseDetectedFrames,
        telemetry: detector.getTelemetry(),
      }
    }

    const mediaTimeMs = Math.max(0, Math.min(maxMediaTimeMs, Math.round(i * frameIntervalMs)))

    let seekRes: void | SeekFrameResult
    try {
      seekRes = await source.seekToMs(mediaTimeMs, signal)
    } catch {
      if (signal?.aborted) {
        return {
          ok: false,
          cancelled: true,
          status: 'VIDEO_DECODE_FAILED',
          reason: 'DECODE_ERROR',
          durationMs,
          processedFrames: frames.length,
          poseDetectedFrames,
          telemetry: detector.getTelemetry(),
        }
      }
      return {
        ok: false,
        cancelled: false,
        status: 'VIDEO_DECODE_FAILED',
        reason: 'DECODE_ERROR',
        durationMs,
        processedFrames: frames.length,
        poseDetectedFrames,
        telemetry: detector.getTelemetry(),
      }
    }

    if (signal?.aborted) {
      return {
        ok: false,
        cancelled: true,
        status: 'VIDEO_DECODE_FAILED',
        reason: 'DECODE_ERROR',
        durationMs,
        processedFrames: frames.length,
        poseDetectedFrames,
        telemetry: detector.getTelemetry(),
      }
    }

    const effectiveTs =
      seekRes && typeof seekRes.frameTimestampMs === 'number' && Number.isFinite(seekRes.frameTimestampMs)
        ? seekRes.frameTimestampMs
        : mediaTimeMs
    const isDuplicate =
      (seekRes && seekRes.isNewFrame === false) || effectiveTs <= lastPushedTs
    if (isDuplicate) {
      onProgress?.({
        phase: 'DECODING',
        frameIndex: i + 1,
        totalFrames,
        mediaTimeMs: effectiveTs,
        durationMs,
      })
      await yieldFn()
      continue
    }

    const detection = detector.detectAt(effectiveTs)
    lastPushedTs = effectiveTs
    const clonedPoses = detection.allPosesLandmarks.map(clonePose)
    const clonedWorlds = detection.allPosesWorldLandmarks.map(clonePose)
    if (clonedPoses.length > 0 && clonedPoses[0].length > 0) {
      poseDetectedFrames += 1
    }

    const frame: PoseFrameInput = {
      timestampMs: effectiveTs,
      landmarks: clonedPoses[0] ?? [],
      worldLandmarks: clonedWorlds[0],
      allPosesLandmarks: clonedPoses,
      frameLuma: detection.frameLuma,
      frameWidth: dims.width,
      frameHeight: dims.height,
    }
    frames.push(frame)

    onFramePreview?.(frame, i + 1, totalFrames)
    onProgress?.({
      phase: 'DECODING',
      frameIndex: i + 1,
      totalFrames,
      mediaTimeMs: effectiveTs,
      durationMs,
    })

    // Macrotask yield keeps UI responsive and continues cleanly in background tabs.
    await yieldFn()
  }

  return {
    ok: true,
    frames,
    durationMs,
    telemetry: detector.getTelemetry(),
  }
}

function isSampleStandingCandidate(
  s: ScannedSample,
  criteria: StandingWindowCriteria,
  minHipKneeSpan: number,
): boolean {
  return (
    s.allPassed &&
    s.usable &&
    s.isPosturePlausible &&
    s.kneeAngleDeg !== null &&
    s.kneeAngleDeg >= criteria.minAngleDeg &&
    s.hipToKneeSpan !== null &&
    s.hipToKneeSpan >= minHipKneeSpan &&
    s.shinLength !== null &&
    s.ankleY !== null &&
    s.ankleX !== null
  )
}

function evaluateStandingWindow(
  samples: readonly ScannedSample[],
  start: number,
  end: number,
  criteria: StandingWindowCriteria,
  protocol: ExerciseProtocolConfig,
): EvaluatedStandingWindow | null {
  if (start < 0 || end >= samples.length || end < start) return null

  const angles: number[] = []
  const spans: number[] = []
  const worldSpans: number[] = []
  const shins: number[] = []
  const ankleYs: number[] = []
  const ankleXs: number[] = []

  let minA = Number.POSITIVE_INFINITY
  let maxA = Number.NEGATIVE_INFINITY
  let minSpan = Number.POSITIVE_INFINITY
  let maxSpan = Number.NEGATIVE_INFINITY
  let minAnkleY = Number.POSITIVE_INFINITY
  let maxAnkleY = Number.NEGATIVE_INFINITY
  let minAnkleX = Number.POSITIVE_INFINITY
  let maxAnkleX = Number.NEGATIVE_INFINITY

  for (let i = start; i <= end; i += 1) {
    const s = samples[i]
    if (!isSampleStandingCandidate(s, criteria, protocol.calibrationMinHipKneeSpan)) {
      return null
    }
    const a = s.kneeAngleDeg!
    const sp = s.hipToKneeSpan!
    const sh = s.shinLength!
    const ay = s.ankleY!
    const ax = s.ankleX!

    angles.push(a)
    spans.push(sp)
    if (s.worldHipToKneeSpan !== null && s.worldHipToKneeSpan >= 0.15) {
      worldSpans.push(s.worldHipToKneeSpan)
    }
    shins.push(sh)
    ankleYs.push(ay)
    ankleXs.push(ax)

    if (a < minA) minA = a
    if (a > maxA) maxA = a
    if (sp < minSpan) minSpan = sp
    if (sp > maxSpan) maxSpan = sp
    if (ay < minAnkleY) minAnkleY = ay
    if (ay > maxAnkleY) maxAnkleY = ay
    if (ax < minAnkleX) minAnkleX = ax
    if (ax > maxAnkleX) maxAnkleX = ax
  }

  const angleSpread = maxA - minA
  if (angleSpread > criteria.maxAngleSpreadDeg) return null
  const medSpan = Math.max(0.06, median(spans))
  const spanRelSpread = (maxSpan - minSpan) / Math.max(0.04, medSpan)
  if (spanRelSpread > criteria.maxSpanRelSpread) return null
  const ankleYSpread = maxAnkleY - minAnkleY
  if (ankleYSpread > criteria.maxAnkleDrift) return null
  const ankleXSpread = maxAnkleX - minAnkleX
  if (ankleXSpread > criteria.maxAnkleXDrift) return null

  const instabilityScore =
    angleSpread / Math.max(1, criteria.maxAngleSpreadDeg) +
    spanRelSpread / Math.max(0.01, criteria.maxSpanRelSpread) +
    (ankleYSpread + ankleXSpread) /
      Math.max(0.01, criteria.maxAnkleDrift + criteria.maxAnkleXDrift)

  const standingWorldSpan =
    worldSpans.length >= Math.min(5, end - start + 1)
      ? Math.max(0.15, median(worldSpans))
      : undefined

  return {
    baseline: {
      standingAngleDeg: median(angles),
      standingHipToKneeSpan: medSpan,
      standingShinLength: Math.max(0.05, median(shins)),
      standingAnkleY: median(ankleYs),
      calibratedAtMs: samples[end].timestampMs,
      ...(standingWorldSpan !== undefined
        ? { standingWorldHipToKneeSpan: standingWorldSpan }
        : {}),
    },
    standingAnkleX: median(ankleXs),
    instabilityScore,
  }
}

function buildBaselineFromSamples(
  selected: readonly ScannedSample[],
  calibratedAtMs: number,
): RecoveredBaselineResult {
  const angles = selected.map((s) => s.kneeAngleDeg!)
  const spans = selected.map((s) => s.hipToKneeSpan!)
  const worldSpans = selected
    .map((s) => s.worldHipToKneeSpan)
    .filter((v): v is number => v !== null && v >= 0.15)
  const shins = selected.map((s) => s.shinLength!)
  const ankleYs = selected.map((s) => s.ankleY!)
  const ankleXs = selected.map((s) => s.ankleX!)
  const standingWorldSpan =
    worldSpans.length >= Math.min(5, selected.length)
      ? Math.max(0.15, median(worldSpans))
      : undefined
  return {
    baseline: {
      standingAngleDeg: median(angles),
      standingHipToKneeSpan: Math.max(0.06, median(spans)),
      standingShinLength: Math.max(0.05, median(shins)),
      standingAnkleY: median(ankleYs),
      calibratedAtMs,
      ...(standingWorldSpan !== undefined
        ? { standingWorldHipToKneeSpan: standingWorldSpan }
        : {}),
    },
    standingAnkleX: median(ankleXs),
  }
}

function computeSampleDescentRatio(
  sample: ScannedSample,
  baseline: StandingBaseline,
): number | null {
  if (sample.hipToKneeSpan === null || sample.shinLength === null) return null
  const shinScale = Math.max(
    0.78,
    Math.min(1.25, sample.shinLength / Math.max(0.05, baseline.standingShinLength)),
  )
  return sample.hipToKneeSpan / Math.max(0.04, baseline.standingHipToKneeSpan * shinScale)
}

function isAnklePlantedNear(
  sample: ScannedSample,
  baseline: StandingBaseline,
  standingAnkleX: number,
  maxY = 0.055,
  maxX = 0.065,
): boolean {
  return (
    sample.ankleY !== null &&
    sample.ankleX !== null &&
    Math.abs(sample.ankleY - baseline.standingAnkleY) <= maxY &&
    Math.abs(sample.ankleX - standingAnkleX) <= maxX
  )
}

function isPlantedStandingFrame(
  sample: ScannedSample,
  baseline: StandingBaseline,
  standingAnkleX: number,
  protocol: ExerciseProtocolConfig,
): boolean {
  return (
    isFrameInStandingBand(sample, baseline, protocol) &&
    isAnklePlantedNear(sample, baseline, standingAnkleX)
  )
}

function hasPlantedSquatBefore(
  samples: readonly ScannedSample[],
  windowStart: number,
  baseline: StandingBaseline,
  standingAnkleX: number,
  protocol: ExerciseProtocolConfig,
): boolean {
  let plantedCount = 0
  let firstPlanted: ScannedSample | null = null
  let plantedStandingCount = 0
  let deepPlantedRun = 0

  for (let i = 0; i < windowStart; i += 1) {
    const s = samples[i]
    const planted =
      s.allPassed &&
      s.usable &&
      s.isPosturePlausible &&
      isAnklePlantedNear(s, baseline, standingAnkleX)

    if (!planted) {
      deepPlantedRun = 0
      continue
    }

    plantedCount += 1
    if (firstPlanted === null) firstPlanted = s

    if (isFrameInStandingBand(s, baseline, protocol)) {
      plantedStandingCount += 1
      deepPlantedRun = 0
      continue
    }

    const ratio = computeSampleDescentRatio(s, baseline)
    const isDeep =
      (ratio !== null && ratio <= protocol.halfRepRatioMax) ||
      (s.kneeAngleDeg !== null && s.kneeAngleDeg <= protocol.halfRepAngleMax)
    if (isDeep && plantedStandingCount >= 2) {
      deepPlantedRun += 1
      if (deepPlantedRun >= 2) return true
    } else {
      deepPlantedRun = 0
    }
  }

  if (plantedCount < 2 || firstPlanted === null) return false

  if (firstPlanted.index <= 5) {
    const firstRatio = computeSampleDescentRatio(firstPlanted, baseline)
    if (
      (firstRatio !== null && firstRatio <= protocol.halfRepRatioMax) ||
      (firstPlanted.kneeAngleDeg !== null && firstPlanted.kneeAngleDeg <= protocol.halfRepAngleMax)
    ) {
      return true
    }
  }

  return false
}

function advanceStandingDwellEnd(
  samples: readonly ScannedSample[],
  fromIndex: number,
  baseline: StandingBaseline,
  standingAnkleX: number,
  protocol: ExerciseProtocolConfig,
): number {
  let dwellEnd = fromIndex
  let i = fromIndex + 1

  while (i < samples.length) {
    if (isPlantedStandingFrame(samples[i], baseline, standingAnkleX, protocol)) {
      dwellEnd = i
      i += 1
      continue
    }

    let bridged = false
    for (let gap = 1; gap <= 3 && i + gap < samples.length; gap += 1) {
      const prev = samples[i + gap - 1]
      const prevRatio = computeSampleDescentRatio(prev, baseline)
      const triggersDescent =
        prev.usable &&
        prev.kneeAngleDeg !== null &&
        (baseline.standingAngleDeg - prev.kneeAngleDeg >= protocol.descentStartAngleDropDeg ||
          (prevRatio !== null && prevRatio <= protocol.descentAltRatioMax))
      if (triggersDescent) {
        break
      }

      if (isPlantedStandingFrame(samples[i + gap], baseline, standingAnkleX, protocol)) {
        dwellEnd = i + gap
        i = i + gap + 1
        bridged = true
        break
      }
    }

    if (!bridged) break
  }

  return dwellEnd
}

function findLeadInBaseline(
  samples: readonly ScannedSample[],
  protocol: ExerciseProtocolConfig,
): {
  baseline: StandingBaseline
  standingAnkleX: number
  startIndex: number
  dwellEndIndex: number
} | null {
  const criteria: StandingWindowCriteria = {
    minAngleDeg: protocol.calibrationMinAngleDeg,
    maxAngleSpreadDeg: protocol.calibrationMaxSpreadDeg,
    maxSpanRelSpread: 0.12,
    maxAnkleDrift: 0.04,
    maxAnkleXDrift: 0.045,
  }

  const minLeadInFrames = Math.min(protocol.calibrationFrames, 10)
  for (let start = 0; start <= samples.length - minLeadInFrames; start += 1) {
    if (!isSampleStandingCandidate(samples[start], criteria, protocol.calibrationMinHipKneeSpan)) {
      continue
    }

    let initialEnd = -1
    let initialEval: EvaluatedStandingWindow | null = null
    let minA = Number.POSITIVE_INFINITY
    let maxA = Number.NEGATIVE_INFINITY
    let minAnkleY = Number.POSITIVE_INFINITY
    let maxAnkleY = Number.NEGATIVE_INFINITY
    let minAnkleX = Number.POSITIVE_INFINITY
    let maxAnkleX = Number.NEGATIVE_INFINITY

    for (let end = start; end < samples.length; end += 1) {
      const s = samples[end]
      if (!isSampleStandingCandidate(s, criteria, protocol.calibrationMinHipKneeSpan)) break
      const a = s.kneeAngleDeg!
      const ay = s.ankleY!
      const ax = s.ankleX!
      if (a < minA) minA = a
      if (a > maxA) maxA = a
      if (ay < minAnkleY) minAnkleY = ay
      if (ay > maxAnkleY) maxAnkleY = ay
      if (ax < minAnkleX) minAnkleX = ax
      if (ax > maxAnkleX) maxAnkleX = ax

      if (maxA - minA > criteria.maxAngleSpreadDeg) break
      if (maxAnkleY - minAnkleY > criteria.maxAnkleDrift) break
      if (maxAnkleX - minAnkleX > criteria.maxAnkleXDrift) break

      const count = end - start + 1
      const elapsed = s.timestampMs - samples[start].timestampMs
      if (count >= minLeadInFrames && elapsed >= protocol.calibrationMinDurationMs) {
        const evaluated = evaluateStandingWindow(samples, start, end, criteria, protocol)
        if (evaluated) {
          initialEnd = end
          initialEval = evaluated
          break
        }
      }
    }

    if (initialEnd < 0 || !initialEval) continue

    if (
      hasPlantedSquatBefore(
        samples,
        start,
        initialEval.baseline,
        initialEval.standingAnkleX,
        protocol,
      )
    ) {
      return null
    }

    const roughDwellEnd = advanceStandingDwellEnd(
      samples,
      initialEnd,
      initialEval.baseline,
      initialEval.standingAnkleX,
      protocol,
    )

    let bestEval = initialEval
    let bestSubEnd = initialEnd

    for (let end = initialEnd + 1; end <= roughDwellEnd; end += 1) {
      if (samples[end].timestampMs - samples[start].timestampMs > 1500) break
      const grown = evaluateStandingWindow(samples, start, end, criteria, protocol)
      if (!grown) break
      if (grown.instabilityScore <= bestEval.instabilityScore) {
        bestEval = grown
        bestSubEnd = end
      }
    }

    // Refine baseline over the quietest <= 1500 ms sub-window within the lead-in dwell.
    const refineLimit = Math.min(roughDwellEnd, start + 180)
    for (
      let subStart = start;
      subStart <= refineLimit - minLeadInFrames + 1;
      subStart += 1
    ) {
      if (
        !isSampleStandingCandidate(samples[subStart], criteria, protocol.calibrationMinHipKneeSpan)
      ) {
        continue
      }
      let sMinA = Number.POSITIVE_INFINITY
      let sMaxA = Number.NEGATIVE_INFINITY
      let sMinAY = Number.POSITIVE_INFINITY
      let sMaxAY = Number.NEGATIVE_INFINITY
      let sMinAX = Number.POSITIVE_INFINITY
      let sMaxAX = Number.NEGATIVE_INFINITY

      for (let subEnd = subStart; subEnd <= refineLimit; subEnd += 1) {
        const s = samples[subEnd]
        if (s.timestampMs - samples[subStart].timestampMs > 1500) break
        if (!isSampleStandingCandidate(s, criteria, protocol.calibrationMinHipKneeSpan)) break
        const a = s.kneeAngleDeg!
        const ay = s.ankleY!
        const ax = s.ankleX!
        if (a < sMinA) sMinA = a
        if (a > sMaxA) sMaxA = a
        if (ay < sMinAY) sMinAY = ay
        if (ay > sMaxAY) sMaxAY = ay
        if (ax < sMinAX) sMinAX = ax
        if (ax > sMaxAX) sMaxAX = ax
        if (sMaxA - sMinA > criteria.maxAngleSpreadDeg) break
        if (sMaxAY - sMinAY > criteria.maxAnkleDrift) break
        if (sMaxAX - sMinAX > criteria.maxAnkleXDrift) break

        const count = subEnd - subStart + 1
        const elapsed = s.timestampMs - samples[subStart].timestampMs
        if (count >= minLeadInFrames && elapsed >= protocol.calibrationMinDurationMs) {
          const candidate = evaluateStandingWindow(samples, subStart, subEnd, criteria, protocol)
          if (candidate && candidate.instabilityScore < bestEval.instabilityScore) {
            bestEval = candidate
            bestSubEnd = subEnd
          }
        }
      }
    }

    const dwellEndIndex = advanceStandingDwellEnd(
      samples,
      Math.max(initialEnd, bestSubEnd),
      bestEval.baseline,
      bestEval.standingAnkleX,
      protocol,
    )

    return {
      baseline: bestEval.baseline,
      standingAnkleX: bestEval.standingAnkleX,
      startIndex: start,
      dwellEndIndex,
    }
  }

  return null
}

function findLongestRecoveredHold(
  samples: readonly ScannedSample[],
  protocol: ExerciseProtocolConfig,
): RecoveredBaselineResult | null {
  const minFrames = 8
  const minDurationMs = 500
  const criteria: StandingWindowCriteria = {
    minAngleDeg: 158,
    maxAngleSpreadDeg: 10,
    maxSpanRelSpread: 0.08,
    maxAnkleDrift: 0.035,
    maxAnkleXDrift: 0.04,
  }

  let bestLength = 0
  let bestResult: RecoveredBaselineResult | null = null

  let start = 0
  while (start <= samples.length - minFrames) {
    if (!isSampleStandingCandidate(samples[start], criteria, protocol.calibrationMinHipKneeSpan)) {
      start += 1
      continue
    }

    let minA = Number.POSITIVE_INFINITY
    let maxA = Number.NEGATIVE_INFINITY
    let minAnkleY = Number.POSITIVE_INFINITY
    let maxAnkleY = Number.NEGATIVE_INFINITY
    let minAnkleX = Number.POSITIVE_INFINITY
    let maxAnkleX = Number.NEGATIVE_INFINITY
    let longestEnd = -1

    for (let end = start; end < samples.length; end += 1) {
      const s = samples[end]
      if (!isSampleStandingCandidate(s, criteria, protocol.calibrationMinHipKneeSpan)) break
      const a = s.kneeAngleDeg!
      const ay = s.ankleY!
      const ax = s.ankleX!
      if (a < minA) minA = a
      if (a > maxA) maxA = a
      if (ay < minAnkleY) minAnkleY = ay
      if (ay > maxAnkleY) maxAnkleY = ay
      if (ax < minAnkleX) minAnkleX = ax
      if (ax > maxAnkleX) maxAnkleX = ax
      if (maxA - minA > criteria.maxAngleSpreadDeg) break
      if (maxAnkleY - minAnkleY > criteria.maxAnkleDrift) break
      if (maxAnkleX - minAnkleX > criteria.maxAnkleXDrift) break
      longestEnd = end
    }

    if (longestEnd >= start) {
      let validEnd = -1
      let candidate: EvaluatedStandingWindow | null = null
      for (let end = longestEnd; end >= start + minFrames - 1; end -= 1) {
        if (samples[end].timestampMs - samples[start].timestampMs < minDurationMs) break
        const evaluated = evaluateStandingWindow(samples, start, end, criteria, protocol)
        if (evaluated) {
          validEnd = end
          candidate = evaluated
          break
        }
      }

      if (candidate && validEnd >= start) {
        const len = validEnd - start + 1
        if (
          len > bestLength ||
          (len === bestLength &&
            bestResult !== null &&
            candidate.baseline.standingAngleDeg > bestResult.baseline.standingAngleDeg)
        ) {
          bestLength = len
          bestResult = {
            baseline: candidate.baseline,
            standingAnkleX: candidate.standingAnkleX,
          }
        }
        start = validEnd + 1
        continue
      }
    }

    start += 1
  }

  return bestResult
}

function findInterRepPlateausBaseline(
  samples: readonly ScannedSample[],
  protocol: ExerciseProtocolConfig,
): RecoveredBaselineResult | null {
  const minFrames = 4
  const minDurationMs = 200
  const criteria: StandingWindowCriteria = {
    minAngleDeg: 160,
    maxAngleSpreadDeg: 8,
    maxSpanRelSpread: 0.06,
    maxAnkleDrift: 0.025,
    maxAnkleXDrift: 0.03,
  }

  const plateaus: PlateauCandidate[] = []
  let i = 0
  while (i <= samples.length - minFrames) {
    if (!isSampleStandingCandidate(samples[i], criteria, protocol.calibrationMinHipKneeSpan)) {
      i += 1
      continue
    }

    let minA = Number.POSITIVE_INFINITY
    let maxA = Number.NEGATIVE_INFINITY
    let minAnkleY = Number.POSITIVE_INFINITY
    let maxAnkleY = Number.NEGATIVE_INFINITY
    let minAnkleX = Number.POSITIVE_INFINITY
    let maxAnkleX = Number.NEGATIVE_INFINITY
    let runEnd = i

    for (let j = i; j < samples.length; j += 1) {
      const s = samples[j]
      if (!isSampleStandingCandidate(s, criteria, protocol.calibrationMinHipKneeSpan)) break
      const a = s.kneeAngleDeg!
      const ay = s.ankleY!
      const ax = s.ankleX!
      if (a < minA) minA = a
      if (a > maxA) maxA = a
      if (ay < minAnkleY) minAnkleY = ay
      if (ay > maxAnkleY) maxAnkleY = ay
      if (ax < minAnkleX) minAnkleX = ax
      if (ax > maxAnkleX) maxAnkleX = ax
      if (maxA - minA > criteria.maxAngleSpreadDeg) break
      if (maxAnkleY - minAnkleY > criteria.maxAnkleDrift) break
      if (maxAnkleX - minAnkleX > criteria.maxAnkleXDrift) break
      runEnd = j
    }

    let validEnd = -1
    let plateauEval: EvaluatedStandingWindow | null = null
    for (let end = runEnd; end >= i + minFrames - 1; end -= 1) {
      if (samples[end].timestampMs - samples[i].timestampMs < minDurationMs) break
      const evaluated = evaluateStandingWindow(samples, i, end, criteria, protocol)
      if (evaluated) {
        validEnd = end
        plateauEval = evaluated
        break
      }
    }

    if (plateauEval && validEnd >= i) {
      plateaus.push({
        start: i,
        end: validEnd,
        startMs: samples[i].timestampMs,
        endMs: samples[validEnd].timestampMs,
        medAngle: plateauEval.baseline.standingAngleDeg,
        medSpan: plateauEval.baseline.standingHipToKneeSpan,
        medAnkleY: plateauEval.baseline.standingAnkleY,
        medAnkleX: plateauEval.standingAnkleX,
        baseline: plateauEval.baseline,
      })
      i = validEnd + 1
    } else {
      i += 1
    }
  }

  if (plateaus.length < 2) return null

  const agree = (a: PlateauCandidate, b: PlateauCandidate): boolean => {
    const angleOk = Math.abs(a.medAngle - b.medAngle) <= 8
    const maxSpan = Math.max(a.medSpan, b.medSpan, 0.04)
    const spanOk = Math.abs(a.medSpan - b.medSpan) / maxSpan <= 0.08
    const ankleOk = Math.abs(a.medAnkleY - b.medAnkleY) <= 0.035
    return angleOk && spanOk && ankleOk
  }

  let bestGroup: PlateauCandidate[] = []
  let bestFrameCount = 0

  for (let aIdx = 0; aIdx < plateaus.length; aIdx += 1) {
    const anchor = plateaus[aIdx]
    const group: PlateauCandidate[] = [anchor]
    for (let bIdx = 0; bIdx < plateaus.length; bIdx += 1) {
      if (aIdx === bIdx) continue
      const other = plateaus[bIdx]
      if (!agree(anchor, other)) continue
      const separated =
        other.startMs - anchor.endMs >= 800 || anchor.startMs - other.endMs >= 800
      if (
        separated ||
        group.some((g) => g.startMs - other.endMs >= 800 || other.startMs - g.endMs >= 800)
      ) {
        group.push(other)
      }
    }

    if (group.length < 2) continue
    // Confirm at least one pair is truly separated by >= 800 ms.
    let hasSeparatedPair = false
    for (let x = 0; x < group.length && !hasSeparatedPair; x += 1) {
      for (let y = x + 1; y < group.length; y += 1) {
        if (
          group[y].startMs - group[x].endMs >= 800 ||
          group[x].startMs - group[y].endMs >= 800
        ) {
          hasSeparatedPair = true
          break
        }
      }
    }
    if (!hasSeparatedPair) continue

    const frameCount = group.reduce((acc, p) => acc + (p.end - p.start + 1), 0)
    if (
      group.length > bestGroup.length ||
      (group.length === bestGroup.length && frameCount > bestFrameCount)
    ) {
      bestGroup = group
      bestFrameCount = frameCount
    }
  }

  if (bestGroup.length < 2) return null

  const pooled: ScannedSample[] = []
  let latestMs = 0
  for (const p of bestGroup) {
    for (let idx = p.start; idx <= p.end; idx += 1) {
      pooled.push(samples[idx])
    }
    if (p.endMs > latestMs) latestMs = p.endMs
  }
  return buildBaselineFromSamples(pooled, latestMs)
}

function resolveRecoveredReplayBoundary(
  samples: readonly ScannedSample[],
  baseline: StandingBaseline,
  standingAnkleX: number,
  protocol: ExerciseProtocolConfig,
): {
  replayStartIndex: number
  scoringStartIndex: number
  awaitInitialStanding: boolean
  openingPartialSkipped: boolean
} {
  // Case A: Already upright and planted at Frame 0.
  if (
    samples.length > 0 &&
    isPlantedStandingFrame(samples[0], baseline, standingAnkleX, protocol) &&
    (samples.length === 1 ||
      (samples[1].allPassed &&
        samples[1].usable &&
        samples[1].isPosturePlausible &&
        isAnklePlantedNear(samples[1], baseline, standingAnkleX)))
  ) {
    const dwellEnd = advanceStandingDwellEnd(samples, 0, baseline, standingAnkleX, protocol)
    return {
      replayStartIndex: 0,
      scoringStartIndex: dwellEnd,
      awaitInitialStanding: false,
      openingPartialSkipped: false,
    }
  }

  // Case B: Mid-squat start or pre-workout walking before a short (< 750 ms) upright start.
  let arrivalIndex = 0
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i]
    if (
      s.allPassed &&
      s.usable &&
      s.isPosturePlausible &&
      isAnklePlantedNear(s, baseline, standingAnkleX)
    ) {
      arrivalIndex = i
      break
    }
  }

  const openingPartialSkipped =
    arrivalIndex <= 5 &&
    !isPlantedStandingFrame(samples[arrivalIndex], baseline, standingAnkleX, protocol)

  let recStart = -1
  let recConfirm = -1
  const minRecFrames = 3
  const minRecDurationMs = 165

  for (let s = arrivalIndex; s <= samples.length - minRecFrames; s += 1) {
    if (!isPlantedStandingFrame(samples[s], baseline, standingAnkleX, protocol)) continue
    let minA = samples[s].kneeAngleDeg!
    let maxA = samples[s].kneeAngleDeg!

    for (let e = s + 1; e < samples.length; e += 1) {
      if (!isPlantedStandingFrame(samples[e], baseline, standingAnkleX, protocol)) break
      const a = samples[e].kneeAngleDeg!
      if (a < minA) minA = a
      if (a > maxA) maxA = a
      if (maxA - minA > 10) break
      if (
        e - s + 1 >= minRecFrames &&
        samples[e].timestampMs - samples[s].timestampMs >= minRecDurationMs
      ) {
        recStart = s
        recConfirm = e
        break
      }
    }
    if (recStart >= 0) break
  }

  if (recStart >= 0 && recConfirm >= recStart) {
    // Verify we did not jump over a post-recovery squat.
    let plantedStandingCount = 0
    let deepAfterStandingRun = 0
    let skippedPostRecoverySquat = false

    for (let i = arrivalIndex; i < recStart; i += 1) {
      const s = samples[i]
      if (isPlantedStandingFrame(s, baseline, standingAnkleX, protocol)) {
        plantedStandingCount += 1
        deepAfterStandingRun = 0
        continue
      }
      if (
        plantedStandingCount >= 2 &&
        s.allPassed &&
        s.usable &&
        s.isPosturePlausible &&
        isAnklePlantedNear(s, baseline, standingAnkleX)
      ) {
        const ratio = computeSampleDescentRatio(s, baseline)
        const isDeep =
          (ratio !== null && ratio <= protocol.halfRepRatioMax) ||
          (s.kneeAngleDeg !== null && s.kneeAngleDeg <= protocol.halfRepAngleMax)
        if (isDeep) {
          deepAfterStandingRun += 1
          if (deepAfterStandingRun >= 2) {
            skippedPostRecoverySquat = true
            break
          }
        } else {
          deepAfterStandingRun = 0
        }
      } else {
        deepAfterStandingRun = 0
      }
    }

    if (!skippedPostRecoverySquat) {
      const dwellEnd = advanceStandingDwellEnd(
        samples,
        recConfirm,
        baseline,
        standingAnkleX,
        protocol,
      )
      return {
        replayStartIndex: recStart,
        scoringStartIndex: dwellEnd,
        awaitInitialStanding: false,
        openingPartialSkipped,
      }
    }
  }

  return {
    replayStartIndex: arrivalIndex,
    scoringStartIndex: arrivalIndex,
    awaitInitialStanding: true,
    openingPartialSkipped: true,
  }
}

function mapDominantGateFailure(
  samples: readonly ScannedSample[],
  fallback: VideoFailureReason,
  minShare: number,
): VideoFailureReason {
  if (samples.length === 0) return fallback
  const counts = new Map<ReadinessGateId, number>()
  let blockingTotal = 0

  for (const s of samples) {
    if (!s.allPassed && s.primaryBlockingGate) {
      blockingTotal += 1
      counts.set(s.primaryBlockingGate, (counts.get(s.primaryBlockingGate) ?? 0) + 1)
    }
  }

  if (blockingTotal === 0) return fallback

  let dominantGate: ReadinessGateId | null = null
  let dominantCount = 0
  for (const [gate, count] of counts.entries()) {
    if (count > dominantCount) {
      dominantGate = gate
      dominantCount = count
    }
  }

  if (!dominantGate || dominantCount / samples.length < minShare) {
    return fallback
  }

  switch (dominantGate) {
    case ReadinessGateId.FULL_BODY_FRAMED:
      return 'FULL_BODY_NOT_VISIBLE'
    case ReadinessGateId.DISTANCE_OK:
      return 'DISTANCE_UNSUITABLE'
    case ReadinessGateId.CONFIDENCE_AND_LIGHTING_OK:
      return 'LOW_LIGHT_OR_CONFIDENCE'
    case ReadinessGateId.SINGLE_ATHLETE_FOREGROUND:
      return 'MULTIPLE_ATHLETES'
    case ReadinessGateId.PERSON_DETECTED:
      return 'NO_POSE_DETECTED'
    case ReadinessGateId.VIEWPOINT_SUITABLE:
    default:
      return fallback
  }
}

function isFrameInStandingBand(
  sample: ScannedSample,
  baseline: StandingBaseline,
  protocol: ExerciseProtocolConfig,
): boolean {
  if (
    !sample.allPassed ||
    !sample.usable ||
    !sample.isPosturePlausible ||
    sample.kneeAngleDeg === null ||
    sample.hipToKneeSpan === null ||
    sample.shinLength === null ||
    sample.ankleY === null
  ) {
    return false
  }
  const ankleDrifted = Math.abs(sample.ankleY - baseline.standingAnkleY) > protocol.maxAnkleDrift
  if (ankleDrifted) return false
  const shinScale = Math.max(
    0.78,
    Math.min(1.25, sample.shinLength / Math.max(0.05, baseline.standingShinLength)),
  )
  const ratio = sample.hipToKneeSpan / Math.max(0.04, baseline.standingHipToKneeSpan * shinScale)
  return (
    ratio >= protocol.standingReturnRatioMin &&
    sample.kneeAngleDeg >= baseline.standingAngleDeg - protocol.standingReturnAngleMarginDeg
  )
}

/**
 * Pure two-path uploaded-video squat analyzer.
 * Reuses the exact SquatFeatureExtractor, evaluateCameraReadiness,
 * DEFAULT_SQUAT_PROTOCOL, and SquatStateMachine validation rules.
 */
export function analyzeUploadedPoseSequence(
  frames: readonly PoseFrameInput[],
  meta: UploadedSequenceMeta,
  protocol: ExerciseProtocolConfig = DEFAULT_SQUAT_PROTOCOL,
): UploadedSequenceAnalysis {
  const computedDuration =
    meta.videoDurationMs > 0
      ? meta.videoDurationMs
      : frames.length >= 2
        ? frames[frames.length - 1].timestampMs - frames[0].timestampMs
        : 0

  if (computedDuration < UPLOAD_LIMITS.MIN_CLIP_DURATION_MS) {
    return {
      report: buildFailureReport({
        fileName: meta.fileName,
        status: 'CLIP_TOO_SHORT',
        reason: 'CLIP_UNDER_MIN_DURATION',
        videoDurationMs: computedDuration,
        processedFrames: frames.length,
        poseDetectedFrames: frames.filter((f) => f.landmarks.length > 0).length,
      }),
      attempts: [],
      baseline: null,
    }
  }

  if (computedDuration > UPLOAD_LIMITS.MAX_CLIP_DURATION_MS) {
    return {
      report: buildFailureReport({
        fileName: meta.fileName,
        status: 'CLIP_TOO_SHORT',
        reason: 'CLIP_OVER_MAX_DURATION',
        videoDurationMs: computedDuration,
        processedFrames: frames.length,
        poseDetectedFrames: frames.filter((f) => f.landmarks.length > 0).length,
      }),
      attempts: [],
      baseline: null,
    }
  }

  const extractor = new SquatFeatureExtractor({ minVisibility: protocol.minVisibility })
  const samples: ScannedSample[] = []
  let poseDetectedFrames = 0
  let usableFrames = 0

  for (let i = 0; i < frames.length; i += 1) {
    const frame = frames[i]
    const hasPose = frame.landmarks.length > 0 || (frame.allPosesLandmarks?.length ?? 0) > 0
    if (hasPose) poseDetectedFrames += 1

    const features = extractor.update(frame)
    const readiness = evaluateCameraReadiness(frame, features.viewpoint)

    const isUsable =
      features.usable &&
      features.kneeAngleDeg !== null &&
      features.hipToKneeSpan !== null &&
      features.shinLength !== null &&
      features.ankleY !== null
    if (isUsable) usableFrames += 1

    samples.push({
      index: i,
      timestampMs: frame.timestampMs,
      allPassed: readiness.allPassed,
      usable: isUsable,
      isPosturePlausible: features.isPosturePlausible,
      kneeAngleDeg: features.kneeAngleDeg,
      hipToKneeSpan: features.hipToKneeSpan,
      worldHipToKneeSpan: features.worldHipToKneeSpan,
      shinLength: features.shinLength,
      ankleY: features.ankleY,
      ankleX: features.ankleX,
      primaryBlockingGate: readiness.primaryBlockingGate,
      lightingLow: readiness.lightingLow,
    })
  }

  const processedFrames = frames.length
  const trackingAvailabilityPct =
    processedFrames > 0 ? Math.round((poseDetectedFrames / processedFrames) * 1000) / 10 : 0

  if (poseDetectedFrames === 0) {
    return {
      report: {
        analysisStatus: 'INSUFFICIENT_POSE_TRACKING',
        failureReason: 'NO_POSE_DETECTED',
        calibrationMode: 'NONE',
        videoDurationMs: Math.round(computedDuration),
        processedFrames,
        poseDetectedFrames,
        trackingAvailabilityPct,
        openingPartialSkipped: false,
        fileName: meta.fileName,
      },
      attempts: [],
      baseline: null,
    }
  }

  if (usableFrames < 8 || trackingAvailabilityPct < 25) {
    return {
      report: {
        analysisStatus: 'INSUFFICIENT_POSE_TRACKING',
        failureReason: mapDominantGateFailure(samples, 'LOW_LIGHT_OR_CONFIDENCE', 0.35),
        calibrationMode: 'NONE',
        videoDurationMs: Math.round(computedDuration),
        processedFrames,
        poseDetectedFrames,
        trackingAvailabilityPct,
        openingPartialSkipped: false,
        fileName: meta.fileName,
      },
      attempts: [],
      baseline: null,
    }
  }

  // Path 1: Validated standing lead-in before workout onset.
  const leadIn = findLeadInBaseline(samples, protocol)
  let calibrationMode: VideoCalibrationMode = 'NONE'
  let baseline: StandingBaseline | null = null
  let replayStartIndex = 0
  let scoringStartIndex = 0
  let awaitInitialStanding = false
  let openingPartialSkipped = false

  if (leadIn) {
    calibrationMode = 'STANDING_LEAD_IN'
    baseline = leadIn.baseline
    replayStartIndex = leadIn.startIndex
    scoringStartIndex = leadIn.dwellEndIndex
    awaitInitialStanding = false
    openingPartialSkipped = false
  } else {
    // Path 2A: Recovered contiguous upright hold anywhere in clip.
    const hold = findLongestRecoveredHold(samples, protocol)
    if (hold) {
      calibrationMode = 'RECOVERED_UPRIGHT_HOLD'
      baseline = hold.baseline
      const boundary = resolveRecoveredReplayBoundary(
        samples,
        hold.baseline,
        hold.standingAnkleX,
        protocol,
      )
      replayStartIndex = boundary.replayStartIndex
      scoringStartIndex = boundary.scoringStartIndex
      awaitInitialStanding = boundary.awaitInitialStanding
      openingPartialSkipped = boundary.openingPartialSkipped
    } else {
      // Path 2B: Agreeing inter-rep upright plateaus separated by >= 800 ms.
      const plateaus = findInterRepPlateausBaseline(samples, protocol)
      if (plateaus) {
        calibrationMode = 'INTER_REP_UPRIGHT_PLATEAUS'
        baseline = plateaus.baseline
        const boundary = resolveRecoveredReplayBoundary(
          samples,
          plateaus.baseline,
          plateaus.standingAnkleX,
          protocol,
        )
        replayStartIndex = boundary.replayStartIndex
        scoringStartIndex = boundary.scoringStartIndex
        awaitInitialStanding = boundary.awaitInitialStanding
        openingPartialSkipped = boundary.openingPartialSkipped
      }
    }
  }

  if (!baseline || calibrationMode === 'NONE') {
    return {
      report: {
        analysisStatus: 'CALIBRATION_FAILED',
        failureReason: mapDominantGateFailure(samples, 'NO_STABLE_STANDING_POSE', 0.4),
        calibrationMode: 'NONE',
        videoDurationMs: Math.round(computedDuration),
        processedFrames,
        poseDetectedFrames,
        trackingAvailabilityPct,
        openingPartialSkipped: false,
        fileName: meta.fileName,
      },
      attempts: [],
      baseline: null,
    }
  }

  // Deterministic replay through the exact existing SquatStateMachine.
  const fsm = new SquatStateMachine(protocol)
  fsm.seedVerifiedBaseline(baseline, {
    awaitInitialStanding,
    scoringStartTimestampMs: frames[scoringStartIndex]?.timestampMs,
    timestampOriginMs: 0,
    evidenceAvailability: 'VIDEO_SEEKABLE',
  })

  for (let i = replayStartIndex; i < frames.length; i += 1) {
    fsm.update(frames[i])
  }

  const attempts = fsm.getHistory().map((a) => ({
    ...a,
    ...(a.evidence ? { evidence: { ...a.evidence } } : {}),
  }))

  return {
    report: {
      analysisStatus: 'COMPLETED',
      failureReason: null,
      calibrationMode,
      videoDurationMs: Math.round(computedDuration),
      processedFrames,
      poseDetectedFrames,
      trackingAvailabilityPct,
      openingPartialSkipped,
      fileName: meta.fileName,
    },
    attempts,
    baseline,
  }
}

export function buildUploadedVideoSession<
  TAttempt extends ExerciseAttemptBase = RepAttemptRecord,
>(params: {
  sessionId: string
  athleteName: string
  language: Language
  mode: WorkoutMode
  exerciseId?: ExerciseId
  protocolVersion?: string
  startedAtIso?: string
  endedAtIso?: string
  analysis: UploadedSequenceAnalysis | ExerciseUploadedAnalysis<TAttempt, unknown, unknown>
  telemetry: RuntimeTelemetry
}): StoredWorkoutSession<TAttempt> {
  const nowIso = new Date().toISOString()
  const { report, attempts } = params.analysis
  return {
    sessionId: params.sessionId,
    athleteName: params.athleteName.trim(),
    exerciseId: params.exerciseId ?? 'squat',
    protocolVersion: params.protocolVersion ?? DEFAULT_SQUAT_PROTOCOL.version,
    mode: params.mode,
    source: 'local_video',
    startedAtIso: params.startedAtIso ?? nowIso,
    endedAtIso: params.endedAtIso ?? nowIso,
    workoutDurationMs: Math.round(report.videoDurationMs),
    // Uploaded clips are ALWAYS tagged UNVERIFIED_UPLOAD even when scored.
    verificationStatus: VerificationStatus.UNVERIFIED_UPLOAD,
    syncState: 'SAVED_LOCAL',
    dataProvenance: 'MEASURED',
    attempts: attempts.map(
      (a) =>
        ({
          ...a,
          ...(a.evidence
            ? { evidence: { ...a.evidence, attemptId: `${params.sessionId}-rep-${a.seq}` } }
            : {}),
        }) as TAttempt,
    ),
    metrics: computeSessionMetrics(attempts),
    telemetry: {
      ...params.telemetry,
      processedFrames: report.processedFrames,
      poseDetectedFrames: report.poseDetectedFrames,
      trackingAvailabilityPct: report.trackingAvailabilityPct,
    },
    language: params.language,
    videoAnalysis: { ...report },
  }
}

function waitForEventWithTimeout(
  target: EventTarget,
  successEvent: string,
  errorEvent: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }

    const cleanup = () => {
      window.clearTimeout(timer)
      target.removeEventListener(successEvent, onSuccess)
      target.removeEventListener(errorEvent, onError)
      signal?.removeEventListener('abort', onAbort)
    }

    const onSuccess = () => {
      cleanup()
      resolve()
    }
    const onError = () => {
      cleanup()
      reject(new Error(`Media event failed: ${errorEvent}`))
    }
    const onAbort = () => {
      cleanup()
      reject(new DOMException('Aborted', 'AbortError'))
    }

    const timer = window.setTimeout(() => {
      cleanup()
      reject(new Error(`Media event timed out waiting for ${successEvent}`))
    }, timeoutMs)

    target.addEventListener(successEvent, onSuccess, { once: true })
    target.addEventListener(errorEvent, onError, { once: true })
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Browser HTMLVideoElement adapter for sequential decoding.
 * Validates metadata, dimensions, error events, and seek completion.
 */
export async function createHtmlVideoSequentialSource(
  videoEl: HTMLVideoElement,
  objectUrl: string,
  signal?: AbortSignal,
): Promise<SequentialVideoSource> {
  videoEl.pause()
  videoEl.muted = true
  videoEl.playsInline = true
  videoEl.preload = 'auto'
  videoEl.src = objectUrl

  const loadPromise =
    videoEl.readyState >= 1
      ? Promise.resolve()
      : waitForEventWithTimeout(videoEl, 'loadedmetadata', 'error', 10_000, signal)
  videoEl.load()
  await loadPromise

  if (videoEl.readyState < 2) {
    await waitForEventWithTimeout(videoEl, 'loadeddata', 'error', 10_000, signal)
  }

  const durationMs =
    Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration * 1000 : 0
  const width = videoEl.videoWidth
  const height = videoEl.videoHeight

  let sigCanvas: HTMLCanvasElement | null =
    typeof document !== 'undefined' ? document.createElement('canvas') : null
  if (sigCanvas) {
    sigCanvas.width = 32
    sigCanvas.height = 24
  }
  let sigCtx: CanvasRenderingContext2D | null = sigCanvas
    ? sigCanvas.getContext('2d', { willReadFrequently: true })
    : null
  let prevSig: Uint8ClampedArray | null = null
  let lastUniqueTargetMs = Number.NEGATIVE_INFINITY

  return {
    getDurationMs: () => durationMs,
    getDimensions: () => ({ width, height }),
    async seekToMs(targetMs: number, abortSignal?: AbortSignal): Promise<SeekFrameResult> {
      const targetSec = Math.max(0, targetMs / 1000)
      if (!(videoEl.readyState >= 2 && Math.abs(videoEl.currentTime - targetSec) < 0.001)) {
        const seekPromise = waitForEventWithTimeout(
          videoEl,
          'seeked',
          'error',
          5_000,
          abortSignal,
        )
        videoEl.currentTime = targetSec
        await seekPromise
      }

      const actualMs = Math.max(0, Math.round(videoEl.currentTime * 1000))
      if (!sigCtx) {
        return { frameTimestampMs: actualMs, isNewFrame: true }
      }

      try {
        sigCtx.drawImage(videoEl, 0, 0, 32, 24)
        const curr = sigCtx.getImageData(0, 0, 32, 24).data
        let maxDiff = 255
        if (prevSig !== null) {
          maxDiff = 0
          for (let k = 0; k < curr.length; k += 1) {
            const d = Math.abs(curr[k] - prevSig[k])
            if (d > maxDiff) maxDiff = d
          }
        }
        if (prevSig !== null && maxDiff === 0 && targetMs - lastUniqueTargetMs < 200) {
          return { frameTimestampMs: actualMs, isNewFrame: false }
        }
        if (!prevSig) {
          prevSig = new Uint8ClampedArray(curr.length)
        }
        prevSig.set(curr)
        lastUniqueTargetMs = targetMs
      } catch {
        return { frameTimestampMs: actualMs, isNewFrame: true }
      }
      return { frameTimestampMs: actualMs, isNewFrame: true }
    },
    dispose(): void {
      prevSig = null
      sigCanvas = null
      sigCtx = null
      videoEl.pause()
      videoEl.removeAttribute('src')
      videoEl.load()
    },
  }
}

/**
 * Browser PoseFrameDetector wrapper that downscales high-resolution videos
 * (> 640 px) onto a single reusable offscreen canvas before inference.
 */
export function createScaledCanvasPoseDetector(
  provider: MediaPipePoseProvider,
  videoEl: HTMLVideoElement,
): { detector: PoseFrameDetector; dispose: () => void } {
  const maxDim = UPLOAD_LIMITS.MAX_INFERENCE_DIMENSION
  let workCanvas: HTMLCanvasElement | null = null
  let workCtx: CanvasRenderingContext2D | null = null

  const getInferenceSource = (): HTMLVideoElement | HTMLCanvasElement => {
    const w = videoEl.videoWidth
    const h = videoEl.videoHeight
    if (w <= maxDim && h <= maxDim) {
      return videoEl
    }
    const scale = maxDim / Math.max(w, h)
    const targetW = Math.max(1, Math.round(w * scale))
    const targetH = Math.max(1, Math.round(h * scale))
    if (!workCanvas) {
      workCanvas = document.createElement('canvas')
      workCtx = workCanvas.getContext('2d')
    }
    if (!workCtx) {
      return videoEl
    }
    if (workCanvas.width !== targetW || workCanvas.height !== targetH) {
      workCanvas.width = targetW
      workCanvas.height = targetH
    }
    workCtx.drawImage(videoEl, 0, 0, targetW, targetH)
    return workCanvas
  }

  return {
    detector: {
      startNewStream: (gapMs?: number) => provider.startNewStream(gapMs),
      detectAt: (timestampMs: number) => provider.detectFrame(getInferenceSource(), timestampMs),
      getTelemetry: () => provider.getTelemetry(),
    },
    dispose: () => {
      workCanvas = null
      workCtx = null
    },
  }
}
