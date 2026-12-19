import {
  computeSessionMetrics,
  type SessionSummaryMetrics,
} from '../../analytics/sessionMetrics'
import type {
  ExerciseCounts,
  ExerciseEngineStep,
  ExerciseModule,
  ExerciseSequenceMeta,
  ExerciseUploadedAnalysis,
  LiveExerciseEngine,
} from '../contract'
import { WorkoutMode, type PoseFrameInput } from '../types'
import { DEFAULT_VERTICAL_JUMP_PROTOCOL } from './verticalJumpProtocol'
import { VerticalJumpStateMachine } from './verticalJumpStateMachine'
import type {
  VerticalJumpAttemptRecord,
  VerticalJumpBaseline,
  VerticalJumpMeasurements,
  VerticalJumpPhase,
  VerticalJumpProtocolConfig,
} from './verticalJumpTypes'
import { analyzeUploadedVerticalJumpSequence } from './verticalJumpUploadedAnalyzer'

class VerticalJumpLiveEngineAdapter
  implements
    LiveExerciseEngine<
      VerticalJumpMeasurements,
      VerticalJumpAttemptRecord,
      VerticalJumpBaseline,
      VerticalJumpPhase,
      SessionSummaryMetrics
    >
{
  readonly exerciseId = 'vertical_jump' as const
  readonly protocolVersion: string
  private readonly fsm: VerticalJumpStateMachine

  constructor(protocol: VerticalJumpProtocolConfig) {
    this.protocolVersion = protocol.version
    this.fsm = new VerticalJumpStateMachine(protocol)
  }

  update(
    frame: PoseFrameInput,
  ): ExerciseEngineStep<
    VerticalJumpMeasurements,
    VerticalJumpAttemptRecord,
    VerticalJumpBaseline,
    VerticalJumpPhase
  > {
    const s = this.fsm.update(frame)
    return {
      exerciseId: this.exerciseId,
      phase: s.phase,
      isCalibrated: s.baseline !== null,
      calibrationProgress: s.calibrationProgress,
      baseline: s.baseline,
      cycleProgress: s.cycleProgress,
      counts: {
        validReps: s.validReps,
        invalidReps: s.invalidReps,
        unscoredCount: s.unscoredCount,
      },
      confidence: s.confidence,
      readiness: s.readiness,
      trackingPausedReason: s.trackingPausedReason,
      measurements: s.measurements,
      event: s.event,
    }
  }

  getPhase(): VerticalJumpPhase {
    return this.fsm.getPhase()
  }

  getBaseline(): VerticalJumpBaseline | null {
    return this.fsm.getBaseline()
  }

  isCalibrated(): boolean {
    return this.fsm.getBaseline() !== null
  }

  getCounts(): ExerciseCounts {
    return this.fsm.getCounts()
  }

  getHistory(): readonly VerticalJumpAttemptRecord[] {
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

export type VerticalJumpExerciseModule = ExerciseModule<
  VerticalJumpMeasurements,
  VerticalJumpAttemptRecord,
  VerticalJumpBaseline,
  VerticalJumpPhase,
  SessionSummaryMetrics
>

const VJUMP_SUPPORTED_MODES: readonly WorkoutMode[] = [WorkoutMode.UNLIMITED]

export function createVerticalJumpExerciseModule(
  protocol: VerticalJumpProtocolConfig = DEFAULT_VERTICAL_JUMP_PROTOCOL,
): VerticalJumpExerciseModule {
  return {
    id: 'vertical_jump',
    protocolVersion: protocol.version,
    supportedModes: VJUMP_SUPPORTED_MODES,
    createLiveEngine() {
      return new VerticalJumpLiveEngineAdapter(protocol)
    },
    analyzeUploadedSequence(
      frames: readonly PoseFrameInput[],
      meta: ExerciseSequenceMeta,
    ): ExerciseUploadedAnalysis<
      VerticalJumpAttemptRecord,
      VerticalJumpBaseline,
      SessionSummaryMetrics
    > {
      const res = analyzeUploadedVerticalJumpSequence(frames, meta, protocol)
      return {
        report: res.report,
        attempts: res.attempts,
        baseline: res.baseline,
        summary: computeSessionMetrics(res.attempts),
      }
    },
  }
}

export const verticalJumpExerciseModule: VerticalJumpExerciseModule =
  createVerticalJumpExerciseModule(DEFAULT_VERTICAL_JUMP_PROTOCOL)
