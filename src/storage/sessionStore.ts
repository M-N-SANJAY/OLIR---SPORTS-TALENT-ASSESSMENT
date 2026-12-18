import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { StoredWorkoutSession } from '../analytics/sessionMetrics'
import type { RepAttemptRecord, WorkoutMode } from '../exercises/types'
import type { Language } from '../i18n/types'

export interface DraftWorkout {
  id: 'active_draft'
  mode: WorkoutMode
  startedAtIso: string
  elapsedActiveMs: number
  attempts: RepAttemptRecord[]
  updatedAtIso: string
}

export interface AppSettings {
  id: 'user_settings'
  language: Language
  muted: boolean
  athleteName: string
}

interface OlirDbSchema extends DBSchema {
  sessions: {
    key: string
    value: StoredWorkoutSession
    indexes: { 'by-endedAt': string }
  }
  drafts: {
    key: 'active_draft'
    value: DraftWorkout
  }
  settings: {
    key: 'user_settings'
    value: AppSettings
  }
}

let dbPromise: Promise<IDBPDatabase<OlirDbSchema>> | null = null

function getDb(): Promise<IDBPDatabase<OlirDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<OlirDbSchema>('olir-db', 1, {
      upgrade(db) {
        const sessionStore = db.createObjectStore('sessions', { keyPath: 'sessionId' })
        sessionStore.createIndex('by-endedAt', 'endedAtIso')
        db.createObjectStore('drafts', { keyPath: 'id' })
        db.createObjectStore('settings', { keyPath: 'id' })
      },
    })
  }
  return dbPromise
}

export async function saveSession(session: StoredWorkoutSession): Promise<void> {
  try {
    const db = await getDb()
    await db.put('sessions', session)
  } catch {
    // Gracefully ignore storage quota / private-browsing failures.
  }
}

export async function listSessions(limit = 30): Promise<StoredWorkoutSession[]> {
  try {
    const db = await getDb()
    const all = await db.getAllFromIndex('sessions', 'by-endedAt')
    return all.reverse().slice(0, limit)
  } catch {
    return []
  }
}

export async function saveDraft(draft: DraftWorkout): Promise<void> {
  try {
    const db = await getDb()
    await db.put('drafts', draft)
  } catch {
    // Non-fatal.
  }
}

export async function loadDraft(): Promise<DraftWorkout | null> {
  try {
    const db = await getDb()
    return (await db.get('drafts', 'active_draft')) ?? null
  } catch {
    return null
  }
}

export async function clearDraft(): Promise<void> {
  try {
    const db = await getDb()
    await db.delete('drafts', 'active_draft')
  } catch {
    // Non-fatal.
  }
}

export async function loadSettings(): Promise<AppSettings> {
  try {
    const db = await getDb()
    const saved = await db.get('settings', 'user_settings')
    if (saved) return saved
  } catch {
    // Fall through to defaults.
  }
  return {
    id: 'user_settings',
    language: 'en',
    muted: false,
    athleteName: '',
  }
}

export async function saveSettings(settings: Omit<AppSettings, 'id'>): Promise<void> {
  try {
    const db = await getDb()
    await db.put('settings', { id: 'user_settings', ...settings })
  } catch {
    // Non-fatal.
  }
}

export async function clearAllLocalData(): Promise<void> {
  try {
    const db = await getDb()
    const tx = db.transaction(['sessions', 'drafts', 'settings'], 'readwrite')
    await Promise.all([
      tx.objectStore('sessions').clear(),
      tx.objectStore('drafts').clear(),
      tx.objectStore('settings').clear(),
      tx.done,
    ])
  } catch {
    // Non-fatal.
  }
}
