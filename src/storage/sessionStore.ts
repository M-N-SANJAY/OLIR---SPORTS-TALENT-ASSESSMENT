import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import {
  computeSessionMetrics,
  type StoredWorkoutSession,
} from '../analytics/sessionMetrics'
import type { ExerciseAttemptBase, ExerciseId } from '../exercises/contract'
import {
  EvidenceAvailability,
  VerificationStatus,
  type RepAttemptRecord,
  type RuntimeTelemetry,
  type WorkoutMode,
} from '../exercises/types'
import type { Language } from '../i18n/types'
import {
  createDefaultAthleteProfile,
  normalizeStoredProfile,
  type AthleteProfile,
} from '../profile/athleteProfile'

export const OLIR_DB_NAME = 'olir-db'
export const OLIR_DB_VERSION = 2

export interface DraftWorkout<
  TAttempt extends ExerciseAttemptBase = RepAttemptRecord,
> {
  id: 'active_draft'
  sessionId: string
  runGeneration: number
  exerciseId?: ExerciseId
  protocolVersion?: string
  mode: WorkoutMode
  source: 'webcam' | 'local_video'
  startedAtIso: string
  elapsedActiveMs: number
  attempts: TAttempt[]
  updatedAtIso: string
}

export type ThemeMode = 'dark' | 'light'

export interface AppSettings {
  id: 'user_settings'
  language: Language
  muted: boolean
  athleteName: string
  theme?: ThemeMode
}

export interface WorkoutStorageAdapter {
  saveSession<TAttempt extends ExerciseAttemptBase = RepAttemptRecord>(
    session: StoredWorkoutSession<TAttempt>,
  ): Promise<void>
  listSessions(limit?: number): Promise<StoredWorkoutSession[]>
  saveDraft<TAttempt extends ExerciseAttemptBase = RepAttemptRecord>(
    draft: DraftWorkout<TAttempt>,
  ): Promise<void>
  loadDraft(): Promise<DraftWorkout | null>
  clearDraft(): Promise<void>
  loadSettings(): Promise<AppSettings>
  saveSettings(settings: Omit<AppSettings, 'id'>): Promise<void>
  loadProfile?(): Promise<AthleteProfile | null>
  saveProfile?(profile: AthleteProfile): Promise<void>
  clearAllLocalData(): Promise<void>
}

export interface SessionStore {
  saveSession<TAttempt extends ExerciseAttemptBase = RepAttemptRecord>(
    session: StoredWorkoutSession<TAttempt>,
  ): Promise<void>
  listSessions(limit?: number): Promise<StoredWorkoutSession[]>
  saveDraft<TAttempt extends ExerciseAttemptBase = RepAttemptRecord>(
    draft: DraftWorkout<TAttempt>,
  ): Promise<void>
  loadDraft(): Promise<DraftWorkout | null>
  clearDraft(invalidateBelowGeneration?: number): Promise<void>
  loadSettings(): Promise<AppSettings>
  saveSettings(settings: Omit<AppSettings, 'id'>): Promise<void>
  loadProfile(): Promise<AthleteProfile | null>
  saveProfile(profile: AthleteProfile): Promise<void>
  clearAllLocalData(invalidateBelowGeneration?: number): Promise<void>
  recoverDraftToSession(options: {
    athleteName: string
    language: Language
    protocolVersion: string
    exerciseId?: ExerciseId
    fallbackTelemetry: RuntimeTelemetry
  }): Promise<StoredWorkoutSession | null>
}

interface OlirDbSchema extends DBSchema {
  sessions: {
    key: string
    value: StoredWorkoutSession<ExerciseAttemptBase>
    indexes: { 'by-endedAt': string }
  }
  drafts: {
    key: 'active_draft'
    value: DraftWorkout<ExerciseAttemptBase>
  }
  settings: {
    key: 'user_settings'
    value: AppSettings
  }
  profile: {
    key: 'athlete_profile'
    value: AthleteProfile
  }
}

function cloneProfile(profile: AthleteProfile): AthleteProfile {
  return {
    ...profile,
    sportInterests: [...profile.sportInterests],
  }
}

export function upgradeOlirDatabase(
  db: Pick<IDBPDatabase<OlirDbSchema>, 'objectStoreNames' | 'createObjectStore'>,
  oldVersion: number,
): void {
  if (oldVersion < 1) {
    if (!db.objectStoreNames.contains('sessions')) {
      const sessionStore = db.createObjectStore('sessions', { keyPath: 'sessionId' })
      sessionStore.createIndex('by-endedAt', 'endedAtIso')
    }
    if (!db.objectStoreNames.contains('drafts')) {
      db.createObjectStore('drafts', { keyPath: 'id' })
    }
    if (!db.objectStoreNames.contains('settings')) {
      db.createObjectStore('settings', { keyPath: 'id' })
    }
  }
  if (oldVersion < 2 && !db.objectStoreNames.contains('profile')) {
    db.createObjectStore('profile', { keyPath: 'id' })
  }
}

function cloneAttempts<TAttempt extends ExerciseAttemptBase>(
  attempts: readonly TAttempt[],
  normalizeStoredAvailability = false,
): TAttempt[] {
  return attempts.map(
    (a) =>
      ({
        ...a,
        ...(a.evidence
          ? {
              evidence: {
                ...a.evidence,
                availability: normalizeStoredAvailability
                  ? EvidenceAvailability.TIMESTAMPS_ONLY
                  : a.evidence.availability,
                ...(a.evidence.maxDepthPose
                  ? { maxDepthPose: a.evidence.maxDepthPose.map((j) => ({ ...j })) }
                  : {}),
                ...(a.evidence.faultPose
                  ? { faultPose: a.evidence.faultPose.map((j) => ({ ...j })) }
                  : {}),
              },
            }
          : {}),
      }) as TAttempt,
  )
}

function cloneSession<TAttempt extends ExerciseAttemptBase>(
  session: StoredWorkoutSession<TAttempt>,
  normalizeStoredAvailability = false,
): StoredWorkoutSession<TAttempt> {
  return {
    ...session,
    exerciseId: session.exerciseId ?? 'squat',
    attempts: cloneAttempts(session.attempts, normalizeStoredAvailability),
    metrics: {
      ...session.metrics,
      reasonBreakdown: { ...session.metrics.reasonBreakdown },
    },
    telemetry: { ...session.telemetry },
    ...(session.videoAnalysis ? { videoAnalysis: { ...session.videoAnalysis } } : {}),
  }
}

function cloneDraft<TAttempt extends ExerciseAttemptBase>(
  draft: DraftWorkout<TAttempt>,
  normalizeStoredAvailability = false,
): DraftWorkout<TAttempt> {
  return {
    ...draft,
    attempts: cloneAttempts(draft.attempts, normalizeStoredAvailability),
  }
}

const DEFAULT_SETTINGS: AppSettings = {
  id: 'user_settings',
  language: 'en',
  muted: false,
  athleteName: '',
  theme: 'dark',
}

export function createIndexedDbStorageAdapter(): WorkoutStorageAdapter {
  let dbPromise: Promise<IDBPDatabase<OlirDbSchema>> | null = null

  function getDb(): Promise<IDBPDatabase<OlirDbSchema>> {
    if (!dbPromise) {
      dbPromise = openDB<OlirDbSchema>(OLIR_DB_NAME, OLIR_DB_VERSION, {
        upgrade(db, oldVersion) {
          upgradeOlirDatabase(db, oldVersion)
        },
      })
    }
    return dbPromise
  }

  return {
    async saveSession(session) {
      const db = await getDb()
      await db.put('sessions', cloneSession(session))
    },
    async listSessions(limit) {
      const db = await getDb()
      const all = await db.getAllFromIndex('sessions', 'by-endedAt')
      const newestFirst = all.reverse()
      const sliced =
        typeof limit === 'number' && Number.isFinite(limit) && limit > 0
          ? newestFirst.slice(0, Math.floor(limit))
          : newestFirst
      return sliced.map((s) => cloneSession(s)) as unknown as StoredWorkoutSession[]
    },
    async saveDraft(draft) {
      const db = await getDb()
      await db.put('drafts', cloneDraft(draft))
    },
    async loadDraft() {
      const db = await getDb()
      const draft = await db.get('drafts', 'active_draft')
      return draft ? (cloneDraft(draft) as unknown as DraftWorkout) : null
    },
    async clearDraft() {
      const db = await getDb()
      await db.delete('drafts', 'active_draft')
    },
    async loadSettings() {
      const db = await getDb()
      const saved = await db.get('settings', 'user_settings')
      return saved ? { ...saved } : { ...DEFAULT_SETTINGS }
    },
    async saveSettings(settings) {
      const db = await getDb()
      await db.put('settings', { id: 'user_settings', ...settings })
    },
    async loadProfile() {
      const db = await getDb()
      const saved = await db.get('profile', 'athlete_profile')
      return saved ? cloneProfile(saved) : null
    },
    async saveProfile(profile) {
      const db = await getDb()
      await db.put('profile', cloneProfile(profile))
    },
    async clearAllLocalData() {
      const db = await getDb()
      const tx = db.transaction(['sessions', 'drafts', 'settings', 'profile'], 'readwrite')
      await Promise.all([
        tx.objectStore('sessions').clear(),
        tx.objectStore('drafts').clear(),
        tx.objectStore('settings').clear(),
        tx.objectStore('profile').clear(),
        tx.done,
      ])
    },
  }
}

/**
 * Deterministic in-memory adapter mirroring IndexedDB key/index semantics
 * for Vitest lifecycle and restart-integrity testing.
 */
export function createMemoryStorageAdapter(): WorkoutStorageAdapter {
  const sessions = new Map<string, StoredWorkoutSession<ExerciseAttemptBase>>()
  let activeDraft: DraftWorkout<ExerciseAttemptBase> | null = null
  let settings: AppSettings | null = null
  let savedProfile: AthleteProfile | null = null

  return {
    async saveSession(session) {
      sessions.set(session.sessionId, cloneSession(session))
    },
    async listSessions(limit) {
      const newestFirst = Array.from(sessions.values()).sort((a, b) =>
        b.endedAtIso.localeCompare(a.endedAtIso),
      )
      const sliced =
        typeof limit === 'number' && Number.isFinite(limit) && limit > 0
          ? newestFirst.slice(0, Math.floor(limit))
          : newestFirst
      return sliced.map((s) => cloneSession(s)) as unknown as StoredWorkoutSession[]
    },
    async saveDraft(draft) {
      activeDraft = cloneDraft(draft)
    },
    async loadDraft() {
      return activeDraft ? (cloneDraft(activeDraft) as unknown as DraftWorkout) : null
    },
    async clearDraft() {
      activeDraft = null
    },
    async loadSettings() {
      return settings ? { ...settings } : { ...DEFAULT_SETTINGS }
    },
    async saveSettings(next) {
      settings = { id: 'user_settings', ...next }
    },
    async loadProfile() {
      return savedProfile ? cloneProfile(savedProfile) : null
    },
    async saveProfile(profile) {
      savedProfile = cloneProfile(profile)
    },
    async clearAllLocalData() {
      sessions.clear()
      activeDraft = null
      settings = null
      savedProfile = null
    },
  }
}

/**
 * Serializes draft writes/clears and enforces monotonic runGeneration fencing
 * so no stale async saveDraft from before Restart Count / Finish can resurrect
 * an obsolete draft after clearDraft().
 */
export function createSessionStore(adapter: WorkoutStorageAdapter): SessionStore {
  let minAcceptedDraftGeneration = 0
  let writeChain: Promise<void> = Promise.resolve()
  let recoveryInFlight: Promise<StoredWorkoutSession | null> | null = null

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = writeChain.then(task, task)
    writeChain = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }

  return {
    async saveSession(session) {
      const snapshot = cloneSession(session, true)
      try {
        await enqueue(() => adapter.saveSession(snapshot))
      } catch {
        // Gracefully ignore storage quota / private-browsing failures.
      }
    },

    async listSessions(limit) {
      try {
        await writeChain
        return await adapter.listSessions(limit)
      } catch {
        return []
      }
    },

    async saveDraft(draft) {
      const snapshot = cloneDraft(draft, true)
      if (snapshot.runGeneration < minAcceptedDraftGeneration) {
        return
      }
      try {
        await enqueue(async () => {
          if (snapshot.runGeneration < minAcceptedDraftGeneration) {
            return
          }
          await adapter.saveDraft(snapshot)
        })
      } catch {
        // Non-fatal.
      }
    },

    async loadDraft() {
      try {
        await writeChain
        return await adapter.loadDraft()
      } catch {
        return null
      }
    },

    async clearDraft(invalidateBelowGeneration) {
      if (
        typeof invalidateBelowGeneration === 'number' &&
        invalidateBelowGeneration > minAcceptedDraftGeneration
      ) {
        minAcceptedDraftGeneration = invalidateBelowGeneration
      }
      try {
        await enqueue(() => adapter.clearDraft())
      } catch {
        // Non-fatal.
      }
    },

    async loadSettings() {
      try {
        await writeChain
        return await adapter.loadSettings()
      } catch {
        return { ...DEFAULT_SETTINGS }
      }
    },

    async saveSettings(settings) {
      const snapshot = { ...settings }
      try {
        await enqueue(() => adapter.saveSettings(snapshot))
      } catch {
        // Non-fatal.
      }
    },

    async loadProfile() {
      try {
        await writeChain
        const raw = adapter.loadProfile ? await adapter.loadProfile() : null
        const normalized = normalizeStoredProfile(raw)
        if (normalized) return normalized

        const savedSettings = await adapter.loadSettings()
        const legacyName = savedSettings.athleteName.trim()
        if (legacyName.length > 0) {
          return createDefaultAthleteProfile(legacyName)
        }
        return null
      } catch {
        return null
      }
    },

    async saveProfile(profile) {
      const normalized = normalizeStoredProfile(profile)
      if (!normalized) return
      try {
        await enqueue(async () => {
          if (adapter.saveProfile) {
            await adapter.saveProfile(cloneProfile(normalized))
          }
          const current = await adapter.loadSettings()
          await adapter.saveSettings({
            ...current,
            language: current.language,
            muted: current.muted,
            athleteName: normalized.displayName,
          })
        })
      } catch {
        // Non-fatal.
      }
    },

    async clearAllLocalData(invalidateBelowGeneration) {
      if (
        typeof invalidateBelowGeneration === 'number' &&
        invalidateBelowGeneration > minAcceptedDraftGeneration
      ) {
        minAcceptedDraftGeneration = invalidateBelowGeneration
      }
      try {
        await enqueue(() => adapter.clearAllLocalData())
      } catch {
        // Non-fatal.
      }
    },

    recoverDraftToSession({ athleteName, language, protocolVersion, exerciseId, fallbackTelemetry }) {
      if (recoveryInFlight) return recoveryInFlight

      const promise = (async (): Promise<StoredWorkoutSession | null> => {
        try {
          await writeChain
          const draft = await adapter.loadDraft()
          if (!draft || draft.attempts.length === 0) {
            return null
          }

          // Stable deterministic ID from draft guarantees idempotency across
          // React StrictMode double-mounts or interrupted recovery retries.
          const recoveredSessionId =
            typeof draft.sessionId === 'string' && draft.sessionId.length > 0
              ? draft.sessionId
              : 'draft-legacy'

          const recovered: StoredWorkoutSession = {
            sessionId: recoveredSessionId,
            athleteName: athleteName.trim(),
            exerciseId: draft.exerciseId ?? exerciseId ?? 'squat',
            protocolVersion: draft.protocolVersion ?? protocolVersion,
            mode: draft.mode,
            source: draft.source ?? 'webcam',
            startedAtIso: draft.startedAtIso,
            endedAtIso: draft.updatedAtIso,
            workoutDurationMs: draft.elapsedActiveMs,
            verificationStatus: VerificationStatus.LOCAL_RECORDED_AWAITING_SYNC,
            syncState: 'SAVED_LOCAL',
            dataProvenance: 'MEASURED',
            attempts: cloneAttempts(draft.attempts, true),
            metrics: computeSessionMetrics(draft.attempts),
            telemetry: { ...fallbackTelemetry },
            language,
          }

          if (draft.runGeneration + 1 > minAcceptedDraftGeneration) {
            minAcceptedDraftGeneration = draft.runGeneration + 1
          }

          await enqueue(async () => {
            await adapter.saveSession(recovered)
            await adapter.clearDraft()
          })
          return recovered
        } catch {
          return null
        } finally {
          recoveryInFlight = null
        }
      })()

      recoveryInFlight = promise
      return promise
    },
  }
}

export const defaultSessionStore = createSessionStore(createIndexedDbStorageAdapter())

export function saveSession<TAttempt extends ExerciseAttemptBase = RepAttemptRecord>(
  session: StoredWorkoutSession<TAttempt>,
): Promise<void> {
  return defaultSessionStore.saveSession(session)
}

export function listSessions(limit?: number): Promise<StoredWorkoutSession[]> {
  return defaultSessionStore.listSessions(limit)
}

export function saveDraft<TAttempt extends ExerciseAttemptBase = RepAttemptRecord>(
  draft: DraftWorkout<TAttempt>,
): Promise<void> {
  return defaultSessionStore.saveDraft(draft)
}

export function loadDraft(): Promise<DraftWorkout | null> {
  return defaultSessionStore.loadDraft()
}

export function clearDraft(invalidateBelowGeneration?: number): Promise<void> {
  return defaultSessionStore.clearDraft(invalidateBelowGeneration)
}

export function loadSettings(): Promise<AppSettings> {
  return defaultSessionStore.loadSettings()
}

export function saveSettings(settings: Omit<AppSettings, 'id'>): Promise<void> {
  return defaultSessionStore.saveSettings(settings)
}

export function loadProfile(): Promise<AthleteProfile | null> {
  return defaultSessionStore.loadProfile()
}

export function saveProfile(profile: AthleteProfile): Promise<void> {
  return defaultSessionStore.saveProfile(profile)
}

export function clearAllLocalData(invalidateBelowGeneration?: number): Promise<void> {
  return defaultSessionStore.clearAllLocalData(invalidateBelowGeneration)
}

export function recoverDraftToSession(options: {
  athleteName: string
  language: Language
  protocolVersion: string
  exerciseId?: ExerciseId
  fallbackTelemetry: RuntimeTelemetry
}): Promise<StoredWorkoutSession | null> {
  return defaultSessionStore.recoverDraftToSession(options)
}
