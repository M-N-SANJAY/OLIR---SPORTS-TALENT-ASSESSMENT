import { useEffect, useRef, useState } from 'react'
import { createEphemeralVideoPreviewController } from '../analytics/repEvidenceViewModel'
import { formatTimestampMs } from '../analytics/sessionMetrics'
import type { ExerciseId } from '../exercises/contract'
import {
  BLAZEPOSE,
  EvidenceSelectionReason,
  type CompactPoseJoint,
  type UnscoredEvidenceReason,
} from '../exercises/types'
import type { TranslationDictionary } from '../i18n/types'
import { SKELETON_EDGES } from './stageTypes'

interface RepEvidencePreviewProps {
  exerciseId?: ExerciseId
  sourceVideoFile: File
  maxDepthTimestampMs: number
  faultTimestampMs: number | null
  startTimestampMs: number
  completionTimestampMs: number
  isRejected: boolean
  isUnscored?: boolean
  minKneeAngleDeg: number
  measuredRatio: number
  targetDepthRatio: number
  calibratedSpan: number | null
  maxDepthPose?: readonly CompactPoseJoint[]
  faultPose?: readonly CompactPoseJoint[] | null
  maxDepthSelectionReason?: EvidenceSelectionReason | null
  faultSelectionReason?: EvidenceSelectionReason | null
  unscoredReason?: UnscoredEvidenceReason | null
  trackingLossEndTimestampMs?: number | null
  situpMetricPill?: string | null
  vjumpMetricPill?: string | null
  dict: TranslationDictionary
}

const EVIDENCE_FOOT_EDGES: readonly (readonly [number, number])[] = [
  [27, 29],
  [27, 31],
  [29, 31],
  [28, 30],
  [28, 32],
  [30, 32],
]

interface OverlayDrawOptions {
  exerciseId: ExerciseId
  pose: readonly CompactPoseJoint[]
  isFaultCard: boolean
  isRejected: boolean
  isUnscored: boolean
  minKneeAngleDeg: number
  measuredRatio: number
  targetDepthRatio: number
  calibratedSpan: number | null
  faultSelectionReason: EvidenceSelectionReason | null
  trackingLossWindowText: string | null
  targetLabel: string
  measuredLabel: string
  situpMetricPill: string | null
  vjumpMetricPill: string | null
}

function getJoint(pose: readonly CompactPoseJoint[], idx: number): CompactPoseJoint | undefined {
  return pose.find((j) => j.idx === idx)
}

function avgJointY(
  pose: readonly CompactPoseJoint[],
  aIdx: number,
  bIdx: number,
): number | null {
  const a = getJoint(pose, aIdx)
  const b = getJoint(pose, bIdx)
  if (a && b && a.vis >= 0.45 && b.vis >= 0.45) return (a.y + b.y) / 2
  if (a && a.vis >= 0.45) return a.y
  if (b && b.vis >= 0.45) return b.y
  return null
}

function drawEvidenceOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opts: OverlayDrawOptions,
): void {
  const { pose } = opts
  if (pose.length === 0) return

  const byIdx = new Map<number, CompactPoseJoint>()
  for (const j of pose) byIdx.set(j.idx, j)

  const hipYNorm = avgJointY(pose, BLAZEPOSE.LEFT_HIP, BLAZEPOSE.RIGHT_HIP)
  const kneeYNorm = avgJointY(pose, BLAZEPOSE.LEFT_KNEE, BLAZEPOSE.RIGHT_KNEE)

  // Draw calibrated horizontal reference lines behind skeleton (squat only).
  if (opts.exerciseId === 'squat' && kneeYNorm !== null && hipYNorm !== null) {
    const kneeY = kneeYNorm * height
    const hipY = hipYNorm * height

    ctx.save()
    ctx.setLineDash([5, 4])
    ctx.lineWidth = 1.5

    // Knee crease reference line (cyan).
    ctx.strokeStyle = 'rgba(77, 201, 255, 0.85)'
    ctx.beginPath()
    ctx.moveTo(8, kneeY)
    ctx.lineTo(width - 8, kneeY)
    ctx.stroke()

    // Parallel target line relative to calibrated hip-to-knee span (electric lime).
    if (opts.calibratedSpan !== null && opts.calibratedSpan > 0.03) {
      const targetHipY = (kneeYNorm - opts.targetDepthRatio * opts.calibratedSpan) * height
      if (
        opts.isFaultCard &&
        opts.faultSelectionReason === EvidenceSelectionReason.DEPTH_ABOVE_PARALLEL_BOUNDARY &&
        hipY < targetHipY
      ) {
        ctx.fillStyle = 'rgba(255, 176, 32, 0.25)'
        ctx.fillRect(8, hipY, width - 16, Math.max(2, targetHipY - hipY))
      }

      ctx.strokeStyle = 'rgba(200, 255, 46, 0.92)'
      ctx.beginPath()
      ctx.moveTo(8, targetHipY)
      ctx.lineTo(width - 8, targetHipY)
      ctx.stroke()
    }

    // Measured hip line.
    ctx.strokeStyle = opts.isFaultCard ? 'rgba(255, 176, 32, 0.95)' : 'rgba(243, 245, 248, 0.85)'
    ctx.beginPath()
    ctx.moveTo(8, hipY)
    ctx.lineTo(width - 8, hipY)
    ctx.stroke()
    ctx.restore()
  }

  // Draw skeleton edges.
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  for (const [aIdx, bIdx] of SKELETON_EDGES) {
    const a = byIdx.get(aIdx)
    const b = byIdx.get(bIdx)
    if (!a || !b || Math.min(a.vis, b.vis) < 0.35) continue
    ctx.strokeStyle = opts.isFaultCard
      ? opts.isUnscored
        ? 'rgba(77, 201, 255, 0.92)'
        : 'rgba(255, 176, 32, 0.95)'
      : 'rgba(200, 255, 46, 0.92)'
    ctx.beginPath()
    ctx.moveTo(a.x * width, a.y * height)
    ctx.lineTo(b.x * width, b.y * height)
    ctx.stroke()
  }

  if (opts.exerciseId === 'vertical_jump') {
    for (const [aIdx, bIdx] of EVIDENCE_FOOT_EDGES) {
      const a = byIdx.get(aIdx)
      const b = byIdx.get(bIdx)
      if (!a || !b || Math.min(a.vis, b.vis) < 0.45) continue
      ctx.strokeStyle = opts.isFaultCard
        ? opts.isUnscored
          ? 'rgba(77, 201, 255, 0.9)'
          : 'rgba(255, 176, 32, 0.92)'
        : 'rgba(200, 255, 46, 0.9)'
      ctx.beginPath()
      ctx.moveTo(a.x * width, a.y * height)
      ctx.lineTo(b.x * width, b.y * height)
      ctx.stroke()
    }
  }

  // Draw joint markers.
  for (const j of pose) {
    if (j.idx === BLAZEPOSE.NOSE) continue
    ctx.fillStyle =
      j.vis < 0.5
        ? '#ff5252'
        : opts.isFaultCard
          ? opts.isUnscored
            ? '#4dc9ff'
            : '#ffb020'
          : '#c8ff2e'
    ctx.beginPath()
    ctx.arc(j.x * width, j.y * height, 3.2, 0, Math.PI * 2)
    ctx.fill()
  }

  // Compact bottom telemetry pill.
  const pillText =
    opts.isFaultCard && opts.trackingLossWindowText
      ? opts.trackingLossWindowText
      : opts.exerciseId === 'vertical_jump' && opts.vjumpMetricPill
        ? opts.vjumpMetricPill
        : opts.exerciseId === 'situp' && opts.situpMetricPill
          ? opts.situpMetricPill
          : opts.isFaultCard &&
              opts.faultSelectionReason === EvidenceSelectionReason.ASCENT_REVERSAL_PEAK
            ? `${opts.measuredLabel} ${Math.round(opts.minKneeAngleDeg)}°`
            : `${opts.measuredLabel} ${opts.measuredRatio.toFixed(2)} · ${opts.targetLabel} ${opts.targetDepthRatio.toFixed(2)} · ${Math.round(opts.minKneeAngleDeg)}°`

  ctx.save()
  ctx.font = '600 10px sans-serif'
  const textW = ctx.measureText(pillText).width
  const boxW = Math.min(width - 12, textW + 12)
  const boxH = 18
  const bx = 6
  const by = height - boxH - 6
  ctx.fillStyle = 'rgba(13, 16, 20, 0.84)'
  ctx.fillRect(bx, by, boxW, boxH)
  ctx.fillStyle = opts.isFaultCard ? (opts.isUnscored ? '#4dc9ff' : '#ffb020') : '#c8ff2e'
  ctx.fillText(pillText, bx + 6, by + 12.5, boxW - 12)
  ctx.restore()
}

function drawFrameToCanvas(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  overlay: OverlayDrawOptions | null,
): void {
  const vw = video.videoWidth
  const vh = video.videoHeight
  if (vw <= 0 || vh <= 0) return
  const targetW = 280
  const targetH = Math.max(1, Math.round((vh / vw) * targetW))
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW
    canvas.height = targetH
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.drawImage(video, 0, 0, targetW, targetH)
  if (overlay) {
    drawEvidenceOverlay(ctx, targetW, targetH, overlay)
  }
}

function clearCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height)
}

function waitVideoEvent(
  video: HTMLVideoElement,
  eventName: 'loadeddata' | 'seeked',
  timeoutMs: number,
  isActive: () => boolean,
): Promise<boolean> {
  return new Promise((resolve) => {
    if (!isActive()) {
      resolve(false)
      return
    }
    const cleanup = () => {
      window.clearTimeout(timer)
      video.removeEventListener(eventName, onOk)
      video.removeEventListener('error', onErr)
    }
    const onOk = () => {
      cleanup()
      resolve(isActive())
    }
    const onErr = () => {
      cleanup()
      resolve(false)
    }
    const timer = window.setTimeout(() => {
      cleanup()
      resolve(false)
    }, timeoutMs)

    video.addEventListener(eventName, onOk, { once: true })
    video.addEventListener('error', onErr, { once: true })
  })
}

export function RepEvidencePreview({
  exerciseId = 'squat',
  sourceVideoFile,
  maxDepthTimestampMs,
  faultTimestampMs,
  startTimestampMs,
  completionTimestampMs,
  isRejected,
  isUnscored = false,
  minKneeAngleDeg,
  measuredRatio,
  targetDepthRatio,
  calibratedSpan,
  maxDepthPose = [],
  faultPose = null,
  maxDepthSelectionReason = null,
  faultSelectionReason = null,
  unscoredReason = null,
  trackingLossEndTimestampMs = null,
  situpMetricPill = null,
  vjumpMetricPill = null,
  dict,
}: RepEvidencePreviewProps) {
  const [showOverlay, setShowOverlay] = useState(true)
  const controllerRef = useRef<ReturnType<typeof createEphemeralVideoPreviewController> | null>(
    null,
  )
  const hiddenVideoRef = useRef<HTMLVideoElement | null>(null)
  const playerVideoRef = useRef<HTMLVideoElement | null>(null)
  const maxDepthCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const faultCanvasRef = useRef<HTMLCanvasElement | null>(null)

  const showFaultFrame = (isRejected || isUnscored) && faultTimestampMs !== null
  const hasOverlayPose = maxDepthPose.length > 0 || (faultPose !== null && faultPose.length > 0)
  const lossWindowText =
    isUnscored && faultTimestampMs !== null && trackingLossEndTimestampMs !== null
      ? `${formatTimestampMs(faultTimestampMs)} – ${formatTimestampMs(trackingLossEndTimestampMs)}`
      : null

  // Manage ephemeral object URL lifecycle directly on DOM video elements.
  useEffect(() => {
    const hiddenEl = hiddenVideoRef.current
    const playerEl = playerVideoRef.current
    const maxCanvasEl = maxDepthCanvasRef.current
    const faultCanvasEl = faultCanvasRef.current

    const controller = createEphemeralVideoPreviewController()
    controllerRef.current = controller
    const url = controller.attachFile(sourceVideoFile)
    if (url) {
      if (hiddenEl) {
        hiddenEl.src = url
        hiddenEl.load()
      }
      if (playerEl) {
        playerEl.src = url
        playerEl.load()
      }
    }

    return () => {
      if (hiddenEl) {
        hiddenEl.pause()
        hiddenEl.removeAttribute('src')
        hiddenEl.load()
      }
      if (playerEl) {
        playerEl.pause()
        playerEl.removeAttribute('src')
        playerEl.load()
      }
      controller.dispose()
      controllerRef.current = null
      clearCanvas(maxCanvasEl)
      clearCanvas(faultCanvasEl)
    }
  }, [sourceVideoFile])

  // Capture representative max-depth and fault frames into ephemeral in-memory canvases.
  useEffect(() => {
    const controller = controllerRef.current
    const hidden = hiddenVideoRef.current
    const maxCanvas = maxDepthCanvasRef.current
    const faultCanvas = faultCanvasRef.current
    if (!controller || !controller.getActiveUrl() || !hidden || !maxCanvas) return

    let active = true
    const token = controller.nextSeekToken()
    const isStillValid = () => active && controller.isCurrentSeek(token)

    clearCanvas(maxCanvas)
    clearCanvas(faultCanvas)

    const seekAndPaint = async (
      targetMs: number,
      canvas: HTMLCanvasElement | null,
      overlay: OverlayDrawOptions | null,
    ) => {
      if (!canvas || !isStillValid()) return
      const targetSec = controller.clampSeekSeconds(targetMs, hidden.duration)
      if (hidden.readyState < 2) {
        const loaded = await waitVideoEvent(hidden, 'loadeddata', 4000, isStillValid)
        if (!loaded) return
      }
      const clampedSec = controller.clampSeekSeconds(targetMs, hidden.duration || targetSec + 1)
      if (Math.abs(hidden.currentTime - clampedSec) >= 0.005) {
        const seekPromise = waitVideoEvent(hidden, 'seeked', 4000, isStillValid)
        hidden.currentTime = clampedSec
        const ok = await seekPromise
        if (!ok) return
      }
      if (isStillValid()) {
        drawFrameToCanvas(hidden, canvas, overlay)
      }
    }

    const maxOverlay: OverlayDrawOptions | null =
      showOverlay && maxDepthPose.length > 0
        ? {
            exerciseId,
            pose: maxDepthPose,
            isFaultCard: false,
            isRejected,
            isUnscored,
            minKneeAngleDeg,
            measuredRatio,
            targetDepthRatio,
            calibratedSpan,
            faultSelectionReason: null,
            trackingLossWindowText: null,
            targetLabel: dict.evidenceTargetLabel,
            measuredLabel: dict.evidenceMeasuredLabel,
            situpMetricPill,
            vjumpMetricPill,
          }
        : null

    const faultOverlayPose = faultPose && faultPose.length > 0 ? faultPose : maxDepthPose
    const faultOverlay: OverlayDrawOptions | null =
      showOverlay && showFaultFrame && faultOverlayPose.length > 0
        ? {
            exerciseId,
            pose: faultOverlayPose,
            isFaultCard: true,
            isRejected,
            isUnscored,
            minKneeAngleDeg,
            measuredRatio,
            targetDepthRatio,
            calibratedSpan,
            faultSelectionReason,
            trackingLossWindowText: lossWindowText,
            targetLabel: dict.evidenceTargetLabel,
            measuredLabel: dict.evidenceMeasuredLabel,
            situpMetricPill,
            vjumpMetricPill,
          }
        : null

    const capture = async () => {
      await seekAndPaint(maxDepthTimestampMs, maxCanvas, maxOverlay)
      if (showFaultFrame && faultTimestampMs !== null) {
        await seekAndPaint(faultTimestampMs, faultCanvas, faultOverlay)
      }
      const player = playerVideoRef.current
      if (player && isStillValid() && player.readyState >= 1) {
        player.currentTime = controller.clampSeekSeconds(maxDepthTimestampMs, player.duration)
      }
    }

    void capture()

    return () => {
      active = false
    }
  }, [
    exerciseId,
    sourceVideoFile,
    maxDepthTimestampMs,
    faultTimestampMs,
    showFaultFrame,
    showOverlay,
    isRejected,
    isUnscored,
    minKneeAngleDeg,
    measuredRatio,
    targetDepthRatio,
    calibratedSpan,
    maxDepthPose,
    faultPose,
    faultSelectionReason,
    lossWindowText,
    situpMetricPill,
    vjumpMetricPill,
    dict.evidenceTargetLabel,
    dict.evidenceMeasuredLabel,
  ])

  const seekPlayerTo = (targetMs: number) => {
    const player = playerVideoRef.current
    const controller = controllerRef.current
    if (!player || !controller) return
    player.pause()
    player.currentTime = controller.clampSeekSeconds(targetMs, player.duration)
  }

  return (
    <div className="evidence-preview-wrap">
      <video
        ref={hiddenVideoRef}
        muted
        playsInline
        preload="auto"
        style={{ display: 'none' }}
        aria-hidden="true"
      />

      {hasOverlayPose && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className={`chip-btn ${showOverlay ? 'active' : ''}`}
            aria-pressed={showOverlay}
            onClick={() => setShowOverlay((prev) => !prev)}
          >
            {dict.evidenceOverlayToggle}
          </button>
        </div>
      )}

      <div className="evidence-frames-grid">
        <figure className="evidence-frame-card">
          <figcaption>
            <span>
              {exerciseId === 'situp'
                ? dict.situpEvidencePeakFrameTitle
                : exerciseId === 'vertical_jump'
                  ? dict.vjumpEvidenceApexFrameTitle
                  : dict.evidenceMaxDepthFrameTitle}
            </span>
            <strong className="tabular">{formatTimestampMs(maxDepthTimestampMs)}</strong>
          </figcaption>
          <canvas ref={maxDepthCanvasRef} className="evidence-frame-canvas" />
          {maxDepthSelectionReason && (
            <div className="evidence-frame-note">
              {dict.evidenceSelectionReasons[maxDepthSelectionReason]}
            </div>
          )}
        </figure>

        {showFaultFrame && faultTimestampMs !== null && (
          <figure className={`evidence-frame-card ${isUnscored ? 'unscored' : 'fault'}`}>
            <figcaption>
              <span>{dict.evidenceFaultFrameTitle}</span>
              <strong className="tabular">{formatTimestampMs(faultTimestampMs)}</strong>
            </figcaption>
            <canvas ref={faultCanvasRef} className="evidence-frame-canvas" />
            {(faultSelectionReason || unscoredReason) && (
              <div className="evidence-frame-note">
                {unscoredReason
                  ? dict.unscoredReasons[unscoredReason]
                  : faultSelectionReason
                    ? dict.evidenceSelectionReasons[faultSelectionReason]
                    : null}
                {lossWindowText ? ` (${lossWindowText})` : ''}
              </div>
            )}
          </figure>
        )}
      </div>

      <div className="evidence-player-block">
        <div className="evidence-player-title">{dict.evidenceVideoPreviewTitle}</div>
        <video
          ref={playerVideoRef}
          controls
          muted
          playsInline
          preload="metadata"
          className="evidence-player-video"
        />
        <div className="evidence-seek-row">
          <button
            type="button"
            className="chip-btn"
            onClick={() => seekPlayerTo(startTimestampMs)}
          >
            {dict.evidenceSeekStartBtn}
          </button>
          <button
            type="button"
            className="chip-btn"
            onClick={() => seekPlayerTo(maxDepthTimestampMs)}
          >
            {exerciseId === 'situp'
              ? dict.situpEvidenceSeekPeakBtn
              : exerciseId === 'vertical_jump'
                ? dict.vjumpEvidenceSeekApexBtn
                : dict.evidenceSeekMaxDepthBtn}
          </button>
          {showFaultFrame && faultTimestampMs !== null && (
            <button
              type="button"
              className="chip-btn"
              onClick={() => seekPlayerTo(faultTimestampMs)}
            >
              {dict.evidenceSeekFaultBtn}
            </button>
          )}
          <button
            type="button"
            className="chip-btn"
            onClick={() => seekPlayerTo(completionTimestampMs)}
          >
            {dict.evidenceSeekCompletionBtn}
          </button>
        </div>
      </div>
    </div>
  )
}
