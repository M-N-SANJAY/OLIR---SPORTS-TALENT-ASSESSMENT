import { useEffect, useRef, useState } from 'react'
import {
  CameraLifecycleController,
  shouldMirrorPreview,
  type CameraFacingMode,
} from '../cv/cameraLifecycle'
import { MediaPipePoseProvider } from '../cv/poseProvider'
import { SitupPhase } from '../exercises/situp/situpTypes'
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

function drawRoundedPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rad, y)
  ctx.lineTo(x + w - rad, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad)
  ctx.lineTo(x + w, y + h - rad)
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h)
  ctx.lineTo(x + rad, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad)
  ctx.lineTo(x, y + rad)
  ctx.quadraticCurveTo(x, y, x + rad, y)
  ctx.closePath()
}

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
    phase === SquatPhase.BOTTOM_VALIDATED || phase === SitupPhase.TOP_VALIDATED
      ? '#38C988'
      : phase === SquatPhase.READY_STANDING || phase === SitupPhase.READY_SUPINE
        ? '#F5F6F7'
        : phase === SquatPhase.PAUSED_UNCERTAIN || phase === SitupPhase.PAUSED_UNCERTAIN
          ? '#7EA8D1'
          : phase === SquatPhase.UNREADY ||
              phase === SquatPhase.CALIBRATING ||
              phase === SitupPhase.WAITING_READINESS ||
              phase === SitupPhase.SUPINE_CALIBRATING
            ? '#E9A36F'
            : '#F07859'

  const baseWidth = Math.max(2.6, width / 205)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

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

    // Subtle dark outer halo for crisp legibility against bright walls or outdoor skies.
    ctx.strokeStyle = 'rgba(7, 9, 13, 0.56)'
    ctx.lineWidth = baseWidth + 2.6
    ctx.beginPath()
    ctx.moveTo(a.x * width, a.y * height)
    ctx.lineTo(b.x * width, b.y * height)
    ctx.stroke()

    ctx.strokeStyle = highlighted ? accent : 'rgba(245, 246, 247, 0.88)'
    ctx.lineWidth = baseWidth
    ctx.beginPath()
    ctx.moveTo(a.x * width, a.y * height)
    ctx.lineTo(b.x * width, b.y * height)
    ctx.stroke()
  }

  const jointR = Math.max(4, width / 122)
  for (const idx of CORE_JOINTS) {
    const p = landmarks[idx]
    if (!p) continue
    const vis = p.visibility ?? 1
    ctx.beginPath()
    ctx.arc(p.x * width, p.y * height, jointR + 1.2, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(245, 246, 247, 0.92)'
    ctx.fill()

    ctx.beginPath()
    ctx.arc(p.x * width, p.y * height, jointR - 0.3, 0, Math.PI * 2)
    ctx.fillStyle = vis >= 0.55 ? accent : '#E5485B'
    ctx.fill()
  }

  // Firefly-inspired right-edge rounded vertical ROM capsule.
  const barW = Math.max(10, Math.round(width * 0.02))
  const barH = Math.round(height * 0.36)
  const barX = width - barW - 14
  const barY = Math.round((height - barH) / 2)

  ctx.fillStyle = 'rgba(9, 11, 16, 0.6)'
  drawRoundedPill(ctx, barX, barY, barW, barH, barW / 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(241, 239, 234, 0.22)'
  ctx.lineWidth = 1
  ctx.stroke()

  const clamped = Math.max(0, Math.min(1, romProgress))
  if (clamped > 0.02) {
    const innerPad = 2
    const maxFillH = barH - innerPad * 2
    const fillH = Math.max(barW - innerPad * 2, Math.round(maxFillH * clamped))
    const fillX = barX + innerPad
    const fillW = barW - innerPad * 2
    const fillY = barY + barH - innerPad - fillH

    ctx.fillStyle = clamped >= 0.96 ? '#38C988' : clamped >= 0.5 ? '#F07859' : '#E9A36F'
    drawRoundedPill(ctx, fillX, fillY, fillW, fillH, fillW / 2)
    ctx.fill()
  }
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
