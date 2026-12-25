import { useMemo, useState } from 'react'
import {
  ACTIVE_PROFILE_EXERCISES,
  buildComparableHistorySeries,
  classifySessionCompletion,
  computeAthleteOverviewStats,
  computePersonalRecords,
  PROFILE_WORKOUT_MODES,
  summarizeExerciseSessionDetail,
  type ProfileExerciseId,
} from '../analytics/athleteProfileAnalytics'
import {
  formatClock,
  formatSeconds,
  type StoredWorkoutSession,
} from '../analytics/sessionMetrics'
import type { ExerciseAttemptBase } from '../exercises/contract'
import {
  isSitupAttemptRecord,
  type SitupAttemptRecord,
} from '../exercises/situp/situpTypes'
import { WorkoutMode, type RepAttemptRecord } from '../exercises/types'
import type { Language, TranslationDictionary } from '../i18n/types'
import { IconArrowRight, IconRejectDiamond, IconShield } from './Icons'
import { RepTimelineSvg } from './RepTimelineSvg'

type AnyStoredSession = StoredWorkoutSession<ExerciseAttemptBase>

interface ProgressViewProps {
  tab: 'analytics' | 'history'
  sessions: readonly AnyStoredSession[]
  selectedSessionId: string | null
  lang: Language
  dict: TranslationDictionary
  onChangeTab: (tab: 'analytics' | 'history') => void
  onSelectSession: (session: AnyStoredSession) => void
  onOpenScorecard: (session: AnyStoredSession) => void
  onChooseExercise: () => void
}

function isTimelineAttempt(
  attempt: ExerciseAttemptBase,
): attempt is RepAttemptRecord | SitupAttemptRecord {
  return (
    isSitupAttemptRecord(attempt) ||
    ('depthTier' in attempt && 'minKneeAngleDeg' in attempt && 'minDescentRatio' in attempt)
  )
}

function getExerciseName(id: string, dict: TranslationDictionary): string {
  return id === 'situp' ? dict.exerciseSitup : dict.exerciseSquat
}

function getModeName(mode: WorkoutMode, dict: TranslationDictionary): string {
  if (mode === WorkoutMode.TIMED_30) return dict.modeTimed30
  if (mode === WorkoutMode.TIMED_60) return dict.modeTimed60
  return dict.modeUnlimited
}

function formatDateShort(iso: string, lang: Language): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString(lang === 'ta' ? 'ta-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
  })
}

function formatDateTime(iso: string, lang: Language): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString(lang === 'ta' ? 'ta-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatSignedDelta(value: number, suffix = ''): string {
  return value > 0 ? `+${value}${suffix}` : `${value}${suffix}`
}

export function ProgressView({
  tab,
  sessions,
  selectedSessionId,
  lang,
  dict,
  onChangeTab,
  onSelectSession,
  onOpenScorecard,
  onChooseExercise,
}: ProgressViewProps) {
  const p = dict.profile
  const pp = dict.progressPage

  const [trendExercise, setTrendExercise] = useState<ProfileExerciseId>('squat')
  const [trendMode, setTrendMode] = useState<WorkoutMode>(WorkoutMode.UNLIMITED)
  const [historyExFilter, setHistoryExFilter] = useState<'all' | ProfileExerciseId>('all')
  const [historyModeFilter, setHistoryModeFilter] = useState<'all' | WorkoutMode>('all')
  const [historySourceFilter, setHistorySourceFilter] = useState<'all' | 'webcam' | 'local_video'>(
    'all',
  )

  const overview = useMemo(() => computeAthleteOverviewStats(sessions), [sessions])
  const personalRecords = useMemo(() => computePersonalRecords(sessions), [sessions])

  const selectedSession = useMemo(() => {
    if (sessions.length === 0) return null
    if (selectedSessionId) {
      const match = sessions.find((s) => s.sessionId === selectedSessionId)
      if (match) return match
    }
    return sessions[0]
  }, [sessions, selectedSessionId])

  const selectedDetail = useMemo(
    () => (selectedSession ? summarizeExerciseSessionDetail(selectedSession) : null),
    [selectedSession],
  )

  const trendSeries = useMemo(
    () =>
      buildComparableHistorySeries(
        sessions,
        trendExercise,
        trendMode,
        selectedSession?.exerciseId === trendExercise && selectedSession.mode === trendMode
          ? selectedSession.sessionId
          : null,
      ),
    [sessions, trendExercise, trendMode, selectedSession],
  )

  const filteredHistory = useMemo(() => {
    return sessions.filter((s) => {
      const exId = s.exerciseId ?? 'squat'
      if (historyExFilter !== 'all' && exId !== historyExFilter) return false
      if (historyModeFilter !== 'all' && s.mode !== historyModeFilter) return false
      if (historySourceFilter !== 'all' && s.source !== historySourceFilter) return false
      return true
    })
  }, [sessions, historyExFilter, historyModeFilter, historySourceFilter])

  // Trend chart SVG layout
  const trendChartW = 640
  const trendChartH = 210
  const tPadL = 42
  const tPadR = 20
  const tPadT = 20
  const tPadB = 34
  const tInnerW = trendChartW - tPadL - tPadR
  const tInnerH = trendChartH - tPadT - tPadB

  const trendX = (idx: number, count: number) =>
    count <= 1 ? tPadL + tInnerW / 2 : tPadL + (idx / (count - 1)) * tInnerW
  const trendY = (val: number) =>
    tPadT +
    tInnerH -
    (Math.max(0, Math.min(val, trendSeries.yMaxReps)) / trendSeries.yMaxReps) * tInnerH
  const trendTicks = [0, Math.round(trendSeries.yMaxReps / 2), trendSeries.yMaxReps]
  const trendPath = trendSeries.points
    .map(
      (pt, idx) =>
        `${idx === 0 ? 'M' : 'L'} ${trendX(idx, trendSeries.points.length).toFixed(1)} ${trendY(pt.validReps).toFixed(1)}`,
    )
    .join(' ')

  return (
    <div className="progress-page">
      <header className="page-header progress-header">
        <div>
          <h1 className="page-title">{pp.title}</h1>
          <p className="page-subtitle">{pp.subtitle}</p>
        </div>

        <div className="tab-group progress-subtabs" role="tablist" aria-label={pp.title}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'analytics'}
            className={`tab-btn ${tab === 'analytics' ? 'active' : ''}`}
            onClick={() => onChangeTab('analytics')}
          >
            {pp.tabAnalytics}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            className={`tab-btn ${tab === 'history' ? 'active' : ''}`}
            onClick={() => onChangeTab('history')}
          >
            {pp.tabHistory} ({sessions.length})
          </button>
        </div>
      </header>

      <div className="progress-local-note">
        <IconShield size={14} />
        <span>{pp.localDeviceBanner}</span>
      </div>

      {sessions.length === 0 ? (
        <section className="panel empty-state-panel">
          <h2 className="panel-title">{pp.emptyAnalyticsTitle}</h2>
          <p className="muted-note">{pp.emptyAnalyticsDesc}</p>
          <button type="button" className="btn-primary" onClick={onChooseExercise}>
            {pp.chooseExerciseBtn}
          </button>
        </section>
      ) : tab === 'analytics' ? (
        <div className="progress-sections">
          <section className="panel" aria-label={p.overviewTitle}>
            <div className="panel-title-row">
              <h2 className="panel-title">{p.overviewTitle}</h2>
              <span className="status-tag">
                {dict.exerciseSquat}: {overview.squatCompletedCount} · {dict.exerciseSitup}:{' '}
                {overview.situpCompletedCount}
              </span>
            </div>

            <div className="ap-kpi-strip">
              <div className="ap-kpi">
                <span className="ap-kpi-label">{p.completedSessionsLabel}</span>
                <strong className="ap-kpi-value tabular">{overview.completedSessionCount}</strong>
              </div>
              <div className="ap-kpi">
                <span className="ap-kpi-label">{p.totalValidRepsLabel}</span>
                <strong className="ap-kpi-value ap-text-valid tabular">
                  {overview.totalValidReps}
                </strong>
              </div>
              <div className="ap-kpi">
                <span className="ap-kpi-label live-reject-label">
                  <IconRejectDiamond size={9} />
                  <span>{p.totalRejectedLabel}</span>
                </span>
                <strong className="ap-kpi-value ap-text-warn tabular">
                  {overview.totalInvalidReps}
                </strong>
              </div>
              <div className="ap-kpi">
                <span className="ap-kpi-label">{p.totalUnscoredLabel}</span>
                <strong className="ap-kpi-value ap-text-info tabular">
                  {overview.totalUnscoredCount}
                </strong>
              </div>
            </div>
            <p className="muted-note" style={{ marginTop: 10 }}>
              {p.metricsSeparationNote}
            </p>
          </section>

          <section className="panel" aria-label={p.personalRecordsTitle}>
            <div className="panel-title-row">
              <div>
                <h2 className="panel-title">{p.personalRecordsTitle}</h2>
                <p className="muted-note">{p.prNonEquivalenceNote}</p>
              </div>
            </div>

            <div className="ap-pr-exercises">
              {ACTIVE_PROFILE_EXERCISES.map((exId) => {
                const exPr = personalRecords[exId]
                return (
                  <div key={exId} className="ap-pr-group">
                    <h3 className="coach-block-title">{getExerciseName(exId, dict)}</h3>
                    <div className="ap-pr-grid">
                      {PROFILE_WORKOUT_MODES.map((mode) => {
                        const rec = exPr.byMode[mode]
                        return (
                          <div key={mode} className={`ap-pr-cell ${rec ? 'has-record' : ''}`}>
                            <div className="ap-pr-cell-head">
                              <span className="ap-pr-mode">{getModeName(mode, dict)}</span>
                              {rec && rec.tiedCount > 1 && (
                                <span className="ap-badge-info">
                                  {p.prTiedLabel} ×{rec.tiedCount}
                                </span>
                              )}
                            </div>
                            {rec ? (
                              <>
                                <strong className="ap-pr-value tabular">
                                  {rec.validReps} <span>{p.totalValidRepsLabel}</span>
                                </strong>
                                <div className="ap-pr-meta tabular">
                                  <span>{formatDateShort(rec.endedAtIso, lang)}</span>
                                  {rec.avgValidDurationMs !== null && (
                                    <span>{formatSeconds(rec.avgValidDurationMs)}</span>
                                  )}
                                  {rec.tempoConsistencyPct !== null && (
                                    <span>{rec.tempoConsistencyPct}%</span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  className="home-text-link pr-open-link"
                                  onClick={() => {
                                    const target = sessions.find(
                                      (s) => s.sessionId === rec.sessionId,
                                    )
                                    if (target) onOpenScorecard(target)
                                  }}
                                >
                                  <span>{pp.openScorecardBtn}</span>
                                  <IconArrowRight size={13} />
                                </button>
                              </>
                            ) : (
                              <p className="muted-note">{p.prEmptyNote}</p>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          <section className="panel" aria-label={p.historyTrendTitle}>
            <div className="ap-card-head" style={{ marginBottom: 12 }}>
              <div>
                <h2 className="panel-title">{p.historyTrendTitle}</h2>
                <p className="muted-note">{p.historyTrendSub}</p>
              </div>
              <div className="ap-filter-row">
                <div className="ap-seg" role="group" aria-label={dict.exerciseLabel}>
                  {ACTIVE_PROFILE_EXERCISES.map((exId) => (
                    <button
                      key={exId}
                      type="button"
                      className={`ap-seg-btn ${trendExercise === exId ? 'active' : ''}`}
                      aria-pressed={trendExercise === exId}
                      onClick={() => setTrendExercise(exId)}
                    >
                      {getExerciseName(exId, dict)}
                    </button>
                  ))}
                </div>
                <div className="ap-seg" role="group" aria-label={dict.modeLabel}>
                  {PROFILE_WORKOUT_MODES.map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`ap-seg-btn ${trendMode === m ? 'active' : ''}`}
                      aria-pressed={trendMode === m}
                      onClick={() => setTrendMode(m)}
                    >
                      {getModeName(m, dict)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {trendSeries.points.length === 0 ? (
              <div className="ap-empty-box">
                <p className="muted-note">{p.trendEmptyNote}</p>
              </div>
            ) : (
              <>
                {!trendSeries.hasSufficientHistoryForTrend && (
                  <p className="muted-note" style={{ marginBottom: 10 }}>
                    {p.trendSingleSessionNote}
                  </p>
                )}

                <div className="ap-chart-wrap">
                  <svg
                    viewBox={`0 0 ${trendChartW} ${trendChartH}`}
                    className="ap-svg-chart"
                    role="img"
                    aria-label={p.trendChartAria}
                  >
                    {trendTicks.map((tick) => {
                      const y = trendY(tick)
                      return (
                        <g key={tick}>
                          <line
                            x1={tPadL}
                            y1={y}
                            x2={trendChartW - tPadR}
                            y2={y}
                            stroke={tick === 0 ? 'var(--chart-baseline)' : 'var(--chart-grid)'}
                            strokeWidth="1"
                            strokeDasharray={tick === 0 ? undefined : '3 3'}
                          />
                          <text
                            x={tPadL - 8}
                            y={y + 4}
                            textAnchor="end"
                            fill="var(--chart-axis)"
                            fontSize="11"
                            className="tabular"
                          >
                            {tick}
                          </text>
                        </g>
                      )
                    })}
                    {trendSeries.points.map((pt, idx) => {
                      const cx = trendX(idx, trendSeries.points.length)
                      const cy = trendY(pt.validReps)
                      const baseLineY = trendY(0)
                      const barH = Math.max(4, baseLineY - cy)
                      const barW = Math.min(
                        34,
                        Math.max(16, tInnerW / Math.max(4, trendSeries.points.length * 2.2)),
                      )
                      const isFocused = selectedSession?.sessionId === pt.sessionId
                      return (
                        <rect
                          key={`bar-${pt.sessionId}`}
                          x={cx - barW / 2}
                          y={cy}
                          width={barW}
                          height={barH}
                          rx="5"
                          fill={
                            isFocused || pt.isPersonalBest
                              ? 'var(--chart-bar-active)'
                              : 'var(--chart-bar-muted)'
                          }
                        />
                      )
                    })}
                    {trendSeries.points.length >= 2 && (
                      <path
                        d={trendPath}
                        fill="none"
                        stroke="var(--chart-trend-neutral)"
                        strokeWidth="2"
                        strokeLinejoin="round"
                        opacity="0.72"
                      />
                    )}
                    {trendSeries.points.map((pt, idx) => {
                      const cx = trendX(idx, trendSeries.points.length)
                      const cy = trendY(pt.validReps)
                      const isFocused = selectedSession?.sessionId === pt.sessionId
                      return (
                        <g
                          key={pt.sessionId}
                          tabIndex={0}
                          role="button"
                          className="ap-svg-node"
                          aria-label={`${formatDateShort(pt.endedAtIso, lang)}: ${pt.validReps} ${p.totalValidRepsLabel}`}
                          onClick={() => {
                            const target = sessions.find((s) => s.sessionId === pt.sessionId)
                            if (target) onSelectSession(target)
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              const target = sessions.find((s) => s.sessionId === pt.sessionId)
                              if (target) onSelectSession(target)
                            }
                          }}
                        >
                          <circle cx={cx} cy={cy} r="20" fill="transparent" />
                          <circle
                            cx={cx}
                            cy={cy}
                            r={isFocused ? 5.5 : 4}
                            fill={
                              isFocused || pt.isPersonalBest
                                ? 'var(--status-valid-fill)'
                                : 'var(--chart-trend-neutral)'
                            }
                            stroke="var(--bg-surface)"
                            strokeWidth="2"
                          />
                          <text
                            x={cx}
                            y={trendChartH - 12}
                            textAnchor="middle"
                            fill={isFocused ? 'var(--ink-strong)' : 'var(--chart-axis)'}
                            fontWeight={isFocused ? '700' : '400'}
                            fontSize="10.5"
                            className="tabular"
                          >
                            {formatDateShort(pt.endedAtIso, lang)}
                          </text>
                        </g>
                      )
                    })}
                  </svg>
                </div>

                <div className="ap-delta-grid">
                  <div className="ap-delta-card">
                    <span className="ap-kpi-label">{p.vsPreviousLabel}</span>
                    {trendSeries.comparison.vsPrevious ? (
                      <div className="ap-delta-values tabular">
                        <strong>
                          {formatSignedDelta(trendSeries.comparison.vsPrevious.validRepsDelta)}{' '}
                          {p.deltaValidRepsLabel}
                        </strong>
                        {trendSeries.comparison.vsPrevious.consistencyDeltaPct !== null && (
                          <span>
                            {p.deltaConsistencyLabel}:{' '}
                            {formatSignedDelta(
                              trendSeries.comparison.vsPrevious.consistencyDeltaPct,
                              '%',
                            )}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="muted-note">{p.noPreviousComparableNote}</span>
                    )}
                  </div>
                  <div className="ap-delta-card">
                    <span className="ap-kpi-label">{p.vsBestLabel}</span>
                    {trendSeries.comparison.vsPersonalBest ? (
                      <div className="ap-delta-values tabular">
                        <strong
                          className={
                            trendSeries.comparison.vsPersonalBest.isPersonalBest
                              ? 'ap-text-valid'
                              : undefined
                          }
                        >
                          {trendSeries.comparison.vsPersonalBest.isPersonalBest
                            ? `${p.atPersonalBestLabel} (${trendSeries.comparison.vsPersonalBest.bestValidReps})`
                            : `${trendSeries.comparison.vsPersonalBest.validRepsDeltaFromBest} ${p.deltaValidRepsLabel}`}
                        </strong>
                      </div>
                    ) : (
                      <span className="muted-note">—</span>
                    )}
                  </div>
                </div>
              </>
            )}
          </section>

          {selectedSession && selectedDetail && (
            <div className="progress-selected-timeline">
              <div className="section-head-row" style={{ marginBottom: 8 }}>
                <div>
                  <h2 className="panel-title">{p.sessionDetailTitle}</h2>
                  <p className="muted-note">
                    {getExerciseName(selectedDetail.exerciseId, dict)} ·{' '}
                    {getModeName(selectedDetail.mode, dict)} ·{' '}
                    {formatDateTime(selectedSession.endedAtIso, lang)}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onOpenScorecard(selectedSession)}
                >
                  <span>{pp.openScorecardBtn}</span>
                  <IconArrowRight size={15} />
                </button>
              </div>
              <RepTimelineSvg
                attempts={selectedSession.attempts.filter(isTimelineAttempt)}
                exerciseId={selectedSession.exerciseId}
                dict={dict}
              />
            </div>
          )}
        </div>
      ) : (
        <section className="panel" aria-label={dict.historyTitle}>
          <div className="panel-title-row" style={{ flexWrap: 'wrap' }}>
            <h2 className="panel-title">{dict.historyTitle}</h2>
            <div className="ap-filter-row">
              <select
                className="ap-select ap-select-sm"
                aria-label={dict.exerciseLabel}
                value={historyExFilter}
                onChange={(e) => setHistoryExFilter(e.target.value as 'all' | ProfileExerciseId)}
              >
                <option value="all">{p.historyFilterAll}</option>
                <option value="squat">{dict.exerciseSquat}</option>
                <option value="situp">{dict.exerciseSitup}</option>
              </select>
              <select
                className="ap-select ap-select-sm"
                aria-label={dict.modeLabel}
                value={historyModeFilter}
                onChange={(e) => setHistoryModeFilter(e.target.value as 'all' | WorkoutMode)}
              >
                <option value="all">{p.historyFilterModeAll}</option>
                {PROFILE_WORKOUT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {getModeName(m, dict)}
                  </option>
                ))}
              </select>
              <select
                className="ap-select ap-select-sm"
                aria-label={pp.sourceFilterAll}
                value={historySourceFilter}
                onChange={(e) =>
                  setHistorySourceFilter(e.target.value as 'all' | 'webcam' | 'local_video')
                }
              >
                <option value="all">{pp.sourceFilterAll}</option>
                <option value="webcam">{p.sourceWebcamLabel}</option>
                <option value="local_video">{p.sourceUploadLabel}</option>
              </select>
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="ap-empty-box">
              <p className="muted-note">{p.historyFilterEmpty}</p>
            </div>
          ) : (
            <div className="ap-history-list">
              {filteredHistory.map((item) => {
                const exId = item.exerciseId ?? 'squat'
                const status = classifySessionCompletion(item)
                const isBest =
                  (exId === 'squat' || exId === 'situp') &&
                  Boolean(
                    personalRecords[exId].byMode[item.mode]?.recordSessionIds.includes(
                      item.sessionId,
                    ),
                  )
                return (
                  <button
                    key={item.sessionId}
                    type="button"
                    className={`ap-history-row ${selectedSession?.sessionId === item.sessionId ? 'active' : ''}`}
                    onClick={() => onOpenScorecard(item)}
                  >
                    <div className="ap-history-main">
                      <div className="ap-history-tags">
                        <span className="ap-badge-dark">{getExerciseName(exId, dict)}</span>
                        <span className="ap-badge-neutral">{getModeName(item.mode, dict)}</span>
                        <span className="ap-badge-neutral">
                          {item.source === 'webcam' ? p.sourceWebcamLabel : p.sourceUploadLabel}
                        </span>
                        <span className={`ap-status-badge status-${status.toLowerCase()}`}>
                          {p.completionStatuses[status]}
                        </span>
                        {isBest && <span className="ap-badge-valid">{p.atPersonalBestLabel}</span>}
                      </div>
                      <div className="ap-history-date tabular">
                        {formatDateTime(item.endedAtIso, lang)}
                      </div>
                    </div>
                    <div className="ap-history-metrics tabular">
                      <strong className="ap-text-valid">
                        {item.metrics.validReps} {p.totalValidRepsLabel}
                      </strong>
                      <span className="ap-text-warn">
                        {item.metrics.invalidReps} {dict.rejectedLabel}
                      </span>
                      <span>{formatClock(item.workoutDurationMs)}</span>
                      <span className="ap-inspect-link">{p.historyInspectBtn}</span>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
