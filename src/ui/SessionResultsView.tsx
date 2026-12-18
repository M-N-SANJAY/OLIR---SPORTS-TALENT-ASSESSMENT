import {
  formatClock,
  formatSeconds,
  type StoredWorkoutSession,
} from '../analytics/sessionMetrics'
import type { TranslationDictionary } from '../i18n/types'
import { RepTimelineSvg } from './RepTimelineSvg'

interface SessionResultsViewProps {
  session: StoredWorkoutSession | null
  history: readonly StoredWorkoutSession[]
  athleteName: string
  dict: TranslationDictionary
  onSelectSession: (session: StoredWorkoutSession) => void
  onChangeAthleteName: (name: string) => void
  onExportJson: (session: StoredWorkoutSession) => void
  onDeleteAll: () => void
  onNewWorkout: () => void
}

export function SessionResultsView({
  session,
  history,
  athleteName,
  dict,
  onSelectSession,
  onChangeAthleteName,
  onExportJson,
  onDeleteAll,
  onNewWorkout,
}: SessionResultsViewProps) {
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
          <div className="stats-strip">
            <div className="metric-card">
              <span>{dict.validRepsLabel}</span>
              <strong className="lime tabular">{session.metrics.validReps}</strong>
            </div>
            <div className="metric-card">
              <span>{dict.rejectedLabel}</span>
              <strong className="amber tabular">{session.metrics.invalidReps}</strong>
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

          <div className="results-two-col">
            <RepTimelineSvg attempts={session.attempts} dict={dict} />

            <aside className="scorecard" aria-label={dict.scorecardTitle}>
              <div className="scorecard-head">
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#c8ff2e' }}>
                    {dict.brandName}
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
                  <strong className="tabular">{session.metrics.unscoredCount}</strong>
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
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span
                  className={`status-tag ${
                    session.verificationStatus === 'LIVE_VERIFIED' ? 'lime' : 'amber'
                  }`}
                >
                  {dict.verificationLabels[session.verificationStatus]}
                </span>
                <span className="status-tag">{dict.savedLocalBadge}</span>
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
                  <strong className="tabular" style={{ color: '#c8ff2e' }}>
                    {item.metrics.validReps} {dict.validRepsLabel}
                  </strong>{' '}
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
