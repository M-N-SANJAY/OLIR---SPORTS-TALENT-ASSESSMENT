import type { RuntimeTelemetry, SquatStepResult } from '../exercises/types'

export type CameraErrorCode =
  | 'PERMISSION_DENIED'
  | 'CAMERA_IN_USE'
  | 'NO_CAMERA_FOUND'
  | 'INSECURE_CONTEXT'
  | 'CAMERA_DISCONNECTED'
  | 'UNKNOWN'

export interface StageUiSnapshot {
  step: SquatStepResult
  telemetry: RuntimeTelemetry
}

export const SKELETON_EDGES: readonly (readonly [number, number])[] = [
  [11, 12],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
] as const

export const CORE_JOINTS: readonly number[] = [11, 12, 23, 24, 25, 26, 27, 28] as const
