import { useEffect, useRef, useState } from 'react'
import {
  formatClock,
  type StoredWorkoutSession,
} from '../analytics/sessionMetrics'
import { MediaPipePoseProvider } from '../cv/poseProvider'
import type { AnyExerciseModule, ExerciseAttemptBase } from '../exercises/contract'
import { squatExerciseModule } from '../exercises/squat/squatExerciseModule'
import {
  BLAZEPOSE,
  type Point3D,
  type WorkoutMode,
} from '../exercises/types'
import type { Language, TranslationDictionary } from '../i18n/types'
import {
  buildFailureReport,
  buildUploadedVideoSession,
  createEmptyTelemetry,
  createHtmlVideoSequentialSource,
  createScaledCanvasPoseDetector,
  extractVideoPoseFramesSequential,
  validateUploadedVideoFile,
  type SequentialExtractionProgress,
} from '../workout/uploadedVideoAnalyzer'

interface UploadedVideoStageProps {
  file: File
  mode: WorkoutMode
  athleteName: string
  lang: Language
  dict: TranslationDictionary
  exerciseModule?: AnyExerciseModule
  onComplete: (session: StoredWorkoutSession<ExerciseAttemptBase>, sourceFile: File) => void
  onCancel: () => void
}

const PREVIEW_BONES: readonly (readonly [number, number])[] = [
  [BLAZEPOSE.LEFT_SHOULDER, BLAZEPOSE.RIGHT_SHOULDER],
  [BLAZEPOSE.LEFT_SHOULDER, BLAZEPOSE.LEFT_HIP],
  [BLAZEPOSE.RIGHT_SHOULDER, BLAZEPOSE.RIGHT_HIP],
  [BLAZEPOSE.LEFT_HIP, BLAZEPOSE.RIGHT_HIP],
  [BLAZEPOSE.LEFT_HIP, BLAZEPOSE.LEFT_KNEE],
  [BLAZEPOSE.LEFT_KNEE, BLAZEPOSE.LEFT_ANKLE],
  [BLAZEPOSE.RIGHT_HIP, BLAZEPOSE.RIGHT_KNEE],
  [BLAZEPOSE.RIGHT_KNEE, BLAZEPOSE.RIGHT_ANKLE],
]

function drawPreviewSkeleton(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  landmarks: readonly Point3D[] | undefined,
): void {
  ctx.clearRect(0, 0, width, height)
  if (!landmarks || landmarks.length === 0) return

  ctx.lineCap = 'round'
  for (const [a, b] of PREVIEW_BONES) {
    const p1 = landmarks[a]
    const p2 = landmarks[b]
    if (!p1 || !p2) continue
    if ((p1.visibility ?? 1) < 0.45 || (p2.visibility ?? 1) < 0.45) continue
    ctx.lineWidth = 5.5
    ctx.strokeStyle = 'rgba(17, 18, 16, 0.72)'
    ctx.beginPath()
    ctx.moveTo(p1.x * width, p1.y * height)
    ctx.lineTo(p2.x * width, p2.y * height)
    ctx.stroke()

    ctx.lineWidth = 3
    ctx.strokeStyle = '#72C7BA'
    ctx.beginPath()
    ctx.moveTo(p1.x * width, p1.y * height)
    ctx.lineTo(p2.x * width, p2.y * height)
    ctx.stroke()
  }

  ctx.fillStyle = '#F1F3EB'
  const joints = [
    BLAZEPOSE.LEFT_SHOULDER,
    BLAZEPOSE.RIGHT_SHOULDER,
    BLAZEPOSE.LEFT_HIP,
    BLAZEPOSE.RIGHT_HIP,
    BLAZEPOSE.LEFT_KNEE,
    BLAZEPOSE.RIGHT_KNEE,
    BLAZEPOSE.LEFT_ANKLE,
    BLAZEPOSE.RIGHT_ANKLE,
  ]
  for (const idx of joints) {
    const p = landmarks[idx]
    if (!p || (p.visibility ?? 1) < 0.45) continue
    ctx.beginPath()
    ctx.arc(p.x * width, p.y * height, 4, 0, Math.PI * 2)
    ctx.fill()
  }
}

export function UploadedVideoStage({
  file,
  mode,
  athleteName,
  lang,
  dict,
  exerciseModule = squatExerciseModule,
  onComplete,
  onCancel,
}: UploadedVideoStageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const callbacksRef = useRef({ onComplete, onCancel, athleteName, lang, mode, exerciseModule })
  useEffect(() => {
    callbacksRef.current = { onComplete, onCancel, athleteName, lang, mode, exerciseModule }
  }, [onComplete, onCancel, athleteName, lang, mode, exerciseModule])

  const [modelLoading, setModelLoading] = useState(true)
  const [delegate, setDelegate] = useState<'GPU' | 'CPU' | 'NONE'>('NONE')
  const [progress, setProgress] = useState<SequentialExtractionProgress | null>(null)

  useEffect(() => {
    const videoEl = videoRef.current
    const canvasEl = canvasRef.current
    if (!videoEl || !canvasEl) return

    const abortController = new AbortController()
    abortRef.current = abortController
    const { signal } = abortController

    let disposed = false
    let objectUrl: string | null = null
    let provider: MediaPipePoseProvider | null = null
    let videoSource: Awaited<ReturnType<typeof createHtmlVideoSequentialSource>> | null = null
    let scaled: ReturnType<typeof createScaledCanvasPoseDetector> | null = null

    const emitFailure = (
      status: Parameters<typeof buildFailureReport>[0]['status'],
      reason: Parameters<typeof buildFailureReport>[0]['reason'],
      durationMs = 0,
      processedFrames = 0,
      poseDetectedFrames = 0,
      telemetry = createEmptyTelemetry(),
    ) => {
      if (disposed || signal.aborted) return
      const report = buildFailureReport({
        fileName: file.name,
        status,
        reason,
        videoDurationMs: durationMs,
        processedFrames,
        poseDetectedFrames,
      })
      const activeModule = callbacksRef.current.exerciseModule
      const session = buildUploadedVideoSession({
        sessionId: crypto.randomUUID(),
        athleteName: callbacksRef.current.athleteName,
        language: callbacksRef.current.lang,
        mode: callbacksRef.current.mode,
        exerciseId: activeModule.id,
        protocolVersion: activeModule.protocolVersion,
        analysis: { report, attempts: [], baseline: null },
        telemetry,
      })
      callbacksRef.current.onComplete(session, file)
    }

    const run = async () => {
      const startedAtIso = new Date().toISOString()
      const fileCheck = validateUploadedVideoFile(file)
      if (!fileCheck.ok && fileCheck.status && fileCheck.reason) {
        emitFailure(fileCheck.status, fileCheck.reason)
        return
      }

      setModelLoading(true)
      provider = new MediaPipePoseProvider()

      let activeDelegate: 'GPU' | 'CPU'
      try {
        activeDelegate = await provider.initialize()
      } catch {
        if (!disposed && !signal.aborted) {
          setModelLoading(false)
          emitFailure('VIDEO_DECODE_FAILED', 'DECODE_ERROR')
        }
        return
      }

      if (disposed || signal.aborted) return
      setDelegate(activeDelegate)
      setModelLoading(false)

      objectUrl = URL.createObjectURL(file)
      try {
        videoSource = await createHtmlVideoSequentialSource(videoEl, objectUrl, signal)
      } catch {
        if (!disposed && !signal.aborted) {
          emitFailure('VIDEO_DECODE_FAILED', 'DECODE_ERROR')
        }
        return
      }

      if (disposed || signal.aborted) return

      const dims = videoSource.getDimensions()
      if (dims.width > 0 && dims.height > 0) {
        canvasEl.width = dims.width
        canvasEl.height = dims.height
      }

      scaled = createScaledCanvasPoseDetector(provider, videoEl)
      const extracted = await extractVideoPoseFramesSequential({
        source: videoSource,
        detector: scaled.detector,
        signal,
        onFramePreview: (frame) => {
          const ctx = canvasEl.getContext('2d')
          if (!ctx) return
          drawPreviewSkeleton(ctx, canvasEl.width, canvasEl.height, frame.landmarks)
        },
        onProgress: (next) => {
          if (disposed || signal.aborted) return
          if (next.frameIndex === 1 || next.frameIndex % 2 === 0 || next.frameIndex === next.totalFrames) {
            setProgress(next)
          }
        },
      })

      if (disposed || signal.aborted) return

      if (!extracted.ok) {
        if (extracted.cancelled) return
        emitFailure(
          extracted.status,
          extracted.reason,
          extracted.durationMs,
          extracted.processedFrames,
          extracted.poseDetectedFrames,
          extracted.telemetry,
        )
        return
      }

      const activeModule = callbacksRef.current.exerciseModule
      const analysis = activeModule.analyzeUploadedSequence(extracted.frames, {
        fileName: file.name,
        videoDurationMs: extracted.durationMs,
        telemetry: extracted.telemetry,
      })

      const session = buildUploadedVideoSession({
        sessionId: crypto.randomUUID(),
        athleteName: callbacksRef.current.athleteName,
        language: callbacksRef.current.lang,
        mode: callbacksRef.current.mode,
        exerciseId: activeModule.id,
        protocolVersion: activeModule.protocolVersion,
        startedAtIso,
        endedAtIso: new Date().toISOString(),
        analysis,
        telemetry: extracted.telemetry,
      })
      callbacksRef.current.onComplete(session, file)
    }

    void run()

    return () => {
      disposed = true
      abortController.abort()
      abortRef.current = null
      scaled?.dispose()
      scaled = null
      videoSource?.dispose()
      videoSource = null
      provider?.dispose()
      provider = null
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
        objectUrl = null
      }
      const ctx = canvasEl.getContext('2d')
      if (ctx) ctx.clearRect(0, 0, canvasEl.width, canvasEl.height)
    }
  }, [file])

  const pct =
    progress && progress.totalFrames > 0
      ? Math.min(100, Math.round((progress.frameIndex / progress.totalFrames) * 100))
      : 0

  const handleCancelClick = () => {
    abortRef.current?.abort()
    onCancel()
  }

  return (
    <>
      <video ref={videoRef} className="stage-video" playsInline muted />
      <canvas ref={canvasRef} className="stage-canvas" />

      <div className="stage-top-badges">
        <span className="phase-badge info">
          <span className="phase-dot" aria-hidden="true" />
          {modelLoading ? dict.loadingModel : dict.uploadAnalyzingTitle}
        </span>
        {delegate !== 'NONE' && <span className="phase-badge tabular">{delegate}</span>}
      </div>

      <div className="upload-progress-overlay">
        <div className="upload-progress-head">
          <strong className="tabular">{progress ? `${pct}%` : '—'}</strong>
          <span className="muted-note tabular">
            {progress
              ? `${progress.frameIndex} / ${progress.totalFrames} · ${formatClock(progress.mediaTimeMs)} / ${formatClock(progress.durationMs)}`
              : file.name}
          </span>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="upload-progress-foot">
          <span className="muted-note">{dict.uploadAnalyzingFrames}</span>
          <button type="button" className="btn-secondary" onClick={handleCancelClick}>
            {dict.uploadCancelBtn}
          </button>
        </div>
      </div>
    </>
  )
}
