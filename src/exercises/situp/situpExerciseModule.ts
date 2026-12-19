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
import { DEFAULT_SITUP_PROTOCOL } from './situpProtocol'
import { SitupStateMachine } from './situpStateMachine'
import type {
  SitupAttemptRecord,
  SitupMeasurements,
  SitupPhase,
  SitupProtocolConfig,
  SupineBaseline,
} from './situpTypes'
import { analyzeUploadedSitupSequence } from './situpUploadedAnalyzer'

class SitupLiveEngineAdapter
  implements
    LiveExerciseEngine<
      SitupMeasurements,
      SitupAttemptRecord,
      SupineBaseline,
      SitupPhase,
      SessionSummaryMetrics
    >
{
  readonly exerciseId = 'situp' as const
  readonly protocolVersion: string
  private readonly fsm: SitupStateMachine

  constructor(protocol: SitupProtocolConfig) {
    this.protocolVersion = protocol.version
    this.fsm = new SitupStateMachine(protocol)
  }

  update(
    frame: PoseFrameInput,
  ): ExerciseEngineStep<SitupMeasurements, SitupAttemptRecord, SupineBaseline, SitupPhase> {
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

  getPhase(): SitupPhase {
    return this.fsm.getPhase()
  }

  getBaseline(): SupineBaseline | null {
    return this.fsm.getBaseline()
  }

  isCalibrated(): boolean {
    return this.fsm.getBaseline() !== null
  }

  getCounts(): ExerciseCounts {
    return this.fsm.getCounts()
  }

  getHistory(): readonly SitupAttemptRecord[] {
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

export type SitupExerciseModule = ExerciseModule<
  SitupMeasurements,
  SitupAttemptRecord,
  SupineBaseline,
  SitupPhase,
  SessionSummaryMetrics
>

const SITUP_SUPPORTED_MODES: readonly WorkoutMode[] = [
  WorkoutMode.UNLIMITED,
  WorkoutMode.TIMED_30,
  WorkoutMode.TIMED_60,
]

export function createSitupExerciseModule(
  protocol: SitupProtocolConfig = DEFAULT_SITUP_PROTOCOL,
): SitupExerciseModule {
  return {
    id: 'situp',
    protocolVersion: protocol.version,
    supportedModes: SITUP_SUPPORTED_MODES,
    createLiveEngine() {
      return new SitupLiveEngineAdapter(protocol)
    },
    analyzeUploadedSequence(
      frames: readonly PoseFrameInput[],
      meta: ExerciseSequenceMeta,
    ): ExerciseUploadedAnalysis<SitupAttemptRecord, SupineBaseline, SessionSummaryMetrics> {
      const res = analyzeUploadedSitupSequence(frames, meta, protocol)
      return {
        report: res.report,
        attempts: res.attempts,
        baseline: res.baseline,
        summary: computeSessionMetrics(res.attempts),
      }
    },
  }
}

export const situpExerciseModule: SitupExerciseModule =
  createSitupExerciseModule(DEFAULT_SITUP_PROTOCOL)
