import { evaluateCameraReadiness } from '../../cv/cameraReadiness'
import { SquatFeatureExtractor } from '../../cv/featureExtractor'
import {
  ActiveLeg,
  DepthTier,
  RepOutcome,
  RepReasonCode,
  SquatPhase,
  ViewpointKind,
  type ExerciseProtocolConfig,
  type PoseFrameInput,
  type RepAttemptRecord,
  type SquatStepResult,
  type StandingBaseline,
} from '../types'
import { DEFAULT_SQUAT_PROTOCOL } from './squatProtocol'

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

interface ActiveCycle {
  startMs: number
  minAngleDeg: number
  minDescentRatio: number
  bottomDwellFrames: number
  hadBottomValidated: boolean
  isBelowParallel: boolean
  postureBroken: boolean
  ankleDrifted: boolean
  confidenceSum: number
  sampleCount: number
  maxAscentAngleDeg: number
  maxAscentRatio: number
  standingDwellFrames: number
  viewpoint: ViewpointKind
}

function isInFlightPhase(phase: SquatPhase): boolean {
  return (
    phase === SquatPhase.DESCENDING ||
    phase === SquatPhase.BOTTOM_VALIDATED ||
    phase === SquatPhase.ASCENDING ||
    phase === SquatPhase.COMPLETION_VALIDATION
  )
}

/**
 * Pure deterministic temporal Squat state machine.
 * Zero DOM/browser/network dependencies — directly unit-testable in Vitest.
 */
export class SquatStateMachine {
  private readonly config: ExerciseProtocolConfig
  private readonly extractor: SquatFeatureExtractor
  private phase: SquatPhase
  private baseline: StandingBaseline | null
  private calibAngles: number[]
  private calibSpans: number[]
  private calibShins: number[]
  private calibAnkleYs: number[]
  private calibStartMs: number | null
  private validReps: number
  private invalidReps: number
  private unscoredCount: number
  private seqCounter: number
  private lastAcceptedAtMs: number
  private activeCycle: ActiveCycle | null
  private pausedFromPhase: SquatPhase | null
  private pauseStartedAtMs: number | null
  private pausedEmittedAbort: boolean
  private pausedReason: 'LOW_CONFIDENCE' | 'OUT_OF_FRAME' | 'SECOND_PERSON' | 'LOW_LIGHT' | null
  private awaitingInitialStanding: boolean
  private initialStandingDwell: number
  private scoringStartTimestampMs: number | null
  private history: RepAttemptRecord[]

  constructor(config: ExerciseProtocolConfig = DEFAULT_SQUAT_PROTOCOL) {
    this.config = config
    this.extractor = new SquatFeatureExtractor({ minVisibility: config.minVisibility })
    this.phase = SquatPhase.UNREADY
    this.baseline = null
    this.calibAngles = []
    this.calibSpans = []
    this.calibShins = []
    this.calibAnkleYs = []
    this.calibStartMs = null
    this.validReps = 0
    this.invalidReps = 0
    this.unscoredCount = 0
    this.seqCounter = 0
    this.lastAcceptedAtMs = Number.NEGATIVE_INFINITY
    this.activeCycle = null
    this.pausedFromPhase = null
    this.pauseStartedAtMs = null
    this.pausedEmittedAbort = false
    this.pausedReason = null
    this.awaitingInitialStanding = false
    this.initialStandingDwell = 0
    this.scoringStartTimestampMs = null
    this.history = []
  }

  getHistory(): readonly RepAttemptRecord[] {
    return this.history
  }

  getCounts(): { validReps: number; invalidReps: number; unscoredCount: number } {
    return {
      validReps: this.validReps,
      invalidReps: this.invalidReps,
      unscoredCount: this.unscoredCount,
    }
  }

  getBaseline(): StandingBaseline | null {
    return this.baseline
  }

  getPhase(): SquatPhase {
    return this.phase
  }

  resetAll(): void {
    this.extractor.reset()
    this.phase = SquatPhase.UNREADY
    this.baseline = null
    this.clearCalibration()
    this.validReps = 0
    this.invalidReps = 0
    this.unscoredCount = 0
    this.seqCounter = 0
    this.lastAcceptedAtMs = Number.NEGATIVE_INFINITY
    this.activeCycle = null
    this.pausedFromPhase = null
    this.pauseStartedAtMs = null
    this.pausedEmittedAbort = false
    this.pausedReason = null
    this.awaitingInitialStanding = false
    this.initialStandingDwell = 0
    this.scoringStartTimestampMs = null
    this.history = []
  }

  recalibrate(): void {
    this.extractor.reset()
    this.baseline = null
    this.clearCalibration()
    this.activeCycle = null
    this.pausedFromPhase = null
    this.pauseStartedAtMs = null
    this.pausedEmittedAbort = false
    this.pausedReason = null
    this.awaitingInitialStanding = false
    this.initialStandingDwell = 0
    this.scoringStartTimestampMs = null
    this.phase = SquatPhase.UNREADY
  }

  /**
   * Seeds an externally verified standing baseline (used for deterministic
   * uploaded-video replay) without altering any live-webcam validation rules.
   * When awaitInitialStanding is true, partial opening movement is ignored
   * until the athlete holds the standing band for standingDwellFrames.
   * When scoringStartTimestampMs is set, frames earlier than that timestamp
   * warm up the feature filter in READY_STANDING without creating attempts.
   */
  seedVerifiedBaseline(
    baseline: StandingBaseline,
    options?: { awaitInitialStanding?: boolean; scoringStartTimestampMs?: number },
  ): void {
    this.extractor.reset()
    this.clearCalibration()
    this.activeCycle = null
    this.pausedFromPhase = null
    this.pauseStartedAtMs = null
    this.pausedEmittedAbort = false
    this.pausedReason = null
    this.baseline = { ...baseline }
    this.phase = SquatPhase.READY_STANDING
    this.awaitingInitialStanding = Boolean(options?.awaitInitialStanding)
    this.initialStandingDwell = 0
    this.scoringStartTimestampMs =
      typeof options?.scoringStartTimestampMs === 'number' &&
      Number.isFinite(options.scoringStartTimestampMs)
        ? options.scoringStartTimestampMs
        : null
  }

  /**
   * Called on manual or visibility pause so a half-completed squat or stale
   * 1-Euro filter timestamp cannot produce a phantom rep after resuming.
   * Preserves baseline, counts, sequence numbers, and recorded history.
   */
  abortInFlightCycleOnPause(): void {
    this.extractor.reset()
    this.activeCycle = null
    this.pausedFromPhase = null
    this.pauseStartedAtMs = null
    this.pausedEmittedAbort = false
    this.pausedReason = null
    this.awaitingInitialStanding = false
    this.initialStandingDwell = 0
    this.scoringStartTimestampMs = null
    if (this.baseline !== null) {
      this.phase = SquatPhase.READY_STANDING
    } else {
      this.clearCalibration()
      this.phase = SquatPhase.UNREADY
    }
  }

  private clearCalibration(): void {
    this.calibAngles = []
    this.calibSpans = []
    this.calibShins = []
    this.calibAnkleYs = []
    this.calibStartMs = null
  }

  private recordEvent(
    outcome: RepOutcome,
    reasonCode: RepReasonCode,
    depthTier: DepthTier,
    durationMs: number,
    minKneeAngleDeg: number,
    minDescentRatio: number,
    returnAngleDeg: number,
    meanConfidence: number,
    viewpoint: ViewpointKind,
    timestampMs: number,
  ): RepAttemptRecord {
    this.seqCounter += 1
    const record: RepAttemptRecord = {
      seq: this.seqCounter,
      outcome,
      reasonCode,
      depthTier,
      durationMs: Math.max(0, Math.round(durationMs)),
      minKneeAngleDeg: Number.isFinite(minKneeAngleDeg) ? minKneeAngleDeg : 0,
      minDescentRatio: Number.isFinite(minDescentRatio) ? minDescentRatio : 1,
      returnAngleDeg: Number.isFinite(returnAngleDeg) ? returnAngleDeg : 0,
      meanConfidence: clamp(meanConfidence, 0, 1),
      viewpoint,
      timestampMs,
    }
    this.history.push(record)

    if (outcome === RepOutcome.ACCEPTED_REP) {
      this.validReps += 1
      this.lastAcceptedAtMs = timestampMs
    } else if (outcome === RepOutcome.REJECTED_REP) {
      this.invalidReps += 1
    } else {
      this.unscoredCount += 1
    }
    return record
  }

  private startNewCycle(
    timestampMs: number,
    kneeAngleDeg: number,
    descentRatio: number,
    confidence: number,
    viewpoint: ViewpointKind,
  ): ActiveCycle {
    return {
      startMs: timestampMs,
      minAngleDeg: kneeAngleDeg,
      minDescentRatio: descentRatio,
      bottomDwellFrames: 0,
      hadBottomValidated: false,
      isBelowParallel: false,
      postureBroken: false,
      ankleDrifted: false,
      confidenceSum: confidence,
      sampleCount: 1,
      maxAscentAngleDeg: kneeAngleDeg,
      maxAscentRatio: descentRatio,
      standingDwellFrames: 0,
      viewpoint,
    }
  }

  private computeDescentRatio(
    hipToKneeSpan: number,
    shinLength: number,
    baseline: StandingBaseline,
  ): number {
    const shinScale = clamp(shinLength / Math.max(0.05, baseline.standingShinLength), 0.78, 1.25)
    return hipToKneeSpan / Math.max(0.04, baseline.standingHipToKneeSpan * shinScale)
  }

  private depthGateMet(
    viewpoint: ViewpointKind,
    descentRatio: number,
    kneeAngleDeg: number,
    baseline: StandingBaseline,
  ): boolean {
    if (viewpoint === ViewpointKind.FRONTAL) {
      const cap = Math.min(
        this.config.bottomAngleCapFrontal,
        baseline.standingAngleDeg - this.config.bottomAngleDropFrontal,
      )
      return descentRatio <= this.config.bottomRatioFrontal && kneeAngleDeg <= cap
    }
    const cap = Math.min(
      this.config.bottomAngleCapDiagonalSide,
      baseline.standingAngleDeg - this.config.bottomAngleDropDiagonalSide,
    )
    return descentRatio <= this.config.bottomRatioDiagonalSide && kneeAngleDeg <= cap
  }

  private buildResult(
    readiness: ReturnType<typeof evaluateCameraReadiness>,
    descentRatio: number | null,
    kneeAngleDeg: number | null,
    confidence: number,
    viewpoint: ViewpointKind,
    activeLeg: ActiveLeg,
    event: RepAttemptRecord | null,
  ): SquatStepResult {
    const progress =
      this.baseline !== null
        ? 1
        : clamp(this.calibAngles.length / this.config.calibrationFrames, 0, 1)

    const bottomTarget =
      viewpoint === ViewpointKind.FRONTAL
        ? this.config.bottomRatioFrontal
        : this.config.bottomRatioDiagonalSide
    const romProgress =
      descentRatio === null ? 0 : clamp((1 - descentRatio) / Math.max(0.2, 1 - bottomTarget), 0, 1.1)

    return {
      phase: this.phase,
      validReps: this.validReps,
      invalidReps: this.invalidReps,
      unscoredCount: this.unscoredCount,
      calibrationProgress: progress,
      baseline: this.baseline,
      descentRatio,
      romProgress,
      kneeAngleDeg,
      confidence,
      viewpoint,
      activeLeg,
      readiness,
      event,
      trackingPausedReason: this.pausedReason,
    }
  }

  update(frame: PoseFrameInput): SquatStepResult {
    const features = this.extractor.update(frame)
    const readiness = evaluateCameraReadiness(frame, features.viewpoint)

    // Pre-baseline states: UNREADY and CALIBRATING.
    if (this.baseline === null) {
      if (!readiness.allPassed || !features.usable || features.kneeAngleDeg === null || features.hipToKneeSpan === null || features.shinLength === null || features.ankleY === null) {
        this.clearCalibration()
        this.phase = SquatPhase.UNREADY
        this.pausedReason = readiness.secondPersonConflict
          ? 'SECOND_PERSON'
          : readiness.lightingLow
            ? 'LOW_LIGHT'
            : !readiness.inFrameBounds
              ? 'OUT_OF_FRAME'
              : null
        return this.buildResult(
          readiness,
          null,
          features.kneeAngleDeg,
          features.confidence,
          features.viewpoint,
          features.activeLeg,
          null,
        )
      }

      this.pausedReason = null
      if (
        features.kneeAngleDeg < this.config.calibrationMinAngleDeg ||
        features.hipToKneeSpan < this.config.calibrationMinHipKneeSpan ||
        !features.isPosturePlausible
      ) {
        this.clearCalibration()
        this.phase = SquatPhase.UNREADY
        return this.buildResult(
          readiness,
          1,
          features.kneeAngleDeg,
          features.confidence,
          features.viewpoint,
          features.activeLeg,
          null,
        )
      }

      this.phase = SquatPhase.CALIBRATING
      if (this.calibStartMs === null) this.calibStartMs = frame.timestampMs
      this.calibAngles.push(features.kneeAngleDeg)
      this.calibSpans.push(features.hipToKneeSpan)
      this.calibShins.push(features.shinLength)
      this.calibAnkleYs.push(features.ankleY)

      const minA = Math.min(...this.calibAngles)
      const maxA = Math.max(...this.calibAngles)
      if (maxA - minA > this.config.calibrationMaxSpreadDeg) {
        this.clearCalibration()
        return this.buildResult(
          readiness,
          1,
          features.kneeAngleDeg,
          features.confidence,
          features.viewpoint,
          features.activeLeg,
          null,
        )
      }

      const elapsedMs = frame.timestampMs - this.calibStartMs
      if (
        this.calibAngles.length >= this.config.calibrationFrames &&
        elapsedMs >= this.config.calibrationMinDurationMs
      ) {
        this.baseline = {
          standingAngleDeg: median(this.calibAngles),
          standingHipToKneeSpan: Math.max(0.06, median(this.calibSpans)),
          standingShinLength: Math.max(0.05, median(this.calibShins)),
          standingAnkleY: median(this.calibAnkleYs),
          calibratedAtMs: frame.timestampMs,
        }
        this.phase = SquatPhase.READY_STANDING
        this.clearCalibration()
      }

      return this.buildResult(
        readiness,
        1,
        features.kneeAngleDeg,
        features.confidence,
        features.viewpoint,
        features.activeLeg,
        null,
      )
    }

    // Active assessment states (baseline is locked).
    const baseline = this.baseline
    if (
      this.scoringStartTimestampMs !== null &&
      frame.timestampMs < this.scoringStartTimestampMs
    ) {
      this.activeCycle = null
      this.pausedFromPhase = null
      this.pauseStartedAtMs = null
      this.pausedEmittedAbort = false
      this.pausedReason = null
      this.phase = SquatPhase.READY_STANDING
      const preRatio =
        features.hipToKneeSpan !== null && features.shinLength !== null
          ? this.computeDescentRatio(features.hipToKneeSpan, features.shinLength, baseline)
          : 1
      return this.buildResult(
        readiness,
        preRatio,
        features.kneeAngleDeg,
        features.confidence,
        features.viewpoint,
        features.activeLeg,
        null,
      )
    }

    let emittedEvent: RepAttemptRecord | null = null

    const pauseReason: 'LOW_CONFIDENCE' | 'OUT_OF_FRAME' | 'SECOND_PERSON' | 'LOW_LIGHT' | null =
      readiness.secondPersonConflict
        ? 'SECOND_PERSON'
        : readiness.lightingLow
          ? 'LOW_LIGHT'
          : !readiness.gates.PERSON_DETECTED || !features.inFrameBounds
            ? 'OUT_OF_FRAME'
            : !features.usable || features.confidence <= this.config.pauseVisibility
              ? 'LOW_CONFIDENCE'
              : null

    const canResume =
      !readiness.secondPersonConflict &&
      !readiness.lightingLow &&
      readiness.gates.PERSON_DETECTED &&
      features.usable &&
      features.inFrameBounds &&
      features.confidence >= this.config.resumeVisibility

    if (this.phase === SquatPhase.PAUSED_UNCERTAIN) {
      const pauseDuration =
        this.pauseStartedAtMs === null ? 0 : frame.timestampMs - this.pauseStartedAtMs

      if (
        !this.pausedEmittedAbort &&
        pauseDuration > this.config.maxTrackingBridgeMs &&
        this.pausedFromPhase !== null &&
        isInFlightPhase(this.pausedFromPhase)
      ) {
        const cyc = this.activeCycle
        emittedEvent = this.recordEvent(
          RepOutcome.UNSCORED_TRACKING_LOSS,
          RepReasonCode.TRACKING_LOSS_ABORT,
          DepthTier.NONE,
          cyc ? frame.timestampMs - cyc.startMs : 0,
          cyc ? cyc.minAngleDeg : baseline.standingAngleDeg,
          cyc ? cyc.minDescentRatio : 1,
          features.kneeAngleDeg ?? baseline.standingAngleDeg,
          cyc && cyc.sampleCount > 0 ? cyc.confidenceSum / cyc.sampleCount : features.confidence,
          cyc ? cyc.viewpoint : features.viewpoint,
          frame.timestampMs,
        )
        this.activeCycle = null
        this.pausedEmittedAbort = true
      }

      if (canResume) {
        const resumePhase =
          this.pausedEmittedAbort || this.pausedFromPhase === null
            ? SquatPhase.READY_STANDING
            : this.pausedFromPhase
        this.phase = resumePhase
        this.pausedFromPhase = null
        this.pauseStartedAtMs = null
        this.pausedEmittedAbort = false
        this.pausedReason = null
      } else {
        this.pausedReason = pauseReason ?? 'LOW_CONFIDENCE'
        return this.buildResult(
          readiness,
          null,
          features.kneeAngleDeg,
          features.confidence,
          features.viewpoint,
          features.activeLeg,
          emittedEvent,
        )
      }
    } else if (pauseReason !== null) {
      this.pausedFromPhase = this.phase
      this.pauseStartedAtMs = frame.timestampMs
      this.pausedEmittedAbort = false
      this.pausedReason = pauseReason
      this.phase = SquatPhase.PAUSED_UNCERTAIN
      return this.buildResult(
        readiness,
        null,
        features.kneeAngleDeg,
        features.confidence,
        features.viewpoint,
        features.activeLeg,
        null,
      )
    }

    if (
      features.kneeAngleDeg === null ||
      features.hipToKneeSpan === null ||
      features.shinLength === null ||
      features.ankleY === null
    ) {
      return this.buildResult(
        readiness,
        null,
        features.kneeAngleDeg,
        features.confidence,
        features.viewpoint,
        features.activeLeg,
        emittedEvent,
      )
    }

    const kneeAngle = features.kneeAngleDeg
    const descentRatio = this.computeDescentRatio(
      features.hipToKneeSpan,
      features.shinLength,
      baseline,
    )
    const flexionDrop = baseline.standingAngleDeg - kneeAngle
    const ankleDrifted = Math.abs(features.ankleY - baseline.standingAnkleY) > this.config.maxAnkleDrift

    if (this.awaitingInitialStanding) {
      const inStandingBand =
        descentRatio >= this.config.standingReturnRatioMin &&
        kneeAngle >= baseline.standingAngleDeg - this.config.standingReturnAngleMarginDeg &&
        features.isPosturePlausible &&
        !ankleDrifted
      if (inStandingBand) {
        this.initialStandingDwell += 1
        if (this.initialStandingDwell >= this.config.standingDwellFrames) {
          this.awaitingInitialStanding = false
          this.initialStandingDwell = 0
        }
      } else {
        this.initialStandingDwell = 0
      }
      return this.buildResult(
        readiness,
        descentRatio,
        kneeAngle,
        features.confidence,
        features.viewpoint,
        features.activeLeg,
        emittedEvent,
      )
    }

    switch (this.phase) {
      case SquatPhase.READY_STANDING: {
        const startPrimary =
          flexionDrop >= this.config.descentStartAngleDropDeg &&
          descentRatio <= this.config.descentStartRatioMax
        const startAlt =
          descentRatio <= this.config.descentAltRatioMax &&
          flexionDrop >= this.config.descentAltAngleDropDeg

        if (startPrimary || startAlt) {
          this.activeCycle = this.startNewCycle(
            frame.timestampMs,
            kneeAngle,
            descentRatio,
            features.confidence,
            features.viewpoint,
          )
          if (!features.isPosturePlausible) this.activeCycle.postureBroken = true
          if (ankleDrifted) this.activeCycle.ankleDrifted = true
          this.phase = SquatPhase.DESCENDING
        }
        break
      }

      case SquatPhase.DESCENDING: {
        const cyc =
          this.activeCycle ??
          this.startNewCycle(
            frame.timestampMs,
            kneeAngle,
            descentRatio,
            features.confidence,
            features.viewpoint,
          )
        this.activeCycle = cyc
        cyc.confidenceSum += features.confidence
        cyc.sampleCount += 1
        if (!features.isPosturePlausible) cyc.postureBroken = true
        if (ankleDrifted) cyc.ankleDrifted = true

        if (kneeAngle < cyc.minAngleDeg) cyc.minAngleDeg = kneeAngle
        if (descentRatio < cyc.minDescentRatio) cyc.minDescentRatio = descentRatio

        const atDepth = this.depthGateMet(features.viewpoint, descentRatio, kneeAngle, baseline)
        if (atDepth && features.isPosturePlausible && !ankleDrifted) {
          cyc.bottomDwellFrames += 1
          if (
            descentRatio <= this.config.belowParallelRatioMax ||
            kneeAngle < this.config.belowParallelAngleMax
          ) {
            cyc.isBelowParallel = true
          }
          if (cyc.bottomDwellFrames >= this.config.bottomDwellFrames) {
            cyc.hadBottomValidated = true
            cyc.maxAscentAngleDeg = kneeAngle
            cyc.maxAscentRatio = descentRatio
            this.phase = SquatPhase.BOTTOM_VALIDATED
          }
        } else {
          cyc.bottomDwellFrames = 0
          const reversedShallow =
            kneeAngle >= cyc.minAngleDeg + this.config.shallowReversalAngleDeg ||
            descentRatio >= cyc.minDescentRatio + this.config.shallowReversalRatio
          if (reversedShallow) {
            cyc.maxAscentAngleDeg = kneeAngle
            cyc.maxAscentRatio = descentRatio
            this.phase = SquatPhase.ASCENDING
          }
        }
        break
      }

      case SquatPhase.BOTTOM_VALIDATED: {
        const cyc = this.activeCycle!
        cyc.confidenceSum += features.confidence
        cyc.sampleCount += 1
        if (!features.isPosturePlausible) cyc.postureBroken = true
        if (ankleDrifted) cyc.ankleDrifted = true

        if (kneeAngle < cyc.minAngleDeg) cyc.minAngleDeg = kneeAngle
        if (descentRatio < cyc.minDescentRatio) cyc.minDescentRatio = descentRatio
        if (
          descentRatio <= this.config.belowParallelRatioMax ||
          kneeAngle < this.config.belowParallelAngleMax
        ) {
          cyc.isBelowParallel = true
        }

        const reversed =
          kneeAngle >= cyc.minAngleDeg + this.config.bottomReversalAngleDeg ||
          descentRatio >= cyc.minDescentRatio + this.config.bottomReversalRatio
        if (reversed) {
          cyc.maxAscentAngleDeg = kneeAngle
          cyc.maxAscentRatio = descentRatio
          this.phase = SquatPhase.ASCENDING
        }
        break
      }

      case SquatPhase.ASCENDING: {
        const cyc = this.activeCycle!
        cyc.confidenceSum += features.confidence
        cyc.sampleCount += 1
        if (!features.isPosturePlausible) cyc.postureBroken = true
        if (ankleDrifted) cyc.ankleDrifted = true

        if (kneeAngle > cyc.maxAscentAngleDeg) cyc.maxAscentAngleDeg = kneeAngle
        if (descentRatio > cyc.maxAscentRatio) cyc.maxAscentRatio = descentRatio

        // Catch bottom-bounce / incomplete ascent before standing completion.
        const reDescended =
          descentRatio < this.config.incompleteAscentRatioCeiling &&
          kneeAngle <= cyc.maxAscentAngleDeg - this.config.incompleteAscentAngleDropDeg &&
          descentRatio <= cyc.maxAscentRatio - this.config.incompleteAscentRatioDrop

        if (reDescended) {
          const tier = cyc.hadBottomValidated
            ? cyc.isBelowParallel
              ? DepthTier.BELOW_PARALLEL
              : DepthTier.PARALLEL
            : cyc.minDescentRatio <= this.config.halfRepRatioMax
              ? DepthTier.HALF
              : DepthTier.QUARTER
          emittedEvent = this.recordEvent(
            RepOutcome.REJECTED_REP,
            RepReasonCode.INCOMPLETE_ASCENT,
            tier,
            frame.timestampMs - cyc.startMs,
            cyc.minAngleDeg,
            cyc.minDescentRatio,
            kneeAngle,
            cyc.confidenceSum / cyc.sampleCount,
            cyc.viewpoint,
            frame.timestampMs,
          )
          this.activeCycle = this.startNewCycle(
            frame.timestampMs,
            kneeAngle,
            descentRatio,
            features.confidence,
            features.viewpoint,
          )
          this.phase = SquatPhase.DESCENDING
          break
        }

        const inStandingBand =
          descentRatio >= this.config.standingReturnRatioMin &&
          kneeAngle >= baseline.standingAngleDeg - this.config.standingReturnAngleMarginDeg

        if (inStandingBand) {
          cyc.standingDwellFrames = 1
          this.phase = SquatPhase.COMPLETION_VALIDATION
        }
        break
      }

      case SquatPhase.COMPLETION_VALIDATION: {
        const cyc = this.activeCycle!
        cyc.confidenceSum += features.confidence
        cyc.sampleCount += 1

        const inStandingBand =
          descentRatio >= this.config.standingReturnRatioMin &&
          kneeAngle >= baseline.standingAngleDeg - this.config.standingReturnAngleMarginDeg

        if (!inStandingBand) {
          cyc.standingDwellFrames = 0
          this.phase = SquatPhase.ASCENDING
          break
        }

        cyc.standingDwellFrames += 1
        if (cyc.standingDwellFrames >= this.config.standingDwellFrames) {
          const durationMs = frame.timestampMs - cyc.startMs
          const meanConf = cyc.confidenceSum / cyc.sampleCount

          if (cyc.postureBroken || cyc.ankleDrifted) {
            emittedEvent = this.recordEvent(
              RepOutcome.REJECTED_REP,
              RepReasonCode.POSTURE_COLLAPSE,
              DepthTier.NONE,
              durationMs,
              cyc.minAngleDeg,
              cyc.minDescentRatio,
              kneeAngle,
              meanConf,
              cyc.viewpoint,
              frame.timestampMs,
            )
          } else if (cyc.hadBottomValidated) {
            if (durationMs < this.config.minRepDurationMs) {
              emittedEvent = this.recordEvent(
                RepOutcome.REJECTED_REP,
                RepReasonCode.TOO_FAST_OSCILLATION,
                cyc.isBelowParallel ? DepthTier.BELOW_PARALLEL : DepthTier.PARALLEL,
                durationMs,
                cyc.minAngleDeg,
                cyc.minDescentRatio,
                kneeAngle,
                meanConf,
                cyc.viewpoint,
                frame.timestampMs,
              )
            } else if (
              durationMs <= this.config.maxRepDurationMs &&
              frame.timestampMs - this.lastAcceptedAtMs >= this.config.interRepCooldownMs
            ) {
              emittedEvent = this.recordEvent(
                RepOutcome.ACCEPTED_REP,
                cyc.isBelowParallel
                  ? RepReasonCode.VALID_BELOW_PARALLEL
                  : RepReasonCode.VALID_PARALLEL,
                cyc.isBelowParallel ? DepthTier.BELOW_PARALLEL : DepthTier.PARALLEL,
                durationMs,
                cyc.minAngleDeg,
                cyc.minDescentRatio,
                kneeAngle,
                meanConf,
                cyc.viewpoint,
                frame.timestampMs,
              )
            }
          } else {
            const isHalf =
              cyc.minDescentRatio <= this.config.halfRepRatioMax ||
              cyc.minAngleDeg <= this.config.halfRepAngleMax
            const isQuarter =
              cyc.minDescentRatio <= this.config.quarterRepRatioMax ||
              baseline.standingAngleDeg - cyc.minAngleDeg >= this.config.quarterRepAngleDropDeg

            if (isHalf) {
              emittedEvent = this.recordEvent(
                RepOutcome.REJECTED_REP,
                RepReasonCode.INSUFFICIENT_DEPTH_HALF,
                DepthTier.HALF,
                durationMs,
                cyc.minAngleDeg,
                cyc.minDescentRatio,
                kneeAngle,
                meanConf,
                cyc.viewpoint,
                frame.timestampMs,
              )
            } else if (isQuarter) {
              emittedEvent = this.recordEvent(
                RepOutcome.REJECTED_REP,
                RepReasonCode.INSUFFICIENT_DEPTH_QUARTER,
                DepthTier.QUARTER,
                durationMs,
                cyc.minAngleDeg,
                cyc.minDescentRatio,
                kneeAngle,
                meanConf,
                cyc.viewpoint,
                frame.timestampMs,
              )
            }
            // Tiny micro-shift below quarter threshold returns silently without spam.
          }

          this.activeCycle = null
          this.phase = SquatPhase.READY_STANDING
        }
        break
      }

      default:
        break
    }

    return this.buildResult(
      readiness,
      descentRatio,
      kneeAngle,
      features.confidence,
      features.viewpoint,
      features.activeLeg,
      emittedEvent,
    )
  }
}
