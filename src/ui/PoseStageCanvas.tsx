import { useEffect, useRef, useState } from 'react'
import {
  CameraLifecycleController,
  shouldMirrorPreview,
  type CameraFacingMode,
} from '../cv/cameraLifecycle'
import { MediaPipePoseProvider } from '../cv/poseProvider'
import { SitupPhase } from '../exercises/situp/situpTypes'
import { VerticalJumpPhase } from '../exercises/verticalJump/verticalJumpTypes'
import {
  SquatPhase,
  type Point3D,
  type PoseFrameInput,
  type RuntimeTelemetry,
} from '../exercises/types'
import {
  CORE_JOINTS,
  SKELETON_EDGES,
  type CameraErrorCode,
} from './stageTypes'

export interface StageOverlayStep {
  phase: string
  romProgress: number
  activeLeg: 'L' | 'R' | 'BOTH' | 'NONE'
  readiness: { primaryPoseIndex: number }
}

interface PoseStageCanvasProps {
  source: 'webcam' | 'local_video' | null
  videoFileUrl: string | null
  manualPaused: boolean
  frameEpoch: number
  cameraFacing?: CameraFacingMode
  backgroundReleaseToken?: number
  reacquireToken?: number
  onModelStatus: (loading: boolean, delegate: 'GPU' | 'CPU' | 'NONE') => void
  onCameraError: (code: CameraErrorCode | null) => void
  onPoseFrame: (
    frame: PoseFrameInput,
    frameEpoch: number,
    telemetry: RuntimeTelemetry,
  ) => StageOverlayStep | null
  onLocalVideoEnded?: () => void
  onPreviewMirrorChange?: (mirrored: boolean) => void
  onVideoAspectChange?: (aspect: 'portrait' | 'landscape') => void
  onCameraStreamReady?: () => void
  onCameraReacquiringChange?: (reacquiring: boolean) => void
}

const FOOT_EDGES: readonly (readonly [number, number])[] = [
  [27, 29],
  [27, 31],
  [29, 31],
  [28, 30],
  [28, 32],
  [30, 32],
]

function drawOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  landmarks: readonly Point3D[] | undefined,
  phase: string,
  romProgress: number,
  activeLeg: 'L' | 'R' | 'BOTH' | 'NONE',
): void {
  ctx.clearRect(0, 0, width, height)
  if (!landmarks || landmarks.length === 0) return

  const accent =
    phase === SquatPhase.BOTTOM_VALIDATED ||
    phase === SquatPhase.READY_STANDING ||
    phase === SitupPhase.TOP_VALIDATED ||
    phase === SitupPhase.READY_SUPINE ||
    phase === VerticalJumpPhase.FLIGHT ||
    phase === VerticalJumpPhase.LANDING_VALIDATED
      ? '#c8ff2e'
      : phase === SquatPhase.PAUSED_UNCERTAIN ||
          phase === SitupPhase.PAUSED_UNCERTAIN ||
          phase === VerticalJumpPhase.PAUSED_UNCERTAIN
        ? '#4dc9ff'
        : phase === SquatPhase.UNREADY ||
            phase === SitupPhase.WAITING_READINESS ||
            phase === VerticalJumpPhase.WAITING_READINESS
          ? '#ffb020'
          : '#f3f5f8'

  ctx.lineWidth = Math.max(2.5, width / 210)
  ctx.lineCap = 'round'

  for (const [aIdx, bIdx] of SKELETON_EDGES) {
    const a = landmarks[aIdx]
    const b = landmarks[bIdx]
    if (!a || !b) continue
    const vis = Math.min(a.visibility ?? 1, b.visibility ?? 1)
    if (vis < 0.35) continue

    const isLeftActiveEdge =
      (aIdx === 11 && bIdx === 23) ||
      (aIdx === 23 && bIdx === 25) ||
      (aIdx === 25 && bIdx === 27)
    const isRightActiveEdge =
      (aIdx === 12 && bIdx === 24) ||
      (aIdx === 24 && bIdx === 26) ||
      (aIdx === 26 && bIdx === 28)

    const highlighted =
      (isLeftActiveEdge && (activeLeg === 'L' || activeLeg === 'BOTH')) ||
      (isRightActiveEdge && (activeLeg === 'R' || activeLeg === 'BOTH'))

    ctx.strokeStyle = highlighted ? accent : 'rgba(243, 245, 248, 0.55)'
    ctx.beginPath()
    ctx.moveTo(a.x * width, a.y * height)
    ctx.lineTo(b.x * width, b.y * height)
    ctx.stroke()
  }

  // Foot segments (heel/toe) drawn only when clearly visible (helps vertical jump verification).
  ctx.strokeStyle = 'rgba(200, 255, 46, 0.75)'
  for (const [aIdx, bIdx] of FOOT_EDGES) {
    const a = landmarks[aIdx]
    const b = landmarks[bIdx]
    if (!a || !b) continue
    if (Math.min(a.visibility ?? 0, b.visibility ?? 0) < 0.45) continue
    ctx.beginPath()
    ctx.moveTo(a.x * width, a.y * height)
    ctx.lineTo(b.x * width, b.y * height)
    ctx.stroke()
  }

  for (const idx of CORE_JOINTS) {
    const p = landmarks[idx]
    if (!p) continue
    const vis = p.visibility ?? 1
    ctx.fillStyle = vis >= 0.55 ? accent : '#ff5252'
    ctx.beginPath()
    ctx.arc(p.x * width, p.y * height, Math.max(4, width / 120), 0, Math.PI * 2)
    ctx.fill()
  }

  // Imperative vertical depth bar on the far inner edge (no backwards text).
  const barW = Math.max(6, Math.round(width * 0.012))
  const barH = Math.round(height * 0.42)
  const barX = 14
  const barY = Math.round((height - barH) / 2)
  ctx.fillStyle = 'rgba(13, 16, 20, 0.65)'
  ctx.fillRect(barX, barY, barW, barH)

  const clamped = Math.max(0, Math.min(1, romProgress))
  const fillH = Math.round(barH * clamped)
  ctx.fillStyle = clamped >= 0.96 ? '#c8ff2e' : clamped >= 0.5 ? '#4dc9ff' : '#939faf'
  ctx.fillRect(barX, barY + (barH - fillH), barW, fillH)
}

export function PoseStageCanvas({
  source,
  videoFileUrl,
  manualPaused,
  frameEpoch,
  cameraFacing = 'user',
  backgroundReleaseToken = 0,
  reacquireToken = 0,
  onModelStatus,
  onCameraError,
  onPoseFrame,
  onLocalVideoEnded,
  onPreviewMirrorChange,
  onVideoAspectChange,
  onCameraStreamReady,
  onCameraReacquiringChange,
}: PoseStageCanvasProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const providerRef = useRef<MediaPipePoseProvider | null>(null)
  const cameraCtrlRef = useRef<CameraLifecycleController | null>(null)
  const loopControlsRef = useRef<{
    startLoop: () => void
    stopLoop: () => void
    clearCanvas: () => void
  } | null>(null)

  const manualPausedRef = useRef(manualPaused)
  const frameEpochRef = useRef(frameEpoch)
  const cameraFacingRef = useRef<CameraFacingMode>(cameraFacing)
  const lastVideoTimeRef = useRef(-1)
  const lastEpochSeenRef = useRef(frameEpoch)
  const lastReportedAspectRef = useRef<'portrait' | 'landscape' | null>(null)
  const lastFacingRef = useRef<CameraFacingMode>(cameraFacing)
  const lastReleaseTokenRef = useRef(backgroundReleaseToken)
  const lastReacquireTokenRef = useRef(reacquireToken)
  const mountedBootReadyRef = useRef(false)

  const [streamMirror, setStreamMirror] = useState<{
    facing: CameraFacingMode
    mirrored: boolean
  } | null>(null)
  const mirrored =
    source !== 'webcam'
      ? false
      : streamMirror && streamMirror.facing === cameraFacing
        ? streamMirror.mirrored
        : shouldMirrorPreview(source, cameraFacing)

  const callbacksRef = useRef({
    onModelStatus,
    onCameraError,
    onPoseFrame,
    onLocalVideoEnded,
    onPreviewMirrorChange,
    onVideoAspectChange,
    onCameraStreamReady,
    onCameraReacquiringChange,
  })

  useEffect(() => {
    manualPausedRef.current = manualPaused
  }, [manualPaused])

  useEffect(() => {
    cameraFacingRef.current = cameraFacing
  }, [cameraFacing])

  useEffect(() => {
    callbacksRef.current = {
      onModelStatus,
      onCameraError,
      onPoseFrame,
      onLocalVideoEnded,
      onPreviewMirrorChange,
      onVideoAspectChange,
      onCameraStreamReady,
      onCameraReacquiringChange,
    }
  }, [
    onModelStatus,
    onCameraError,
    onPoseFrame,
    onLocalVideoEnded,
    onPreviewMirrorChange,
    onVideoAspectChange,
    onCameraStreamReady,
    onCameraReacquiringChange,
  ])

  // Synchronize canvas & deduplication cache on any epoch transition (Restart Count,
  // Recalibrate, Pause, Resume) WITHOUT tearing down the active webcam stream.
  useEffect(() => {
    const epochChanged = frameEpoch !== lastEpochSeenRef.current
    lastEpochSeenRef.current = frameEpoch
    frameEpochRef.current = frameEpoch
    lastVideoTimeRef.current = -1

    const c = canvasRef.current
    if (c) {
      const ctx = c.getContext('2d')
      if (ctx) ctx.clearRect(0, 0, c.width, c.height)
    }

    if (epochChanged) {
      providerRef.current?.resetTelemetry()
      const v = videoRef.current
      if (source === 'local_video' && v && v.readyState >= 1) {
        try {
          v.currentTime = 0
          if (!manualPausedRef.current) {
            void v.play().catch(() => {})
          }
        } catch {
          // Ignore seek errors on unloaded media.
        }
      }
    }
  }, [frameEpoch, source])

  useEffect(() => {
    if (!source) return
    const videoEl = videoRef.current
    const canvasEl = canvasRef.current
    if (!videoEl || !canvasEl) return

    let cancelled = false
    let rafId: number | null = null
    let rvfcId: number | null = null
    let loopActive = false
    lastVideoTimeRef.current = -1
    lastReportedAspectRef.current = null
    mountedBootReadyRef.current = false

    const cameraCtrl = new CameraLifecycleController({
      initialFacing: cameraFacingRef.current,
      onUnexpectedDisconnect: (code) => {
        if (!cancelled) {
          stopLoop()
          callbacksRef.current.onCameraError(code)
        }
      },
    })
    cameraCtrlRef.current = cameraCtrl

    const stopLoop = () => {
      loopActive = false
      if (rafId !== null) {
        cancelAnimationFrame(rafId)
        rafId = null
      }
      if (rvfcId !== null && 'cancelVideoFrameCallback' in videoEl) {
        ;(
          videoEl as HTMLVideoElement & {
            cancelVideoFrameCallback: (handle: number) => void
          }
        ).cancelVideoFrameCallback(rvfcId)
        rvfcId = null
      }
    }

    const clearCanvas = () => {
      const ctx = canvasEl.getContext('2d')
      if (ctx) ctx.clearRect(0, 0, canvasEl.width, canvasEl.height)
    }

    const scheduleNext = () => {
      if (cancelled || !loopActive) return
      if ('requestVideoFrameCallback' in videoEl) {
        rvfcId = (
          videoEl as HTMLVideoElement & {
            requestVideoFrameCallback: (cb: () => void) => number
          }
        ).requestVideoFrameCallback(processFrame)
      } else {
        rafId = requestAnimationFrame(processFrame)
      }
    }

    const processFrame = () => {
      if (cancelled || !loopActive) return
      const v = videoRef.current
      const c = canvasRef.current
      const provider = providerRef.current
      if (!v || !c || !provider || v.readyState < 2 || v.videoWidth === 0 || v.videoHeight === 0) {
        scheduleNext()
        return
      }

      const nextAspect: 'portrait' | 'landscape' =
        v.videoHeight > v.videoWidth ? 'portrait' : 'landscape'
      if (nextAspect !== lastReportedAspectRef.current) {
        lastReportedAspectRef.current = nextAspect
        callbacksRef.current.onVideoAspectChange?.(nextAspect)
      }

      if (manualPausedRef.current || v.paused || v.ended) {
        scheduleNext()
        return
      }

      // Strict frame deduplication: avoid running inference twice on the same webcam frame.
      if (v.currentTime === lastVideoTimeRef.current) {
        scheduleNext()
        return
      }
      lastVideoTimeRef.current = v.currentTime

      if (c.width !== v.videoWidth || c.height !== v.videoHeight) {
        c.width = v.videoWidth
        c.height = v.videoHeight
      }

      const epochAtStart = frameEpochRef.current
      const nowMs = performance.now()
      const frameTimestampMs = source === 'local_video' ? v.currentTime * 1000 : nowMs

      let detection
      try {
        detection = provider.detectFrame(v, frameTimestampMs)
      } catch {
        scheduleNext()
        return
      }

      // Discard stale detection if Restart Count, Pause, or unmount happened mid-inference.
      if (cancelled || epochAtStart !== frameEpochRef.current || manualPausedRef.current) {
        scheduleNext()
        return
      }

      const poseInput: PoseFrameInput = {
        timestampMs: frameTimestampMs,
        landmarks: detection.allPosesLandmarks[0] ?? [],
        worldLandmarks: detection.allPosesWorldLandmarks[0],
        allPosesLandmarks: detection.allPosesLandmarks,
        frameLuma: detection.frameLuma,
        frameWidth: v.videoWidth,
        frameHeight: v.videoHeight,
      }

      const step = callbacksRef.current.onPoseFrame(
        poseInput,
        epochAtStart,
        provider.getTelemetry(),
      )
      if (!step) {
        scheduleNext()
        return
      }

      const ctx = c.getContext('2d')
      if (ctx) {
        const chosenLandmarks =
          step.readiness.primaryPoseIndex >= 0
            ? detection.allPosesLandmarks[step.readiness.primaryPoseIndex]
            : undefined
        drawOverlay(
          ctx,
          c.width,
          c.height,
          chosenLandmarks,
          step.phase,
          step.romProgress,
          step.activeLeg,
        )
      }

      scheduleNext()
    }

    const startLoop = () => {
      if (cancelled) return
      stopLoop()
      loopActive = true
      scheduleNext()
    }

    loopControlsRef.current = { startLoop, stopLoop, clearCanvas }

    const cleanupMedia = () => {
      stopLoop()
      cameraCtrl.stop()
      videoEl.pause()
      videoEl.srcObject = null
      videoEl.removeAttribute('src')
      clearCanvas()
    }

    const handleVideoEnded = () => {
      if (source === 'local_video') {
        callbacksRef.current.onLocalVideoEnded?.()
      }
    }

    async function boot() {
      callbacksRef.current.onCameraError(null)
      callbacksRef.current.onModelStatus(true, 'NONE')

      if (!providerRef.current) {
        providerRef.current = new MediaPipePoseProvider()
      }
      const provider = providerRef.current
      provider.resetTelemetry()

      let delegate: 'GPU' | 'CPU' = 'CPU'
      try {
        delegate = await provider.initialize()
      } catch {
        if (!cancelled) {
          callbacksRef.current.onModelStatus(false, 'NONE')
          callbacksRef.current.onCameraError('UNKNOWN')
        }
        return
      }

      if (cancelled) return
      callbacksRef.current.onModelStatus(false, delegate)
      mountedBootReadyRef.current = true

      if (source === 'webcam') {
        const res = await cameraCtrl.acquire(cameraFacingRef.current)
        if (cancelled || res.cancelled) return
        if (!res.ok || !res.stream) {
          callbacksRef.current.onCameraError(res.errorCode ?? 'UNKNOWN')
          return
        }

        setStreamMirror({ facing: cameraFacingRef.current, mirrored: res.mirrored })
        callbacksRef.current.onPreviewMirrorChange?.(res.mirrored)
        videoEl!.srcObject = res.stream as MediaStream
      } else if (source === 'local_video' && videoFileUrl) {
        callbacksRef.current.onPreviewMirrorChange?.(false)
        videoEl!.src = videoFileUrl
        videoEl!.addEventListener('ended', handleVideoEnded)
      } else {
        return
      }

      try {
        await videoEl!.play()
      } catch {
        if (!cancelled) callbacksRef.current.onCameraError('UNKNOWN')
        return
      }

      if (cancelled) return
      if (source === 'webcam') {
        callbacksRef.current.onCameraStreamReady?.()
      }
      startLoop()
    }

    void boot()

    return () => {
      cancelled = true
      mountedBootReadyRef.current = false
      loopControlsRef.current = null
      cameraCtrlRef.current = null
      videoEl.removeEventListener('ended', handleVideoEnded)
      cleanupMedia()
    }
  }, [source, videoFileUrl])

  // Intentional background track release (never emits false CAMERA_DISCONNECTED).
  useEffect(() => {
    if (backgroundReleaseToken === lastReleaseTokenRef.current) return
    lastReleaseTokenRef.current = backgroundReleaseToken
    if (source !== 'webcam') return

    loopControlsRef.current?.stopLoop()
    cameraCtrlRef.current?.releaseForBackground()
    const v = videoRef.current
    if (v) {
      v.pause()
      v.srcObject = null
    }
    lastVideoTimeRef.current = -1
    loopControlsRef.current?.clearCanvas()
    callbacksRef.current.onCameraReacquiringChange?.(false)
  }, [backgroundReleaseToken, source])

  // Explicit user-initiated Resume / Retry camera reacquisition.
  useEffect(() => {
    if (reacquireToken === lastReacquireTokenRef.current) return
    lastReacquireTokenRef.current = reacquireToken
    if (source !== 'webcam' || !mountedBootReadyRef.current) return
    const ctrl = cameraCtrlRef.current
    const v = videoRef.current
    const loops = loopControlsRef.current
    if (!ctrl || !v || !loops) return

    let aborted = false
    const tokenAtStart = backgroundReleaseToken
    callbacksRef.current.onCameraReacquiringChange?.(true)
    loops.stopLoop()
    loops.clearCanvas()
    lastVideoTimeRef.current = -1
    providerRef.current?.startNewStream()

    void (async () => {
      const res = await ctrl.reacquireFromUserResume()
      if (aborted || res.cancelled || lastReleaseTokenRef.current !== tokenAtStart) {
        callbacksRef.current.onCameraReacquiringChange?.(false)
        return
      }
      if (!res.ok || !res.stream) {
        callbacksRef.current.onCameraReacquiringChange?.(false)
        callbacksRef.current.onCameraError(res.errorCode ?? 'UNKNOWN')
        return
      }

      setStreamMirror({ facing: cameraFacingRef.current, mirrored: res.mirrored })
      callbacksRef.current.onPreviewMirrorChange?.(res.mirrored)
      v.srcObject = res.stream as MediaStream

      try {
        await v.play()
      } catch {
        callbacksRef.current.onCameraReacquiringChange?.(false)
        if (!aborted) callbacksRef.current.onCameraError('UNKNOWN')
        return
      }

      if (aborted || lastReleaseTokenRef.current !== tokenAtStart) {
        callbacksRef.current.onCameraReacquiringChange?.(false)
        return
      }
      callbacksRef.current.onCameraReacquiringChange?.(false)
      callbacksRef.current.onCameraStreamReady?.()
      loops.startLoop()
    })()

    return () => {
      aborted = true
    }
  }, [reacquireToken, source, backgroundReleaseToken])

  // Switch front <-> rear camera without reloading MediaPipe WASM/model.
  useEffect(() => {
    if (cameraFacing === lastFacingRef.current) return
    lastFacingRef.current = cameraFacing
    if (source !== 'webcam') {
      callbacksRef.current.onPreviewMirrorChange?.(false)
      return
    }
    const ctrl = cameraCtrlRef.current
    const v = videoRef.current
    const loops = loopControlsRef.current
    if (!ctrl || !v || !loops || !mountedBootReadyRef.current) return

    let aborted = false
    const previousState = ctrl.getState()
    if (previousState === 'released_background' || previousState === 'idle') {
      void ctrl.switchFacing(cameraFacing)
      callbacksRef.current.onPreviewMirrorChange?.(shouldMirrorPreview('webcam', cameraFacing))
      return
    }

    callbacksRef.current.onCameraReacquiringChange?.(true)
    loops.stopLoop()
    loops.clearCanvas()
    lastVideoTimeRef.current = -1
    providerRef.current?.startNewStream()

    void (async () => {
      const res = await ctrl.switchFacing(cameraFacing)
      if (!res || aborted || res.cancelled) {
        callbacksRef.current.onCameraReacquiringChange?.(false)
        return
      }
      if (!res.ok || !res.stream) {
        callbacksRef.current.onCameraReacquiringChange?.(false)
        callbacksRef.current.onCameraError(res.errorCode ?? 'UNKNOWN')
        return
      }

      setStreamMirror({ facing: cameraFacing, mirrored: res.mirrored })
      callbacksRef.current.onPreviewMirrorChange?.(res.mirrored)
      v.srcObject = res.stream as MediaStream
      try {
        await v.play()
      } catch {
        callbacksRef.current.onCameraReacquiringChange?.(false)
        if (!aborted) callbacksRef.current.onCameraError('UNKNOWN')
        return
      }
      if (aborted) return
      callbacksRef.current.onCameraReacquiringChange?.(false)
      callbacksRef.current.onCameraStreamReady?.()
      loops.startLoop()
    })()

    return () => {
      aborted = true
    }
  }, [cameraFacing, source])

  useEffect(() => {
    return () => {
      providerRef.current?.dispose()
      providerRef.current = null
    }
  }, [])

  return (
    <>
      <video
        ref={videoRef}
        className={`stage-video ${mirrored ? 'mirrored' : ''}`}
        playsInline
        muted
      />
      <canvas ref={canvasRef} className={`stage-canvas ${mirrored ? 'mirrored' : ''}`} />
    </>
  )
}
