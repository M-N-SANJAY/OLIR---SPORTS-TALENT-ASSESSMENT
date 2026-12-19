import type { AnyExerciseModule, ExerciseId } from './contract'
import { WorkoutMode } from './types'

export interface ExerciseCatalogEntry {
  readonly id: ExerciseId
  readonly supportedModes: readonly WorkoutMode[]
  readonly available: boolean
}

export interface ExerciseRegistryDefinition extends ExerciseCatalogEntry {
  readonly loader: (() => Promise<AnyExerciseModule>) | null
}

export class ExerciseNotAvailableError extends Error {
  readonly exerciseId: ExerciseId

  constructor(exerciseId: ExerciseId) {
    super(`Exercise module "${exerciseId}" is not available.`)
    this.name = 'ExerciseNotAvailableError'
    this.exerciseId = exerciseId
  }
}

export interface ExerciseRegistry {
  listExercises(): readonly ExerciseCatalogEntry[]
  isAvailable(id: ExerciseId): boolean
  load(id: ExerciseId): Promise<AnyExerciseModule>
}

export function createExerciseRegistry(
  definitions: readonly ExerciseRegistryDefinition[],
): ExerciseRegistry {
  const byId = new Map<ExerciseId, ExerciseRegistryDefinition>()
  for (const def of definitions) {
    byId.set(def.id, def)
  }
  const cache = new Map<ExerciseId, Promise<AnyExerciseModule>>()

  return {
    listExercises(): readonly ExerciseCatalogEntry[] {
      return definitions.map((d) => ({
        id: d.id,
        supportedModes: d.supportedModes,
        available: d.available,
      }))
    },

    isAvailable(id: ExerciseId): boolean {
      const entry = byId.get(id)
      return Boolean(entry && entry.available && entry.loader)
    },

    load(id: ExerciseId): Promise<AnyExerciseModule> {
      const entry = byId.get(id)
      if (!entry || !entry.available || !entry.loader) {
        return Promise.reject(new ExerciseNotAvailableError(id))
      }

      const existing = cache.get(id)
      if (existing) return existing

      const pending = Promise.resolve()
        .then(() => entry.loader!())
        .catch((err: unknown) => {
          cache.delete(id)
          throw err
        })
      cache.set(id, pending)
      return pending
    },
  }
}

export const defaultExerciseRegistry: ExerciseRegistry = createExerciseRegistry([
  {
    id: 'squat',
    supportedModes: [WorkoutMode.UNLIMITED, WorkoutMode.TIMED_30, WorkoutMode.TIMED_60],
    available: true,
    loader: () => import('./squat/squatExerciseModule').then((m) => m.squatExerciseModule),
  },
  {
    id: 'situp',
    supportedModes: [WorkoutMode.UNLIMITED, WorkoutMode.TIMED_30, WorkoutMode.TIMED_60],
    available: true,
    loader: () => import('./situp/situpExerciseModule').then((m) => m.situpExerciseModule),
  },
  {
    id: 'vertical_jump',
    supportedModes: [WorkoutMode.UNLIMITED],
    available: true,
    loader: () =>
      import('./verticalJump/verticalJumpExerciseModule').then(
        (m) => m.verticalJumpExerciseModule,
      ),
  },
  {
    id: 'short_run',
    supportedModes: [WorkoutMode.UNLIMITED],
    available: false,
    loader: null,
  },
])
