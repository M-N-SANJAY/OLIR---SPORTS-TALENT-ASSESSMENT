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
import { DepthQuality, RepOutcome, type RepAttemptRecord } from '../exercises/types'
import type { TranslationDictionary } from '../i18n/types'
import { RepEvidencePreview } from './RepEvidencePreview'

type AnyTimelineAttempt = RepAttemptRecord | SitupAttemptRecord

interface RepTimelineSvgProps {
  attempts: readonly AnyTimelineAttempt[]
  dict: TranslationDictionary
  exerciseId?: ExerciseId
  sourceVideoFile?: File | null
}

function getAttemptQuality(a: AnyTimelineAttempt): DepthQuality {
  if (isSitupAttemptRecord(a)) {
    return a.evidence?.repQuality ?? a.repQuality ?? DepthQuality.NOT_APPLICABLE
  }
  return a.evidence?.depthQuality ?? a.depthQuality ?? DepthQuality.NOT_APPLICABLE
}

function getAttemptPeakMs(a: AnyTimelineAttempt): number {
  if (isSitupAttemptRecord(a)) {
    return a.evidence?.peakElevationTimestampMs ?? a.timestampMs
  }
  return a.evidence?.maxDepthTimestampMs ?? a.timestampMs
}

function getAttemptReasonText(a: AnyTimelineAttempt, dict: TranslationDictionary): string {
  if (isSitupAttemptRecord(a)) {
    return a.evidence?.unscoredReason
      ? dict.unscoredReasons[a.evidence.unscoredReason]
      : dict.situpReasons[a.reasonCode]
  }
  return a.evidence?.unscoredReason
    ? dict.unscoredReasons[a.evidence.unscoredReason]
    : dict.reasons[a.reasonCode]
}

function outcomeColor(outcome: RepOutcome): string {
  return outcome === RepOutcome.ACCEPTED_REP
    ? 'var(--status-valid-chart)'
    : outcome === RepOutcome.REJECTED_REP
      ? 'var(--status-reject-chart)'
      : 'var(--status-info-chart)'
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
  const compactEvidence =
    compactAttempt && !isSitupAttemptRecord(compactAttempt)
      ? resolveAttemptEvidenceView(compactAttempt, Boolean(sourceVideoFile))
      : null
  const compactSitupEv =
    compactAttempt && isSitupAttemptRecord(compactAttempt)
      ? (compactAttempt.evidence ?? null)
      : null
  const compactHasEvidence = compactIsSitup
    ? compactSitupEv !== null
    : Boolean(compactEvidence && !compactEvidence.isLegacy)
  const compactSeekMs = compactAttempt
    ? compactIsSitup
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

  const maxDurSec = Math.max(
    3,
    Math.ceil(Math.max(...attempts.map((a) => a.durationMs / 1000)) * 1.15),
  )

  const xOf = (idx: number) =>
    attempts.length === 1 ? padL + innerW / 2 : padL + (idx / (attempts.length - 1)) * innerW
  const yValueOf = (a: AnyTimelineAttempt) => a.durationMs / 1000
  const yOf = (val: number) => padT + innerH - (Math.min(val, maxDurSec) / maxDurSec) * innerH

  const validPoints = attempts
    .map((a, idx) => ({ a, x: xOf(idx), y: yOf(yValueOf(a)) }))
    .filter((pt) => pt.a.outcome === RepOutcome.ACCEPTED_REP)

  const validPath = validPoints
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ')

  const pinned = attempts.find((a) => a.seq === pinnedSeq) ?? attempts[0]
  const pinnedIsSitup = isSitupAttemptRecord(pinned) || exerciseId === 'situp'
  const pinnedSitup = isSitupAttemptRecord(pinned) ? pinned : null
  const evidenceView = !isSitupAttemptRecord(pinned)
    ? resolveAttemptEvidenceView(pinned, Boolean(sourceVideoFile))
    : null
  const yTicks = [0, maxDurSec / 2, maxDurSec]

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
            <span className="legend-swatch valid" />
            {dict.timelineValidLegend}
          </span>
          <span className="legend-item">
            <span className="legend-swatch rejected" />
            {dict.timelineRejectedLegend}
          </span>
          <span className="legend-item">
            <span className="legend-swatch info" />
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
        className="timeline-chart-wrap timeline-svg-well"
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
                  stroke={tick === 0 ? 'var(--chart-baseline)' : 'var(--chart-grid)'}
                  strokeWidth="1"
                  strokeDasharray={tick === 0 ? undefined : '3 4'}
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--chart-axis)"
                  fontSize="11"
                  className="tabular"
                >
                  {`${tick.toFixed(1)}s`}
                </text>
              </g>
            )
          })}

          {/* Valid-rep curve (V2 Teal performance trajectory) */}
          {validPoints.length >= 2 && (
            <path
              d={validPath}
              fill="none"
              stroke="var(--chart-timeline-line)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity="0.95"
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
                aria-label={`${dict.repSeqLabel}${a.seq}: ${dict.outcomes[a.outcome]}, ${formatSeconds(a.durationMs)}`}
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
                    fill={
                      a.outcome === RepOutcome.UNSCORED_TRACKING_LOSS
                        ? 'var(--bg-surface)'
                        : color
                    }
                    stroke={color}
                    strokeWidth="2.5"
                  />
                )}
                <text
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  fill={isPinned ? 'var(--ink-strong)' : 'var(--chart-axis)'}
                  fontWeight={isPinned ? '700' : '400'}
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
                <div className="tabular timeline-compact-ts">
                  {formatTimestampMs(compactSeekMs)}
                </div>
                <div className="timeline-compact-reason">
                  {getAttemptReasonText(compactAttempt, dict)}
                </div>
                <div className="tabular timeline-compact-stat">
                  {isSitupAttemptRecord(compactAttempt)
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

      {/* Firefly-inspired interactive rep scrubber tick strip */}
      <div className="rep-tick-strip" role="group" aria-label={dict.timelineTitle}>
        {attempts.map((a) => {
          const isActive = a.seq === pinned.seq
          const tone =
            a.outcome === RepOutcome.ACCEPTED_REP
              ? 'valid'
              : a.outcome === RepOutcome.REJECTED_REP
                ? 'rejected'
                : 'info'
          return (
            <button
              key={`tick-${a.seq}`}
              type="button"
              className={`rep-tick-btn ${isActive ? 'active' : ''}`}
              aria-pressed={isActive}
              aria-label={`${dict.repSeqLabel}${a.seq}: ${dict.outcomes[a.outcome]}`}
              onClick={() => {
                setPinnedSeq(a.seq)
                setCompactOpenSeq(null)
              }}
            >
              <span className={`rep-tick-bar ${tone}`} aria-hidden="true" />
              <span className="rep-tick-num tabular">{a.seq}</span>
            </button>
          )
        })}
      </div>

      {pinnedIsSitup && pinnedSitup ? (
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
            <strong className="tabular v2-teal">{formatSeconds(pinnedSitup.durationMs)}</strong>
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
                    ? 'var(--status-caution-text)'
                    : getAttemptQuality(pinnedSitup) === DepthQuality.CLEAR_PASS
                      ? 'var(--status-valid-text)'
                      : undefined,
              }}
            >
              {dict.depthQualities[getAttemptQuality(pinnedSitup)]}
            </strong>
          </div>
          <div>
            <span>{dict.situpRepPeakElevationLabel}</span>
            <strong className="tabular v2-teal">
              +{Math.round(pinnedSitup.peakTrunkElevationDeg)}°
              <span style={{ display: 'inline', marginLeft: 4, fontSize: 11, color: 'var(--ink-muted)' }}>
                ({dict.situpTargetLabel}{' '}
                {pinnedSitup.evidence?.targetTrunkElevationDeg ?? 54}°)
              </span>
            </strong>
          </div>
          <div>
            <span>{dict.situpRepMinHipAngleLabel}</span>
            <strong className="tabular v2-blue">{Math.round(pinnedSitup.minHipAngleDeg)}°</strong>
          </div>
          <div>
            <span>{dict.situpRepSkRatioLabel}</span>
            <strong className="tabular v2-blue">{pinnedSitup.minShoulderKneeRatio.toFixed(2)}</strong>
          </div>
          <div>
            <span>{dict.repConfLabel}</span>
            <strong className="tabular v2-green">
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
                          ? 'var(--status-info-text)'
                          : 'var(--status-reject-text)',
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
              <div className="muted-note" style={{ color: 'var(--status-info-text)', marginTop: 4 }}>
                {dict.unscoredReasons[pinnedSitup.evidence.unscoredReason]}
              </div>
            )}
            {pinnedSitup.tempoNote === 'FAST_TEMPO' && (
              <div className="muted-note" style={{ color: 'var(--status-info-text)', marginTop: 4 }}>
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
        !isSitupAttemptRecord(pinned) && (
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
                      ? 'var(--status-caution-text)'
                      : evidenceView.depthQuality === DepthQuality.CLEAR_PASS
                        ? 'var(--status-valid-text)'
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
                <span style={{ display: 'inline', marginLeft: 4, fontSize: 11, color: 'var(--ink-muted)' }}>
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
                        pinned.outcome === RepOutcome.UNSCORED_TRACKING_LOSS
                          ? 'var(--status-info-text)'
                          : 'var(--status-caution-text)',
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
                <div className="muted-note" style={{ color: 'var(--status-caution-text)', marginTop: 4 }}>
                  {dict.borderlinePassNote}
                </div>
              )}
              {evidenceView.depthQuality === DepthQuality.BORDERLINE_SHALLOW && (
                <div className="muted-note" style={{ color: 'var(--status-caution-text)', marginTop: 4 }}>
                  {dict.borderlineShallowNote}
                </div>
              )}
              {evidenceView.unscoredReason && (
                <div className="muted-note" style={{ color: 'var(--status-info-text)', marginTop: 4 }}>
                  {dict.unscoredReasons[evidenceView.unscoredReason]}
                </div>
              )}
              {pinned.tempoNote === 'FAST_TEMPO' && (
                <div className="muted-note" style={{ color: 'var(--accent-blue)', marginTop: 4 }}>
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
