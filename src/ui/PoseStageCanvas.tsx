import { useEffect, useRef, type RefObject } from 'react'
import { MediaPipePoseProvider } from '../cv/poseProvider'
import type { SquatStateMachine } from '../exercises/squat/squatStateMachine'
import {
  SquatPhase,
  type Point3D,
  type RuntimeTelemetry,
  type SquatStepResult,
} from '../exercises/types'
import {
  CORE_JOINTS,
  SKELETON_EDGES,
  type CameraErrorCode,
  type StageUiSnapshot,
} from './stageTypes'

interface PoseStageCanvasProps {
  source: 'webcam' | 'local_video' | null
  videoFileUrl: string | null
  manualPaused: boolean
  fsmRef: RefObject<SquatStateMachine>
  onModelStatus: (loading: boolean, delegate: 'GPU' | 'CPU' | 'NONE') => void
  onCameraError: (code: CameraErrorCode | null) => void
  onSnapshot: (snapshot: StageUiSnapshot) => void
  onRepEvent: (step: SquatStepResult) => void
  onLocalVideoEnded?: () => void
  telemetrySinkRef: RefObject<RuntimeTelemetry>
}

function mapMediaError(err: unknown): CameraErrorCode {
  const name = err instanceof Error ? err.name : ''
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return 'PERMISSION_DENIED'
  if (name === 'NotReadableError' || name === 'TrackStartError') return 'CAMERA_IN_USE'
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'NO_CAMERA_FOUND'
  return 'UNKNOWN'
}

function drawOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  landmarks: readonly Point3D[] | undefined,
  phase: SquatPhase,
  romProgress: number,
  activeLeg: 'L' | 'R' | 'BOTH' | 'NONE',
): void {
  ctx.clearRect(0, 0, width, height)
  if (!landmarks || landmarks.length === 0) return

  const accent =
    phase === SquatPhase.BOTTOM_VALIDATED || phase === SquatPhase.READY_STANDING
      ? '#c8ff2e'
      : phase === SquatPhase.PAUSED_UNCERTAIN
        ? '#4dc9ff'
        : phase === SquatPhase.UNREADY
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

    const isLeftLegEdge =
      (aIdx === 23 && bIdx === 25) || (aIdx === 25 && bIdx === 27)
    const isRightLegEdge =
      (aIdx === 24 && bIdx === 26) || (aIdx === 26 && bIdx === 28)

    const highlighted =
      (isLeftLegEdge && (activeLeg === 'L' || activeLeg === 'BOTH')) ||
      (isRightLegEdge && (activeLeg === 'R' || activeLeg === 'BOTH'))

    ctx.strokeStyle = highlighted ? accent : 'rgba(243, 245, 248, 0.55)'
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
  fsmRef,
  onModelStatus,
  onCameraError,
  onSnapshot,
  onRepEvent,
  onLocalVideoEnded,
  telemetrySinkRef,
}: PoseStageCanvasProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const providerRef = useRef<MediaPipePoseProvider | null>(null)
  const manualPausedRef = useRef(manualPaused)
  const callbacksRef = useRef({
    onModelStatus,
    onCameraError,
    onSnapshot,
    onRepEvent,
    onLocalVideoEnded,
  })

  useEffect(() => {
    manualPausedRef.current = manualPaused
  }, [manualPaused])

  useEffect(() => {
    callbacksRef.current = {
      onModelStatus,
      onCameraError,
      onSnapshot,
      onRepEvent,
      onLocalVideoEnded,
    }
  }, [onModelStatus, onCameraError, onSnapshot, onRepEvent, onLocalVideoEnded])

  useEffect(() => {
    if (!source) return
    const videoEl = videoRef.current
    const canvasEl = canvasRef.current
    if (!videoEl || !canvasEl) return

    let cancelled = false
    let activeStream: MediaStream | null = null
    let rafId: number | null = null
    let rvfcId: number | null = null
    let lastVideoTime = -1
    let lastUiPushMs = 0
    let lastPhase: SquatPhase | null = null
    let lastCalibBucket = -1
    let lastBlockingGate: string | null = null

    const stopLoop = () => {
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

    const cleanupMedia = () => {
      stopLoop()
      if (activeStream) {
        for (const track of activeStream.getTracks()) {
          track.onended = null
          track.stop()
        }
        activeStream = null
      }
      videoEl.pause()
      videoEl.srcObject = null
      videoEl.removeAttribute('src')
      const ctx = canvasEl.getContext('2d')
      if (ctx) ctx.clearRect(0, 0, canvasEl.width, canvasEl.height)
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

      if (source === 'webcam') {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
          callbacksRef.current.onCameraError('INSECURE_CONTEXT')
          return
        }

        try {
          activeStream = await navigator.mediaDevices.getUserMedia({
            video: {
              width: { ideal: 640 },
              height: { ideal: 480 },
              frameRate: { ideal: 30, max: 30 },
              facingMode: 'user',
            },
            audio: false,
          })
        } catch (err) {
          if (err instanceof Error && err.name === 'OverconstrainedError') {
            try {
              activeStream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'user' },
                audio: false,
              })
            } catch (retryErr) {
              if (!cancelled) callbacksRef.current.onCameraError(mapMediaError(retryErr))
              return
            }
          } else {
            if (!cancelled) callbacksRef.current.onCameraError(mapMediaError(err))
            return
          }
        }

        if (cancelled) {
          for (const t of activeStream.getTracks()) t.stop()
          return
        }

        const primaryTrack = activeStream.getVideoTracks()[0]
        if (primaryTrack) {
          primaryTrack.onended = () => {
            if (!cancelled) callbacksRef.current.onCameraError('CAMERA_DISCONNECTED')
          }
        }
        videoEl!.srcObject = activeStream
      } else if (source === 'local_video' && videoFileUrl) {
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

      const scheduleNext = () => {
        if (cancelled) return
        if ('requestVideoFrameCallback' in videoEl!) {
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
        if (cancelled) return
        const v = videoRef.current
        const c = canvasRef.current
        if (!v || !c || v.readyState < 2 || v.videoWidth === 0 || v.videoHeight === 0) {
          scheduleNext()
          return
        }

        if (manualPausedRef.current || v.paused || v.ended) {
          scheduleNext()
          return
        }

        // Strict frame deduplication: avoid running inference twice on the same webcam frame.
        if (v.currentTime === lastVideoTime) {
          scheduleNext()
          return
        }
        lastVideoTime = v.currentTime

        if (c.width !== v.videoWidth || c.height !== v.videoHeight) {
          c.width = v.videoWidth
          c.height = v.videoHeight
        }

        const nowMs = performance.now()
        const frameTimestampMs = source === 'local_video' ? v.currentTime * 1000 : nowMs

        let detection
        try {
          detection = provider.detectFrame(v, frameTimestampMs)
        } catch {
          scheduleNext()
          return
        }

        const primaryLandmarks = detection.allPosesLandmarks[0] ?? []
        const primaryWorld = detection.allPosesWorldLandmarks[0]

        const step = fsmRef.current.update({
          timestampMs: frameTimestampMs,
          landmarks: primaryLandmarks,
          worldLandmarks: primaryWorld,
          allPosesLandmarks: detection.allPosesLandmarks,
          frameLuma: detection.frameLuma,
        })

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

        const telemetry = provider.getTelemetry()
        telemetrySinkRef.current = telemetry

        // Emit discrete events immediately; throttle continuous UI snapshots to ~4 Hz.
        if (step.event) {
          callbacksRef.current.onRepEvent(step)
        }

        const calibBucket = Math.floor(step.calibrationProgress * 20)
        const stateChanged =
          step.phase !== lastPhase ||
          calibBucket !== lastCalibBucket ||
          step.readiness.primaryBlockingGate !== lastBlockingGate ||
          step.event !== null

        if (stateChanged || nowMs - lastUiPushMs >= 250) {
          lastUiPushMs = nowMs
          lastPhase = step.phase
          lastCalibBucket = calibBucket
          lastBlockingGate = step.readiness.primaryBlockingGate
          callbacksRef.current.onSnapshot({ step, telemetry })
        }

        scheduleNext()
      }

      scheduleNext()
    }

    void boot()

    return () => {
      cancelled = true
      videoEl.removeEventListener('ended', handleVideoEnded)
      cleanupMedia()
    }
  }, [source, videoFileUrl, fsmRef, telemetrySinkRef])

  useEffect(() => {
    return () => {
      providerRef.current?.dispose()
      providerRef.current = null
    }
  }, [])

  const mirrored = source === 'webcam'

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
