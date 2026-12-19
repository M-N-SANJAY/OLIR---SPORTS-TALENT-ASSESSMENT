import { describe, expect, it } from 'vitest'
import {
  buildComparableHistorySeries,
  buildRepTimelineGraphModel,
  classifySessionCompletion,
  computeAthleteOverviewStats,
  computePersonalRecords,
  extractReliableValidRepDurations,
  summarizeExerciseSessionDetail,
} from '../src/analytics/athleteProfileAnalytics'
import {
  computeSessionMetrics,
  type StoredWorkoutSession,
} from '../src/analytics/sessionMetrics'
import type { ExerciseAttemptBase } from '../src/exercises/contract'
import {
  SitupReasonCode,
  SitupRomTier,
  type SitupAttemptRecord,
} from '../src/exercises/situp/situpTypes'
import {
  DepthQuality,
  DepthTier,
  EvidenceAvailability,
  RepOutcome,
  RepReasonCode,
  VerificationStatus,
  WorkoutMode,
  type PoseFrameInput,
  type RepAttemptRecord,
} from '../src/exercises/types'
import {
  computeProfileInitials,
  normalizeStoredProfile,
  PROFILE_LIMITS,
  sanitizeAthleteProfileInput,
} from '../src/profile/athleteProfile'
import {
  createMemoryStorageAdapter,
  createSessionStore,
  OLIR_DB_VERSION,
  upgradeOlirDatabase,
} from '../src/storage/sessionStore'
import {
  EMPTY_TELEMETRY,
  WorkoutSessionController,
} from '../src/workout/workoutSessionController'
import { SyntheticTimeline } from './synthetic/squatGenerator'

function makeSquatAttempt(
  seq: number,
  outcome: RepOutcome,
  overrides: Partial<RepAttemptRecord> = {},
): RepAttemptRecord {
  const defaultReason =
    outcome === RepOutcome.ACCEPTED_REP
      ? RepReasonCode.VALID_BELOW_PARALLEL
      : outcome === RepOutcome.REJECTED_REP
        ? RepReasonCode.INSUFFICIENT_DEPTH_HALF
        : RepReasonCode.TRACKING_LOSS_ABORT
  const defaultDepth =
    outcome === RepOutcome.ACCEPTED_REP
      ? DepthTier.BELOW_PARALLEL
      : outcome === RepOutcome.REJECTED_REP
        ? DepthTier.HALF
        : DepthTier.NONE
  return {
    seq,
    outcome,
    reasonCode: defaultReason,
    depthTier: defaultDepth,
    depthQuality:
      outcome === RepOutcome.ACCEPTED_REP ? DepthQuality.CLEAR_PASS : DepthQuality.NOT_APPLICABLE,
    durationMs: 1800,
    minKneeAngleDeg: outcome === RepOutcome.ACCEPTED_REP ? 78 : 112,
    minDescentRatio: outcome === RepOutcome.ACCEPTED_REP ? 1.05 : 0.62,
    meanConfidence: 0.92,
    viewpoint: 'diagonal',
    timestampMs: seq * 2500,
    ...overrides,
  }
}

function makeSitupAttempt(
  seq: number,
  outcome: RepOutcome,
  overrides: Partial<SitupAttemptRecord> = {},
): SitupAttemptRecord {
  const defaultReason =
    outcome === RepOutcome.ACCEPTED_REP
      ? SitupReasonCode.VALID_FULL_SITUP
      : outcome === RepOutcome.REJECTED_REP
        ? SitupReasonCode.PARTIAL_SITUP
        : SitupReasonCode.TRACKING_LOSS_ABORT
  const defaultRom =
    outcome === RepOutcome.ACCEPTED_REP
      ? SitupRomTier.FULL_SITUP
      : outcome === RepOutcome.REJECTED_REP
        ? SitupRomTier.PARTIAL_SITUP
        : SitupRomTier.NONE
  return {
    exerciseId: 'situp',
    seq,
    outcome,
    reasonCode: defaultReason,
    romTier: defaultRom,
    durationMs: 2000,
    peakTrunkElevationDeg: outcome === RepOutcome.ACCEPTED_REP ? 64 : 30,
    peakTrunkAngleDeg: 70,
    minHipAngleDeg: 58,
    minShoulderKneeRatio: 0.42,
    peakShoulderLiftRatio: 0.72,
    maxHipLiftRatio: 0.05,
    maxFootLiftRatio: 0.04,
    peakAngularVelocityDegPerSec: 95,
    returnTrunkElevationDeg: 4,
    meanConfidence: 0.91,
    viewpoint: 'side',
    timestampMs: seq * 3000,
    ...overrides,
  }
}

function makeSession<TAttempt extends ExerciseAttemptBase = ExerciseAttemptBase>(
  overrides: Partial<StoredWorkoutSession<TAttempt>> & {
    sessionId: string
    endedAtIso: string
    attempts: TAttempt[]
  },
): StoredWorkoutSession<TAttempt> {
  const metrics = computeSessionMetrics(overrides.attempts)
  return {
    athleteName: 'Arjun K.',
    exerciseId: 'squat',
    protocolVersion: '1.0.0',
    mode: WorkoutMode.UNLIMITED,
    source: 'webcam',
    startedAtIso: overrides.endedAtIso,
    workoutDurationMs: 45_000,
    verificationStatus: VerificationStatus.LOCAL_VERIFIED_ON_DEVICE,
    syncState: 'SAVED_LOCAL',
    dataProvenance: 'MEASURED',
    metrics,
    telemetry: { ...EMPTY_TELEMETRY },
    language: 'en',
    ...overrides,
  }
}

describe('Athlete Profile — validation, inclusive fields & grapheme initials', () => {
  it('requires a non-empty display name and trims whitespace cleanly', () => {
    expect(sanitizeAthleteProfileInput({ displayName: '   ' })).toEqual({
      ok: false,
      error: 'DISPLAY_NAME_REQUIRED',
    })

    const created = sanitizeAthleteProfileInput(
      {
        displayName: '  Arjun   Kumar  ',
        avatarAccent: 'emerald',
        ageRange: '18_22',
        genderOption: 'self_described',
        genderSelfDescription: '  Athlete   ',
        location: '  Chennai,  TN  ',
        sportInterests: ['athletics', 'Athletics', '  kabaddi ', ''],
        athleticGoals: '  District   trials  ',
      },
      null,
      '2026-12-20T05:00:00.000Z',
    )

    expect(created.ok).toBe(true)
    if (!created.ok) return
    expect(created.profile.displayName).toBe('Arjun Kumar')
    expect(created.profile.avatarAccent).toBe('emerald')
    expect(created.profile.ageRange).toBe('18_22')
    expect(created.profile.genderOption).toBe('self_described')
    expect(created.profile.genderSelfDescription).toBe('Athlete')
    expect(created.profile.location).toBe('Chennai, TN')
    expect(created.profile.sportInterests).toEqual(['athletics', 'kabaddi'])
    expect(created.profile.athleticGoals).toBe('District trials')
    expect(created.profile.createdAtIso).toBe('2026-12-20T05:00:00.000Z')
    expect(created.profile.updatedAtIso).toBe('2026-12-20T05:00:00.000Z')
  })

  it('preserves createdAtIso on edits and clears genderSelfDescription when leaving self_described', () => {
    const initial = sanitizeAthleteProfileInput(
      {
        displayName: 'Meera',
        genderOption: 'self_described',
        genderSelfDescription: 'Custom identity',
      },
      null,
      '2026-12-19T10:00:00.000Z',
    )
    expect(initial.ok).toBe(true)
    if (!initial.ok) return

    const updated = sanitizeAthleteProfileInput(
      {
        displayName: 'Meera S.',
        genderOption: 'prefer_not_to_say',
        genderSelfDescription: 'Should be cleared',
      },
      initial.profile,
      '2026-12-20T06:00:00.000Z',
    )
    expect(updated.ok).toBe(true)
    if (!updated.ok) return
    expect(updated.profile.genderOption).toBe('prefer_not_to_say')
    expect(updated.profile.genderSelfDescription).toBe('')
    expect(updated.profile.createdAtIso).toBe('2026-12-19T10:00:00.000Z')
    expect(updated.profile.updatedAtIso).toBe('2026-12-20T06:00:00.000Z')
  })

  it('normalizes corrupt/missing stored profiles and caps sport interests', () => {
    expect(normalizeStoredProfile(null)).toBeNull()
    expect(normalizeStoredProfile({ displayName: '' })).toBeNull()

    const rawSports = Array.from({ length: 15 }, (_, i) => `Sport ${i} `.repeat(10))
    const normalized = normalizeStoredProfile({
      displayName: 'Priya',
      avatarAccent: 'neon_invalid',
      ageRange: '999',
      genderOption: 'unknown_value',
      genderSelfDescription: 'leftover',
      sportInterests: rawSports,
    })

    expect(normalized).not.toBeNull()
    expect(normalized!.avatarAccent).toBe('charcoal')
    expect(normalized!.ageRange).toBe('')
    expect(normalized!.genderOption).toBe('')
    expect(normalized!.genderSelfDescription).toBe('')
    expect(normalized!.sportInterests).toHaveLength(PROFILE_LIMITS.sportInterestsMaxCount)
    for (const s of normalized!.sportInterests) {
      expect(s.length).toBeLessThanOrEqual(PROFILE_LIMITS.sportInterestMaxLen)
    }
  })

  it('computes grapheme-safe initials for both Tamil and English names', () => {
    expect(computeProfileInitials('Arjun Kumar')).toBe('AK')
    expect(computeProfileInitials('Priya')).toBe('P')
    expect(computeProfileInitials('அர்ஜுன் குமார்')).toBe('அகு')
    expect(computeProfileInitials('கவிதா')).toBe('க')
    expect(computeProfileInitials('')).toBe('O')
  })
})

describe('SessionStore & IndexedDB v2 migration', () => {
  it('upgrades fresh DB v0 -> v2 and existing v1 -> v2 while preserving existing stores', () => {
    expect(OLIR_DB_VERSION).toBe(2)

    const createFakeDb = (initialStores: string[]) => {
      const storeSet = new Set(initialStores)
      const created: string[] = []
      const indexes: string[] = []
      return {
        storeSet,
        created,
        indexes,
        objectStoreNames: {
          contains: (name: string) => storeSet.has(name),
        } as unknown as DOMStringList,
        createObjectStore: (name: string) => {
          storeSet.add(name)
          created.push(name)
          return {
            createIndex: (idxName: string) => {
              indexes.push(`${name}:${idxName}`)
            },
          }
        },
      }
    }

    const freshDb = createFakeDb([])
    upgradeOlirDatabase(freshDb as unknown as Parameters<typeof upgradeOlirDatabase>[0], 0)
    expect(freshDb.created).toEqual(['sessions', 'drafts', 'settings', 'profile'])
    expect(freshDb.indexes).toEqual(['sessions:by-endedAt'])

    const v1Db = createFakeDb(['sessions', 'drafts', 'settings'])
    upgradeOlirDatabase(v1Db as unknown as Parameters<typeof upgradeOlirDatabase>[0], 1)
    expect(v1Db.created).toEqual(['profile'])
    expect(v1Db.storeSet.has('sessions')).toBe(true)
    expect(v1Db.storeSet.has('drafts')).toBe(true)
    expect(v1Db.storeSet.has('settings')).toBe(true)
  })

  it('persists profile across store instances, hydrates legacy athleteName, and clears on deleteAll', async () => {
    const adapter = createMemoryStorageAdapter()
    const storeA = createSessionStore(adapter)

    // Legacy user has settings.athleteName but no profile record yet.
    await storeA.saveSettings({ language: 'ta', muted: true, athleteName: 'கார்த்திக்' })
    const hydrated = await storeA.loadProfile()
    expect(hydrated?.displayName).toBe('கார்த்திக்')
    expect(hydrated?.sportInterests).toEqual([])

    const saved = sanitizeAthleteProfileInput({
      displayName: 'Karthik M.',
      avatarAccent: 'cobalt',
      location: 'Madurai',
      sportInterests: ['kabaddi'],
    })
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    await storeA.saveProfile(saved.profile)

    // New store instance reading the same persisted adapter simulates reload.
    const storeB = createSessionStore(adapter)
    const reloaded = await storeB.loadProfile()
    expect(reloaded?.displayName).toBe('Karthik M.')
    expect(reloaded?.avatarAccent).toBe('cobalt')
    expect(reloaded?.location).toBe('Madurai')
    expect((await storeB.loadSettings()).athleteName).toBe('Karthik M.')
    expect((await storeB.loadSettings()).language).toBe('ta')

    await storeB.clearAllLocalData()
    expect(await storeB.loadProfile()).toBeNull()
    expect((await storeB.loadSettings()).athleteName).toBe('')
  })

  it('returns all sessions when listSessions() limit is omitted and slices when limit is specified', async () => {
    const store = createSessionStore(createMemoryStorageAdapter())
    for (let i = 0; i < 36; i += 1) {
      const minute = String(i).padStart(2, '0')
      await store.saveSession(
        makeSession({
          sessionId: `sess-${i}`,
          endedAtIso: `2026-12-20T01:${minute}:00.000Z`,
          attempts: [makeSquatAttempt(1, RepOutcome.ACCEPTED_REP)],
        }),
      )
    }

    const all = await store.listSessions()
    expect(all).toHaveLength(36)
    expect(all[0].sessionId).toBe('sess-35')
    expect(all[35].sessionId).toBe('sess-0')

    const limited = await store.listSessions(10)
    expect(limited).toHaveLength(10)
  })
})

describe('Athlete Profile Analytics — honesty, PR bucketing, timelines & trends', () => {
  it('separates invalid form reps from unscored tracking pauses and handles missing exerciseId', () => {
    const legacy = makeSession({
      sessionId: 'legacy-1',
      endedAtIso: '2026-12-18T10:00:00.000Z',
      exerciseId: undefined as unknown as 'squat',
      attempts: [
        makeSquatAttempt(1, RepOutcome.ACCEPTED_REP, { durationMs: 1600, minKneeAngleDeg: 74 }),
        makeSquatAttempt(2, RepOutcome.ACCEPTED_REP, {
          durationMs: 2000,
          depthTier: DepthTier.PARALLEL,
          depthQuality: DepthQuality.BORDERLINE_PARALLEL,
          minKneeAngleDeg: 89,
        }),
        makeSquatAttempt(3, RepOutcome.REJECTED_REP, {
          reasonCode: RepReasonCode.INSUFFICIENT_DEPTH_HALF,
        }),
        makeSquatAttempt(4, RepOutcome.UNSCORED_TRACKING_LOSS, {
          reasonCode: RepReasonCode.TRACKING_LOSS_ABORT,
        }),
      ],
    })

    const detail = summarizeExerciseSessionDetail(legacy)
    expect(detail.exerciseId).toBe('squat')
    expect(detail.validReps).toBe(2)
    expect(detail.invalidReps).toBe(1)
    expect(detail.unscoredCount).toBe(1)
    expect(detail.rejectedReasonCounts).toEqual({ [RepReasonCode.INSUFFICIENT_DEPTH_HALF]: 1 })
    expect(detail.unscoredReasonCounts).toEqual({ [RepReasonCode.TRACKING_LOSS_ABORT]: 1 })
    expect(detail.squatDetail).toEqual({
      belowParallelValidCount: 1,
      parallelValidCount: 1,
      clearPassCount: 1,
      borderlineParallelCount: 1,
      meanValidMinKneeAngleDeg: 81.5,
      deepestValidKneeAngleDeg: 74,
    })
  })

  it('excludes missing/zero durations from valid rep averages instead of fabricating values', () => {
    const stats = extractReliableValidRepDurations([
      makeSquatAttempt(1, RepOutcome.ACCEPTED_REP, { durationMs: 1500 }),
      makeSquatAttempt(2, RepOutcome.ACCEPTED_REP, { durationMs: 0 }),
      makeSquatAttempt(3, RepOutcome.ACCEPTED_REP, { durationMs: 2500 }),
      makeSquatAttempt(4, RepOutcome.REJECTED_REP, { durationMs: 900 }),
    ])
    expect(stats.avgValidDurationMs).toBe(2000)
    expect(stats.fastestValidMs).toBe(1500)
    expect(stats.slowestValidMs).toBe(2500)
    expect(stats.missingDurationCount).toBe(1)
    expect(stats.tempoConsistencyPct).toBe(75)

    const none = extractReliableValidRepDurations([
      makeSquatAttempt(1, RepOutcome.ACCEPTED_REP, { durationMs: 0 }),
    ])
    expect(none.avgValidDurationMs).toBeNull()
    expect(none.tempoConsistencyPct).toBeNull()
    expect(none.missingDurationCount).toBe(1)
  })

  it('buckets PRs strictly by (exerciseId, mode), breaks ties deterministically, and excludes incomplete/failed sessions', () => {
    const sUnlimitedBestA = makeSession({
      sessionId: 'sq-unl-a',
      exerciseId: 'squat',
      mode: WorkoutMode.UNLIMITED,
      endedAtIso: '2026-12-18T10:00:00.000Z',
      attempts: [
        makeSquatAttempt(1, RepOutcome.ACCEPTED_REP, { durationMs: 2000 }),
        makeSquatAttempt(2, RepOutcome.ACCEPTED_REP, { durationMs: 2000 }),
        makeSquatAttempt(3, RepOutcome.ACCEPTED_REP, { durationMs: 2000 }),
        makeSquatAttempt(4, RepOutcome.REJECTED_REP),
        makeSquatAttempt(5, RepOutcome.REJECTED_REP),
      ],
    })
    const sUnlimitedTieCleaner = makeSession({
      sessionId: 'sq-unl-b',
      exerciseId: 'squat',
      mode: WorkoutMode.UNLIMITED,
      endedAtIso: '2026-12-19T10:00:00.000Z',
      attempts: [
        makeSquatAttempt(1, RepOutcome.ACCEPTED_REP, { durationMs: 1800 }),
        makeSquatAttempt(2, RepOutcome.ACCEPTED_REP, { durationMs: 1800 }),
        makeSquatAttempt(3, RepOutcome.ACCEPTED_REP, { durationMs: 1800 }),
      ],
    })
    const sTimed30 = makeSession({
      sessionId: 'sq-t30',
      exerciseId: 'squat',
      mode: WorkoutMode.TIMED_30,
      workoutDurationMs: 30_000,
      endedAtIso: '2026-12-19T11:00:00.000Z',
      attempts: [
        makeSquatAttempt(1, RepOutcome.ACCEPTED_REP, { durationMs: 1500 }),
        makeSquatAttempt(2, RepOutcome.ACCEPTED_REP, { durationMs: 1500 }),
      ],
    })
    const sEarlyStopTimed60 = makeSession({
      sessionId: 'sq-t60-early',
      exerciseId: 'squat',
      mode: WorkoutMode.TIMED_60,
      workoutDurationMs: 12_000, // early stop < 50s
      endedAtIso: '2026-12-19T12:00:00.000Z',
      attempts: Array.from({ length: 8 }, (_, i) => makeSquatAttempt(i + 1, RepOutcome.ACCEPTED_REP)),
    })
    const sRecovered = makeSession({
      sessionId: 'sq-recovered',
      exerciseId: 'squat',
      mode: WorkoutMode.UNLIMITED,
      verificationStatus: VerificationStatus.LOCAL_RECORDED_AWAITING_SYNC,
      endedAtIso: '2026-12-19T13:00:00.000Z',
      attempts: Array.from({ length: 12 }, (_, i) => makeSquatAttempt(i + 1, RepOutcome.ACCEPTED_REP)),
    })
    const sFailedUpload = makeSession({
      sessionId: 'sq-failed-upload',
      exerciseId: 'squat',
      mode: WorkoutMode.UNLIMITED,
      source: 'local_video',
      videoAnalysis: {
        fileName: 'bad.mp4',
        fileSizeBytes: 1000,
        videoDurationMs: 5000,
        processedFrames: 50,
        poseDetectedFrames: 0,
        calibrationMode: 'FAILED',
        openingPartialSkipped: false,
        analysisStatus: 'FAILED_NO_PERSON',
        failureReason: 'NO_PERSON_DETECTED',
      },
      endedAtIso: '2026-12-19T14:00:00.000Z',
      attempts: Array.from({ length: 20 }, (_, i) => makeSquatAttempt(i + 1, RepOutcome.ACCEPTED_REP)),
    })
    const sSitup = makeSession<SitupAttemptRecord>({
      sessionId: 'su-t60',
      exerciseId: 'situp',
      mode: WorkoutMode.TIMED_60,
      workoutDurationMs: 60_000,
      endedAtIso: '2026-12-20T08:00:00.000Z',
      attempts: [
        makeSitupAttempt(1, RepOutcome.ACCEPTED_REP, { durationMs: 2000 }),
        makeSitupAttempt(2, RepOutcome.ACCEPTED_REP, { durationMs: 2000 }),
        makeSitupAttempt(3, RepOutcome.ACCEPTED_REP, { durationMs: 2000 }),
      ],
    })

    expect(classifySessionCompletion(sEarlyStopTimed60)).toBe('EARLY_STOP_TIMED')
    expect(classifySessionCompletion(sRecovered)).toBe('RECOVERED_INTERRUPTED')
    expect(classifySessionCompletion(sFailedUpload)).toBe('FAILED_ANALYSIS')

    const allSessions: StoredWorkoutSession<ExerciseAttemptBase>[] = [
      sUnlimitedBestA,
      sUnlimitedTieCleaner,
      sTimed30,
      sEarlyStopTimed60,
      sRecovered,
      sFailedUpload,
      sSitup,
    ]
    const prs = computePersonalRecords(allSessions)

    // Unlimited PR broke tie using fewer invalid reps (0 vs 2).
    expect(prs.squat.byMode[WorkoutMode.UNLIMITED]?.sessionId).toBe('sq-unl-b')
    expect(prs.squat.byMode[WorkoutMode.UNLIMITED]?.validReps).toBe(3)
    expect(prs.squat.byMode[WorkoutMode.UNLIMITED]?.tiedCount).toBe(2)
    expect(prs.squat.byMode[WorkoutMode.UNLIMITED]?.recordSessionIds.sort()).toEqual([
      'sq-unl-a',
      'sq-unl-b',
    ])

    // Timed 30 kept strictly separate; timed 60 empty because early stop excluded.
    expect(prs.squat.byMode[WorkoutMode.TIMED_30]?.sessionId).toBe('sq-t30')
    expect(prs.squat.byMode[WorkoutMode.TIMED_30]?.validReps).toBe(2)
    expect(prs.squat.byMode[WorkoutMode.TIMED_60]).toBeNull()

    // Secondary PRs require >= 3 valid reps so timed_30 (2 reps) does not win fastestAvgPace (1500ms).
    expect(prs.squat.fastestAvgPace?.sessionId).toBe('sq-unl-b')
    expect(prs.squat.fastestAvgPace?.value).toBe(1800)

    // Sit-up tracked independently.
    expect(prs.situp.byMode[WorkoutMode.TIMED_60]?.sessionId).toBe('su-t60')
    expect(prs.situp.byMode[WorkoutMode.UNLIMITED]).toBeNull()

    // Overview excludes failed upload reps from totals and counts interrupted/early separately.
    const overview = computeAthleteOverviewStats(allSessions)
    expect(overview.completedSessionCount).toBe(4)
    expect(overview.interruptedOrEarlyCount).toBe(2)
    expect(overview.failedUploadCount).toBe(1)
    expect(overview.squatValidReps).toBe(3 + 3 + 2 + 8 + 12)
    expect(overview.situpValidReps).toBe(3)
  })

  it('builds rep-by-rep timeline models cleanly for elapsed_time, sequence fallback, empty, and single-attempt sessions', () => {
    const emptyModel = buildRepTimelineGraphModel(
      makeSession({ sessionId: 'empty', endedAtIso: '2026-12-20T01:00:00.000Z', attempts: [] }),
    )
    expect(emptyModel.nodes).toEqual([])
    expect(emptyModel.hasReliableTimestamps).toBe(false)

    const singleModel = buildRepTimelineGraphModel(
      makeSession({
        sessionId: 'one',
        endedAtIso: '2026-12-20T01:00:00.000Z',
        attempts: [makeSquatAttempt(1, RepOutcome.ACCEPTED_REP, { durationMs: 2100 })],
      }),
    )
    expect(singleModel.nodes).toHaveLength(1)
    expect(singleModel.nodes[0].xNorm).toBe(0.5)
    expect(singleModel.xAxisMode).toBe('sequence')

    const nonMonotonic = buildRepTimelineGraphModel(
      makeSession({
        sessionId: 'nm',
        endedAtIso: '2026-12-20T01:00:00.000Z',
        attempts: [
          makeSquatAttempt(1, RepOutcome.ACCEPTED_REP, { timestampMs: 5000, durationMs: 1800 }),
          makeSquatAttempt(2, RepOutcome.ACCEPTED_REP, { timestampMs: 3000, durationMs: 0 }),
        ],
      }),
    )
    expect(nonMonotonic.xAxisMode).toBe('sequence')
    expect(nonMonotonic.hasReliableTimestamps).toBe(false)
    expect(nonMonotonic.nodes[1].yNorm).toBeNull()
    expect(nonMonotonic.nodes[1].durationMs).toBeNull()

    const monotonic = buildRepTimelineGraphModel(
      makeSession({
        sessionId: 'mono',
        endedAtIso: '2026-12-20T01:00:00.000Z',
        attempts: [
          makeSquatAttempt(1, RepOutcome.ACCEPTED_REP, {
            timestampMs: 2000,
            durationMs: 2000,
            evidence: {
              availability: EvidenceAvailability.TIMESTAMPS_ONLY,
              startTimestampMs: 0,
              completionTimestampMs: 2000,
            },
          }),
          makeSquatAttempt(2, RepOutcome.REJECTED_REP, {
            timestampMs: 4000,
            durationMs: 1200,
            evidence: {
              availability: EvidenceAvailability.TIMESTAMPS_ONLY,
              startTimestampMs: 2800,
              completionTimestampMs: 4000,
            },
          }),
          makeSquatAttempt(3, RepOutcome.ACCEPTED_REP, {
            timestampMs: 10000,
            durationMs: 1600,
            evidence: {
              availability: EvidenceAvailability.TIMESTAMPS_ONLY,
              startTimestampMs: 8400,
              completionTimestampMs: 10000,
            },
          }),
        ],
      }),
    )
    expect(monotonic.xAxisMode).toBe('elapsed_time')
    expect(monotonic.totalSpanSec).toBe(8)
    expect(monotonic.nodes[0].xNorm).toBe(0)
    expect(monotonic.nodes[1].xNorm).toBeCloseTo(0.25)
    expect(monotonic.nodes[2].xNorm).toBe(1)
    expect(monotonic.nodes[2].cumulativeValidReps).toBe(2)
    expect(monotonic.nodes[2].runningAvgValidSec).toBe(1.8)
  })

  it('builds comparable history trends and vsPrevious / vsPersonalBest deltas strictly within exercise + mode', () => {
    const empty = buildComparableHistorySeries([], 'squat', WorkoutMode.UNLIMITED)
    expect(empty.hasSufficientHistoryForTrend).toBe(false)
    expect(empty.points).toEqual([])

    const s1 = makeSession({
      sessionId: 'c1',
      endedAtIso: '2026-12-18T08:00:00.000Z',
      attempts: [
        makeSquatAttempt(1, RepOutcome.ACCEPTED_REP, { durationMs: 2000 }),
        makeSquatAttempt(2, RepOutcome.ACCEPTED_REP, { durationMs: 2000 }),
        makeSquatAttempt(3, RepOutcome.ACCEPTED_REP, { durationMs: 2000 }),
        makeSquatAttempt(4, RepOutcome.ACCEPTED_REP, { durationMs: 2000 }),
      ],
    })
    const single = buildComparableHistorySeries([s1], 'squat', WorkoutMode.UNLIMITED)
    expect(single.hasSufficientHistoryForTrend).toBe(false)
    expect(single.comparison.vsPrevious).toBeNull()
    expect(single.comparison.vsPersonalBest?.isPersonalBest).toBe(true)

    const s2 = makeSession({
      sessionId: 'c2',
      endedAtIso: '2026-12-19T08:00:00.000Z',
      attempts: [
        makeSquatAttempt(1, RepOutcome.ACCEPTED_REP, { durationMs: 1800 }),
        makeSquatAttempt(2, RepOutcome.ACCEPTED_REP, { durationMs: 1800 }),
      ],
    })
    const sWrongMode = makeSession({
      sessionId: 'c-wrong',
      mode: WorkoutMode.TIMED_30,
      workoutDurationMs: 30_000,
      endedAtIso: '2026-12-20T08:00:00.000Z',
      attempts: Array.from({ length: 10 }, (_, i) => makeSquatAttempt(i + 1, RepOutcome.ACCEPTED_REP)),
    })

    const trend = buildComparableHistorySeries([s2, s1, sWrongMode], 'squat', WorkoutMode.UNLIMITED)
    expect(trend.hasSufficientHistoryForTrend).toBe(true)
    expect(trend.points.map((p) => p.sessionId)).toEqual(['c1', 'c2'])
    expect(trend.comparison.vsPrevious?.validRepsDelta).toBe(-2)
    expect(trend.comparison.vsPrevious?.avgDurationDeltaMs).toBe(-200)
    expect(trend.comparison.vsPersonalBest?.isPersonalBest).toBe(false)
    expect(trend.comparison.vsPersonalBest?.validRepsDeltaFromBest).toBe(-2)
    expect(trend.comparison.vsPersonalBest?.bestValidReps).toBe(4)
  })

  it('allows saving Athlete Profile mid-workout without disrupting active Squat counting or final session', async () => {
    const store = createSessionStore(createMemoryStorageAdapter())
    const controller = new WorkoutSessionController(store)
    let wallMs = 1_700_000_000_000
    let perfMs = 1_000

    controller.startSession('webcam', WorkoutMode.UNLIMITED, wallMs, perfMs)
    const epoch = controller.getState().frameEpoch
    const tl = new SyntheticTimeline(30)
      .stand(1000, { view: 'diagonal' })
      .squat(1.05, 1900, { view: 'diagonal' })
      .stand(350, { view: 'diagonal' })
      .squat(1.05, 1900, { view: 'diagonal' })
      .stand(350, { view: 'diagonal' })

    const midpoint = Math.floor(tl.frames.length / 2)
    let prevTs: number | null = null
    for (let i = 0; i < tl.frames.length; i += 1) {
      const frame = tl.frames[i]
      const dt = prevTs === null ? 0 : Math.max(0, frame.timestampMs - prevTs)
      prevTs = frame.timestampMs
      wallMs += dt
      perfMs += dt
      const shifted: PoseFrameInput = { ...frame, timestampMs: Math.round(perfMs) }
      controller.processPoseFrame(shifted, epoch, wallMs, perfMs, EMPTY_TELEMETRY)

      if (i === midpoint) {
        const res = sanitizeAthleteProfileInput({
          displayName: 'Ananya',
          location: 'Coimbatore',
          sportInterests: ['athletics'],
        })
        expect(res.ok).toBe(true)
        if (res.ok) await store.saveProfile(res.profile)
      }
    }

    const active = controller.getState()
    expect(active.isCalibrated).toBe(true)
    expect(active.validReps).toBe(2)

    const saved = await controller.finishSession({
      athleteName: 'Ananya',
      language: 'en',
      nowWallMs: wallMs,
      nowPerfMs: perfMs,
    })
    expect(saved?.metrics.validReps).toBe(2)
    expect((await store.loadProfile())?.displayName).toBe('Ananya')
  })
})
