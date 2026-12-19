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
import {
  computeVerticalJumpSummaryStats,
  isVerticalJumpAttemptRecord,
  type VerticalJumpAttemptRecord,
} from '../exercises/verticalJump/verticalJumpTypes'
import type { RepAttemptRecord } from '../exercises/types'
import type { TranslationDictionary } from '../i18n/types'
import { RepTimelineSvg } from './RepTimelineSvg'

type AnyStoredSession = StoredWorkoutSession<ExerciseAttemptBase>

function isTimelineAttempt(
  attempt: ExerciseAttemptBase,
): attempt is RepAttemptRecord | SitupAttemptRecord | VerticalJumpAttemptRecord {
  return (
    isVerticalJumpAttemptRecord(attempt) ||
    isSitupAttemptRecord(attempt) ||
    ('depthTier' in attempt && 'minKneeAngleDeg' in attempt && 'minDescentRatio' in attempt)
  )
}

function getExerciseLabel(exerciseId: string, dict: TranslationDictionary): string {
  if (exerciseId === 'vertical_jump') return dict.exerciseVerticalJump
  if (exerciseId === 'situp') return dict.exerciseSitup
  return dict.exerciseSquat
}

interface SessionResultsViewProps {
  session: AnyStoredSession | null
  history: readonly AnyStoredSession[]
  athleteName: string
  dict: TranslationDictionary
  sourceVideoFile?: File | null
  onSelectSession: (session: AnyStoredSession) => void
  onChangeAthleteName: (name: string) => void
  onExportJson: (session: AnyStoredSession) => void
  onDeleteAll: () => void
  onNewWorkout: () => void
}

export function SessionResultsView({
  session,
  history,
  athleteName,
  dict,
  sourceVideoFile = null,
  onSelectSession,
  onChangeAthleteName,
  onExportJson,
  onDeleteAll,
  onNewWorkout,
}: SessionResultsViewProps) {
  const videoAnalysis = session?.videoAnalysis
  const isFailedUpload = Boolean(videoAnalysis && videoAnalysis.analysisStatus !== 'COMPLETED')
  const isSitupSession = session?.exerciseId === 'situp'
  const isVJumpSession = session?.exerciseId === 'vertical_jump'
  const vjumpStats =
    session && isVJumpSession ? computeVerticalJumpSummaryStats(session.attempts) : null
  const guideSteps = isVJumpSession
    ? dict.vjumpUploadGuideSteps
    : isSitupSession
      ? dict.situpUploadGuideSteps
      : dict.uploadGuideSteps

  return (
    <div className="results-layout">
      <div className="panel-title-row" style={{ flexWrap: 'wrap' }}>
        <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700 }}>{dict.resultsTitle}</h1>
        <button type="button" className="btn-primary" onClick={onNewWorkout}>
          {dict.btnNewWorkout}
        </button>
      </div>

      {!session ? (
        <section className="panel">
          <p className="muted-note">{dict.noSessionYet}</p>
        </section>
      ) : (
        <>
          {isFailedUpload && videoAnalysis && (
            <section className="video-failure-card" role="alert">
              <div className="panel-title-row" style={{ flexWrap: 'wrap' }}>
                <h2 className="panel-title" style={{ color: '#ffd380' }}>
                  {dict.videoAnalysisStatuses[videoAnalysis.analysisStatus]}
                </h2>
                <span className="status-tag amber">
                  {dict.verificationLabels[session.verificationStatus]}
                </span>
              </div>
              {videoAnalysis.failureReason && (
                <p style={{ margin: '6px 0 12px', fontSize: 14, color: '#f3f5f8' }}>
                  {dict.videoFailureExplanations[videoAnalysis.failureReason]}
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
              {isVJumpSession
                ? dict.vjumpOpeningPartialSkippedNote
                : isSitupSession
                  ? dict.situpOpeningPartialSkippedNote
                  : dict.openingPartialSkippedNote}
            </div>
          )}

          {isVJumpSession && vjumpStats ? (
            <>
              <div className="stats-strip">
                <div className="metric-card">
                  <span>{dict.vjumpBestHeightLabel}</span>
                  <strong className="lime tabular">
                    {isFailedUpload || vjumpStats.bestHeightCm === null
                      ? '—'
                      : `${vjumpStats.bestHeightCm} cm`}
                  </strong>
                </div>
                <div className="metric-card">
                  <span>{dict.vjumpMeanHeightLabel}</span>
                  <strong className="tabular">
                    {isFailedUpload || vjumpStats.meanHeightCm === null
                      ? '—'
                      : `${vjumpStats.meanHeightCm} cm`}
                  </strong>
                </div>
                <div className="metric-card">
                  <span>{dict.vjumpBestFlightLabel}</span>
                  <strong className="tabular">
                    {isFailedUpload || vjumpStats.bestFlightDurationMs === null
                      ? '—'
                      : `${vjumpStats.bestFlightDurationMs} ms`}
                  </strong>
                </div>
                <div className="metric-card">
                  <span>{dict.vjumpScoredCountLabel}</span>
                  <strong className="tabular">
                    {isFailedUpload ? '—' : vjumpStats.scoredJumps}
                  </strong>
                </div>
                <div className="metric-card">
                  <span>{dict.rejectedLabel}</span>
                  <strong className="amber tabular">
                    {isFailedUpload ? '—' : vjumpStats.invalidAttempts}
                  </strong>
                </div>
                <div className="metric-card">
                  <span>{dict.unscoredLabel}</span>
                  <strong className="tabular">
                    {isFailedUpload ? '—' : vjumpStats.unscoredCount}
                  </strong>
                </div>
              </div>
              <p className="muted-note">
                {vjumpStats.scoredJumps === 0
                  ? dict.vjumpNoScoredHeightNote
                  : dict.vjumpEqualHeightNote}
              </p>
            </>
          ) : (
            <>
              <div className="stats-strip">
                <div className="metric-card">
                  <span>{dict.validRepsLabel}</span>
                  <strong className="lime tabular">
                    {isFailedUpload ? '—' : session.metrics.validReps}
                  </strong>
                </div>
                <div className="metric-card">
                  <span>{dict.rejectedLabel}</span>
                  <strong className="amber tabular">
                    {isFailedUpload ? '—' : session.metrics.invalidReps}
                  </strong>
                </div>
                <div className="metric-card">
                  <span>{dict.avgValidDurLabel}</span>
                  <strong className="tabular">{formatSeconds(session.metrics.avgValidDurationMs)}</strong>
                </div>
                <div className="metric-card">
                  <span>{dict.fastestValidLabel}</span>
                  <strong className="tabular">{formatSeconds(session.metrics.fastestValidMs)}</strong>
                </div>
                <div className="metric-card">
                  <span>{dict.slowestValidLabel}</span>
                  <strong className="tabular">{formatSeconds(session.metrics.slowestValidMs)}</strong>
                </div>
                <div className="metric-card">
                  <span>{dict.consistencyLabel}</span>
                  <strong className="tabular">
                    {session.metrics.tempoConsistencyPct === null
                      ? '—'
                      : `${session.metrics.tempoConsistencyPct}%`}
                  </strong>
                </div>
              </div>

              <p className="muted-note">{dict.validOnlyNote}</p>
            </>
          )}

          <div className="results-two-col">
            <RepTimelineSvg
              attempts={session.attempts.filter(isTimelineAttempt)}
              exerciseId={session.exerciseId}
              dict={dict}
              sourceVideoFile={sourceVideoFile}
            />

            <aside className="scorecard" aria-label={dict.scorecardTitle}>
              <div className="scorecard-head">
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#c8ff2e' }}>
                    {dict.brandName} · {getExerciseLabel(session.exerciseId, dict)}
                  </div>
                  <h2 style={{ margin: '2px 0 0', fontSize: 20 }}>{dict.scorecardTitle}</h2>
                </div>
                <span className="status-tag lime">{dict.provenanceMeasured}</span>
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                <span style={{ color: '#939faf', fontWeight: 600 }}>{dict.athleteNameLabel}</span>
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
                    <div className="telemetry-cell">
                      <span>{dict.poseDetectedLabel}</span>
                      <strong className="tabular">
                        {videoAnalysis.poseDetectedFrames} (
                        {videoAnalysis.trackingAvailabilityPct.toFixed(0)}%)
                      </strong>
                    </div>
                  </>
                )}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span
                  className={`status-tag ${
                    session.verificationStatus === 'LIVE_VERIFIED' ? 'lime' : 'amber'
                  }`}
                >
                  {dict.verificationLabels[session.verificationStatus]}
                </span>
                {!isFailedUpload && (
                  <span className="status-tag">{dict.savedLocalBadge}</span>
                )}
              </div>

              <p className="muted-note">{dict.nonMedicalNotice}</p>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ flex: 1 }}
                  onClick={() => onExportJson(session)}
                >
                  {dict.exportJsonBtn}
                </button>
              </div>
            </aside>
          </div>
        </>
      )}

      <section className="panel" aria-label={dict.historyTitle}>
        <div className="panel-title-row" style={{ flexWrap: 'wrap' }}>
          <h2 className="panel-title">{dict.historyTitle}</h2>
          <button type="button" className="btn-danger" onClick={onDeleteAll}>
            {dict.deleteAllBtn}
          </button>
        </div>

        {history.length === 0 ? (
          <p className="muted-note">{dict.historyEmpty}</p>
        ) : (
          <div className="history-list">
            {history.map((item) => (
              <button
                key={item.sessionId}
                type="button"
                className={`history-row ${session?.sessionId === item.sessionId ? 'active' : ''}`}
                onClick={() => onSelectSession(item)}
              >
                <div>
                  <span className="status-tag" style={{ marginRight: 8 }}>
                    {getExerciseLabel(item.exerciseId, dict)}
                  </span>
                  {item.exerciseId === 'vertical_jump' ? (
                    (() => {
                      const stats = computeVerticalJumpSummaryStats(item.attempts)
                      return (
                        <strong className="tabular" style={{ color: '#c8ff2e' }}>
                          {stats.bestHeightCm !== null
                            ? `${stats.bestHeightCm} cm`
                            : '—'}{' '}
                          ({stats.validJumps})
                        </strong>
                      )
                    })()
                  ) : (
                    <strong className="tabular" style={{ color: '#c8ff2e' }}>
                      {item.metrics.validReps} {dict.validRepsLabel}
                    </strong>
                  )}{' '}
                  <span className="muted-note">
                    · {item.metrics.invalidReps} {dict.rejectedLabel} ·{' '}
                    {formatClock(item.workoutDurationMs)}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span
                    className={`status-tag ${
                      item.verificationStatus === 'LIVE_VERIFIED' ? 'lime' : 'amber'
                    }`}
                  >
                    {dict.verificationLabels[item.verificationStatus]}
                  </span>
                  <span className="muted-note tabular">
                    {new Date(item.endedAtIso).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}

        <p className="muted-note" style={{ marginTop: 12 }}>
          {dict.viewSampleRoadmapNote}
        </p>
      </section>
    </div>
  )
}
