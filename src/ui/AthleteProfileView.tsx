import { useMemo, useState, type FormEvent } from 'react'
import {
  ACTIVE_PROFILE_EXERCISES,
  buildComparableHistorySeries,
  buildRepTimelineGraphModel,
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
import { RepOutcome, WorkoutMode } from '../exercises/types'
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

interface AthleteProfileViewProps {
  profile: AthleteProfile | null
  profileLoading: boolean
  profileSaveError: string | null
  sessions: readonly StoredWorkoutSession<ExerciseAttemptBase>[]
  selectedSessionId: string | null
  hasEphemeralVideoForSelected: boolean
  isWorkoutActive: boolean
  lang: Language
  dict: TranslationDictionary
  onSaveProfile: (input: AthleteProfileDraftInput) => Promise<boolean>
  onSelectSession: (session: StoredWorkoutSession<ExerciseAttemptBase>) => void
  onOpenVideoEvidence: (session: StoredWorkoutSession<ExerciseAttemptBase>) => void
  onExportJson: (session: StoredWorkoutSession<ExerciseAttemptBase>) => void
  onDeleteAll: () => void
  onGoToWorkout: () => void
}

function getExerciseName(id: string, dict: TranslationDictionary): string {
  if (id === 'situp') return dict.exerciseSitup
  return dict.exerciseSquat
}

function getModeName(mode: WorkoutMode, dict: TranslationDictionary): string {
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
  if (value > 0) return `+${value}${suffix}`
  return `${value}${suffix}`
}

function resolveSportLabel(raw: string, dict: TranslationDictionary): string {
  if ((SPORT_INTEREST_PRESETS as readonly string[]).includes(raw)) {
    return dict.profile.sportPresets[raw as SportInterestPreset]
  }
  return raw
}

export function AthleteProfileView({
  profile,
  profileLoading,
  profileSaveError,
  sessions,
  selectedSessionId,
  hasEphemeralVideoForSelected,
  isWorkoutActive,
  lang,
  dict,
  onSaveProfile,
  onSelectSession,
  onOpenVideoEvidence,
  onExportJson,
  onDeleteAll,
  onGoToWorkout,
}: AthleteProfileViewProps) {
  const p = dict.profile

  const [isEditing, setIsEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [localValidationError, setLocalValidationError] = useState<string | null>(null)

  const [draftName, setDraftName] = useState('')
  const [draftAccent, setDraftAccent] = useState<AvatarAccent>('charcoal')
  const [draftAgeRange, setDraftAgeRange] = useState<AgeRangeOption>('')
  const [draftGender, setDraftGender] = useState<GenderOption>('')
  const [draftGenderSelf, setDraftGenderSelf] = useState('')
  const [draftLocation, setDraftLocation] = useState('')
  const [draftSports, setDraftSports] = useState<string[]>([])
  const [customSportInput, setCustomSportInput] = useState('')
  const [draftGoals, setDraftGoals] = useState('')

  const [trendExercise, setTrendExercise] = useState<ProfileExerciseId>('squat')
  const [trendMode, setTrendMode] = useState<WorkoutMode>(WorkoutMode.UNLIMITED)
  const [timelineAxisPref, setTimelineAxisPref] = useState<'auto' | 'sequence'>('auto')
  const [activeRepSeq, setActiveRepSeq] = useState<number | null>(null)
  const [historyExFilter, setHistoryExFilter] = useState<'all' | ProfileExerciseId>('all')
  const [historyModeFilter, setHistoryModeFilter] = useState<'all' | WorkoutMode>('all')

  const showEditor = !profileLoading && (profile === null || isEditing)

  const hydrateDraftFromProfile = (source: AthleteProfile | null) => {
    setDraftName(source?.displayName ?? '')
    setDraftAccent(source?.avatarAccent ?? 'charcoal')
    setDraftAgeRange(source?.ageRange ?? '')
    setDraftGender(source?.genderOption ?? '')
    setDraftGenderSelf(source?.genderSelfDescription ?? '')
    setDraftLocation(source?.location ?? '')
    setDraftSports(source ? [...source.sportInterests] : [])
    setCustomSportInput('')
    setDraftGoals(source?.athleticGoals ?? '')
    setLocalValidationError(null)
  }

  const handleOpenEdit = () => {
    hydrateDraftFromProfile(profile)
    setIsEditing(true)
  }

  const handleCancelEdit = () => {
    setIsEditing(false)
    setLocalValidationError(null)
  }

  const togglePresetSport = (preset: SportInterestPreset) => {
    setDraftSports((prev) => {
      if (prev.includes(preset)) {
        return prev.filter((item) => item !== preset)
      }
      if (prev.length >= PROFILE_LIMITS.sportInterestsMaxCount) return prev
      return [...prev, preset]
    })
  }

  const handleAddCustomSport = () => {
    const cleaned = customSportInput.trim().replace(/\s+/g, ' ').slice(0, PROFILE_LIMITS.sportInterestMaxLen)
    if (!cleaned) return
    setDraftSports((prev) => {
      if (prev.length >= PROFILE_LIMITS.sportInterestsMaxCount) return prev
      if (prev.some((s) => s.toLowerCase() === cleaned.toLowerCase())) return prev
      return [...prev, cleaned]
    })
    setCustomSportInput('')
  }

  const handleRemoveSport = (target: string) => {
    setDraftSports((prev) => prev.filter((s) => s !== target))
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
    if (ok) {
      setIsEditing(false)
    }
  }

  // Memoized deterministic analytics derived strictly from authoritative IndexedDB sessions.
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

  const selectedDetail = useMemo(
    () => (selectedSession ? summarizeExerciseSessionDetail(selectedSession) : null),
    [selectedSession],
  )

  const repGraph = useMemo(
    () => (selectedSession ? buildRepTimelineGraphModel(selectedSession) : null),
    [selectedSession],
  )

  const filteredHistory = useMemo(() => {
    return sessions.filter((s) => {
      const exId = s.exerciseId ?? 'squat'
      if (historyExFilter !== 'all' && exId !== historyExFilter) return false
      if (historyModeFilter !== 'all' && s.mode !== historyModeFilter) return false
      return true
    })
  }, [sessions, historyExFilter, historyModeFilter])

  const displayName = profile?.displayName ?? ''
  const initials = computeProfileInitials(displayName, lang === 'ta' ? 'ஒ' : 'O')
  const effectiveError = localValidationError ?? profileSaveError

  const activeRepNode = useMemo(() => {
    if (!repGraph || repGraph.nodes.length === 0) return null
    if (activeRepSeq !== null) {
      const found = repGraph.nodes.find((n) => n.seq === activeRepSeq)
      if (found) return found
    }
    return repGraph.nodes[0]
  }, [repGraph, activeRepSeq])

  // Render SVG coordinates for Comparable History chart.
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
    tPadT + tInnerH - (Math.max(0, Math.min(val, trendSeries.yMaxReps)) / trendSeries.yMaxReps) * tInnerH
  const trendTicks = [0, Math.round(trendSeries.yMaxReps / 2), trendSeries.yMaxReps]
  const trendPath = trendSeries.points
    .map(
      (pt, idx) =>
        `${idx === 0 ? 'M' : 'L'} ${trendX(idx, trendSeries.points.length).toFixed(1)} ${trendY(pt.validReps).toFixed(1)}`,
    )
    .join(' ')

  // Render SVG coordinates for Rep-by-Rep Performance Timeline chart.
  const repChartW = 680
  const repChartH = 230
  const rPadL = 46
  const rPadR = 20
  const rPadT = 20
  const rPadB = 36
  const rInnerW = repChartW - rPadL - rPadR
  const rInnerH = repChartH - rPadT - rPadB
  const useSequenceAxis =
    timelineAxisPref === 'sequence' || !repGraph || !repGraph.hasReliableTimestamps

  const repNodesWithCoords = useMemo(() => {
    if (!repGraph) return []
    const count = repGraph.nodes.length
    return repGraph.nodes.map((node, idx) => {
      const xFrac =
        count <= 1
          ? 0.5
          : useSequenceAxis
            ? idx / (count - 1)
            : node.xNorm
      const x = rPadL + xFrac * rInnerW
      const y =
        node.yNorm !== null
          ? rPadT + rInnerH - node.yNorm * rInnerH
          : rPadT + rInnerH
      return { node, x, y }
    })
  }, [repGraph, useSequenceAxis, rInnerW, rInnerH])

  const validRepPath = repNodesWithCoords
    .filter((item) => item.node.outcome === RepOutcome.ACCEPTED_REP && item.node.yNorm !== null)
    .map((item, idx) => `${idx === 0 ? 'M' : 'L'} ${item.x.toFixed(1)} ${item.y.toFixed(1)}`)
    .join(' ')

  const repYTicks = repGraph
    ? [0, Math.round((repGraph.yMaxSec / 2) * 10) / 10, repGraph.yMaxSec]
    : [0, 2, 4]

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

      {/* Page Header */}
      <header className="ap-header">
        <div>
          <span className="ap-kicker">{dict.brandName} · {p.localOnlyBadge}</span>
          <h1 className="ap-title">{p.pageTitle}</h1>
          <p className="ap-subtitle">{p.pageSubtitle}</p>
        </div>
        <div className="ap-header-actions">
          {!showEditor && profile && (
            <button type="button" className="ap-btn-secondary" onClick={handleOpenEdit}>
              {p.editProfileBtn}
            </button>
          )}
          <button type="button" className="ap-btn-primary" onClick={onGoToWorkout}>
            {isWorkoutActive ? p.returnToWorkoutBtn : p.startAssessmentBtn}
          </button>
        </div>
      </header>

      {/* Section 1: Identity & Inclusive Profile Setup / Editor */}
      <section
        className={profileLoading || showEditor ? 'ap-card' : undefined}
        aria-label={showEditor ? p.setupTitle : p.pageTitle}
      >
        {profileLoading ? (
          <p className="ap-muted">{p.loadingText}</p>
        ) : showEditor ? (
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
                  <button type="button" className="ap-btn-secondary" onClick={handleAddCustomSport}>
                    {p.addSportBtn}
                  </button>
                </div>
                {draftSports.some((s) => !(SPORT_INTEREST_PRESETS as readonly string[]).includes(s)) && (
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
                            onClick={() => handleRemoveSport(sport)}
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
              {profile && (
                <button type="button" className="ap-btn-secondary" onClick={handleCancelEdit}>
                  {p.cancelEditBtn}
                </button>
              )}
            </div>
          </form>
        ) : (
          profile && (() => {
            const volTotal =
              overview.squatValidReps + overview.situpValidReps + overview.totalInvalidReps
            const volR = 52
            const volC = 2 * Math.PI * volR
            const squatLen = volTotal > 0 ? volC * (overview.squatValidReps / volTotal) : 0
            const situpLen = volTotal > 0 ? volC * (overview.situpValidReps / volTotal) : 0
            const invalidLen = volTotal > 0 ? volC * (overview.totalInvalidReps / volTotal) : 0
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
                    <span className="ap-muted" style={{ fontSize: 11.5 }}>
                      {p.profileUpdatedLabel}: {formatDateShort(profile.updatedAtIso, lang)}
                    </span>
                  </div>
                </div>

                {/* Cumulative Volume Ring (Firefly Stats Inspiration) */}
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
                          stroke="#F07859"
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
                          stroke="#E9A36F"
                          strokeWidth="12"
                          strokeDasharray={`${situpLen} ${volC}`}
                          strokeDashoffset={-squatLen}
                          transform="rotate(-90 68 68)"
                        />
                      )}
                      {invalidLen > 0 && (
                        <circle
                          cx="68"
                          cy="68"
                          r={volR}
                          fill="none"
                          stroke="var(--status-reject-chart)"
                          strokeWidth="12"
                          strokeDasharray={`${invalidLen} ${volC}`}
                          strokeDashoffset={-(squatLen + situpLen)}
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
                        <span className="ap-vol-swatch" style={{ background: '#F07859' }} />
                        <span>{dict.exerciseSquat}</span>
                      </span>
                      <strong className="tabular">{overview.squatValidReps}</strong>
                    </div>
                    <div className="ap-vol-row">
                      <span className="ap-vol-key">
                        <span className="ap-vol-swatch" style={{ background: '#E9A36F' }} />
                        <span>{dict.exerciseSitup}</span>
                      </span>
                      <strong className="tabular">{overview.situpValidReps}</strong>
                    </div>
                    <div className="ap-vol-row">
                      <span className="ap-vol-key">
                        <span
                          className="ap-vol-swatch"
                          style={{ background: 'var(--status-reject-chart)' }}
                        />
                        <span>{dict.rejectedLabel}</span>
                      </span>
                      <strong className="tabular">{overview.totalInvalidReps}</strong>
                    </div>
                  </div>
                </div>
              </div>
            )
          })()
        )}
      </section>

      {/* Section 2: Assessment Overview */}
      <section className="ap-card" aria-label={p.overviewTitle}>
        <div className="ap-card-head">
          <h2 className="ap-section-title">{p.overviewTitle}</h2>
          <span className="ap-badge-neutral">
            {dict.exerciseSquat}: {overview.squatCompletedCount} · {dict.exerciseSitup}: {overview.situpCompletedCount}
          </span>
        </div>

        <div className="ap-kpi-strip">
          <div className="ap-kpi">
            <span className="ap-kpi-label">{p.completedSessionsLabel}</span>
            <strong className="ap-kpi-value tabular">{overview.completedSessionCount}</strong>
          </div>
          <div className="ap-kpi">
            <span className="ap-kpi-label">{p.totalValidRepsLabel}</span>
            <strong className="ap-kpi-value ap-text-valid tabular">{overview.totalValidReps}</strong>
          </div>
          <div className="ap-kpi">
            <span className="ap-kpi-label">{p.totalRejectedLabel}</span>
            <strong className="ap-kpi-value ap-text-warn tabular">{overview.totalInvalidReps}</strong>
          </div>
          <div className="ap-kpi">
            <span className="ap-kpi-label">{p.totalUnscoredLabel}</span>
            <strong className="ap-kpi-value ap-text-info tabular">{overview.totalUnscoredCount}</strong>
          </div>
          <div className="ap-kpi">
            <span className="ap-kpi-label">{p.interruptedSessionsLabel}</span>
            <strong className="ap-kpi-value tabular">{overview.interruptedOrEarlyCount}</strong>
          </div>
          <div className="ap-kpi">
            <span className="ap-kpi-label">{p.failedUploadsLabel}</span>
            <strong className="ap-kpi-value tabular">{overview.failedUploadCount}</strong>
          </div>
        </div>
        <p className="ap-note">{p.metricsSeparationNote}</p>
      </section>

      {/* Section 3: Personal Records (strictly bucketed by exercise × mode) */}
      <section className="ap-card" aria-label={p.personalRecordsTitle}>
        <div className="ap-card-head">
          <div>
            <h2 className="ap-section-title">{p.personalRecordsTitle}</h2>
            <p className="ap-muted">{p.personalRecordsSub}</p>
          </div>
        </div>
        <p className="ap-note ap-note-border">{p.prNonEquivalenceNote}</p>

        <div className="ap-pr-exercises">
          {ACTIVE_PROFILE_EXERCISES.map((exId) => {
            const exPr = personalRecords[exId]
            return (
              <div key={exId} className="ap-pr-group">
                <h3 className="ap-subsection-title">{getExerciseName(exId, dict)}</h3>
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
                          </>
                        ) : (
                          <p className="ap-muted">{p.prEmptyNote}</p>
                        )}
                      </div>
                    )
                  })}
                </div>

                <div className="ap-pr-secondary">
                  <div className="ap-pr-sec-item">
                    <span className="ap-kpi-label">{p.prBestConsistencyLabel}</span>
                    {exPr.bestConsistency ? (
                      <strong className="tabular">
                        {exPr.bestConsistency.value}% ({getModeName(exPr.bestConsistency.mode, dict)} ·{' '}
                        {formatDateShort(exPr.bestConsistency.endedAtIso, lang)})
                      </strong>
                    ) : (
                      <span className="ap-muted">{p.prMinThreeRepsNote}</span>
                    )}
                  </div>
                  <div className="ap-pr-sec-item">
                    <span className="ap-kpi-label">{p.prFastestAvgPaceLabel}</span>
                    {exPr.fastestAvgPace ? (
                      <strong className="tabular">
                        {formatSeconds(exPr.fastestAvgPace.value)} ({getModeName(exPr.fastestAvgPace.mode, dict)} ·{' '}
                        {formatDateShort(exPr.fastestAvgPace.endedAtIso, lang)})
                      </strong>
                    ) : (
                      <span className="ap-muted">{p.prMinThreeRepsNote}</span>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* Section 4: Progress Across Comparable Sessions */}
      <section className="ap-card" aria-label={p.historyTrendTitle}>
        <div className="ap-card-head">
          <div>
            <h2 className="ap-section-title">{p.historyTrendTitle}</h2>
            <p className="ap-muted">{p.historyTrendSub}</p>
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
            <p className="ap-muted">{p.trendEmptyNote}</p>
          </div>
        ) : (
          <>
            {!trendSeries.hasSufficientHistoryForTrend && (
              <p className="ap-note ap-note-border">{p.trendSingleSessionNote}</p>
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
                {/* Rounded coral/muted column bars (Firefly Progress Inspiration) */}
                {trendSeries.points.map((pt, idx) => {
                  const cx = trendX(idx, trendSeries.points.length)
                  const cy = trendY(pt.validReps)
                  const baseLineY = trendY(0)
                  const barH = Math.max(4, baseLineY - cy)
                  const barW = Math.min(34, Math.max(16, tInnerW / Math.max(4, trendSeries.points.length * 2.2)))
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
                      opacity={isFocused || pt.isPersonalBest ? '0.92' : '1'}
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
                            ? 'var(--accent-coral)'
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
                    {trendSeries.comparison.vsPrevious.avgDurationDeltaMs !== null && (
                      <span>
                        {p.deltaAvgPaceLabel}:{' '}
                        {formatSignedDelta(
                          Math.round(trendSeries.comparison.vsPrevious.avgDurationDeltaMs / 10) / 100,
                          's',
                        )}
                      </span>
                    )}
                    {trendSeries.comparison.vsPrevious.consistencyDeltaPct !== null && (
                      <span>
                        {p.deltaConsistencyLabel}:{' '}
                        {formatSignedDelta(trendSeries.comparison.vsPrevious.consistencyDeltaPct, '%')}
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="ap-muted">{p.noPreviousComparableNote}</span>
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
                        : `${trendSeries.comparison.vsPersonalBest.validRepsDeltaFromBest} ${p.deltaValidRepsLabel} (${p.atPersonalBestLabel}: ${trendSeries.comparison.vsPersonalBest.bestValidReps})`}
                    </strong>
                  </div>
                ) : (
                  <span className="ap-muted">—</span>
                )}
              </div>
            </div>
          </>
        )}
      </section>

      {/* Section 5: Selected Session Scorecard & Rep-by-Rep Performance Timeline */}
      <section className="ap-card" aria-label={p.sessionDetailTitle}>
        <div className="ap-card-head">
          <div>
            <h2 className="ap-section-title">{p.sessionDetailTitle}</h2>
            {selectedSession && selectedDetail && (
              <p className="ap-muted">
                {getExerciseName(selectedDetail.exerciseId, dict)} ·{' '}
                {getModeName(selectedDetail.mode, dict)} ·{' '}
                {formatDateTime(selectedSession.endedAtIso, lang)}
              </p>
            )}
          </div>
          {selectedSession && (
            <div className="ap-header-actions">
              <span className={`ap-status-badge status-${selectedDetail?.completionStatus.toLowerCase()}`}>
                {selectedDetail ? p.completionStatuses[selectedDetail.completionStatus] : ''}
              </span>
              {hasEphemeralVideoForSelected && (
                <button
                  type="button"
                  className="ap-btn-secondary ap-btn-sm"
                  onClick={() => onOpenVideoEvidence(selectedSession)}
                >
                  {p.openVideoEvidenceBtn}
                </button>
              )}
              <button
                type="button"
                className="ap-btn-secondary ap-btn-sm"
                onClick={() => onExportJson(selectedSession)}
              >
                {dict.exportJsonBtn}
              </button>
            </div>
          )}
        </div>

        {!selectedSession || !selectedDetail || !repGraph ? (
          <div className="ap-empty-box">
            <p className="ap-muted">{p.noSessionSelectedNote}</p>
          </div>
        ) : (
          <>
            <div className="ap-kpi-strip">
              <div className="ap-kpi">
                <span className="ap-kpi-label">{p.totalValidRepsLabel}</span>
                <strong className="ap-kpi-value ap-text-valid tabular">{selectedDetail.validReps}</strong>
              </div>
              <div className="ap-kpi">
                <span className="ap-kpi-label">{p.totalRejectedLabel}</span>
                <strong className="ap-kpi-value ap-text-warn tabular">{selectedDetail.invalidReps}</strong>
              </div>
              <div className="ap-kpi">
                <span className="ap-kpi-label">{p.totalUnscoredLabel}</span>
                <strong className="ap-kpi-value ap-text-info tabular">{selectedDetail.unscoredCount}</strong>
              </div>
              <div className="ap-kpi">
                <span className="ap-kpi-label">{dict.elapsedLabel}</span>
                <strong className="ap-kpi-value tabular">{formatClock(selectedDetail.durationMs)}</strong>
              </div>
              <div className="ap-kpi">
                <span className="ap-kpi-label">{dict.avgValidDurLabel}</span>
                <strong className="ap-kpi-value tabular">
                  {formatSeconds(selectedDetail.timing.avgValidDurationMs)}
                </strong>
              </div>
              <div className="ap-kpi">
                <span className="ap-kpi-label">{dict.consistencyLabel}</span>
                <strong className="ap-kpi-value tabular">
                  {selectedDetail.timing.tempoConsistencyPct !== null
                    ? `${selectedDetail.timing.tempoConsistencyPct}%`
                    : '—'}
                </strong>
              </div>
            </div>

            {selectedDetail.timing.missingDurationCount > 0 && (
              <p className="ap-note ap-note-border">{p.repTimelineMissingDurNote}</p>
            )}

            {/* Exercise-Specific Biomechanics Summary */}
            {selectedDetail.squatDetail && (
              <div className="ap-bio-strip">
                <div className="ap-bio-cell">
                  <span>{p.squatBelowParallelLabel}</span>
                  <strong className="tabular">{selectedDetail.squatDetail.belowParallelValidCount}</strong>
                </div>
                <div className="ap-bio-cell">
                  <span>{p.squatParallelLabel}</span>
                  <strong className="tabular">{selectedDetail.squatDetail.parallelValidCount}</strong>
                </div>
                <div className="ap-bio-cell">
                  <span>{p.squatClearPassLabel}</span>
                  <strong className="tabular">{selectedDetail.squatDetail.clearPassCount}</strong>
                </div>
                <div className="ap-bio-cell">
                  <span>{p.squatBorderlineLabel}</span>
                  <strong className="tabular">{selectedDetail.squatDetail.borderlineParallelCount}</strong>
                </div>
                <div className="ap-bio-cell">
                  <span>{p.squatMeanKneeLabel}</span>
                  <strong className="tabular">
                    {selectedDetail.squatDetail.meanValidMinKneeAngleDeg !== null
                      ? `${selectedDetail.squatDetail.meanValidMinKneeAngleDeg}°`
                      : '—'}
                  </strong>
                </div>
                <div className="ap-bio-cell">
                  <span>{p.squatDeepestKneeLabel}</span>
                  <strong className="tabular">
                    {selectedDetail.squatDetail.deepestValidKneeAngleDeg !== null
                      ? `${selectedDetail.squatDetail.deepestValidKneeAngleDeg}°`
                      : '—'}
                  </strong>
                </div>
              </div>
            )}

            {selectedDetail.situpDetail && (
              <div className="ap-bio-strip">
                <div className="ap-bio-cell">
                  <span>{p.situpFullCountLabel}</span>
                  <strong className="tabular">{selectedDetail.situpDetail.fullSitupValidCount}</strong>
                </div>
                <div className="ap-bio-cell">
                  <span>{p.situpStandardCountLabel}</span>
                  <strong className="tabular">{selectedDetail.situpDetail.standardSitupValidCount}</strong>
                </div>
                <div className="ap-bio-cell">
                  <span>{p.situpMeanRiseLabel}</span>
                  <strong className="tabular">
                    {selectedDetail.situpDetail.meanValidPeakTrunkElevationDeg !== null
                      ? `+${selectedDetail.situpDetail.meanValidPeakTrunkElevationDeg}°`
                      : '—'}
                  </strong>
                </div>
                <div className="ap-bio-cell">
                  <span>{p.situpBestRiseLabel}</span>
                  <strong className="tabular">
                    {selectedDetail.situpDetail.bestValidPeakTrunkElevationDeg !== null
                      ? `+${selectedDetail.situpDetail.bestValidPeakTrunkElevationDeg}°`
                      : '—'}
                  </strong>
                </div>
                <div className="ap-bio-cell">
                  <span>{p.situpMeanHipLabel}</span>
                  <strong className="tabular">
                    {selectedDetail.situpDetail.meanValidMinHipAngleDeg !== null
                      ? `${selectedDetail.situpDetail.meanValidMinHipAngleDeg}°`
                      : '—'}
                  </strong>
                </div>
              </div>
            )}

            {/* Rep-by-Rep Performance Timeline Graph */}
            <div className="ap-subsection">
              <div className="ap-card-head">
                <h3 className="ap-subsection-title">{p.repTimelineTitle}</h3>
                {repGraph.hasReliableTimestamps && (
                  <div className="ap-seg" role="group">
                    <button
                      type="button"
                      className={`ap-seg-btn ${timelineAxisPref === 'auto' ? 'active' : ''}`}
                      aria-pressed={timelineAxisPref === 'auto'}
                      onClick={() => setTimelineAxisPref('auto')}
                    >
                      {p.repTimelineAxisTime}
                    </button>
                    <button
                      type="button"
                      className={`ap-seg-btn ${timelineAxisPref === 'sequence' ? 'active' : ''}`}
                      aria-pressed={timelineAxisPref === 'sequence'}
                      onClick={() => setTimelineAxisPref('sequence')}
                    >
                      {p.repTimelineAxisSequence}
                    </button>
                  </div>
                )}
              </div>

              {repGraph.nodes.length === 0 ? (
                <p className="ap-muted">{p.repTimelineEmptyNote}</p>
              ) : (
                <>
                  {!repGraph.hasReliableTimestamps && (
                    <p className="ap-note ap-note-border">{p.repTimelineMissingTsNote}</p>
                  )}

                  <div className="ap-legend">
                    <span>
                      <i className="ap-dot ap-dot-valid" aria-hidden="true" />
                      {dict.timelineValidLegend}
                    </span>
                    <span>
                      <i className="ap-dot ap-dot-warn" aria-hidden="true" />
                      {dict.timelineRejectedLegend}
                    </span>
                    <span>
                      <i className="ap-dot ap-dot-info" aria-hidden="true" />
                      {dict.timelineUnscoredLegend}
                    </span>
                  </div>

                  <div className="ap-chart-wrap">
                    <svg
                      viewBox={`0 0 ${repChartW} ${repChartH}`}
                      className="ap-svg-chart"
                      role="img"
                      aria-label={p.repTimelineChartAria}
                    >
                      {repYTicks.map((tick) => {
                        const y = rPadT + rInnerH - (tick / repGraph.yMaxSec) * rInnerH
                        return (
                          <g key={tick}>
                            <line
                              x1={rPadL}
                              y1={y}
                              x2={repChartW - rPadR}
                              y2={y}
                              stroke={tick === 0 ? 'var(--chart-baseline)' : 'var(--chart-grid)'}
                              strokeWidth="1"
                              strokeDasharray={tick === 0 ? undefined : '3 3'}
                            />
                            <text
                              x={rPadL - 8}
                              y={y + 4}
                              textAnchor="end"
                              fill="var(--chart-axis)"
                              fontSize="11"
                              className="tabular"
                            >
                              {`${tick.toFixed(tick % 1 === 0 ? 0 : 1)}s`}
                            </text>
                          </g>
                        )
                      })}

                      {repGraph.validTrendCount >= 2 && (
                        <path
                          d={validRepPath}
                          fill="none"
                          stroke="var(--status-valid-chart)"
                          strokeWidth="2.5"
                          strokeLinejoin="miter"
                        />
                      )}

                      {repNodesWithCoords.map(({ node, x, y }) => {
                        const isSelected = activeRepNode?.seq === node.seq
                        const fill =
                          node.outcome === RepOutcome.ACCEPTED_REP
                            ? 'var(--status-valid-chart)'
                            : node.outcome === RepOutcome.REJECTED_REP
                              ? 'var(--status-reject-chart)'
                              : 'var(--status-info-chart)'
                        const axisLabel =
                          !useSequenceAxis && node.xLabelSec !== null
                            ? `${node.xLabelSec}s`
                            : `#${node.seq}`

                        return (
                          <g
                            key={node.seq}
                            tabIndex={0}
                            role="button"
                            className="ap-svg-node"
                            aria-pressed={isSelected}
                            aria-label={`${dict.repSeqLabel}${node.seq}: ${dict.outcomes[node.outcome]}, ${node.durationMs !== null ? formatSeconds(node.durationMs) : p.repDurationUnavailableLabel}`}
                            onClick={() => setActiveRepSeq(node.seq)}
                            onMouseEnter={() => setActiveRepSeq(node.seq)}
                            onFocus={() => setActiveRepSeq(node.seq)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                setActiveRepSeq(node.seq)
                              }
                            }}
                          >
                            <circle cx={x} cy={y} r="18" fill="transparent" />
                            {isSelected && (
                              <rect
                                x={x - 9}
                                y={y - 9}
                                width="18"
                                height="18"
                                fill="none"
                                stroke="var(--accent-coral)"
                                strokeWidth="2"
                              />
                            )}
                            {node.outcome === RepOutcome.REJECTED_REP ? (
                              <polygon
                                points={`${x},${y - 6.5} ${x + 6.5},${y} ${x},${y + 6.5} ${x - 6.5},${y}`}
                                fill={fill}
                              />
                            ) : node.outcome === RepOutcome.UNSCORED_TRACKING_LOSS ? (
                              <rect
                                x={x - 5}
                                y={y - 5}
                                width="10"
                                height="10"
                                fill="var(--bg-surface)"
                                stroke={fill}
                                strokeWidth="2.5"
                              />
                            ) : (
                              <rect x={x - 5} y={y - 5} width="10" height="10" fill={fill} />
                            )}
                            <text
                              x={x}
                              y={repChartH - 12}
                              textAnchor="middle"
                              fill={isSelected ? 'var(--ink-strong)' : 'var(--chart-axis)'}
                              fontWeight={isSelected ? '700' : '400'}
                              fontSize="10.5"
                              className="tabular"
                            >
                              {axisLabel}
                            </text>
                          </g>
                        )
                      })}
                    </svg>
                  </div>

                  {activeRepNode && (
                    <div className="ap-inspector" aria-live="polite">
                      <div>
                        <span>{dict.repSeqLabel}</span>
                        <strong className="tabular">#{activeRepNode.seq}</strong>
                      </div>
                      <div>
                        <span>{dict.repOutcomeLabel}</span>
                        <strong
                          className={
                            activeRepNode.outcome === RepOutcome.ACCEPTED_REP
                              ? 'ap-text-valid'
                              : activeRepNode.outcome === RepOutcome.REJECTED_REP
                                ? 'ap-text-warn'
                                : 'ap-text-info'
                          }
                        >
                          {dict.outcomes[activeRepNode.outcome]}
                        </strong>
                      </div>
                      <div>
                        <span>{dict.repDurationLabel}</span>
                        <strong className="tabular">
                          {activeRepNode.durationMs !== null
                            ? formatSeconds(activeRepNode.durationMs)
                            : p.repDurationUnavailableLabel}
                        </strong>
                      </div>
                      <div>
                        <span>{p.repCumulativeValidLabel}</span>
                        <strong className="tabular">{activeRepNode.cumulativeValidReps}</strong>
                      </div>
                      <div>
                        <span>{p.repRunningAvgLabel}</span>
                        <strong className="tabular">
                          {activeRepNode.runningAvgValidSec !== null
                            ? `${activeRepNode.runningAvgValidSec.toFixed(2)}s`
                            : '—'}
                        </strong>
                      </div>
                      <div className="ap-span-full">
                        <span>{getReasonLabel(selectedDetail.exerciseId, activeRepNode.reasonCode, dict)}</span>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Distinct Form-Fault vs Tracking-Pause Breakdowns */}
            <div className="ap-breakdown-grid">
              <div className="ap-breakdown-box">
                <h3 className="ap-subsection-title ap-text-warn">{p.formFaultBreakdownTitle}</h3>
                {Object.keys(selectedDetail.rejectedReasonCounts).length === 0 ? (
                  <p className="ap-muted">{p.noFaultsRecorded}</p>
                ) : (
                  <ul className="ap-reason-list">
                    {Object.entries(selectedDetail.rejectedReasonCounts).map(([code, count]) => (
                      <li key={code}>
                        <span>{getReasonLabel(selectedDetail.exerciseId, code, dict)}</span>
                        <strong className="tabular">{count}</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="ap-breakdown-box">
                <h3 className="ap-subsection-title ap-text-info">{p.trackingPauseBreakdownTitle}</h3>
                {Object.keys(selectedDetail.unscoredReasonCounts).length === 0 ? (
                  <p className="ap-muted">{p.noTrackingPausesRecorded}</p>
                ) : (
                  <ul className="ap-reason-list">
                    {Object.entries(selectedDetail.unscoredReasonCounts).map(([code, count]) => (
                      <li key={code}>
                        <span>{getReasonLabel(selectedDetail.exerciseId, code, dict)}</span>
                        <strong className="tabular">{count}</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </>
        )}
      </section>

      {/* Section 6: Filterable Session History */}
      <section className="ap-card" aria-label={p.historySectionTitle}>
        <div className="ap-card-head">
          <h2 className="ap-section-title">{p.historySectionTitle}</h2>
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
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="ap-empty-box">
            <p className="ap-muted">{p.historyFilterEmpty}</p>
          </div>
        ) : (
          <div className="ap-history-list">
            {filteredHistory.map((item) => {
              const exId = item.exerciseId ?? 'squat'
              const status = classifySessionCompletion(item)
              const isSelected = selectedSession?.sessionId === item.sessionId
              const isBest =
                (exId === 'squat' || exId === 'situp') &&
                Boolean(personalRecords[exId].byMode[item.mode]?.recordSessionIds.includes(item.sessionId))

              return (
                <button
                  key={item.sessionId}
                  type="button"
                  className={`ap-history-row ${isSelected ? 'active' : ''}`}
                  onClick={() => {
                    onSelectSession(item)
                    setActiveRepSeq(null)
                    if (exId === 'squat' || exId === 'situp') {
                      setTrendExercise(exId)
                      setTrendMode(item.mode)
                    }
                  }}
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
                    <span className="ap-text-info">
                      {item.metrics.unscoredCount} {dict.unscoredLabel}
                    </span>
                    <span>{formatClock(item.workoutDurationMs)}</span>
                    <span className="ap-inspect-link">{p.historyInspectBtn}</span>
                  </div>
                </button>
              )
            })}
          </div>
        )}

        <div className="ap-footer-bar">
          <p className="ap-muted">{p.privacyFooterNote}</p>
          <div className="ap-footer-danger">
            <span className="ap-muted">{p.deleteAllHint}</span>
            <button type="button" className="ap-btn-danger" onClick={onDeleteAll}>
              {dict.deleteAllBtn}
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
