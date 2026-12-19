import fs from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import {
  computeSessionMetrics,
  type StoredWorkoutSession,
} from '../src/analytics/sessionMetrics'
import {
  isExerciseModule,
  type ExerciseAttemptBase,
  type ExerciseEngineStep,
  type ExerciseModule,
  type ExerciseSequenceMeta,
  type LiveExerciseEngine,
} from '../src/exercises/contract'
import {
  createExerciseRegistry,
  defaultExerciseRegistry,
  ExerciseNotAvailableError,
} from '../src/exercises/registry'
import {
  isSquatMeasurements,
  squatExerciseModule,
  toSquatStepResult,
} from '../src/exercises/squat/squatExerciseModule'
import { DEFAULT_SQUAT_PROTOCOL } from '../src/exercises/squat/squatProtocol'
import { SquatStateMachine } from '../src/exercises/squat/squatStateMachine'
import {
  DistanceFeedback,
  ReadinessGateId,
  RepOutcome,
  ViewpointKind,
  WorkoutMode,
  type Point3D,
  type PoseFrameInput,
  type ReadinessEvaluation,
} from '../src/exercises/types'
import {
  createMemoryStorageAdapter,
  createSessionStore,
  type DraftWorkout,
} from '../src/storage/sessionStore'
import {
  analyzeUploadedPoseSequence,
  createEmptyTelemetry,
} from '../src/workout/uploadedVideoAnalyzer'
import {
  EMPTY_TELEMETRY,
  WorkoutSessionController,
} from '../src/workout/workoutSessionController'
import { SyntheticTimeline, buildPoseFrame } from './synthetic/squatGenerator'

interface SparseFixture {
  schemaVersion: number
  frameWidth: number
  frameHeight: number
  durationMs: number
  indices: number[]
  frames: {
    t: number
    luma: number
    lm: Record<string, [number, number, number, number]>
    wlm: Record<string, [number, number, number, number]>
  }[]
}

function expandSparsePose(sparse: Record<string, [number, number, number, number]>): Point3D[] {
  const arr: Point3D[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0,
  }))
  for (const [k, v] of Object.entries(sparse)) {
    arr[Number(k)] = { x: v[0], y: v[1], z: v[2], visibility: v[3] }
  }
  return arr
}

function loadFixture(relativePath: string): { raw: SparseFixture; frames: PoseFrameInput[] } {
  const raw: SparseFixture = JSON.parse(
    fs.readFileSync(new URL(relativePath, import.meta.url), 'utf8'),
  )
  const frames: PoseFrameInput[] = raw.frames.map((f) => {
    const lm = expandSparsePose(f.lm)
    return {
      timestampMs: f.t,
      landmarks: lm,
      worldLandmarks: expandSparsePose(f.wlm),
      allPosesLandmarks: [lm],
      frameLuma: f.luma,
      frameWidth: raw.frameWidth,
      frameHeight: raw.frameHeight,
    }
  })
  return { raw, frames }
}

function downsampleToGrid(frames: readonly PoseFrameInput[], fps: number): PoseFrameInput[] {
  const stepMs = 1000 / fps
  const out: PoseFrameInput[] = []
  let nextT = frames[0]?.timestampMs ?? 0
  let lastT = Number.NEGATIVE_INFINITY
  for (const f of frames) {
    if (f.timestampMs >= nextT && f.timestampMs > lastT) {
      out.push(f)
      lastT = f.timestampMs
      while (nextT <= f.timestampMs) nextT += stepMs
    }
  }
  return out
}

function makeReadyEvaluation(): ReadinessEvaluation {
  return {
    allPassed: true,
    gates: {
      [ReadinessGateId.PERSON_DETECTED]: true,
      [ReadinessGateId.FULL_BODY_FRAMED]: true,
      [ReadinessGateId.DISTANCE_OK]: true,
      [ReadinessGateId.CONFIDENCE_AND_LIGHTING_OK]: true,
      [ReadinessGateId.VIEWPOINT_SUITABLE]: true,
      [ReadinessGateId.SINGLE_ATHLETE_FOREGROUND]: true,
    },
    primaryBlockingGate: null,
    primaryPoseIndex: 0,
    bodyHeightRatio: 0.6,
    distanceFeedback: DistanceFeedback.OK,
    minCoreVisibility: 0.95,
    viewpoint: ViewpointKind.SIDE,
    lightingLow: false,
    secondPersonConflict: false,
    inFrameBounds: true,
  }
}

interface MockSitupBaseline {
  readonly groundTiltRad: number
}

interface MockSitupMeasurements {
  readonly trunkElevationDeg: number
}

interface MockSitupAttempt extends ExerciseAttemptBase {
  readonly reasonCode: 'VALID_SITUP' | 'PARTIAL_CRUNCH'
  readonly peakTrunkDeg: number
}

type MockSitupPhase = 'SUPINE_UNREADY' | 'SUPINE_READY' | 'CURLING'

interface MockSitupSummary {
  readonly validCount: number
  readonly maxTrunkDeg: number
}

function createMockSitupModule(): ExerciseModule<
  MockSitupMeasurements,
  MockSitupAttempt,
  MockSitupBaseline,
  MockSitupPhase,
  MockSitupSummary
> {
  const summarize = (attempts: readonly MockSitupAttempt[]): MockSitupSummary => ({
    validCount: attempts.filter((a) => a.outcome === RepOutcome.ACCEPTED_REP).length,
    maxTrunkDeg:
      attempts.length === 0 ? 0 : Math.max(...attempts.map((a) => a.peakTrunkDeg)),
  })

  return {
    id: 'situp',
    protocolVersion: 'situp-mock-v0.1',
    supportedModes: [WorkoutMode.UNLIMITED, WorkoutMode.TIMED_30, WorkoutMode.TIMED_60],
    createLiveEngine(): LiveExerciseEngine<
      MockSitupMeasurements,
      MockSitupAttempt,
      MockSitupBaseline,
      MockSitupPhase,
      MockSitupSummary
    > {
      let phase: MockSitupPhase = 'SUPINE_UNREADY'
      let baseline: MockSitupBaseline | null = null
      let history: MockSitupAttempt[] = []
      let validReps = 0
      let invalidReps = 0
      let unscoredCount = 0
      let seq = 0

      return {
        exerciseId: 'situp',
        protocolVersion: 'situp-mock-v0.1',
        update(
          frame: PoseFrameInput,
        ): ExerciseEngineStep<
          MockSitupMeasurements,
          MockSitupAttempt,
          MockSitupBaseline,
          MockSitupPhase
        > {
          // Synthetic nose Y encodes trunk elevation directly for contract testing only.
          const noseY = frame.landmarks[0]?.y ?? 0.5
          const trunkDeg = Math.round(Math.max(0, (0.6 - noseY) * 200))
          let event: MockSitupAttempt | null = null

          if (!baseline) {
            baseline = { groundTiltRad: 0.02 }
            phase = 'SUPINE_READY'
          } else if (phase === 'SUPINE_READY' && trunkDeg >= 30) {
            phase = 'CURLING'
          } else if (phase === 'CURLING' && trunkDeg < 15) {
            seq += 1
            const accepted = frame.landmarks[0]?.z === 0
            event = {
              seq,
              outcome: accepted ? RepOutcome.ACCEPTED_REP : RepOutcome.REJECTED_REP,
              reasonCode: accepted ? 'VALID_SITUP' : 'PARTIAL_CRUNCH',
              durationMs: 1200,
              meanConfidence: 0.94,
              timestampMs: frame.timestampMs,
              peakTrunkDeg: accepted ? 68 : 34,
            }
            history.push(event)
            if (accepted) validReps += 1
            else invalidReps += 1
            phase = 'SUPINE_READY'
          }

          return {
            exerciseId: 'situp',
            phase,
            isCalibrated: baseline !== null,
            calibrationProgress: baseline ? 1 : 0,
            baseline,
            cycleProgress: Math.min(1, trunkDeg / 65),
            counts: { validReps, invalidReps, unscoredCount },
            confidence: 0.94,
            readiness: makeReadyEvaluation(),
            trackingPausedReason: null,
            measurements: { trunkElevationDeg: trunkDeg },
            event,
          }
        },
        getPhase: () => phase,
        getBaseline: () => baseline,
        isCalibrated: () => baseline !== null,
        getCounts: () => ({ validReps, invalidReps, unscoredCount }),
        getHistory: () => history,
        getSummary: () => summarize(history),
        resetAll() {
          phase = 'SUPINE_UNREADY'
          baseline = null
          history = []
          validReps = 0
          invalidReps = 0
          unscoredCount = 0
          seq = 0
        },
        recalibrate() {
          phase = 'SUPINE_UNREADY'
          baseline = null
        },
        abortInFlightCycleOnPause() {
          if (phase === 'CURLING') phase = 'SUPINE_READY'
        },
      }
    },
    analyzeUploadedSequence(frames: readonly PoseFrameInput[], meta: ExerciseSequenceMeta) {
      return {
        report: {
          analysisStatus: 'COMPLETED',
          failureReason: null,
          calibrationMode: 'STANDING_LEAD_IN',
          videoDurationMs: meta.videoDurationMs,
          processedFrames: frames.length,
          poseDetectedFrames: frames.length,
          trackingAvailabilityPct: frames.length > 0 ? 100 : 0,
          openingPartialSkipped: false,
          fileName: meta.fileName,
        },
        attempts: [],
        baseline: { groundTiltRad: 0.02 },
        summary: summarize([]),
      }
    },
  }
}

describe('Phase 2 — Shared ExerciseModule contract & thin squat adapter', () => {
  it('1. exposes pure domain metadata and keeps contract.ts free of presentation & squat imports', () => {
    expect(isExerciseModule(squatExerciseModule)).toBe(true)
    expect(squatExerciseModule.id).toBe('squat')
    expect(squatExerciseModule.protocolVersion).toBe(DEFAULT_SQUAT_PROTOCOL.version)
    expect(squatExerciseModule.supportedModes).toEqual([
      WorkoutMode.UNLIMITED,
      WorkoutMode.TIMED_30,
      WorkoutMode.TIMED_60,
    ])

    const engine = squatExerciseModule.createLiveEngine()
    const step = engine.update(buildPoseFrame({ timestampMs: 0, depthFraction: 0 }))
    expect(step.exerciseId).toBe('squat')
    expect(typeof step.phase).toBe('string')
    expect(typeof step.cycleProgress).toBe('number')
    expect(isSquatMeasurements(step.measurements)).toBe(true)
    // Pure numeric/domain output only: no hex colour strings, no React elements, no formatted units.
    const serialized = JSON.stringify(step)
    expect(serialized).not.toMatch(/#[0-9a-fA-F]{6}\b/)
    expect(serialized).not.toContain('$$typeof')
    expect(serialized).not.toMatch(/\d+°|\d+\s*cm\b/)

    const contractSrc = fs.readFileSync(
      new URL('../src/exercises/contract.ts', import.meta.url),
      'utf8',
    )
    expect(contractSrc).not.toMatch(/from\s+['"]react['"]/)
    expect(contractSrc).not.toMatch(/from\s+['"]\.\.\/ui\//)
    expect(contractSrc).not.toMatch(/from\s+['"]\.\.\/i18n\//)
    expect(contractSrc).not.toMatch(/from\s+['"]\.\/squat\//)
  })

  it('2. proves exact Case A (frontal 15 FPS) equivalence for both uploaded analysis and frame-by-frame live replay', () => {
    const caseA = loadFixture('./fixtures/frontalSixSquats15fps.json')
    const meta = {
      fileName: 'case-a.json',
      videoDurationMs: caseA.raw.durationMs,
      telemetry: createEmptyTelemetry(),
    }

    const directUpload = analyzeUploadedPoseSequence(caseA.frames, meta, DEFAULT_SQUAT_PROTOCOL)
    const adapterUpload = squatExerciseModule.analyzeUploadedSequence(caseA.frames, meta)

    expect(adapterUpload.report).toEqual(directUpload.report)
    expect(adapterUpload.baseline).toEqual(directUpload.baseline)
    expect(adapterUpload.attempts).toEqual(directUpload.attempts)
    expect(adapterUpload.attempts).toHaveLength(6)
    expect(adapterUpload.summary).toEqual(computeSessionMetrics(directUpload.attempts))

    const directFsm = new SquatStateMachine(DEFAULT_SQUAT_PROTOCOL)
    const adapterEngine = squatExerciseModule.createLiveEngine()
    for (const frame of caseA.frames) {
      const directStep = directFsm.update(frame)
      const adapterStep = adapterEngine.update(frame)
      expect(toSquatStepResult(adapterStep)).toEqual(directStep)
    }

    expect(adapterEngine.getBaseline()).toEqual(directFsm.getBaseline())
    expect(adapterEngine.getCounts()).toEqual(directFsm.getCounts())
    expect(adapterEngine.getPhase()).toBe(directFsm.getPhase())
    expect(adapterEngine.getHistory()).toEqual(directFsm.getHistory())
    expect(adapterEngine.getSummary()).toEqual(computeSessionMetrics(directFsm.getHistory()))
  })

  it('3. proves exact Case B (portrait VFR 7-squat) equivalence across native VFR, 30 FPS, 15 FPS, and live replay', () => {
    const caseB = loadFixture('./fixtures/portraitBorderlineSevenSquatsVfr.json')
    const variants = [
      { label: 'native-vfr', frames: caseB.frames, expectedAttempts: 7 },
      { label: '30fps', frames: downsampleToGrid(caseB.frames, 30), expectedAttempts: 7 },
      { label: '15fps', frames: downsampleToGrid(caseB.frames, 15), expectedAttempts: 6 },
    ]

    for (const v of variants) {
      const meta = {
        fileName: `case-b-${v.label}.json`,
        videoDurationMs: caseB.raw.durationMs,
        telemetry: createEmptyTelemetry(),
      }
      const directUpload = analyzeUploadedPoseSequence(v.frames, meta, DEFAULT_SQUAT_PROTOCOL)
      const adapterUpload = squatExerciseModule.analyzeUploadedSequence(v.frames, meta)

      expect(adapterUpload.report).toEqual(directUpload.report)
      expect(adapterUpload.baseline).toEqual(directUpload.baseline)
      expect(adapterUpload.attempts).toEqual(directUpload.attempts)
      expect(adapterUpload.attempts).toHaveLength(v.expectedAttempts)
      expect(adapterUpload.summary).toEqual(computeSessionMetrics(directUpload.attempts))
    }

    const directFsm = new SquatStateMachine(DEFAULT_SQUAT_PROTOCOL)
    const adapterEngine = squatExerciseModule.createLiveEngine()
    for (const frame of caseB.frames) {
      const directStep = directFsm.update(frame)
      const adapterStep = adapterEngine.update(frame)
      expect(toSquatStepResult(adapterStep)).toEqual(directStep)
    }
    expect(adapterEngine.getCounts()).toEqual(directFsm.getCounts())
    expect(adapterEngine.getHistory()).toEqual(directFsm.getHistory())
  })

  it('4. proves lockstep calibration, counts, rejections, evidence timestamps, recalibrate, pause-abort, and reset equivalence', () => {
    const tl = new SyntheticTimeline(30)
      .stand(1000)
      .squat(0.96, 1750) // valid parallel
      .stand(400)
      .squat(0.5, 1450) // rejected half
      .stand(400)
      .segment(0, 1.05, 800) // incomplete ascent bounce
      .segment(1.05, 0.42, 480)
      .segment(0.42, 1.05, 480)
      .segment(1.05, 0, 800)
      .stand(400)
      .segment(0, 0.9, 600) // short tracking dropout (bridged)
      .customFrames(8, (_i, ts) =>
        buildPoseFrame({ timestampMs: ts, depthFraction: 0.95, leftVis: 0.1, rightVis: 0.1 }),
      )
      .segment(0.95, 0, 750)
      .stand(400)

    const directFsm = new SquatStateMachine(DEFAULT_SQUAT_PROTOCOL)
    const adapterEngine = squatExerciseModule.createLiveEngine()

    for (const frame of tl.frames) {
      expect(toSquatStepResult(adapterEngine.update(frame))).toEqual(directFsm.update(frame))
    }

    // Recalibrate preserves counts/history while clearing baseline.
    directFsm.recalibrate()
    adapterEngine.recalibrate()
    expect(adapterEngine.getBaseline()).toEqual(directFsm.getBaseline())
    expect(adapterEngine.getCounts()).toEqual(directFsm.getCounts())
    expect(adapterEngine.getHistory()).toEqual(directFsm.getHistory())
    expect(adapterEngine.isCalibrated()).toBe(false)

    // Re-calibrate, perform valid below-parallel squat, then abort mid-descent on pause.
    const postRecalib = new SyntheticTimeline(30)
      .stand(1000)
      .squat(1.1, 1800)
      .stand(400)
      .segment(0, 0.95, 650)

    let offsetTs = tl.frames[tl.frames.length - 1].timestampMs + 500
    for (const frame of postRecalib.frames) {
      const shifted = { ...frame, timestampMs: frame.timestampMs + offsetTs }
      expect(toSquatStepResult(adapterEngine.update(shifted))).toEqual(directFsm.update(shifted))
    }

    directFsm.abortInFlightCycleOnPause()
    adapterEngine.abortInFlightCycleOnPause()
    expect(adapterEngine.getPhase()).toBe(directFsm.getPhase())
    expect(adapterEngine.getCounts()).toEqual(directFsm.getCounts())

    // Post-resume valid rep.
    const postResume = new SyntheticTimeline(30).stand(450).squat(1.06, 1750).stand(400)
    offsetTs += postRecalib.frames[postRecalib.frames.length - 1].timestampMs + 500
    for (const frame of postResume.frames) {
      const shifted = { ...frame, timestampMs: frame.timestampMs + offsetTs }
      expect(toSquatStepResult(adapterEngine.update(shifted))).toEqual(directFsm.update(shifted))
    }
    expect(adapterEngine.getHistory()).toEqual(directFsm.getHistory())
    expect(adapterEngine.getSummary()).toEqual(computeSessionMetrics(directFsm.getHistory()))

    // Full reset clears everything cleanly.
    directFsm.resetAll()
    adapterEngine.resetAll()
    expect(adapterEngine.getBaseline()).toBeNull()
    expect(adapterEngine.isCalibrated()).toBe(false)
    expect(adapterEngine.getCounts()).toEqual({ validReps: 0, invalidReps: 0, unscoredCount: 0 })
    expect(adapterEngine.getHistory()).toHaveLength(0)
    expect(adapterEngine.getPhase()).toBe(directFsm.getPhase())
  })

  it('5. runs an independent non-squat module through WorkoutSessionController and preserves legacy squat storage compatibility', async () => {
    const adapter = createMemoryStorageAdapter()
    const store = createSessionStore(adapter)
    const mockSitup = createMockSitupModule()
    const controller = new WorkoutSessionController<
      MockSitupMeasurements,
      MockSitupAttempt,
      MockSitupBaseline,
      MockSitupPhase,
      MockSitupSummary
    >(store, mockSitup)

    expect(controller.getExerciseId()).toBe('situp')
    expect(controller.getProtocolVersion()).toBe('situp-mock-v0.1')

    // Switching idle -> situp -> idle succeeds; switching mid-session is refused.
    expect(controller.setExerciseModule(mockSitup)).toBe(true)

    const makeSitupFrame = (timestampMs: number, noseY: number, z = 0): PoseFrameInput => {
      const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }))
      lm[0] = { x: 0.5, y: noseY, z, visibility: 0.95 }
      return { timestampMs, landmarks: lm, allPosesLandmarks: [lm], frameLuma: 120 }
    }

    let wallMs = 1_700_000_000_000
    let perfMs = 1_000
    controller.startSession('webcam', WorkoutMode.UNLIMITED, wallMs, perfMs)
    expect(controller.setExerciseModule(mockSitup)).toBe(false)

    const epoch = controller.getState().frameEpoch
    // Calibrate -> 1 valid sit-up -> 1 partial crunch.
    controller.processPoseFrame(makeSitupFrame(perfMs, 0.6), epoch, wallMs, perfMs, EMPTY_TELEMETRY)
    controller.processPoseFrame(
      makeSitupFrame((perfMs += 500), 0.25, 0),
      epoch,
      (wallMs += 500),
      perfMs,
      EMPTY_TELEMETRY,
    )
    controller.processPoseFrame(
      makeSitupFrame((perfMs += 500), 0.58, 0),
      epoch,
      (wallMs += 500),
      perfMs,
      EMPTY_TELEMETRY,
    )
    controller.processPoseFrame(
      makeSitupFrame((perfMs += 500), 0.4, 1),
      epoch,
      (wallMs += 500),
      perfMs,
      EMPTY_TELEMETRY,
    )
    controller.processPoseFrame(
      makeSitupFrame((perfMs += 500), 0.58, 1),
      epoch,
      (wallMs += 500),
      perfMs,
      EMPTY_TELEMETRY,
    )

    const mid = controller.getState()
    expect(mid.exerciseId).toBe('situp')
    expect(mid.protocolVersion).toBe('situp-mock-v0.1')
    expect(mid.isCalibrated).toBe(true)
    expect(mid.validReps).toBe(1)
    expect(mid.invalidReps).toBe(1)
    expect(mid.kneeAngleDeg).toBeNull()
    expect(mid.descentRatio).toBeNull()
    expect(mid.attempts[0].peakTrunkDeg).toBe(68)
    expect(mid.attempts[1].peakTrunkDeg).toBe(34)

    // Draft preserves situp exerciseId & protocolVersion on recovery.
    const savedDraft = await store.loadDraft()
    expect(savedDraft?.exerciseId).toBe('situp')
    expect(savedDraft?.protocolVersion).toBe('situp-mock-v0.1')

    const recovered = await store.recoverDraftToSession({
      athleteName: 'Ananya',
      language: 'en',
      protocolVersion: 'fallback-v0',
      fallbackTelemetry: EMPTY_TELEMETRY,
    })
    expect(recovered?.exerciseId).toBe('situp')
    expect(recovered?.protocolVersion).toBe('situp-mock-v0.1')

    // Finish persists exerciseId cleanly.
    const finished = await controller.finishSession({
      athleteName: 'Ananya',
      language: 'ta',
      nowWallMs: (wallMs += 200),
      nowPerfMs: (perfMs += 200),
    })
    expect(finished?.exerciseId).toBe('situp')
    expect(finished?.metrics.validReps).toBe(1)
    expect(finished?.metrics.invalidReps).toBe(1)

    // Legacy saved squat session missing exerciseId normalizes cleanly to 'squat'.
    const legacyAdapter = createMemoryStorageAdapter()
    const legacyStore = createSessionStore(legacyAdapter)
    const rawLegacySession = {
      sessionId: 'legacy-no-ex-id',
      athleteName: 'Karthik',
      protocolVersion: DEFAULT_SQUAT_PROTOCOL.version,
      mode: WorkoutMode.UNLIMITED,
      source: 'webcam',
      startedAtIso: '2026-12-18T10:00:00.000Z',
      endedAtIso: '2026-12-18T10:01:00.000Z',
      workoutDurationMs: 60_000,
      verificationStatus: 'LIVE_VERIFIED',
      syncState: 'SAVED_LOCAL',
      dataProvenance: 'MEASURED',
      attempts: [],
      metrics: computeSessionMetrics([]),
      telemetry: EMPTY_TELEMETRY,
      language: 'en',
    } as unknown as StoredWorkoutSession
    await legacyStore.saveSession(rawLegacySession)
    const listed = await legacyStore.listSessions()
    expect(listed[0].exerciseId).toBe('squat')

    // Legacy draft missing exerciseId recovers cleanly as 'squat'.
    const rawLegacyDraft = {
      id: 'active_draft',
      sessionId: 'legacy-draft-1',
      runGeneration: 1,
      mode: WorkoutMode.UNLIMITED,
      source: 'webcam',
      startedAtIso: '2026-12-18T10:00:00.000Z',
      elapsedActiveMs: 4000,
      attempts: [
        {
          seq: 1,
          outcome: RepOutcome.ACCEPTED_REP,
          reasonCode: 'VALID_PARALLEL',
          depthTier: 'parallel',
          durationMs: 1800,
          minKneeAngleDeg: 95,
          minDescentRatio: 0.14,
          returnAngleDeg: 174,
          meanConfidence: 0.92,
          viewpoint: 'diagonal',
          timestampMs: 2500,
        },
      ],
      updatedAtIso: '2026-12-18T10:00:04.000Z',
    } as unknown as DraftWorkout
    await legacyStore.saveDraft(rawLegacyDraft)
    const legacyRecovered = await legacyStore.recoverDraftToSession({
      athleteName: 'Karthik',
      language: 'en',
      protocolVersion: DEFAULT_SQUAT_PROTOCOL.version,
      fallbackTelemetry: EMPTY_TELEMETRY,
    })
    expect(legacyRecovered?.exerciseId).toBe('squat')
  })

  it('6. lazily loads modules via dynamic registry, deduplicates concurrent loads, retries transient errors, and has zero static module imports', async () => {
    const entries = defaultExerciseRegistry.listExercises()
    expect(entries.map((e) => `${e.id}:${e.available}`)).toEqual([
      'squat:true',
      'situp:true',
      'vertical_jump:true',
      'short_run:false',
    ])
    expect(defaultExerciseRegistry.isAvailable('squat')).toBe(true)
    expect(defaultExerciseRegistry.isAvailable('situp')).toBe(true)
    expect(defaultExerciseRegistry.isAvailable('vertical_jump')).toBe(true)
    expect(defaultExerciseRegistry.isAvailable('short_run')).toBe(false)

    const loadedSquat = await defaultExerciseRegistry.load('squat')
    expect(loadedSquat).toBe(squatExerciseModule)

    const loadedSitup = await defaultExerciseRegistry.load('situp')
    expect(loadedSitup.id).toBe('situp')

    const loadedVJump = await defaultExerciseRegistry.load('vertical_jump')
    expect(loadedVJump.id).toBe('vertical_jump')

    await expect(defaultExerciseRegistry.load('short_run')).rejects.toBeInstanceOf(
      ExerciseNotAvailableError,
    )

    // Spy registry: proves lazy loading, single-flight dedup, and retry after failure.
    const mockSitup = createMockSitupModule()
    let failOnce = true
    const situpLoader = vi.fn(async () => {
      if (failOnce) {
        failOnce = false
        throw new Error('transient chunk fetch failure')
      }
      return mockSitup
    })
    const squatLoader = vi.fn(async () => squatExerciseModule)
    const spyRegistry = createExerciseRegistry([
      {
        id: 'squat',
        supportedModes: [WorkoutMode.UNLIMITED],
        available: true,
        loader: squatLoader,
      },
      {
        id: 'situp',
        supportedModes: [WorkoutMode.UNLIMITED],
        available: true,
        loader: situpLoader,
      },
    ])

    // Listing and loading squat must never trigger situp loader.
    spyRegistry.listExercises()
    expect(situpLoader).not.toHaveBeenCalled()
    await spyRegistry.load('squat')
    expect(squatLoader).toHaveBeenCalledTimes(1)
    expect(situpLoader).not.toHaveBeenCalled()

    // First situp attempt fails transiently -> cache cleared -> retry succeeds once for concurrent callers.
    await expect(spyRegistry.load('situp')).rejects.toThrow('transient chunk fetch failure')
    const [r1, r2] = await Promise.all([spyRegistry.load('situp'), spyRegistry.load('situp')])
    expect(r1).toBe(mockSitup)
    expect(r2).toBe(mockSitup)
    expect(situpLoader).toHaveBeenCalledTimes(2)

    const registrySrc = fs.readFileSync(
      new URL('../src/exercises/registry.ts', import.meta.url),
      'utf8',
    )
    expect(registrySrc).not.toMatch(/^import\s+.*from\s+['"]\.\/squat\//m)
    expect(registrySrc).not.toMatch(/^import\s+.*from\s+['"]\.\/situp\//m)
    expect(registrySrc).not.toMatch(/^import\s+.*from\s+['"]\.\/verticalJump\//m)
    expect(registrySrc).toContain("import('./squat/squatExerciseModule')")
    expect(registrySrc).toContain("import('./situp/situpExerciseModule')")
    expect(registrySrc).toContain("import('./verticalJump/verticalJumpExerciseModule')")
  })
})
