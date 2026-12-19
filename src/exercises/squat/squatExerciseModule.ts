import {
  computeSessionMetrics,
  type SessionSummaryMetrics,
} from '../../analytics/sessionMetrics'
import { analyzeUploadedPoseSequence } from '../../workout/uploadedVideoAnalyzer'
import type {
  ExerciseCounts,
  ExerciseEngineStep,
  ExerciseModule,
  ExerciseSequenceMeta,
  ExerciseUploadedAnalysis,
  LiveExerciseEngine,
} from '../contract'
import {
  WorkoutMode,
  type ActiveLeg,
  type ExerciseProtocolConfig,
  type PoseFrameInput,
  type RepAttemptRecord,
  type SquatPhase,
  type SquatStepResult,
  type StandingBaseline,
  type ViewpointKind,
} from '../types'
import { DEFAULT_SQUAT_PROTOCOL } from './squatProtocol'
import { SquatStateMachine } from './squatStateMachine'

export interface SquatMeasurements {
  readonly descentRatio: number | null
  readonly kneeAngleDeg: number | null
  readonly activeLeg: ActiveLeg
  readonly viewpoint: ViewpointKind
}

export function isSquatMeasurements(value: unknown): value is SquatMeasurements {
  if (!value || typeof value !== 'object') return false
  const obj = value as Record<string, unknown>
  return (
    'descentRatio' in obj &&
    'kneeAngleDeg' in obj &&
    'activeLeg' in obj &&
    'viewpoint' in obj
  )
}

export function toSquatStepResult(
  step: ExerciseEngineStep<SquatMeasurements, RepAttemptRecord, StandingBaseline, SquatPhase>,
): SquatStepResult {
  return {
    phase: step.phase,
    validReps: step.counts.validReps,
    invalidReps: step.counts.invalidReps,
    unscoredCount: step.counts.unscoredCount,
    calibrationProgress: step.calibrationProgress,
    baseline: step.baseline,
    descentRatio: step.measurements.descentRatio,
    romProgress: step.cycleProgress,
    kneeAngleDeg: step.measurements.kneeAngleDeg,
    confidence: step.confidence,
    viewpoint: step.measurements.viewpoint,
    activeLeg: step.measurements.activeLeg,
    readiness: step.readiness,
    event: step.event,
    trackingPausedReason: step.trackingPausedReason,
  }
}

class SquatLiveEngineAdapter
  implements
    LiveExerciseEngine<
      SquatMeasurements,
      RepAttemptRecord,
      StandingBaseline,
      SquatPhase,
      SessionSummaryMetrics
    >
{
  readonly exerciseId = 'squat' as const
  readonly protocolVersion: string
  private readonly fsm: SquatStateMachine

  constructor(protocol: ExerciseProtocolConfig) {
    this.protocolVersion = protocol.version
    this.fsm = new SquatStateMachine(protocol)
  }

  update(
    frame: PoseFrameInput,
  ): ExerciseEngineStep<SquatMeasurements, RepAttemptRecord, StandingBaseline, SquatPhase> {
    const s = this.fsm.update(frame)
    return {
      exerciseId: this.exerciseId,
      phase: s.phase,
      isCalibrated: s.baseline !== null,
      calibrationProgress: s.calibrationProgress,
      baseline: s.baseline,
      cycleProgress: s.romProgress,
      counts: {
        validReps: s.validReps,
        invalidReps: s.invalidReps,
        unscoredCount: s.unscoredCount,
      },
      confidence: s.confidence,
      readiness: s.readiness,
      trackingPausedReason: s.trackingPausedReason,
      measurements: {
        descentRatio: s.descentRatio,
        kneeAngleDeg: s.kneeAngleDeg,
        activeLeg: s.activeLeg,
        viewpoint: s.viewpoint,
      },
      event: s.event,
    }
  }

  getPhase(): SquatPhase {
    return this.fsm.getPhase()
  }

  getBaseline(): StandingBaseline | null {
    return this.fsm.getBaseline()
  }

  isCalibrated(): boolean {
    return this.fsm.getBaseline() !== null
  }

  getCounts(): ExerciseCounts {
    return this.fsm.getCounts()
  }

  getHistory(): readonly RepAttemptRecord[] {
    return this.fsm.getHistory()
  }

  getSummary(): SessionSummaryMetrics {
    return computeSessionMetrics(this.fsm.getHistory())
  }

  resetAll(): void {
    this.fsm.resetAll()
  }

  recalibrate(): void {
    this.fsm.recalibrate()
  }

  abortInFlightCycleOnPause(): void {
    this.fsm.abortInFlightCycleOnPause()
  }
}

export type SquatExerciseModule = ExerciseModule<
  SquatMeasurements,
  RepAttemptRecord,
  StandingBaseline,
  SquatPhase,
  SessionSummaryMetrics
>

const SQUAT_SUPPORTED_MODES: readonly WorkoutMode[] = [
  WorkoutMode.UNLIMITED,
  WorkoutMode.TIMED_30,
  WorkoutMode.TIMED_60,
]

export function createSquatExerciseModule(
  protocol: ExerciseProtocolConfig = DEFAULT_SQUAT_PROTOCOL,
): SquatExerciseModule {
  return {
    id: 'squat',
    protocolVersion: protocol.version,
    supportedModes: SQUAT_SUPPORTED_MODES,
    createLiveEngine() {
      return new SquatLiveEngineAdapter(protocol)
    },
    analyzeUploadedSequence(
      frames: readonly PoseFrameInput[],
      meta: ExerciseSequenceMeta,
    ): ExerciseUploadedAnalysis<RepAttemptRecord, StandingBaseline, SessionSummaryMetrics> {
      const res = analyzeUploadedPoseSequence(
        frames,
        {
          fileName: meta.fileName,
          videoDurationMs: meta.videoDurationMs,
          telemetry: meta.telemetry,
        },
        protocol,
      )
      return {
        report: res.report,
        attempts: res.attempts,
        baseline: res.baseline,
        summary: computeSessionMetrics(res.attempts),
      }
    },
  }
}

export const squatExerciseModule: SquatExerciseModule =
  createSquatExerciseModule(DEFAULT_SQUAT_PROTOCOL)
