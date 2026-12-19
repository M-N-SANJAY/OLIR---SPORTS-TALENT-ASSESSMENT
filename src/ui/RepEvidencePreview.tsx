import { useEffect, useRef } from 'react'
import { createEphemeralVideoPreviewController } from '../analytics/repEvidenceViewModel'
import { formatTimestampMs } from '../analytics/sessionMetrics'
import type { TranslationDictionary } from '../i18n/types'

interface RepEvidencePreviewProps {
  sourceVideoFile: File
  maxDepthTimestampMs: number
  faultTimestampMs: number | null
  startTimestampMs: number
  completionTimestampMs: number
  isRejected: boolean
  dict: TranslationDictionary
}

function drawFrameToCanvas(video: HTMLVideoElement, canvas: HTMLCanvasElement): void {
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
  sourceVideoFile,
  maxDepthTimestampMs,
  faultTimestampMs,
  startTimestampMs,
  completionTimestampMs,
  isRejected,
  dict,
}: RepEvidencePreviewProps) {
  const controllerRef = useRef<ReturnType<typeof createEphemeralVideoPreviewController> | null>(
    null,
  )
  const hiddenVideoRef = useRef<HTMLVideoElement | null>(null)
  const playerVideoRef = useRef<HTMLVideoElement | null>(null)
  const maxDepthCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const faultCanvasRef = useRef<HTMLCanvasElement | null>(null)

  const showFaultFrame = isRejected && faultTimestampMs !== null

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

    const seekAndPaint = async (targetMs: number, canvas: HTMLCanvasElement | null) => {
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
        drawFrameToCanvas(hidden, canvas)
      }
    }

    const capture = async () => {
      await seekAndPaint(maxDepthTimestampMs, maxCanvas)
      if (showFaultFrame && faultTimestampMs !== null) {
        await seekAndPaint(faultTimestampMs, faultCanvas)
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
  }, [sourceVideoFile, maxDepthTimestampMs, faultTimestampMs, showFaultFrame])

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

      <div className="evidence-frames-grid">
        <figure className="evidence-frame-card">
          <figcaption>
            <span>{dict.evidenceMaxDepthFrameTitle}</span>
            <strong className="tabular">{formatTimestampMs(maxDepthTimestampMs)}</strong>
          </figcaption>
          <canvas ref={maxDepthCanvasRef} className="evidence-frame-canvas" />
        </figure>

        {showFaultFrame && faultTimestampMs !== null && (
          <figure className="evidence-frame-card fault">
            <figcaption>
              <span>{dict.evidenceFaultFrameTitle}</span>
              <strong className="tabular">{formatTimestampMs(faultTimestampMs)}</strong>
            </figcaption>
            <canvas ref={faultCanvasRef} className="evidence-frame-canvas" />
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
            {dict.evidenceSeekMaxDepthBtn}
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
