import { useState } from 'react'
import { formatSeconds } from '../analytics/sessionMetrics'
import { RepOutcome, type RepAttemptRecord } from '../exercises/types'
import type { TranslationDictionary } from '../i18n/types'

interface RepTimelineSvgProps {
  attempts: readonly RepAttemptRecord[]
  dict: TranslationDictionary
}

/**
 * Monkeytype-inspired original SVG per-repetition timeline.
 * Plots repetition sequence (X) vs duration in seconds (Y), connecting valid reps
 * with an Electric Lime curve and plotting rejected/unscored events distinctly.
 */
export function RepTimelineSvg({ attempts, dict }: RepTimelineSvgProps) {
  const [selectedSeq, setSelectedSeq] = useState<number | null>(
    attempts.length > 0 ? attempts[0].seq : null,
  )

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
  const yOf = (durSec: number) => padT + innerH - (Math.min(durSec, maxDurSec) / maxDurSec) * innerH

  const validPoints = attempts
    .map((a, idx) => ({ a, x: xOf(idx), y: yOf(a.durationMs / 1000) }))
    .filter((pt) => pt.a.outcome === RepOutcome.ACCEPTED_REP)

  const validPath = validPoints
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ')

  const selected = attempts.find((a) => a.seq === selectedSeq) ?? attempts[0]
  const yTicks = [0, maxDurSec / 2, maxDurSec]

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

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block', marginTop: 6 }}
        role="img"
        aria-label={dict.timelineTitle}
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
                {tick.toFixed(1)}s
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
          const y = yOf(a.durationMs / 1000)
          const isSelected = a.seq === selected.seq
          const color =
            a.outcome === RepOutcome.ACCEPTED_REP
              ? '#c8ff2e'
              : a.outcome === RepOutcome.REJECTED_REP
                ? '#ffb020'
                : '#4dc9ff'

          return (
            <g
              key={a.seq}
              tabIndex={0}
              role="button"
              aria-label={`${dict.repSeqLabel}${a.seq}: ${dict.outcomes[a.outcome]}, ${formatSeconds(a.durationMs)}`}
              style={{ cursor: 'pointer', outline: 'none' }}
              onClick={() => setSelectedSeq(a.seq)}
              onMouseEnter={() => setSelectedSeq(a.seq)}
              onFocus={() => setSelectedSeq(a.seq)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setSelectedSeq(a.seq)
                }
              }}
            >
              {isSelected && (
                <circle cx={x} cy={y} r="13" fill="none" stroke={color} strokeWidth="1.5" opacity="0.55" />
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
                fill={isSelected ? '#f3f5f8' : '#939faf'}
                fontSize="11"
                className="tabular"
              >
                {a.seq}
              </text>
            </g>
          )
        })}
      </svg>

      <div className="inspector-box" aria-live="polite">
        <div>
          <span>{dict.repSeqLabel}</span>
          <strong className="tabular">#{selected.seq}</strong>
        </div>
        <div>
          <span>{dict.repOutcomeLabel}</span>
          <strong
            style={{
              color:
                selected.outcome === RepOutcome.ACCEPTED_REP
                  ? '#c8ff2e'
                  : selected.outcome === RepOutcome.REJECTED_REP
                    ? '#ffb020'
                    : '#4dc9ff',
            }}
          >
            {dict.outcomes[selected.outcome]}
          </strong>
        </div>
        <div>
          <span>{dict.repDurationLabel}</span>
          <strong className="tabular">{formatSeconds(selected.durationMs)}</strong>
        </div>
        <div>
          <span>{dict.repDepthLabel}</span>
          <strong>{dict.depths[selected.depthTier]}</strong>
        </div>
        <div>
          <span>{dict.repMinAngleLabel}</span>
          <strong className="tabular">{Math.round(selected.minKneeAngleDeg)}°</strong>
        </div>
        <div>
          <span>{dict.repConfLabel}</span>
          <strong className="tabular">{Math.round(selected.meanConfidence * 100)}%</strong>
        </div>
        <div style={{ gridColumn: '1 / -1' }}>
          <span>{dict.reasons[selected.reasonCode]}</span>
        </div>
      </div>
    </section>
  )
}
