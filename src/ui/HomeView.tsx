import { useMemo } from 'react'
import {
  computeAthleteOverviewStats,
  computePersonalRecords,
} from '../analytics/athleteProfileAnalytics'
import { formatClock, type StoredWorkoutSession } from '../analytics/sessionMetrics'
import type { ExerciseAttemptBase, ExerciseId } from '../exercises/contract'
import { WorkoutMode } from '../exercises/types'
import type { AthleteProfile } from '../profile/athleteProfile'
import type { Language, TranslationDictionary } from '../i18n/types'
import {
  IconArrowRight,
  IconCamera,
  IconRejectDiamond,
  IconShield,
  IconVolume,
} from './Icons'
import { SetupGuideSvg } from './SetupGuideSvg'

interface HomeViewProps {
  profile: AthleteProfile | null
  sessions: readonly StoredWorkoutSession<ExerciseAttemptBase>[]
  isWorkoutLive: boolean
  muted?: boolean
  lang: Language
  dict: TranslationDictionary
  onStartSetup: (exerciseId: ExerciseId) => void
  onOpenExercises: () => void
  onOpenResults: (session: StoredWorkoutSession<ExerciseAttemptBase>) => void
  onOpenAnalytics: () => void
  onOpenSettings: () => void
  onReturnToLive: () => void
  onPlayVoiceGuide?: () => void
}

function getExerciseLabel(id: string, dict: TranslationDictionary): string {
  return id === 'situp' ? dict.exerciseSitup : dict.exerciseSquat
}

function getModeLabel(mode: WorkoutMode, dict: TranslationDictionary): string {
  if (mode === WorkoutMode.TIMED_30) return dict.modeTimed30
  if (mode === WorkoutMode.TIMED_60) return dict.modeTimed60
  return dict.modeUnlimited
}

export function HomeView({
  profile,
  sessions,
  isWorkoutLive,
  muted = false,
  lang,
  dict,
  onStartSetup,
  onOpenExercises,
  onOpenResults,
  onOpenAnalytics,
  onOpenSettings,
  onReturnToLive,
  onPlayVoiceGuide,
}: HomeViewProps) {
  const overview = useMemo(() => computeAthleteOverviewStats(sessions), [sessions])
  const prs = useMemo(() => computePersonalRecords(sessions), [sessions])

  const latestSession = useMemo(() => {
    return (
      sessions.find((s) => !(s.videoAnalysis && s.videoAnalysis.analysisStatus !== 'COMPLETED')) ??
      null
    )
  }, [sessions])

  const squatBest =
    Math.max(
      prs.squat.byMode[WorkoutMode.UNLIMITED]?.validReps ?? 0,
      prs.squat.byMode[WorkoutMode.TIMED_30]?.validReps ?? 0,
      prs.squat.byMode[WorkoutMode.TIMED_60]?.validReps ?? 0,
    ) || null

  const situpBest =
    Math.max(
      prs.situp.byMode[WorkoutMode.UNLIMITED]?.validReps ?? 0,
      prs.situp.byMode[WorkoutMode.TIMED_30]?.validReps ?? 0,
      prs.situp.byMode[WorkoutMode.TIMED_60]?.validReps ?? 0,
    ) || null

  const greeting = profile?.displayName
    ? `${dict.home.greetingNamed}, ${profile.displayName}`
    : dict.home.greetingDefault

  return (
    <div className="home-page">
      {isWorkoutLive && (
        <div className="notice-banner amber home-live-banner" role="status">
          <span>{dict.home.returnToLiveBanner}</span>
          <button type="button" className="btn-primary home-live-btn" onClick={onReturnToLive}>
            {dict.home.returnToLiveBtn}
          </button>
        </div>
      )}

      <header className="home-hero-header">
        <div className="home-hero-copy">
          <div className="home-greeting-line">
            <span className="home-greeting-text">{greeting}</span>
            <span className="home-kicker-sep" aria-hidden="true">·</span>
            <span className="home-local-kicker">{dict.home.localOnlyShort}</span>
            {onPlayVoiceGuide && (
              <>
                <span className="home-kicker-sep" aria-hidden="true">·</span>
                <button
                  type="button"
                  className="home-voice-inline-btn"
                  disabled={muted}
                  onClick={onPlayVoiceGuide}
                >
                  <IconVolume size={14} />
                  <span>{dict.voiceUi.guideBtn}</span>
                </button>
              </>
            )}
          </div>
          <h1 className="home-headline">{dict.home.headline}</h1>
          <p className="home-subtitle">{dict.home.subtitle}</p>
        </div>
        <div className="home-hero-action">
          <button type="button" className="home-text-link" onClick={onOpenExercises}>
            <span>{dict.home.exploreAllExercises}</span>
            <IconArrowRight size={16} />
          </button>
        </div>
      </header>

      <div className="home-grid">
        <section className="home-launch-column" aria-label={dict.exercisesPage.activeHeading}>
          <article className="home-launch-card">
            <div className="home-launch-thumb">
              <SetupGuideSvg exerciseId="squat" variant="compact" dict={dict} />
            </div>
            <div className="home-launch-body">
              <div className="home-launch-title-row">
                <h2 className="home-launch-title">{dict.exerciseSquat}</h2>
                {squatBest !== null && (
                  <span className="status-tag bronze tabular">
                    {dict.home.personalBestTag}: {squatBest}
                  </span>
                )}
              </div>
              <p className="muted-note">{dict.home.squatCardDesc}</p>
              <div className="home-launch-cta-row">
                <button
                  type="button"
                  className="btn-primary home-launch-btn"
                  onClick={() => onStartSetup('squat')}
                >
                  <IconCamera size={16} />
                  <span>{dict.home.startSquatCta}</span>
                </button>
                <span className="home-modes-mono tabular">
                  {dict.modeUnlimited} · {dict.modeTimed30} · {dict.modeTimed60}
                </span>
              </div>
            </div>
          </article>

          <article className="home-launch-card">
            <div className="home-launch-thumb">
              <SetupGuideSvg exerciseId="situp" variant="compact" dict={dict} />
            </div>
            <div className="home-launch-body">
              <div className="home-launch-title-row">
                <h2 className="home-launch-title">{dict.exerciseSitup}</h2>
                {situpBest !== null && (
                  <span className="status-tag valid tabular">
                    {dict.home.personalBestTag}: {situpBest}
                  </span>
                )}
              </div>
              <p className="muted-note">{dict.home.situpCardDesc}</p>
              <div className="home-launch-cta-row">
                <button
                  type="button"
                  className="btn-bronze home-launch-btn"
                  onClick={() => onStartSetup('situp')}
                >
                  <IconCamera size={16} />
                  <span>{dict.home.startSitupCta}</span>
                </button>
                <span className="home-modes-mono tabular">
                  {dict.modeUnlimited} · {dict.modeTimed30} · {dict.modeTimed60}
                </span>
              </div>
            </div>
          </article>

          <div className="home-inline-links">
            <button type="button" className="home-text-link" onClick={onOpenExercises}>
              <span>{dict.home.exploreAllExercises}</span>
              <IconArrowRight size={15} />
            </button>
            <button type="button" className="home-text-link" onClick={onOpenSettings}>
              <IconShield size={14} />
              <span>{dict.home.viewPrivacyLink}</span>
            </button>
          </div>
        </section>

        <aside className="home-snapshot-column">
          {latestSession ? (
            <section className="scorecard-warm home-latest-card" aria-label={dict.home.latestSessionTitle}>
              <div className="scorecard-head">
                <div>
                  <span className="scorecard-brand">{dict.home.latestSessionTitle}</span>
                  <h2 className="scorecard-title">
                    {getExerciseLabel(latestSession.exerciseId, dict)}
                  </h2>
                </div>
                <span className="status-tag">{getModeLabel(latestSession.mode, dict)}</span>
              </div>

              <div className="home-latest-stats">
                <div className="home-latest-stat">
                  <span>{dict.validRepsLabel}</span>
                  <strong className="tabular v2-green">{latestSession.metrics.validReps}</strong>
                </div>
                <div className="home-latest-stat">
                  <span className="live-reject-label">
                    <IconRejectDiamond size={10} />
                    <span>{dict.rejectedLabel}</span>
                  </span>
                  <strong
                    className={`tabular ${latestSession.metrics.invalidReps > 0 ? 'v2-coral' : ''}`}
                  >
                    {latestSession.metrics.invalidReps}
                  </strong>
                </div>
                <div className="home-latest-stat">
                  <span>{dict.elapsedLabel}</span>
                  <strong className="tabular v2-teal">
                    {formatClock(latestSession.workoutDurationMs)}
                  </strong>
                </div>
                <div className="home-latest-stat">
                  <span>{dict.consistencyLabel}</span>
                  <strong className="tabular v2-amber">
                    {latestSession.metrics.tempoConsistencyPct !== null
                      ? `${latestSession.metrics.tempoConsistencyPct}%`
                      : '—'}
                  </strong>
                </div>
              </div>

              <div className="home-latest-date muted-note tabular">
                {new Date(latestSession.endedAtIso).toLocaleString(
                  lang === 'ta' ? 'ta-IN' : 'en-IN',
                  {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  },
                )}
              </div>

              <div className="home-latest-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onOpenResults(latestSession)}
                >
                  <span>{dict.home.openFullScorecard}</span>
                  <IconArrowRight size={15} />
                </button>
              </div>
            </section>
          ) : (
            <section className="panel home-first-run-card" aria-label={dict.home.firstRunTitle}>
              <h2 className="panel-title">{dict.home.firstRunTitle}</h2>
              <p className="muted-note">{dict.home.firstRunSubtitle}</p>
              <ol className="numbered-step-list home-step-list">
                <li className="numbered-step">
                  <span className="step-num tabular">01</span>
                  <div>
                    <strong className="home-step-heading">{dict.home.step1Title}</strong>
                    <p className="muted-note">{dict.home.step1Desc}</p>
                  </div>
                </li>
                <li className="numbered-step">
                  <span className="step-num tabular">02</span>
                  <div>
                    <strong className="home-step-heading">{dict.home.step2Title}</strong>
                    <p className="muted-note">{dict.home.step2Desc}</p>
                  </div>
                </li>
                <li className="numbered-step">
                  <span className="step-num tabular">03</span>
                  <div>
                    <strong className="home-step-heading">{dict.home.step3Title}</strong>
                    <p className="muted-note">{dict.home.step3Desc}</p>
                  </div>
                </li>
              </ol>
            </section>
          )}

          {overview.completedSessionCount > 0 && (
            <section className="panel home-lifetime-strip">
              <div className="home-lifetime-cell">
                <span className="dock-stat-label">{dict.home.lifetimeSessionsLabel}</span>
                <strong className="home-lifetime-val tabular">
                  {overview.completedSessionCount}
                </strong>
              </div>
              <div className="home-lifetime-cell">
                <span className="dock-stat-label">{dict.home.lifetimeValidLabel}</span>
                <strong className="home-lifetime-val valid tabular">
                  {overview.totalValidReps}
                </strong>
              </div>
              <button
                type="button"
                className="chip-btn home-lifetime-link"
                onClick={onOpenAnalytics}
              >
                <span>{dict.home.viewAnalyticsLink}</span>
                <IconArrowRight size={14} />
              </button>
            </section>
          )}

          <p className="home-privacy-foot">
            <IconShield size={14} />
            <span>{dict.home.privacyLine}</span>
          </p>
        </aside>
      </div>
    </div>
  )
}
