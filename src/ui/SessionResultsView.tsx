import { useState } from 'react'
import {
  computeSessionHighlights,
  type SessionHighlightId,
} from '../analytics/milestones'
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
import { RepOutcome, WorkoutMode, type RepAttemptRecord } from '../exercises/types'
import type { Language, TranslationDictionary } from '../i18n/types'
import {
  IconArrowRight,
  IconAward,
  IconDownload,
  IconImage,
  IconVolume,
} from './Icons'
import { RepTimelineSvg } from './RepTimelineSvg'
import { exportScorecardPng } from './scorecardPoster'

type AnyStoredSession = StoredWorkoutSession<ExerciseAttemptBase>

function isTimelineAttempt(
  attempt: ExerciseAttemptBase,
): attempt is RepAttemptRecord | SitupAttemptRecord {
  return (
    isSitupAttemptRecord(attempt) ||
    ('depthTier' in attempt && 'minKneeAngleDeg' in attempt && 'minDescentRatio' in attempt)
  )
}

function getExerciseLabel(exerciseId: string, dict: TranslationDictionary): string {
  if (exerciseId === 'situp') return dict.exerciseSitup
  if (!exerciseId || exerciseId === 'squat') return dict.exerciseSquat
  return exerciseId
}

function getModeLabel(mode: WorkoutMode, dict: TranslationDictionary): string {
  if (mode === WorkoutMode.TIMED_30) return dict.modeTimed30
  if (mode === WorkoutMode.TIMED_60) return dict.modeTimed60
  return dict.modeUnlimited
}

function getReasonLabel(
  exerciseId: string,
  reasonCode: string,
  dict: TranslationDictionary,
): string {
  if (exerciseId === 'situp') {
    const map = dict.situpReasons as Readonly<Record<string, string>>
    return map[reasonCode] ?? reasonCode
  }
  const map = dict.reasons as Readonly<Record<string, string>>
  return map[reasonCode] ?? reasonCode
}

function getVerificationTagTone(status: string): string {
  if (status === 'LIVE_VERIFIED') return 'valid'
  if (status === 'LOCAL_RECORDED_AWAITING_SYNC') return 'info'
  return 'caution'
}

function getHighlightLabel(id: SessionHighlightId, dict: TranslationDictionary): string {
  if (id === 'personal_best') return dict.milestones.personalBestBadge
  if (id === 'clean_form_set') return dict.milestones.cleanSetTitle
  return dict.milestones.tempo90Title
}

function SessionExecutionArc({
  validCount,
  rejectedCount,
  unscoredCount,
  consistencyPct,
  isFailedUpload,
  dict,
}: {
  validCount: number
  rejectedCount: number
  unscoredCount: number
  consistencyPct: number | null
  isFailedUpload: boolean
  dict: TranslationDictionary
}) {
  const total = isFailedUpload ? 0 : validCount + rejectedCount + unscoredCount
  const radius = 84
  const cx = 113
  const cy = 110
  const circumference = 2 * Math.PI * radius
  const arcLen = circumference * (240 / 360)

  const validLen = total > 0 ? arcLen * (validCount / total) : 0
  const rejectedLen = total > 0 ? arcLen * (rejectedCount / total) : 0
  const unscoredLen = total > 0 ? arcLen * (unscoredCount / total) : 0

  return (
    <div className="execution-arc-wrap">
      <div className="execution-arc-glow" aria-hidden="true" />
      <svg
        className="execution-arc-svg"
        viewBox="0 0 226 162"
        role="img"
        aria-label={dict.formDistributionAria}
      >
        <defs>
          <linearGradient id="olirArcCoralGrad" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F07859" />
            <stop offset="100%" stopColor="#E9A36F" />
          </linearGradient>
        </defs>

        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="var(--chart-track)"
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={`${arcLen} ${circumference}`}
          transform={`rotate(150 ${cx} ${cy})`}
        />

        {validLen > 0 && (
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="url(#olirArcCoralGrad)"
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={`${validLen} ${circumference}`}
            strokeDashoffset={0}
            transform={`rotate(150 ${cx} ${cy})`}
          />
        )}

        {rejectedLen > 0 && (
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="var(--status-reject-chart)"
            strokeWidth="12"
            strokeLinecap={validLen > 0 ? 'butt' : 'round'}
            strokeDasharray={`${Math.max(2, rejectedLen)} ${circumference}`}
            strokeDashoffset={-validLen}
            transform={`rotate(150 ${cx} ${cy})`}
          />
        )}

        {unscoredLen > 0 && (
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="var(--status-info-chart)"
            strokeWidth="12"
            strokeLinecap="butt"
            strokeDasharray={`${Math.max(2, unscoredLen)} ${circumference}`}
            strokeDashoffset={-(validLen + rejectedLen)}
            transform={`rotate(150 ${cx} ${cy})`}
          />
        )}

        <text
          x={cx}
          y={cy - 4}
          textAnchor="middle"
          fill="var(--ink-strong)"
          fontSize="44"
          fontWeight="800"
          className="tabular"
        >
          {isFailedUpload ? '—' : validCount}
        </text>
        <text
          x={cx}
          y={cy + 18}
          textAnchor="middle"
          fill="var(--ink-secondary)"
          fontSize="12"
          fontWeight="600"
        >
          {dict.validRepsLabel}
        </text>
        {total > 0 && (
          <text
            x={cx}
            y={cy + 36}
            textAnchor="middle"
            fill="var(--accent-bronze)"
            fontSize="11"
            fontWeight="600"
            className="tabular"
          >
            {validCount} / {total}
          </text>
        )}
      </svg>
      <div className="execution-arc-caption tabular">
        {isFailedUpload
          ? '—'
          : consistencyPct !== null
            ? `${dict.consistencyLabel}: ${consistencyPct}%`
            : `${dict.rejectedLabel}: ${rejectedCount}`}
      </div>
    </div>
  )
}

interface SessionResultsViewProps {
  session: AnyStoredSession | null
  history: readonly AnyStoredSession[]
  athleteName: string
  lang?: Language
  dict: TranslationDictionary
  sourceVideoFile?: File | null
  onChangeAthleteName: (name: string) => void
  onExportJson: (session: AnyStoredSession) => void
  onNewWorkout: () => void
  onOpenHistory: () => void
  onOpenAnalytics: () => void
  onNotify?: (message: string) => void
  muted?: boolean
  onPlaySummary?: (session: AnyStoredSession) => void
}

export function SessionResultsView({
  session,
  history,
  athleteName,
  lang = 'en',
  dict,
  sourceVideoFile = null,
  onChangeAthleteName,
  onExportJson,
  onNewWorkout,
  onOpenHistory,
  onOpenAnalytics,
  onNotify,
  muted = false,
  onPlaySummary,
}: SessionResultsViewProps) {
  const [exportingPng, setExportingPng] = useState(false)

  const videoAnalysis = session?.videoAnalysis
  const isFailedUpload = Boolean(videoAnalysis && videoAnalysis.analysisStatus !== 'COMPLETED')
  const isSitupSession = session?.exerciseId === 'situp'
  const guideSteps = isSitupSession ? dict.situpUploadGuideSteps : dict.uploadGuideSteps

  const totalAttempts = session && !isFailedUpload ? session.attempts.length : 0
  const validCount = session && !isFailedUpload ? session.metrics.validReps : 0
  const rejectedCount = session && !isFailedUpload ? session.metrics.invalidReps : 0
  const unscoredCount = session && !isFailedUpload ? session.metrics.unscoredCount : 0

  const highlights = computeSessionHighlights(session, history)

  const reasonEntries = (() => {
    if (!session || isFailedUpload) return []
    const counts = new Map<string, { outcome: RepOutcome; count: number }>()
    for (const a of session.attempts) {
      const code = a.reasonCode
      const key = `${a.outcome}:${code}`
      const prev = counts.get(key)
      counts.set(key, { outcome: a.outcome, count: (prev?.count ?? 0) + 1 })
    }
    return Array.from(counts.entries()).map(([key, val]) => {
      const code = key.slice(key.indexOf(':') + 1)
      return { key, code, outcome: val.outcome, count: val.count }
    })
  })()

  const handleDownloadScorecard = async () => {
    if (!session || exportingPng) return
    setExportingPng(true)
    try {
      await exportScorecardPng({
        session,
        athleteName,
        highlights,
        lang,
        dict,
      })
      onNotify?.(dict.resultsExtra.scorecardSavedToast)
    } catch {
      onNotify?.(dict.resultsExtra.scorecardErrorToast)
    } finally {
      setExportingPng(false)
    }
  }

  return (
    <div className="results-layout">
      <header className="results-report-header">
        <div>
          <span className="section-kicker">{dict.scorecardTitle}</span>
          <h1 className="results-report-title">{dict.resultsTitle}</h1>
          {session && (
            <div className="results-meta-row">
              <span className="status-tag accent">
                {getExerciseLabel(session.exerciseId, dict)}
              </span>
              <span className="status-tag">{getModeLabel(session.mode, dict)}</span>
              <span className={`status-tag ${getVerificationTagTone(session.verificationStatus)}`}>
                {dict.verificationLabels[session.verificationStatus]}
              </span>
              {highlights.map((hid) => (
                <span key={hid} className="status-tag valid">
                  <IconAward size={12} />
                  <span>{getHighlightLabel(hid, dict)}</span>
                </span>
              ))}
              <span className="muted-note tabular">
                {new Date(session.endedAtIso).toLocaleString(
                  lang === 'ta' ? 'ta-IN' : 'en-IN',
                  {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  },
                )}
              </span>
            </div>
          )}
        </div>
        <div className="results-header-actions">
          {session && !isFailedUpload && onPlaySummary && (
            <button
              type="button"
              className="chip-btn"
              disabled={muted}
              onClick={() => onPlaySummary(session)}
            >
              <IconVolume size={14} />
              <span>{dict.voiceUi.summaryBtn}</span>
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={onOpenHistory}>
            {dict.resultsExtra.viewAllHistoryBtn} ({history.length})
          </button>
          <button type="button" className="btn-primary" onClick={onNewWorkout}>
            {dict.btnNewWorkout}
          </button>
        </div>
      </header>

      {!session ? (
        <section className="panel empty-state-panel">
          <p className="muted-note">{dict.noSessionYet}</p>
          <button type="button" className="btn-primary" onClick={onNewWorkout}>
            {dict.progressPage.chooseExerciseBtn}
          </button>
        </section>
      ) : (
        <>
          {isFailedUpload && videoAnalysis && (
            <section className="video-failure-card" role="alert">
              <div className="panel-title-row" style={{ flexWrap: 'wrap' }}>
                <h2 className="panel-title">
                  {dict.videoAnalysisStatuses[videoAnalysis.analysisStatus]}
                </h2>
                <span className="status-tag caution">
                  {dict.verificationLabels[session.verificationStatus]}
                </span>
              </div>
              {videoAnalysis.failureReason && (
                <p>
                  {dict.videoFailureExplanations[videoAnalysis.failureReason] ??
                    videoAnalysis.failureReason}
                </p>
              )}
              <div className="upload-guide">
                <strong className="upload-guide-title">{dict.uploadGuideTitle}</strong>
                <ul className="upload-guide-list">
                  {guideSteps.map((stepText) => (
                    <li key={stepText}>{stepText}</li>
                  ))}
                </ul>
              </div>
            </section>
          )}

          {videoAnalysis && !isFailedUpload && videoAnalysis.openingPartialSkipped && (
            <div className="notice-banner cyan" role="status">
              {isSitupSession
                ? dict.situpOpeningPartialSkippedNote
                : dict.openingPartialSkippedNote}
            </div>
          )}

          <section className="results-hero-band" aria-label={dict.resultsTitle}>
            <SessionExecutionArc
              validCount={validCount}
              rejectedCount={rejectedCount}
              unscoredCount={unscoredCount}
              consistencyPct={session.metrics.tempoConsistencyPct}
              isFailedUpload={isFailedUpload}
              dict={dict}
            />

            <div className="hairline-metrics-grid">
              <div className="hairline-metric">
                <span>{dict.validRepsLabel}</span>
                <strong className="valid tabular">{isFailedUpload ? '—' : validCount}</strong>
              </div>
              <div className="hairline-metric">
                <span>{dict.rejectedLabel}</span>
                <strong className="rejected tabular">{isFailedUpload ? '—' : rejectedCount}</strong>
              </div>
              <div className="hairline-metric">
                <span>{dict.elapsedLabel}</span>
                <strong className="tabular">{formatClock(session.workoutDurationMs)}</strong>
              </div>
              <div className="hairline-metric">
                <span>{dict.avgValidDurLabel}</span>
                <strong className="tabular">
                  {formatSeconds(session.metrics.avgValidDurationMs)}
                </strong>
              </div>
              <div className="hairline-metric">
                <span>
                  {dict.fastestValidLabel} / {dict.slowestValidLabel}
                </span>
                <strong className="tabular" style={{ fontSize: 20 }}>
                  {formatSeconds(session.metrics.fastestValidMs)} ·{' '}
                  {formatSeconds(session.metrics.slowestValidMs)}
                </strong>
              </div>
              <div className="hairline-metric">
                <span>{dict.consistencyLabel}</span>
                <strong className="coral tabular">
                  {session.metrics.tempoConsistencyPct === null
                    ? '—'
                    : `${session.metrics.tempoConsistencyPct}%`}
                </strong>
              </div>
              <div className="hairline-metric-note">{dict.validOnlyNote}</div>
            </div>
          </section>

          <div className="results-two-col">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
              <RepTimelineSvg
                attempts={session.attempts.filter(isTimelineAttempt)}
                exerciseId={session.exerciseId}
                dict={dict}
                sourceVideoFile={sourceVideoFile}
              />

              {!isFailedUpload && (
                <section className="panel" aria-label={dict.formInsightsTitle}>
                  <div className="panel-title-row">
                    <h2 className="panel-title">{dict.formInsightsTitle}</h2>
                    <span className="status-tag tabular">
                      {validCount} / {totalAttempts}
                    </span>
                  </div>

                  {totalAttempts === 0 ? (
                    <p className="muted-note">{dict.formInsightsNoAttempts}</p>
                  ) : (
                    <>
                      {rejectedCount === 0 && unscoredCount === 0 && validCount > 0 && (
                        <p className="muted-note" style={{ marginBottom: 10 }}>
                          {dict.formInsightsAllClean}
                        </p>
                      )}
                      <ul className="reason-ledger">
                        {reasonEntries.map((entry) => {
                          const tone =
                            entry.outcome === RepOutcome.ACCEPTED_REP
                              ? 'valid'
                              : entry.outcome === RepOutcome.REJECTED_REP
                                ? 'rejected'
                                : 'info'
                          return (
                            <li key={entry.key} className="reason-ledger-row">
                              <span className="reason-ledger-left">
                                <span className={`reason-dot ${tone}`} aria-hidden="true" />
                                <span>{getReasonLabel(session.exerciseId, entry.code, dict)}</span>
                              </span>
                              <strong className="tabular">×{entry.count}</strong>
                            </li>
                          )
                        })}
                      </ul>
                    </>
                  )}
                </section>
              )}
            </div>

            <aside className="scorecard-warm" aria-label={dict.scorecardTitle}>
              <div className="scorecard-head">
                <div>
                  <div className="scorecard-brand">
                    {dict.brandName} · {getExerciseLabel(session.exerciseId, dict)}
                  </div>
                  <h2 className="scorecard-title">{dict.scorecardTitle}</h2>
                </div>
                <span className="status-tag">{dict.provenanceMeasured}</span>
              </div>

              <label className="name-field">
                <span>{dict.athleteNameLabel}</span>
                <input
                  className="name-input"
                  type="text"
                  value={athleteName}
                  placeholder={dict.athleteNamePlaceholder}
                  onChange={(e) => onChangeAthleteName(e.target.value)}
                  maxLength={48}
                />
              </label>

              <div className="telemetry-grid">
                <div className="telemetry-cell">
                  <span>{dict.elapsedLabel}</span>
                  <strong className="tabular">{formatClock(session.workoutDurationMs)}</strong>
                </div>
                <div className="telemetry-cell">
                  <span>{dict.unscoredLabel}</span>
                  <strong className="tabular">
                    {isFailedUpload ? '—' : session.metrics.unscoredCount}
                  </strong>
                </div>
                <div className="telemetry-cell">
                  <span>{dict.fpsLabel}</span>
                  <strong className="tabular">
                    {session.telemetry.measuredFps > 0
                      ? session.telemetry.measuredFps.toFixed(1)
                      : '—'}
                  </strong>
                </div>
                <div className="telemetry-cell">
                  <span>{dict.meanInfLabel}</span>
                  <strong className="tabular">
                    {session.telemetry.meanInferenceMs > 0
                      ? `${session.telemetry.meanInferenceMs.toFixed(1)} ms`
                      : '—'}
                  </strong>
                </div>
                {videoAnalysis && (
                  <>
                    <div className="telemetry-cell">
                      <span>{dict.analysisStatusLabel}</span>
                      <strong>{dict.videoAnalysisStatuses[videoAnalysis.analysisStatus]}</strong>
                    </div>
                    <div className="telemetry-cell">
                      <span>{dict.calibrationMethodLabel}</span>
                      <strong>{dict.calibrationModes[videoAnalysis.calibrationMode]}</strong>
                    </div>
                    <div className="telemetry-cell">
                      <span>{dict.videoDurationLabel}</span>
                      <strong className="tabular">
                        {formatClock(videoAnalysis.videoDurationMs)}
                      </strong>
                    </div>
                    <div className="telemetry-cell">
                      <span>{dict.framesProcessedLabel}</span>
                      <strong className="tabular">{videoAnalysis.processedFrames}</strong>
                    </div>
                  </>
                )}
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span className="status-tag">
                  {dict.verificationLabels[session.verificationStatus]}
                </span>
                {!isFailedUpload && <span className="status-tag">{dict.savedLocalBadge}</span>}
              </div>

              <p className="muted-note">{dict.nonMedicalNotice}</p>

              <div className="scorecard-actions">
                <button
                  type="button"
                  className="btn-secondary scorecard-png-btn"
                  disabled={exportingPng || isFailedUpload}
                  onClick={() => void handleDownloadScorecard()}
                >
                  <IconImage size={15} />
                  <span>{dict.resultsExtra.downloadScorecardPngBtn}</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onExportJson(session)}
                >
                  <IconDownload size={15} />
                  <span>{dict.exportJsonBtn}</span>
                </button>
              </div>
            </aside>
          </div>

          <nav className="results-footer-links" aria-label={dict.resultsTitle}>
            <button type="button" className="btn-secondary" onClick={onOpenHistory}>
              <span>
                {dict.resultsExtra.viewAllHistoryBtn} ({history.length})
              </span>
              <IconArrowRight size={15} />
            </button>
            <button type="button" className="btn-secondary" onClick={onOpenAnalytics}>
              <span>{dict.resultsExtra.viewAnalyticsBtn}</span>
              <IconArrowRight size={15} />
            </button>
          </nav>
        </>
      )}
    </div>
  )
}
