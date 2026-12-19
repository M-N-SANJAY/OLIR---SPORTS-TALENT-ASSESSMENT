import { useEffect, useRef, useState } from 'react'
import {
  computeCompactPreviewPosition,
  createEphemeralVideoPreviewController,
  resolveAttemptEvidenceView,
} from '../analytics/repEvidenceViewModel'
import { formatSeconds, formatTimestampMs } from '../analytics/sessionMetrics'
import type { ExerciseId } from '../exercises/contract'
import {
  isSitupAttemptRecord,
  type SitupAttemptRecord,
} from '../exercises/situp/situpTypes'
import {
  isVerticalJumpAttemptRecord,
  type VerticalJumpAttemptRecord,
} from '../exercises/verticalJump/verticalJumpTypes'
import { DepthQuality, RepOutcome, type RepAttemptRecord } from '../exercises/types'
import type { TranslationDictionary } from '../i18n/types'
import { RepEvidencePreview } from './RepEvidencePreview'

type AnyTimelineAttempt = RepAttemptRecord | SitupAttemptRecord | VerticalJumpAttemptRecord

interface RepTimelineSvgProps {
  attempts: readonly AnyTimelineAttempt[]
  dict: TranslationDictionary
  exerciseId?: ExerciseId
  sourceVideoFile?: File | null
}

function getAttemptQuality(a: AnyTimelineAttempt): DepthQuality {
  if (isVerticalJumpAttemptRecord(a)) {
    return DepthQuality.NOT_APPLICABLE
  }
  if (isSitupAttemptRecord(a)) {
    return a.evidence?.repQuality ?? a.repQuality ?? DepthQuality.NOT_APPLICABLE
  }
  return a.evidence?.depthQuality ?? a.depthQuality ?? DepthQuality.NOT_APPLICABLE
}

function getAttemptPeakMs(a: AnyTimelineAttempt): number {
  if (isVerticalJumpAttemptRecord(a)) {
    return a.evidence?.apexTimestampMs ?? a.apexTimestampMs ?? a.timestampMs
  }
  if (isSitupAttemptRecord(a)) {
    return a.evidence?.peakElevationTimestampMs ?? a.timestampMs
  }
  return a.evidence?.maxDepthTimestampMs ?? a.timestampMs
}

function getAttemptReasonText(a: AnyTimelineAttempt, dict: TranslationDictionary): string {
  if (isVerticalJumpAttemptRecord(a)) {
    return a.evidence?.unscoredReason
      ? dict.unscoredReasons[a.evidence.unscoredReason]
      : dict.vjumpReasons[a.reasonCode]
  }
  if (isSitupAttemptRecord(a)) {
    return a.evidence?.unscoredReason
      ? dict.unscoredReasons[a.evidence.unscoredReason]
      : dict.situpReasons[a.reasonCode]
  }
  return a.evidence?.unscoredReason
    ? dict.unscoredReasons[a.evidence.unscoredReason]
    : dict.reasons[a.reasonCode]
}

function formatJumpHeightText(a: VerticalJumpAttemptRecord): string {
  if (a.estimatedHeightCm === null) return '—'
  const err = a.uncertaintyCm !== null ? ` ± ${a.uncertaintyCm}` : ''
  return `${a.estimatedHeightCm}${err} cm`
}

function outcomeColor(outcome: RepOutcome): string {
  return outcome === RepOutcome.ACCEPTED_REP
    ? '#c8ff2e'
    : outcome === RepOutcome.REJECTED_REP
      ? '#ffb020'
      : '#4dc9ff'
}

function waitCompactVideoEvent(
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

/**
 * Monkeytype-inspired original SVG per-repetition timeline.
 * Supports laptop hover preview (without unpinning clicked selection),
 * click/tap pinning, keyboard roving navigation, and viewport-clamped
 * compact evidence previews for laptop and Android viewports.
 */
export function RepTimelineSvg({
  attempts,
  dict,
  exerciseId = 'squat',
  sourceVideoFile = null,
}: RepTimelineSvgProps) {
  const [pinnedSeq, setPinnedSeq] = useState<number | null>(
    attempts.length > 0 ? attempts[0].seq : null,
  )
  const [hoverSeq, setHoverSeq] = useState<number | null>(null)
  const [compactOpenSeq, setCompactOpenSeq] = useState<number | null>(null)
  const [containerWidth, setContainerWidth] = useState<number>(640)

  const chartWrapRef = useRef<HTMLDivElement | null>(null)
  const nodeRefs = useRef<Map<number, SVGGElement>>(new Map())
  const miniVideoRef = useRef<HTMLVideoElement | null>(null)
  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const miniCtrlRef = useRef<ReturnType<typeof createEphemeralVideoPreviewController> | null>(null)

  useEffect(() => {
    const el = chartWrapRef.current
    if (!el) return
    const updateWidth = () => {
      const next = el.clientWidth
      if (next > 0) setContainerWidth(next)
    }
    updateWidth()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateWidth)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Manage ephemeral object URL for optional mini frame preview inside compact card.
  useEffect(() => {
    const videoEl = miniVideoRef.current
    const canvasEl = miniCanvasRef.current
    if (!sourceVideoFile) return
    const ctrl = createEphemeralVideoPreviewController()
    miniCtrlRef.current = ctrl
    const url = ctrl.attachFile(sourceVideoFile)
    if (url && videoEl) {
      videoEl.src = url
      videoEl.load()
    }
    return () => {
      if (videoEl) {
        videoEl.pause()
        videoEl.removeAttribute('src')
        videoEl.load()
      }
      ctrl.dispose()
      miniCtrlRef.current = null
      if (canvasEl) {
        const ctx = canvasEl.getContext('2d')
        if (ctx) ctx.clearRect(0, 0, canvasEl.width, canvasEl.height)
      }
    }
  }, [sourceVideoFile])

  const activeCompactSeq = hoverSeq ?? compactOpenSeq
  const compactAttempt =
    activeCompactSeq !== null ? (attempts.find((a) => a.seq === activeCompactSeq) ?? null) : null
  const compactIsSitup = Boolean(compactAttempt && isSitupAttemptRecord(compactAttempt))
  const compactIsVJump = Boolean(compactAttempt && isVerticalJumpAttemptRecord(compactAttempt))
  const compactEvidence =
    compactAttempt && !isSitupAttemptRecord(compactAttempt) && !isVerticalJumpAttemptRecord(compactAttempt)
      ? resolveAttemptEvidenceView(compactAttempt, Boolean(sourceVideoFile))
      : null
  const compactSitupEv =
    compactAttempt && isSitupAttemptRecord(compactAttempt)
      ? (compactAttempt.evidence ?? null)
      : null
  const compactVJumpEv =
    compactAttempt && isVerticalJumpAttemptRecord(compactAttempt)
      ? (compactAttempt.evidence ?? null)
      : null
  const compactHasEvidence = compactIsSitup
    ? compactSitupEv !== null
    : compactIsVJump
      ? compactVJumpEv !== null
      : Boolean(compactEvidence && !compactEvidence.isLegacy)
  const compactSeekMs = compactAttempt
    ? compactIsVJump
      ? compactAttempt.outcome !== RepOutcome.ACCEPTED_REP &&
        compactVJumpEv &&
        compactVJumpEv.faultTimestampMs !== null
        ? compactVJumpEv.faultTimestampMs
        : getAttemptPeakMs(compactAttempt)
      : compactIsSitup
        ? compactAttempt.outcome === RepOutcome.REJECTED_REP &&
          compactSitupEv &&
          compactSitupEv.faultTimestampMs !== null
          ? compactSitupEv.faultTimestampMs
          : getAttemptPeakMs(compactAttempt)
        : compactEvidence !== null
          ? compactAttempt.outcome === RepOutcome.REJECTED_REP &&
            compactEvidence.faultTimestampMs !== null
            ? compactEvidence.faultTimestampMs
            : (compactEvidence.maxDepthTimestampMs ?? compactEvidence.completionTimestampMs)
          : null
    : null

  useEffect(() => {
    const ctrl = miniCtrlRef.current
    const video = miniVideoRef.current
    const canvas = miniCanvasRef.current
    if (!sourceVideoFile || !ctrl || !video || !canvas || compactSeekMs === null) return

    let active = true
    const token = ctrl.nextSeekToken()
    const isValid = () => active && ctrl.isCurrentSeek(token)

    const ctx = canvas.getContext('2d')
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height)

    const paint = async () => {
      if (video.readyState < 2) {
        const ok = await waitCompactVideoEvent(video, 'loadeddata', 3000, isValid)
        if (!ok) return
      }
      const clamped = ctrl.clampSeekSeconds(compactSeekMs, video.duration || compactSeekMs / 1000 + 1)
      if (Math.abs(video.currentTime - clamped) >= 0.005) {
        const sp = waitCompactVideoEvent(video, 'seeked', 3000, isValid)
        video.currentTime = clamped
        const ok = await sp
        if (!ok) return
      }
      if (!isValid() || video.videoWidth <= 0 || video.videoHeight <= 0) return
      const targetW = 120
      const targetH = Math.max(1, Math.min(90, Math.round((video.videoHeight / video.videoWidth) * targetW)))
      canvas.width = targetW
      canvas.height = targetH
      const c2 = canvas.getContext('2d')
      if (c2) c2.drawImage(video, 0, 0, targetW, targetH)
    }

    void paint()
    return () => {
      active = false
    }
  }, [sourceVideoFile, compactSeekMs])

  if (attempts.length === 0) {
    return (
      <section className="panel">
        <h2 className="panel-title">{dict.timelineTitle}</h2>
        <p className="muted-note" style={{ marginTop: 10 }}>
          {dict.timelineEmpty}
        </p>
      </section>
    )
  }

  const width = 680
  const height = 240
  const padL = 44
  const padR = 20
  const padT = 22
  const padB = 34
  const innerW = width - padL - padR
  const innerH = height - padT - padB

  const isVJumpTimeline =
    exerciseId === 'vertical_jump' || attempts.every((a) => isVerticalJumpAttemptRecord(a))

  const maxDurSec = Math.max(
    3,
    Math.ceil(Math.max(...attempts.map((a) => a.durationMs / 1000)) * 1.15),
  )
  const maxHeightCm = isVJumpTimeline
    ? Math.max(
        40,
        Math.ceil(
          Math.max(
            0,
            ...attempts.map((a) =>
              isVerticalJumpAttemptRecord(a) && a.estimatedHeightCm !== null
                ? a.estimatedHeightCm + (a.uncertaintyCm ?? 0)
                : 0,
            ),
          ) / 10,
        ) * 10 + 10,
      )
    : 0

  const xOf = (idx: number) =>
    attempts.length === 1 ? padL + innerW / 2 : padL + (idx / (attempts.length - 1)) * innerW
  const yValueOf = (a: AnyTimelineAttempt) => {
    if (isVJumpTimeline && isVerticalJumpAttemptRecord(a)) {
      if (a.outcome === RepOutcome.ACCEPTED_REP && a.estimatedHeightCm !== null) {
        return a.estimatedHeightCm
      }
      // Keep invalid/unscored attempts cleanly near baseline without implying fake height.
      return 0
    }
    return a.durationMs / 1000
  }
  const yOf = (val: number) =>
    isVJumpTimeline
      ? padT + innerH - (Math.max(0, Math.min(val, maxHeightCm)) / maxHeightCm) * innerH
      : padT + innerH - (Math.min(val, maxDurSec) / maxDurSec) * innerH

  const validPoints = attempts
    .map((a, idx) => ({ a, x: xOf(idx), y: yOf(yValueOf(a)) }))
    .filter((pt) => pt.a.outcome === RepOutcome.ACCEPTED_REP)

  const validPath = validPoints
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ')

  const pinned = attempts.find((a) => a.seq === pinnedSeq) ?? attempts[0]
  const pinnedIsVJump = isVerticalJumpAttemptRecord(pinned)
  const pinnedVJump = isVerticalJumpAttemptRecord(pinned) ? pinned : null
  const pinnedIsSitup = isSitupAttemptRecord(pinned) || exerciseId === 'situp'
  const pinnedSitup = isSitupAttemptRecord(pinned) ? pinned : null
  const evidenceView =
    !isSitupAttemptRecord(pinned) && !isVerticalJumpAttemptRecord(pinned)
      ? resolveAttemptEvidenceView(pinned, Boolean(sourceVideoFile))
      : null
  const yTicks = isVJumpTimeline
    ? [0, Math.round(maxHeightCm / 2), maxHeightCm]
    : [0, maxDurSec / 2, maxDurSec]

  const selectAndFocusIndex = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(attempts.length - 1, nextIdx))
    const nextAttempt = attempts[clamped]
    setPinnedSeq(nextAttempt.seq)
    setCompactOpenSeq(nextAttempt.seq)
    nodeRefs.current.get(nextAttempt.seq)?.focus()
  }

  const compactIdx = compactAttempt
    ? attempts.findIndex((a) => a.seq === compactAttempt.seq)
    : -1
  const previewWidth = Math.min(272, Math.max(220, containerWidth - 16))
  const previewHeight = sourceVideoFile && compactHasEvidence ? 142 : 112
  const compactPos =
    compactIdx >= 0 && compactAttempt
      ? computeCompactPreviewPosition({
          nodeX: xOf(compactIdx),
          nodeY: yOf(yValueOf(compactAttempt)),
          svgWidth: width,
          svgHeight: height,
          containerWidth,
          previewWidth,
          previewHeight,
        })
      : null

  return (
    <section className="panel" aria-label={dict.timelineTitle}>
      <div className="panel-title-row" style={{ flexWrap: 'wrap' }}>
        <h2 className="panel-title">{dict.timelineTitle}</h2>
        <div className="timeline-legend">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#c8ff2e' }} />
            {dict.timelineValidLegend}
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#ffb020', borderRadius: 2 }} />
            {dict.timelineRejectedLegend}
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#4dc9ff' }} />
            {dict.timelineUnscoredLegend}
          </span>
        </div>
      </div>

      {sourceVideoFile && (
        <video
          ref={miniVideoRef}
          muted
          playsInline
          preload="auto"
          style={{ display: 'none' }}
          aria-hidden="true"
        />
      )}

      <div
        ref={chartWrapRef}
        className="timeline-chart-wrap"
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setHoverSeq(null)
        }}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ width: '100%', height: 'auto', display: 'block', marginTop: 6 }}
          role="img"
          aria-label={dict.timelineTitle}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setCompactOpenSeq(null)
              setHoverSeq(null)
            }
          }}
        >
          {/* Horizontal gridlines */}
          {yTicks.map((tick) => {
            const y = yOf(tick)
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="#28303e"
                  strokeWidth="1"
                  strokeDasharray={tick === 0 ? undefined : '3 4'}
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="#939faf"
                  fontSize="11"
                  className="tabular"
                >
                  {isVJumpTimeline ? `${tick}cm` : `${tick.toFixed(1)}s`}
                </text>
              </g>
            )
          })}

          {/* Valid-rep curve */}
          {validPoints.length >= 2 && (
            <path
              d={validPath}
              fill="none"
              stroke="#c8ff2e"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity="0.88"
            />
          )}

          {/* Attempt nodes */}
          {attempts.map((a, idx) => {
            const x = xOf(idx)
            const y = yOf(yValueOf(a))
            const isPinned = a.seq === pinned.seq
            const quality = getAttemptQuality(a)
            const isBorderline =
              quality === DepthQuality.BORDERLINE_PARALLEL ||
              quality === DepthQuality.BORDERLINE_SHALLOW
            const color = outcomeColor(a.outcome)
            const vjWhisker =
              isVJumpTimeline &&
              isVerticalJumpAttemptRecord(a) &&
              a.outcome === RepOutcome.ACCEPTED_REP &&
              a.estimatedHeightCm !== null &&
              a.uncertaintyCm !== null
                ? {
                    yTop: yOf(a.estimatedHeightCm + a.uncertaintyCm),
                    yBot: yOf(Math.max(0, a.estimatedHeightCm - a.uncertaintyCm)),
                  }
                : null

            return (
              <g
                key={a.seq}
                ref={(el) => {
                  if (el) {
                    nodeRefs.current.set(a.seq, el)
                  } else {
                    nodeRefs.current.delete(a.seq)
                  }
                }}
                tabIndex={0}
                role="button"
                aria-pressed={isPinned}
                aria-label={
                  isVerticalJumpAttemptRecord(a)
                    ? `${dict.repSeqLabel}${a.seq}: ${dict.outcomes[a.outcome]}, ${formatJumpHeightText(a)}`
                    : `${dict.repSeqLabel}${a.seq}: ${dict.outcomes[a.outcome]}, ${formatSeconds(a.durationMs)}`
                }
                style={{ cursor: 'pointer', outline: 'none' }}
                onClick={(e) => {
                  e.stopPropagation()
                  setPinnedSeq(a.seq)
                  setCompactOpenSeq(a.seq)
                }}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') {
                    setHoverSeq(a.seq)
                  }
                }}
                onFocus={() => {
                  setPinnedSeq(a.seq)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setPinnedSeq(a.seq)
                    setCompactOpenSeq(a.seq)
                  } else if (e.key === 'Escape') {
                    e.preventDefault()
                    setCompactOpenSeq(null)
                    setHoverSeq(null)
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault()
                    selectAndFocusIndex(idx + 1)
                  } else if (e.key === 'ArrowLeft') {
                    e.preventDefault()
                    selectAndFocusIndex(idx - 1)
                  } else if (e.key === 'Home') {
                    e.preventDefault()
                    selectAndFocusIndex(0)
                  } else if (e.key === 'End') {
                    e.preventDefault()
                    selectAndFocusIndex(attempts.length - 1)
                  }
                }}
              >
                {/* Invisible touch hit-target (>= 48px friendly on mobile) */}
                <circle cx={x} cy={y} r="24" fill="transparent" />

                {vjWhisker && (
                  <g stroke="#c8ff2e" strokeWidth="1.5" opacity="0.68">
                    <line x1={x} y1={vjWhisker.yTop} x2={x} y2={vjWhisker.yBot} />
                    <line x1={x - 4} y1={vjWhisker.yTop} x2={x + 4} y2={vjWhisker.yTop} />
                    <line x1={x - 4} y1={vjWhisker.yBot} x2={x + 4} y2={vjWhisker.yBot} />
                  </g>
                )}

                {isPinned && (
                  <circle
                    cx={x}
                    cy={y}
                    r="13"
                    fill="none"
                    stroke={color}
                    strokeWidth="1.5"
                    opacity="0.6"
                  />
                )}
                {isBorderline && (
                  <circle
                    cx={x}
                    cy={y}
                    r="10"
                    fill="none"
                    stroke={color}
                    strokeWidth="1.2"
                    strokeDasharray="2 2"
                    opacity="0.7"
                  />
                )}
                {a.outcome === RepOutcome.REJECTED_REP ? (
                  <rect
                    x={x - 6}
                    y={y - 6}
                    width="12"
                    height="12"
                    rx="2"
                    fill={color}
                    transform={`rotate(45 ${x} ${y})`}
                  />
                ) : (
                  <circle
                    cx={x}
                    cy={y}
                    r={a.outcome === RepOutcome.ACCEPTED_REP ? 6.5 : 5.5}
                    fill={a.outcome === RepOutcome.UNSCORED_TRACKING_LOSS ? '#0d1014' : color}
                    stroke={color}
                    strokeWidth="2.5"
                  />
                )}
                <text
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  fill={isPinned ? '#f3f5f8' : '#939faf'}
                  fontSize="11"
                  className="tabular"
                >
                  {a.seq}
                </text>
              </g>
            )
          })}
        </svg>

        {compactAttempt && compactPos && (
          <div
            className="timeline-compact-preview"
            role="dialog"
            aria-label={`${dict.repSeqLabel}${compactAttempt.seq}`}
            style={{
              left: compactPos.leftPx,
              top: compactPos.topPx,
              width: previewWidth,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="timeline-compact-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <strong className="tabular">#{compactAttempt.seq}</strong>
                <span
                  className="status-tag"
                  style={{
                    color: outcomeColor(compactAttempt.outcome),
                    borderColor: outcomeColor(compactAttempt.outcome),
                  }}
                >
                  {dict.outcomes[compactAttempt.outcome]}
                </span>
                {(getAttemptQuality(compactAttempt) === DepthQuality.BORDERLINE_PARALLEL ||
                  getAttemptQuality(compactAttempt) === DepthQuality.BORDERLINE_SHALLOW) && (
                  <span className="status-tag amber">
                    {dict.depthQualities[getAttemptQuality(compactAttempt)]}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="timeline-compact-dismiss"
                aria-label={dict.timelinePreviewDismissAria}
                onClick={() => {
                  setCompactOpenSeq(null)
                  setHoverSeq(null)
                }}
              >
                ×
              </button>
            </div>

            <div className="timeline-compact-body">
              {sourceVideoFile && compactHasEvidence && (
                <canvas ref={miniCanvasRef} className="timeline-compact-thumb" />
              )}
              <div className="timeline-compact-meta">
                <div className="tabular" style={{ fontSize: 12, fontWeight: 700, color: '#f3f5f8' }}>
                  {formatTimestampMs(compactSeekMs)}
                </div>
                <div style={{ fontSize: 11.5, color: '#c0c8d4', lineHeight: 1.35 }}>
                  {getAttemptReasonText(compactAttempt, dict)}
                </div>
                <div className="tabular" style={{ fontSize: 11, color: '#939faf' }}>
                  {isVerticalJumpAttemptRecord(compactAttempt)
                    ? `${formatJumpHeightText(compactAttempt)} · ${compactAttempt.flightDurationMs !== null ? `${compactAttempt.flightDurationMs} ms` : '—'} · ${dict.vjumpConfidenceLevels[compactAttempt.confidenceTier]}`
                    : isSitupAttemptRecord(compactAttempt)
                      ? `+${Math.round(compactAttempt.peakTrunkElevationDeg)}° · Hip ${Math.round(compactAttempt.minHipAngleDeg)}° · ${compactAttempt.minShoulderKneeRatio.toFixed(2)}`
                      : `${Math.round(compactAttempt.minKneeAngleDeg)}° · ${compactAttempt.minDescentRatio.toFixed(2)}`}
                </div>
              </div>
            </div>
            {compactAttempt.seq === pinned.seq && (
              <div className="timeline-compact-foot">{dict.timelinePreviewPinnedHint}</div>
            )}
          </div>
        )}
      </div>

      {pinnedIsVJump && pinnedVJump ? (
        <div className="inspector-box" aria-live="polite">
          <div>
            <span>{dict.repSeqLabel}</span>
            <strong className="tabular">#{pinnedVJump.seq}</strong>
          </div>
          <div>
            <span>{dict.repOutcomeLabel}</span>
            <strong style={{ color: outcomeColor(pinnedVJump.outcome) }}>
              {dict.outcomes[pinnedVJump.outcome]}
            </strong>
          </div>
          <div>
            <span>{dict.vjumpEstimatedHeightLabel}</span>
            <strong className="tabular" style={{ color: pinnedVJump.estimatedHeightCm !== null ? '#c8ff2e' : undefined }}>
              {formatJumpHeightText(pinnedVJump)}
            </strong>
          </div>
          <div>
            <span>{dict.vjumpConfidenceLabel}</span>
            <strong
              style={{
                color:
                  pinnedVJump.confidenceTier === 'HIGH'
                    ? '#c8ff2e'
                    : pinnedVJump.confidenceTier === 'MODERATE'
                      ? '#4dc9ff'
                      : pinnedVJump.confidenceTier === 'LOW'
                        ? '#ffb020'
                        : undefined,
              }}
            >
              {dict.vjumpConfidenceLevels[pinnedVJump.confidenceTier]}
            </strong>
          </div>
          <div>
            <span>{dict.vjumpFlightDurationLabel}</span>
            <strong className="tabular">
              {pinnedVJump.flightDurationMs !== null ? `${pinnedVJump.flightDurationMs} ms` : '—'}
            </strong>
          </div>
          <div>
            <span>{dict.vjumpBilateralLabel}</span>
            <strong>
              {dict.vjumpBilateralLabels[pinnedVJump.bilateralTakeoff]}
              {pinnedVJump.takeoffStaggerMs !== null ? ` (${pinnedVJump.takeoffStaggerMs} ms)` : ''}
            </strong>
          </div>
          <div>
            <span>{dict.vjumpTakeoffKneeLabel}</span>
            <strong className="tabular">
              {pinnedVJump.takeoffKneeAngleDeg !== null ? `${Math.round(pinnedVJump.takeoffKneeAngleDeg)}°` : '—'}
            </strong>
          </div>
          <div>
            <span>{dict.vjumpLandingKneeLabel}</span>
            <strong className="tabular">
              {pinnedVJump.landingKneeAngleDeg !== null ? `${Math.round(pinnedVJump.landingKneeAngleDeg)}°` : '—'}
            </strong>
          </div>
          <div>
            <span>{dict.repConfLabel}</span>
            <strong className="tabular">{Math.round(pinnedVJump.meanConfidence * 100)}%</strong>
          </div>

          {pinnedVJump.evidence && (
            <div className="evidence-phase-strip" style={{ gridColumn: '1 / -1' }}>
              <div>
                <span>{dict.vjumpTakeoffTsLabel}</span>
                <strong className="tabular">{formatTimestampMs(pinnedVJump.evidence.takeoffTimestampMs)}</strong>
              </div>
              <div>
                <span>{dict.vjumpApexTsLabel}</span>
                <strong className="tabular">{formatTimestampMs(pinnedVJump.evidence.apexTimestampMs)}</strong>
              </div>
              <div>
                <span>{dict.vjumpLandingTsLabel}</span>
                <strong className="tabular">{formatTimestampMs(pinnedVJump.evidence.landingTimestampMs)}</strong>
              </div>
              <div>
                <span>{dict.repCompletionTsLabel}</span>
                <strong className="tabular">{formatTimestampMs(pinnedVJump.evidence.completionTimestampMs)}</strong>
              </div>
              {pinnedVJump.evidence.faultTimestampMs !== null && (
                <div>
                  <span>{dict.repFaultTsLabel}</span>
                  <strong
                    className="tabular"
                    style={{
                      color:
                        pinnedVJump.outcome === RepOutcome.UNSCORED_TRACKING_LOSS
                          ? '#4dc9ff'
                          : '#ffb020',
                    }}
                  >
                    {formatTimestampMs(pinnedVJump.evidence.faultTimestampMs)}
                  </strong>
                </div>
              )}
            </div>
          )}

          <div style={{ gridColumn: '1 / -1' }}>
            <span>{dict.vjumpReasons[pinnedVJump.reasonCode]}</span>
            <div className="muted-note" style={{ marginTop: 4 }}>
              {pinnedVJump.equalHeightAssumed
                ? dict.vjumpEqualHeightNote
                : dict.vjumpEqualHeightWarnNote}
            </div>
            {pinnedVJump.limitingFactors.length > 0 && (
              <div className="muted-note" style={{ color: '#ffb020', marginTop: 4 }}>
                <strong>{dict.vjumpLimitingFactorsLabel}: </strong>
                {pinnedVJump.limitingFactors
                  .map((f) => dict.vjumpLimitingFactorNotes[f])
                  .join(' ')}
              </div>
            )}
            {pinnedVJump.evidence?.unscoredReason && (
              <div className="muted-note" style={{ color: '#4dc9ff', marginTop: 4 }}>
                {dict.unscoredReasons[pinnedVJump.evidence.unscoredReason]}
              </div>
            )}
          </div>

          <div style={{ gridColumn: '1 / -1' }}>
            {sourceVideoFile && pinnedVJump.evidence ? (
              <RepEvidencePreview
                exerciseId="vertical_jump"
                sourceVideoFile={sourceVideoFile}
                maxDepthTimestampMs={pinnedVJump.evidence.apexTimestampMs ?? pinnedVJump.evidence.completionTimestampMs}
                faultTimestampMs={pinnedVJump.evidence.faultTimestampMs}
                startTimestampMs={pinnedVJump.evidence.startTimestampMs}
                completionTimestampMs={pinnedVJump.evidence.completionTimestampMs}
                isRejected={pinnedVJump.outcome === RepOutcome.REJECTED_REP}
                isUnscored={pinnedVJump.outcome === RepOutcome.UNSCORED_TRACKING_LOSS}
                minKneeAngleDeg={pinnedVJump.minFlightKneeAngleDeg ?? 0}
                measuredRatio={pinnedVJump.peakFootClearanceRatio}
                targetDepthRatio={0}
                calibratedSpan={null}
                maxDepthPose={pinnedVJump.evidence.maxDepthPose}
                faultPose={pinnedVJump.evidence.faultPose}
                maxDepthSelectionReason={pinnedVJump.evidence.peakSelectionReason ?? null}
                faultSelectionReason={pinnedVJump.evidence.faultSelectionReason ?? null}
                unscoredReason={pinnedVJump.evidence.unscoredReason ?? null}
                trackingLossEndTimestampMs={pinnedVJump.evidence.trackingLossEndTimestampMs ?? null}
                vjumpMetricPill={
                  pinnedVJump.estimatedHeightCm !== null
                    ? `${formatJumpHeightText(pinnedVJump)} · ${pinnedVJump.flightDurationMs ?? 0} ms`
                    : `${dict.vjumpReasons[pinnedVJump.reasonCode]}`
                }
                dict={dict}
              />
            ) : (
              <p className="muted-note">
                {pinnedVJump.evidence ? dict.evidenceTimestampsOnlyNote : dict.evidenceLegacyNote}
              </p>
            )}
          </div>
        </div>
      ) : pinnedIsSitup && pinnedSitup ? (
        <div className="inspector-box" aria-live="polite">
          <div>
            <span>{dict.repSeqLabel}</span>
            <strong className="tabular">#{pinnedSitup.seq}</strong>
          </div>
          <div>
            <span>{dict.repOutcomeLabel}</span>
            <strong style={{ color: outcomeColor(pinnedSitup.outcome) }}>
              {dict.outcomes[pinnedSitup.outcome]}
            </strong>
          </div>
          <div>
            <span>{dict.repTimestampLabel}</span>
            <strong className="tabular">
              {formatTimestampMs(
                pinnedSitup.evidence?.peakElevationTimestampMs ?? pinnedSitup.timestampMs,
              )}
            </strong>
          </div>
          <div>
            <span>{dict.repDurationLabel}</span>
            <strong className="tabular">{formatSeconds(pinnedSitup.durationMs)}</strong>
          </div>
          <div>
            <span>{dict.situpRepRomLabel}</span>
            <strong>{dict.situpRomTiers[pinnedSitup.romTier]}</strong>
          </div>
          <div>
            <span>{dict.repQualityLabel}</span>
            <strong
              style={{
                color:
                  getAttemptQuality(pinnedSitup) === DepthQuality.BORDERLINE_PARALLEL ||
                  getAttemptQuality(pinnedSitup) === DepthQuality.BORDERLINE_SHALLOW
                    ? '#ffb020'
                    : getAttemptQuality(pinnedSitup) === DepthQuality.CLEAR_PASS
                      ? '#c8ff2e'
                      : undefined,
              }}
            >
              {dict.depthQualities[getAttemptQuality(pinnedSitup)]}
            </strong>
          </div>
          <div>
            <span>{dict.situpRepPeakElevationLabel}</span>
            <strong className="tabular">
              +{Math.round(pinnedSitup.peakTrunkElevationDeg)}°
              <span style={{ display: 'inline', marginLeft: 4, fontSize: 11, color: '#939faf' }}>
                ({dict.situpTargetLabel}{' '}
                {pinnedSitup.evidence?.targetTrunkElevationDeg ?? 54}°)
              </span>
            </strong>
          </div>
          <div>
            <span>{dict.situpRepMinHipAngleLabel}</span>
            <strong className="tabular">{Math.round(pinnedSitup.minHipAngleDeg)}°</strong>
          </div>
          <div>
            <span>{dict.situpRepSkRatioLabel}</span>
            <strong className="tabular">{pinnedSitup.minShoulderKneeRatio.toFixed(2)}</strong>
          </div>
          <div>
            <span>{dict.repConfLabel}</span>
            <strong className="tabular">
              {Math.round(pinnedSitup.meanConfidence * 100)}%
            </strong>
          </div>

          {pinnedSitup.evidence && (
            <div className="evidence-phase-strip" style={{ gridColumn: '1 / -1' }}>
              <div>
                <span>{dict.repStartTsLabel}</span>
                <strong className="tabular">
                  {formatTimestampMs(pinnedSitup.evidence.startTimestampMs)}
                </strong>
              </div>
              <div>
                <span>{dict.situpPeakTsLabel}</span>
                <strong className="tabular">
                  {formatTimestampMs(pinnedSitup.evidence.peakElevationTimestampMs)}
                </strong>
              </div>
              <div>
                <span>{dict.situpReturnTsLabel}</span>
                <strong className="tabular">
                  {formatTimestampMs(pinnedSitup.evidence.returnStartTimestampMs)}
                </strong>
              </div>
              <div>
                <span>{dict.repCompletionTsLabel}</span>
                <strong className="tabular">
                  {formatTimestampMs(pinnedSitup.evidence.completionTimestampMs)}
                </strong>
              </div>
              {pinnedSitup.evidence.faultTimestampMs !== null && (
                <div>
                  <span>{dict.repFaultTsLabel}</span>
                  <strong
                    className="tabular"
                    style={{
                      color:
                        pinnedSitup.outcome === RepOutcome.UNSCORED_TRACKING_LOSS
                          ? '#4dc9ff'
                          : '#ffb020',
                    }}
                  >
                    {formatTimestampMs(pinnedSitup.evidence.faultTimestampMs)}
                  </strong>
                </div>
              )}
            </div>
          )}

          <div style={{ gridColumn: '1 / -1' }}>
            <span>{dict.situpReasons[pinnedSitup.reasonCode]}</span>
            {pinnedSitup.evidence?.unscoredReason && (
              <div className="muted-note" style={{ color: '#4dc9ff', marginTop: 4 }}>
                {dict.unscoredReasons[pinnedSitup.evidence.unscoredReason]}
              </div>
            )}
            {pinnedSitup.tempoNote === 'FAST_TEMPO' && (
              <div className="muted-note" style={{ color: '#4dc9ff', marginTop: 4 }}>
                {dict.repFastTempoNote}
              </div>
            )}
            {pinnedSitup.tempoNote === 'SLOW_TEMPO' && (
              <div className="muted-note" style={{ marginTop: 4 }}>
                {dict.repSlowTempoNote}
              </div>
            )}
          </div>

          <div style={{ gridColumn: '1 / -1' }}>
            {sourceVideoFile && pinnedSitup.evidence ? (
              <RepEvidencePreview
                exerciseId="situp"
                sourceVideoFile={sourceVideoFile}
                maxDepthTimestampMs={pinnedSitup.evidence.peakElevationTimestampMs}
                faultTimestampMs={pinnedSitup.evidence.faultTimestampMs}
                startTimestampMs={pinnedSitup.evidence.startTimestampMs}
                completionTimestampMs={pinnedSitup.evidence.completionTimestampMs}
                isRejected={pinnedSitup.outcome === RepOutcome.REJECTED_REP}
                isUnscored={pinnedSitup.outcome === RepOutcome.UNSCORED_TRACKING_LOSS}
                minKneeAngleDeg={pinnedSitup.minHipAngleDeg}
                measuredRatio={pinnedSitup.minShoulderKneeRatio}
                targetDepthRatio={0.68}
                calibratedSpan={null}
                maxDepthPose={pinnedSitup.evidence.maxDepthPose}
                faultPose={pinnedSitup.evidence.faultPose}
                maxDepthSelectionReason={pinnedSitup.evidence.peakSelectionReason ?? null}
                faultSelectionReason={pinnedSitup.evidence.faultSelectionReason ?? null}
                unscoredReason={pinnedSitup.evidence.unscoredReason ?? null}
                trackingLossEndTimestampMs={
                  pinnedSitup.evidence.trackingLossEndTimestampMs ?? null
                }
                situpMetricPill={`+${Math.round(pinnedSitup.peakTrunkElevationDeg)}° · Hip ${Math.round(pinnedSitup.minHipAngleDeg)}° · S-K ${pinnedSitup.minShoulderKneeRatio.toFixed(2)}`}
                dict={dict}
              />
            ) : (
              <p className="muted-note">
                {pinnedSitup.evidence ? dict.evidenceTimestampsOnlyNote : dict.evidenceLegacyNote}
              </p>
            )}
          </div>
        </div>
      ) : (
        evidenceView &&
        !isSitupAttemptRecord(pinned) &&
        !isVerticalJumpAttemptRecord(pinned) && (
          <div className="inspector-box" aria-live="polite">
            <div>
              <span>{dict.repSeqLabel}</span>
              <strong className="tabular">#{pinned.seq}</strong>
            </div>
            <div>
              <span>{dict.repOutcomeLabel}</span>
              <strong style={{ color: outcomeColor(pinned.outcome) }}>
                {dict.outcomes[pinned.outcome]}
              </strong>
            </div>
            <div>
              <span>{dict.repTimestampLabel}</span>
              <strong className="tabular">
                {formatTimestampMs(evidenceView.maxDepthTimestampMs ?? evidenceView.completionTimestampMs)}
              </strong>
            </div>
            <div>
              <span>{dict.repDurationLabel}</span>
              <strong className="tabular">{formatSeconds(pinned.durationMs)}</strong>
            </div>
            <div>
              <span>{dict.repDepthLabel}</span>
              <strong>{dict.depths[pinned.depthTier]}</strong>
            </div>
            <div>
              <span>{dict.repQualityLabel}</span>
              <strong
                style={{
                  color:
                    evidenceView.depthQuality === DepthQuality.BORDERLINE_PARALLEL ||
                    evidenceView.depthQuality === DepthQuality.BORDERLINE_SHALLOW
                      ? '#ffb020'
                      : evidenceView.depthQuality === DepthQuality.CLEAR_PASS
                        ? '#c8ff2e'
                        : undefined,
                }}
              >
                {dict.depthQualities[evidenceView.depthQuality]}
              </strong>
            </div>
            <div>
              <span>{dict.repMinAngleLabel}</span>
              <strong className="tabular">{Math.round(pinned.minKneeAngleDeg)}°</strong>
            </div>
            <div>
              <span>{dict.repDepthRatioLabel}</span>
              <strong className="tabular">
                {pinned.minDescentRatio.toFixed(2)}
                <span style={{ display: 'inline', marginLeft: 4, fontSize: 11, color: '#939faf' }}>
                  ({dict.evidenceTargetLabel} {evidenceView.targetDepthRatio.toFixed(2)})
                </span>
              </strong>
            </div>
            <div>
              <span>{dict.repConfLabel}</span>
              <strong className="tabular">{Math.round(evidenceView.landmarkConfidence * 100)}%</strong>
            </div>

            <div className="evidence-phase-strip" style={{ gridColumn: '1 / -1' }}>
              <div>
                <span>{dict.repStartTsLabel}</span>
                <strong className="tabular">{formatTimestampMs(evidenceView.startTimestampMs)}</strong>
              </div>
              <div>
                <span>{dict.repMaxDepthTsLabel}</span>
                <strong className="tabular">
                  {formatTimestampMs(evidenceView.maxDepthTimestampMs)}
                </strong>
              </div>
              <div>
                <span>{dict.repAscentTsLabel}</span>
                <strong className="tabular">{formatTimestampMs(evidenceView.ascentTimestampMs)}</strong>
              </div>
              <div>
                <span>{dict.repCompletionTsLabel}</span>
                <strong className="tabular">
                  {formatTimestampMs(evidenceView.completionTimestampMs)}
                </strong>
              </div>
              {evidenceView.faultTimestampMs !== null && (
                <div>
                  <span>{dict.repFaultTsLabel}</span>
                  <strong
                    className="tabular"
                    style={{
                      color:
                        pinned.outcome === RepOutcome.UNSCORED_TRACKING_LOSS ? '#4dc9ff' : '#ffb020',
                    }}
                  >
                    {formatTimestampMs(evidenceView.faultTimestampMs)}
                  </strong>
                </div>
              )}
            </div>

            <div style={{ gridColumn: '1 / -1' }}>
              <span>{dict.reasons[pinned.reasonCode]}</span>
              {evidenceView.depthQuality === DepthQuality.BORDERLINE_PARALLEL && (
                <div className="muted-note" style={{ color: '#ffb020', marginTop: 4 }}>
                  {dict.borderlinePassNote}
                </div>
              )}
              {evidenceView.depthQuality === DepthQuality.BORDERLINE_SHALLOW && (
                <div className="muted-note" style={{ color: '#ffb020', marginTop: 4 }}>
                  {dict.borderlineShallowNote}
                </div>
              )}
              {evidenceView.unscoredReason && (
                <div className="muted-note" style={{ color: '#4dc9ff', marginTop: 4 }}>
                  {dict.unscoredReasons[evidenceView.unscoredReason]}
                </div>
              )}
              {pinned.tempoNote === 'FAST_TEMPO' && (
                <div className="muted-note" style={{ color: '#4dc9ff', marginTop: 4 }}>
                  {dict.repFastTempoNote}
                </div>
              )}
              {pinned.tempoNote === 'SLOW_TEMPO' && (
                <div className="muted-note" style={{ marginTop: 4 }}>
                  {dict.repSlowTempoNote}
                </div>
              )}
            </div>

            <div style={{ gridColumn: '1 / -1' }}>
              {sourceVideoFile && !evidenceView.isLegacy && evidenceView.maxDepthTimestampMs !== null ? (
                <RepEvidencePreview
                  exerciseId="squat"
                  sourceVideoFile={sourceVideoFile}
                  maxDepthTimestampMs={evidenceView.maxDepthTimestampMs}
                  faultTimestampMs={evidenceView.faultTimestampMs}
                  startTimestampMs={evidenceView.startTimestampMs}
                  completionTimestampMs={evidenceView.completionTimestampMs}
                  isRejected={pinned.outcome === RepOutcome.REJECTED_REP}
                  isUnscored={pinned.outcome === RepOutcome.UNSCORED_TRACKING_LOSS}
                  minKneeAngleDeg={evidenceView.minKneeAngleDeg}
                  measuredRatio={evidenceView.effectiveMinDescentRatio}
                  targetDepthRatio={evidenceView.targetDepthRatio}
                  calibratedSpan={evidenceView.calibratedSpan}
                  maxDepthPose={evidenceView.maxDepthPose}
                  faultPose={evidenceView.faultPose}
                  maxDepthSelectionReason={evidenceView.maxDepthSelectionReason}
                  faultSelectionReason={evidenceView.faultSelectionReason}
                  unscoredReason={evidenceView.unscoredReason}
                  trackingLossEndTimestampMs={evidenceView.trackingLossEndTimestampMs}
                  dict={dict}
                />
              ) : (
                <p className="muted-note">
                  {evidenceView.isLegacy ? dict.evidenceLegacyNote : dict.evidenceTimestampsOnlyNote}
                </p>
              )}
            </div>
          </div>
        )
      )}
    </section>
  )
}
