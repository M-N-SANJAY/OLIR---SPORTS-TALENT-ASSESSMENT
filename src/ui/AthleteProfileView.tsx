import { useMemo, useState, type FormEvent } from 'react'
import {
  ACTIVE_PROFILE_EXERCISES,
  classifySessionCompletion,
  computeAthleteOverviewStats,
  computePersonalRecords,
  PROFILE_WORKOUT_MODES,
} from '../analytics/athleteProfileAnalytics'
import {
  computeEarnedMilestones,
  type MilestoneId,
} from '../analytics/milestones'
import { formatClock, type StoredWorkoutSession } from '../analytics/sessionMetrics'
import type { ExerciseAttemptBase } from '../exercises/contract'
import { WorkoutMode } from '../exercises/types'
import type { Language, TranslationDictionary } from '../i18n/types'
import {
  AGE_RANGE_OPTIONS,
  AVATAR_ACCENTS,
  computeProfileInitials,
  GENDER_OPTIONS,
  PROFILE_LIMITS,
  SPORT_INTEREST_PRESETS,
  type AgeRangeOption,
  type AthleteProfile,
  type AthleteProfileDraftInput,
  type AvatarAccent,
  type GenderOption,
  type SportInterestPreset,
} from '../profile/athleteProfile'
import { IconArrowRight, IconAward, IconRejectDiamond } from './Icons'

interface AthleteProfileViewProps {
  profile: AthleteProfile | null
  profileLoading: boolean
  profileSaveError: string | null
  editing: boolean
  sessions: readonly StoredWorkoutSession<ExerciseAttemptBase>[]
  isWorkoutActive: boolean
  lang: Language
  dict: TranslationDictionary
  onSaveProfile: (input: AthleteProfileDraftInput) => Promise<boolean>
  onOpenEdit: () => void
  onCancelEdit: () => void
  onOpenSession: (session: StoredWorkoutSession<ExerciseAttemptBase>) => void
  onOpenAnalytics: () => void
  onOpenHistory: () => void
  onGoToWorkout: () => void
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

function resolveSportLabel(raw: string, dict: TranslationDictionary): string {
  if ((SPORT_INTEREST_PRESETS as readonly string[]).includes(raw)) {
    return dict.profile.sportPresets[raw as SportInterestPreset]
  }
  return raw
}

function milestoneCopy(
  id: MilestoneId,
  dict: TranslationDictionary,
): { title: string; desc: string } {
  const m = dict.milestones
  switch (id) {
    case 'first_verified':
      return { title: m.firstVerifiedTitle, desc: m.firstVerifiedDesc }
    case 'clean_form_set':
      return { title: m.cleanSetTitle, desc: m.cleanSetDesc }
    case 'tempo_90':
      return { title: m.tempo90Title, desc: m.tempo90Desc }
    case 'volume_10':
      return { title: m.volume10Title, desc: m.volume10Desc }
    case 'volume_25':
      return { title: m.volume25Title, desc: m.volume25Desc }
    case 'dual_protocol':
      return { title: m.dualProtocolTitle, desc: m.dualProtocolDesc }
  }
}

export function AthleteProfileView({
  profile,
  profileLoading,
  profileSaveError,
  editing,
  sessions,
  isWorkoutActive,
  lang,
  dict,
  onSaveProfile,
  onOpenEdit,
  onCancelEdit,
  onOpenSession,
  onOpenAnalytics,
  onOpenHistory,
  onGoToWorkout,
}: AthleteProfileViewProps) {
  const p = dict.profile
  const pe = dict.profileExtra

  const [saving, setSaving] = useState(false)
  const [localValidationError, setLocalValidationError] = useState<string | null>(null)
  const [quickName, setQuickName] = useState('')

  const [draftName, setDraftName] = useState(profile?.displayName ?? '')
  const [draftAccent, setDraftAccent] = useState<AvatarAccent>(profile?.avatarAccent ?? 'charcoal')
  const [draftAgeRange, setDraftAgeRange] = useState<AgeRangeOption>(profile?.ageRange ?? '')
  const [draftGender, setDraftGender] = useState<GenderOption>(profile?.genderOption ?? '')
  const [draftGenderSelf, setDraftGenderSelf] = useState(profile?.genderSelfDescription ?? '')
  const [draftLocation, setDraftLocation] = useState(profile?.location ?? '')
  const [draftSports, setDraftSports] = useState<string[]>(
    profile ? [...profile.sportInterests] : [],
  )
  const [customSportInput, setCustomSportInput] = useState('')
  const [draftGoals, setDraftGoals] = useState(profile?.athleticGoals ?? '')

  const handleEnterEditor = () => {
    setDraftName(profile?.displayName ?? quickName)
    setDraftAccent(profile?.avatarAccent ?? 'charcoal')
    setDraftAgeRange(profile?.ageRange ?? '')
    setDraftGender(profile?.genderOption ?? '')
    setDraftGenderSelf(profile?.genderSelfDescription ?? '')
    setDraftLocation(profile?.location ?? '')
    setDraftSports(profile ? [...profile.sportInterests] : [])
    setCustomSportInput('')
    setDraftGoals(profile?.athleticGoals ?? '')
    setLocalValidationError(null)
    onOpenEdit()
  }

  const togglePresetSport = (preset: SportInterestPreset) => {
    setDraftSports((prev) => {
      if (prev.includes(preset)) return prev.filter((item) => item !== preset)
      if (prev.length >= PROFILE_LIMITS.sportInterestsMaxCount) return prev
      return [...prev, preset]
    })
  }

  const handleAddCustomSport = () => {
    const cleaned = customSportInput
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, PROFILE_LIMITS.sportInterestMaxLen)
    if (!cleaned) return
    setDraftSports((prev) => {
      if (prev.length >= PROFILE_LIMITS.sportInterestsMaxCount) return prev
      if (prev.some((s) => s.toLowerCase() === cleaned.toLowerCase())) return prev
      return [...prev, cleaned]
    })
    setCustomSportInput('')
  }

  const handleQuickCreate = async (e: FormEvent) => {
    e.preventDefault()
    if (quickName.trim().length === 0) {
      setLocalValidationError(p.nameRequiredError)
      return
    }
    setLocalValidationError(null)
    setSaving(true)
    const ok = await onSaveProfile({
      displayName: quickName,
      avatarAccent: 'charcoal',
    })
    setSaving(false)
    if (ok) setQuickName('')
  }

  const handleSubmitProfile = async (e: FormEvent) => {
    e.preventDefault()
    if (draftName.trim().length === 0) {
      setLocalValidationError(p.nameRequiredError)
      return
    }
    setLocalValidationError(null)
    setSaving(true)
    const ok = await onSaveProfile({
      displayName: draftName,
      avatarAccent: draftAccent,
      ageRange: draftAgeRange,
      genderOption: draftGender,
      genderSelfDescription: draftGender === 'self_described' ? draftGenderSelf : '',
      location: draftLocation,
      sportInterests: draftSports,
      athleticGoals: draftGoals,
    })
    setSaving(false)
    if (ok) onCancelEdit()
  }

  const overview = useMemo(() => computeAthleteOverviewStats(sessions), [sessions])
  const personalRecords = useMemo(() => computePersonalRecords(sessions), [sessions])
  const milestones = useMemo(() => computeEarnedMilestones(sessions), [sessions])
  const recentSessions = useMemo(() => sessions.slice(0, 3), [sessions])

  const effectiveError = localValidationError ?? profileSaveError
  const initials = computeProfileInitials(profile?.displayName ?? '', lang === 'ta' ? 'ஒ' : 'O')

  return (
    <div className="ap-page" aria-label={p.pageTitle}>
      {isWorkoutActive && (
        <div className="ap-active-banner" role="status">
          <span>{p.workoutRunningBanner}</span>
          <button type="button" className="ap-btn-primary ap-btn-sm" onClick={onGoToWorkout}>
            {p.returnToWorkoutBtn}
          </button>
        </div>
      )}

      <header className="ap-header">
        <div>
          <span className="ap-kicker">
            {dict.brandName} · {p.localOnlyBadge}
          </span>
          <h1 className="ap-title">{p.pageTitle}</h1>
          <p className="ap-subtitle">{p.pageSubtitle}</p>
        </div>
        <div className="ap-header-actions">
          {!editing && profile && (
            <button type="button" className="ap-btn-secondary" onClick={handleEnterEditor}>
              {p.editProfileBtn}
            </button>
          )}
          <button type="button" className="ap-btn-primary" onClick={onGoToWorkout}>
            {isWorkoutActive ? p.returnToWorkoutBtn : p.startAssessmentBtn}
          </button>
        </div>
      </header>

      {profileLoading ? (
        <section className="ap-card">
          <p className="ap-muted">{p.loadingText}</p>
        </section>
      ) : editing ? (
        <section className="ap-card" aria-label={p.editProfileBtn}>
          <form className="ap-form" onSubmit={(e) => void handleSubmitProfile(e)} noValidate>
            <div className="ap-card-head">
              <div>
                <h2 className="ap-section-title">{profile ? p.editProfileBtn : p.setupTitle}</h2>
                <p className="ap-muted">{p.setupLead}</p>
              </div>
              <div className={`ap-avatar ap-avatar-${draftAccent}`} aria-hidden="true">
                {computeProfileInitials(draftName, lang === 'ta' ? 'ஒ' : 'O')}
              </div>
            </div>

            {effectiveError && (
              <div className="ap-alert-error" role="alert">
                {effectiveError}
              </div>
            )}

            <div className="ap-form-grid">
              <label className="ap-field">
                <span className="ap-field-label">
                  {p.displayNameLabel} <em className="ap-tag-req">{p.requiredTag}</em>
                </span>
                <input
                  className="ap-input"
                  type="text"
                  value={draftName}
                  maxLength={PROFILE_LIMITS.displayNameMax}
                  placeholder={p.displayNamePlaceholder}
                  onChange={(e) => {
                    setDraftName(e.target.value)
                    if (localValidationError) setLocalValidationError(null)
                  }}
                  required
                />
              </label>

              <label className="ap-field">
                <span className="ap-field-label">
                  {p.locationLabel} <em className="ap-tag-opt">{p.optionalTag}</em>
                </span>
                <input
                  className="ap-input"
                  type="text"
                  value={draftLocation}
                  maxLength={PROFILE_LIMITS.locationMax}
                  placeholder={p.locationPlaceholder}
                  onChange={(e) => setDraftLocation(e.target.value)}
                />
              </label>

              <label className="ap-field">
                <span className="ap-field-label">
                  {p.ageRangeLabel} <em className="ap-tag-opt">{p.optionalTag}</em>
                </span>
                <select
                  className="ap-select"
                  value={draftAgeRange}
                  onChange={(e) => setDraftAgeRange(e.target.value as AgeRangeOption)}
                >
                  {AGE_RANGE_OPTIONS.map((opt) => (
                    <option key={opt || 'none'} value={opt}>
                      {p.ageRangeOptions[opt]}
                    </option>
                  ))}
                </select>
                <span className="ap-field-hint">{p.ageRangeHint}</span>
              </label>

              <label className="ap-field">
                <span className="ap-field-label">
                  {p.genderLabel} <em className="ap-tag-opt">{p.optionalTag}</em>
                </span>
                <select
                  className="ap-select"
                  value={draftGender}
                  onChange={(e) => setDraftGender(e.target.value as GenderOption)}
                >
                  {GENDER_OPTIONS.map((opt) => (
                    <option key={opt || 'none'} value={opt}>
                      {p.genderOptions[opt]}
                    </option>
                  ))}
                </select>
                <span className="ap-field-hint">{p.genderHint}</span>
              </label>

              {draftGender === 'self_described' && (
                <label className="ap-field ap-span-full">
                  <span className="ap-field-label">
                    {p.genderSelfDescLabel} <em className="ap-tag-opt">{p.optionalTag}</em>
                  </span>
                  <input
                    className="ap-input"
                    type="text"
                    value={draftGenderSelf}
                    maxLength={PROFILE_LIMITS.genderSelfDescMax}
                    placeholder={p.genderSelfDescPlaceholder}
                    onChange={(e) => setDraftGenderSelf(e.target.value)}
                  />
                </label>
              )}

              <div className="ap-field ap-span-full">
                <span className="ap-field-label">
                  {p.avatarAccentLabel} <em className="ap-tag-opt">{p.optionalTag}</em>
                </span>
                <div className="ap-chip-row">
                  {AVATAR_ACCENTS.map((accent) => (
                    <button
                      key={accent}
                      type="button"
                      className={`ap-chip ${draftAccent === accent ? 'active' : ''}`}
                      aria-pressed={draftAccent === accent}
                      onClick={() => setDraftAccent(accent)}
                    >
                      <span className={`ap-swatch ap-avatar-${accent}`} aria-hidden="true" />
                      {p.avatarAccents[accent]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ap-field ap-span-full">
                <span className="ap-field-label">
                  {p.sportInterestsLabel} <em className="ap-tag-opt">{p.optionalTag}</em>
                </span>
                <span className="ap-field-hint">{p.sportInterestsHint}</span>
                <div className="ap-chip-row">
                  {SPORT_INTEREST_PRESETS.map((preset) => {
                    const selected = draftSports.includes(preset)
                    return (
                      <button
                        key={preset}
                        type="button"
                        className={`ap-chip ${selected ? 'active' : ''}`}
                        aria-pressed={selected}
                        onClick={() => togglePresetSport(preset)}
                      >
                        {p.sportPresets[preset]}
                      </button>
                    )
                  })}
                </div>
                <div className="ap-inline-add">
                  <input
                    className="ap-input"
                    type="text"
                    value={customSportInput}
                    maxLength={PROFILE_LIMITS.sportInterestMaxLen}
                    placeholder={p.customSportPlaceholder}
                    onChange={(e) => setCustomSportInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleAddCustomSport()
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="ap-btn-secondary"
                    onClick={handleAddCustomSport}
                  >
                    {p.addSportBtn}
                  </button>
                </div>
                {draftSports.some(
                  (s) => !(SPORT_INTEREST_PRESETS as readonly string[]).includes(s),
                ) && (
                  <div className="ap-chip-row">
                    {draftSports
                      .filter((s) => !(SPORT_INTEREST_PRESETS as readonly string[]).includes(s))
                      .map((sport) => (
                        <span key={sport} className="ap-selected-tag">
                          {sport}
                          <button
                            type="button"
                            className="ap-tag-remove"
                            aria-label={`${p.removeSportAria}: ${sport}`}
                            onClick={() =>
                              setDraftSports((prev) => prev.filter((item) => item !== sport))
                            }
                          >
                            ×
                          </button>
                        </span>
                      ))}
                  </div>
                )}
              </div>

              <label className="ap-field ap-span-full">
                <span className="ap-field-label">
                  {p.athleticGoalsLabel} <em className="ap-tag-opt">{p.optionalTag}</em>
                </span>
                <textarea
                  className="ap-textarea"
                  rows={3}
                  value={draftGoals}
                  maxLength={PROFILE_LIMITS.athleticGoalsMax}
                  placeholder={p.athleticGoalsPlaceholder}
                  onChange={(e) => setDraftGoals(e.target.value)}
                />
              </label>
            </div>

            <div className="ap-form-actions">
              <button type="submit" className="ap-btn-primary" disabled={saving}>
                {saving ? p.savingProfileBtn : p.saveProfileBtn}
              </button>
              <button type="button" className="ap-btn-secondary" onClick={onCancelEdit}>
                {p.cancelEditBtn}
              </button>
            </div>
          </form>
        </section>
      ) : profile === null ? (
        <section className="panel ap-onboarding-card" aria-label={pe.onboardingCardTitle}>
          <h2 className="panel-title">{pe.onboardingCardTitle}</h2>
          <p className="muted-note">{pe.onboardingCardDesc}</p>

          {effectiveError && (
            <div className="ap-alert-error" role="alert">
              {effectiveError}
            </div>
          )}

          <form className="ap-onboarding-form" onSubmit={(e) => void handleQuickCreate(e)}>
            <input
              className="ap-input"
              type="text"
              value={quickName}
              maxLength={PROFILE_LIMITS.displayNameMax}
              placeholder={p.displayNamePlaceholder}
              aria-label={p.displayNameLabel}
              onChange={(e) => {
                setQuickName(e.target.value)
                if (localValidationError) setLocalValidationError(null)
              }}
            />
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? p.savingProfileBtn : pe.quickCreateBtn}
            </button>
            <button type="button" className="btn-secondary" onClick={handleEnterEditor}>
              {pe.addOptionalDetailsBtn}
            </button>
          </form>
        </section>
      ) : (
        (() => {
          const volTotal = overview.squatValidReps + overview.situpValidReps
          const volR = 52
          const volC = 2 * Math.PI * volR
          const squatLen = volTotal > 0 ? volC * (overview.squatValidReps / volTotal) : 0
          const situpLen = volTotal > 0 ? volC * (overview.situpValidReps / volTotal) : 0
          const metaParts = [
            profile.location,
            profile.ageRange ? p.ageRangeOptions[profile.ageRange] : '',
            profile.genderOption && profile.genderOption !== 'prefer_not_to_say'
              ? profile.genderOption === 'self_described' && profile.genderSelfDescription
                ? profile.genderSelfDescription
                : p.genderOptions[profile.genderOption]
              : '',
          ].filter(Boolean)

          return (
            <>
              <div className="ap-dossier-banner">
                <div className="ap-identity-main">
                  <div
                    className={`ap-avatar ap-avatar-lg ap-avatar-${profile.avatarAccent}`}
                    aria-hidden="true"
                  >
                    {initials}
                  </div>
                  <div className="ap-identity-copy">
                    <h2 className="ap-athlete-name">{profile.displayName}</h2>
                    {metaParts.length > 0 && (
                      <div className="ap-inline-meta">{metaParts.join(' · ')}</div>
                    )}
                    {profile.athleticGoals && <p className="ap-goals">{profile.athleticGoals}</p>}
                    {profile.sportInterests.length > 0 && (
                      <div className="ap-chip-row">
                        {profile.sportInterests.map((sport) => (
                          <span key={sport} className="ap-sport-pill">
                            {resolveSportLabel(sport, dict)}
                          </span>
                        ))}
                      </div>
                    )}
                    <span className="muted-note">
                      {p.profileUpdatedLabel}: {formatDateShort(profile.updatedAtIso, lang)}
                    </span>
                  </div>
                </div>

                {/* Valid-only Volume Ring (Squat Coral + Sit-up Sage; Rejected strictly separated below) */}
                <div className="ap-volume-panel">
                  <div className="ap-volume-ring-col">
                    <svg
                      className="ap-volume-ring-svg"
                      viewBox="0 0 136 136"
                      role="img"
                      aria-label={`${overview.totalValidReps} ${p.totalValidRepsLabel}`}
                    >
                      <circle
                        cx="68"
                        cy="68"
                        r={volR}
                        fill="none"
                        stroke="var(--chart-track)"
                        strokeWidth="12"
                      />
                      {squatLen > 0 && (
                        <circle
                          cx="68"
                          cy="68"
                          r={volR}
                          fill="none"
                          stroke="var(--series-squat-valid)"
                          strokeWidth="12"
                          strokeDasharray={`${squatLen} ${volC}`}
                          strokeDashoffset={0}
                          transform="rotate(-90 68 68)"
                        />
                      )}
                      {situpLen > 0 && (
                        <circle
                          cx="68"
                          cy="68"
                          r={volR}
                          fill="none"
                          stroke="var(--series-situp-valid)"
                          strokeWidth="12"
                          strokeDasharray={`${situpLen} ${volC}`}
                          strokeDashoffset={-squatLen}
                          transform="rotate(-90 68 68)"
                        />
                      )}
                      <text
                        x="68"
                        y="76"
                        textAnchor="middle"
                        fill="var(--ink-strong)"
                        fontSize="30"
                        fontWeight="800"
                        className="tabular"
                      >
                        {overview.totalValidReps}
                      </text>
                    </svg>
                    <span className="ap-volume-ring-caption">{p.totalValidRepsLabel}</span>
                  </div>

                  <div className="ap-volume-legend">
                    <div className="ap-vol-row">
                      <span className="ap-vol-key">
                        <span
                          className="ap-vol-swatch"
                          style={{ background: 'var(--series-squat-valid)' }}
                        />
                        <span>{dict.exerciseSquat}</span>
                      </span>
                      <strong className="tabular">{overview.squatValidReps}</strong>
                    </div>
                    <div className="ap-vol-row">
                      <span className="ap-vol-key">
                        <span
                          className="ap-vol-swatch"
                          style={{ background: 'var(--series-situp-valid)' }}
                        />
                        <span>{dict.exerciseSitup}</span>
                      </span>
                      <strong className="tabular">{overview.situpValidReps}</strong>
                    </div>
                    <div className="ap-vol-row ap-vol-rejected-sep">
                      <span className="ap-vol-key">
                        <IconRejectDiamond size={11} />
                        <span>{dict.rejectedLabel}</span>
                      </span>
                      <strong className="tabular">{overview.totalInvalidReps}</strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Earned Milestones computed strictly from real IndexedDB records */}
              <section className="panel" aria-label={dict.milestones.sectionTitle}>
                <div className="panel-title-row">
                  <h2 className="panel-title">{dict.milestones.sectionTitle}</h2>
                  <span className="status-tag tabular">
                    {milestones.filter((m) => m.earned).length} / {milestones.length}
                  </span>
                </div>
                <div className="milestone-grid">
                  {milestones.map((ms) => {
                    const copy = milestoneCopy(ms.id, dict)
                    return (
                      <div
                        key={ms.id}
                        className={`milestone-card ${ms.earned ? 'earned' : ''}`}
                      >
                        <div className="milestone-head">
                          <span className="milestone-icon" aria-hidden="true">
                            <IconAward size={15} />
                          </span>
                          <span className={`status-tag ${ms.earned ? 'valid' : ''}`}>
                            {ms.earned ? dict.milestones.earnedTag : ms.progressLabel}
                          </span>
                        </div>
                        <strong className="milestone-title">{copy.title}</strong>
                        <p className="muted-note">{copy.desc}</p>
                      </div>
                    )
                  })}
                </div>
              </section>

              {/* Compact PB Highlights + Analytics Link */}
              <section className="panel" aria-label={pe.highlightsSummaryTitle}>
                <div className="panel-title-row" style={{ flexWrap: 'wrap' }}>
                  <h2 className="panel-title">{pe.highlightsSummaryTitle}</h2>
                  <button type="button" className="home-text-link" onClick={onOpenAnalytics}>
                    <span>{pe.viewAllAnalyticsBtn}</span>
                    <IconArrowRight size={14} />
                  </button>
                </div>

                <div className="ap-pb-summary-grid">
                  {ACTIVE_PROFILE_EXERCISES.map((exId) => {
                    const exPr = personalRecords[exId]
                    const modesWithPr = PROFILE_WORKOUT_MODES.filter((m) => exPr.byMode[m] !== null)
                    return (
                      <div key={exId} className="ap-pb-summary-col">
                        <h3 className="coach-block-title">{getExerciseName(exId, dict)}</h3>
                        {modesWithPr.length === 0 ? (
                          <p className="muted-note">{p.prEmptyNote}</p>
                        ) : (
                          <div className="ap-pb-list">
                            {modesWithPr.map((m) => {
                              const rec = exPr.byMode[m]!
                              return (
                                <div key={m} className="ap-pb-row">
                                  <span>{getModeName(m, dict)}</span>
                                  <strong className="tabular">
                                    {rec.validReps} {p.totalValidRepsLabel}
                                  </strong>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </section>

              {/* Recent 3 Assessments + Full History Link */}
              <section className="panel" aria-label={pe.recentSessionsTitle}>
                <div className="panel-title-row" style={{ flexWrap: 'wrap' }}>
                  <h2 className="panel-title">{pe.recentSessionsTitle}</h2>
                  {sessions.length > 0 && (
                    <button type="button" className="home-text-link" onClick={onOpenHistory}>
                      <span>
                        {dict.resultsExtra.viewAllHistoryBtn} ({sessions.length})
                      </span>
                      <IconArrowRight size={14} />
                    </button>
                  )}
                </div>

                {recentSessions.length === 0 ? (
                  <p className="muted-note">{pe.noRecentSessions}</p>
                ) : (
                  <div className="ap-history-list">
                    {recentSessions.map((item) => {
                      const exId = item.exerciseId ?? 'squat'
                      const status = classifySessionCompletion(item)
                      return (
                        <button
                          key={item.sessionId}
                          type="button"
                          className="ap-history-row"
                          onClick={() => onOpenSession(item)}
                        >
                          <div className="ap-history-main">
                            <div className="ap-history-tags">
                              <span className="ap-badge-dark">{getExerciseName(exId, dict)}</span>
                              <span className="ap-badge-neutral">
                                {getModeName(item.mode, dict)}
                              </span>
                              <span className={`ap-status-badge status-${status.toLowerCase()}`}>
                                {p.completionStatuses[status]}
                              </span>
                            </div>
                            <span className="ap-history-date tabular">
                              {formatDateShort(item.endedAtIso, lang)}
                            </span>
                          </div>
                          <div className="ap-history-metrics tabular">
                            <strong className="ap-text-valid">
                              {item.metrics.validReps} {p.totalValidRepsLabel}
                            </strong>
                            <span className="ap-text-warn">
                              {item.metrics.invalidReps} {dict.rejectedLabel}
                            </span>
                            <span>{formatClock(item.workoutDurationMs)}</span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </section>
            </>
          )
        })()
      )}
    </div>
  )
}
