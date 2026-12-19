import { describe, expect, it } from 'vitest'
import { SquatStateMachine } from '../src/exercises/squat/squatStateMachine'
import {
  RepOutcome,
  RepReasonCode,
  SquatPhase,
  type RepAttemptRecord,
} from '../src/exercises/types'
import { buildPoseFrame, SyntheticTimeline } from './synthetic/squatGenerator'

function runSequence(timeline: SyntheticTimeline): {
  fsm: SquatStateMachine
  events: RepAttemptRecord[]
} {
  const fsm = new SquatStateMachine()
  const events: RepAttemptRecord[] = []
  for (const frame of timeline.frames) {
    const step = fsm.update(frame)
    if (step.event) events.push(step.event)
  }
  return { fsm, events }
}

describe('SquatStateMachine — 12 core scenarios', () => {
  it('1. accepts 5 complete diagonal parallel and below-parallel squats', () => {
    const tl = new SyntheticTimeline(30)
      .stand(1000, { view: 'diagonal' })
      .squat(1.0, 2000, { view: 'diagonal' })
      .stand(400, { view: 'diagonal' })
      .squat(1.15, 2200, { view: 'diagonal' })
      .stand(400, { view: 'diagonal' })
      .squat(1.05, 1900, { view: 'diagonal' })
      .stand(400, { view: 'diagonal' })
      .squat(1.0, 2100, { view: 'diagonal' })
      .stand(400, { view: 'diagonal' })
      .squat(1.12, 2000, { view: 'diagonal' })
      .stand(500, { view: 'diagonal' })

    const { fsm, events } = runSequence(tl)
    expect(fsm.getCounts().validReps).toBe(5)
    expect(fsm.getCounts().invalidReps).toBe(0)
    expect(events.every((e) => e.outcome === RepOutcome.ACCEPTED_REP)).toBe(true)
    expect(events.some((e) => e.reasonCode === RepReasonCode.VALID_BELOW_PARALLEL)).toBe(true)
  })

  it('1b. accepts complete frontal (0 deg) parallel squats without 2D collapse', () => {
    const tl = new SyntheticTimeline(30)
      .stand(1000, { view: 'frontal' })
      .squat(1.05, 2000, { view: 'frontal' })
      .stand(500, { view: 'frontal' })
      .squat(1.1, 2000, { view: 'frontal' })
      .stand(500, { view: 'frontal' })

    const { fsm } = runSequence(tl)
    expect(fsm.getCounts().validReps).toBe(2)
    expect(fsm.getCounts().invalidReps).toBe(0)
  })

  it('2. rejects half squats with INSUFFICIENT_DEPTH_HALF', () => {
    const tl = new SyntheticTimeline(30)
      .stand(1000, { view: 'diagonal' })
      .squat(0.5, 1800, { view: 'diagonal' })
      .stand(500, { view: 'diagonal' })
      .squat(0.55, 1800, { view: 'diagonal' })
      .stand(500, { view: 'diagonal' })

    const { fsm, events } = runSequence(tl)
    expect(fsm.getCounts().validReps).toBe(0)
    expect(fsm.getCounts().invalidReps).toBe(2)
    expect(events.every((e) => e.reasonCode === RepReasonCode.INSUFFICIENT_DEPTH_HALF)).toBe(true)
  })

  it('3. rejects quarter squats with INSUFFICIENT_DEPTH_QUARTER', () => {
    const tl = new SyntheticTimeline(30)
      .stand(1000, { view: 'diagonal' })
      .squat(0.28, 1600, { view: 'diagonal' })
      .stand(500, { view: 'diagonal' })

    const { fsm, events } = runSequence(tl)
    expect(fsm.getCounts().validReps).toBe(0)
    expect(fsm.getCounts().invalidReps).toBe(1)
    expect(events[0].reasonCode).toBe(RepReasonCode.INSUFFICIENT_DEPTH_QUARTER)
  })

  it('4. ignores tiny standing micro-shifts without counting valid or invalid reps', () => {
    const tl = new SyntheticTimeline(30)
      .stand(1000, { view: 'diagonal' })
      .squat(0.08, 1200, { view: 'diagonal' })
      .stand(400, { view: 'diagonal' })

    const { fsm } = runSequence(tl)
    expect(fsm.getCounts().validReps).toBe(0)
    expect(fsm.getCounts().invalidReps).toBe(0)
  })

  it('5. rejects bottom-bounce / incomplete ascent and requires standing re-arm before next rep', () => {
    const tl = new SyntheticTimeline(30)
      .stand(1000, { view: 'diagonal' })
      .segment(0, 1.05, 900, { view: 'diagonal' })
      .segment(1.05, 0.45, 500, { view: 'diagonal' }) // incomplete ascent!
      .segment(0.45, 1.05, 500, { view: 'diagonal' }) // re-descent bounce!
      .segment(1.05, 0, 900, { view: 'diagonal' })
      .stand(500, { view: 'diagonal' })
      .squat(1.05, 1800, { view: 'diagonal' })
      .stand(400, { view: 'diagonal' })

    const { fsm, events } = runSequence(tl)
    expect(fsm.getCounts().invalidReps).toBe(1)
    expect(events.some((e) => e.reasonCode === RepReasonCode.INCOMPLETE_ASCENT)).toBe(true)
    expect(fsm.getCounts().validReps).toBe(1)
  })

  it('6. accepts complete fast squats with FAST_TEMPO coaching note and leaves implausible glitches unscored', () => {
    const fast = new SyntheticTimeline(30)
      .stand(1000, { view: 'diagonal' })
      .squat(1.05, 520, { view: 'diagonal', holdBottomMs: 80 })
      .stand(400, { view: 'diagonal' })

    const fastRes = runSequence(fast)
    expect(fastRes.fsm.getCounts().validReps).toBe(1)
    expect(fastRes.fsm.getCounts().invalidReps).toBe(0)
    expect(fastRes.events[0].outcome).toBe(RepOutcome.ACCEPTED_REP)
    expect(fastRes.events[0].tempoNote).toBe('FAST_TEMPO')

    const glitch = new SyntheticTimeline(30)
      .stand(1000, { view: 'diagonal' })
      .customFrames(1, (_i, ts) => buildPoseFrame({ timestampMs: ts, depthFraction: 1.05 }))
      .customFrames(1, (_i, ts) => buildPoseFrame({ timestampMs: ts, depthFraction: 1.05 }))
      .stand(400, { view: 'diagonal' })

    const glitchRes = runSequence(glitch)
    expect(glitchRes.fsm.getCounts().validReps).toBe(0)
    expect(glitchRes.fsm.getCounts().invalidReps).toBe(0)
    expect(glitchRes.fsm.getCounts().unscoredCount).toBe(1)
    expect(glitchRes.events[0].outcome).toBe(RepOutcome.UNSCORED_TRACKING_LOSS)
  })

  it('7. bridges brief tracking dropout (<=450ms) and aborts prolonged dropout (>450ms) as UNSCORED', () => {
    // Brief 233ms dropout mid-squat should bridge cleanly and still count the valid rep.
    const brief = new SyntheticTimeline(30)
      .stand(1000, { view: 'diagonal' })
      .segment(0, 1.05, 900, { view: 'diagonal' })
      .customFrames(7, (_i, ts) =>
        buildPoseFrame({ timestampMs: ts, depthFraction: 1.05, leftVis: 0.2, rightVis: 0.2 }),
      )
      .segment(1.05, 0, 900, { view: 'diagonal' })
      .stand(500, { view: 'diagonal' })

    const resBrief = runSequence(brief)
    expect(resBrief.fsm.getCounts().validReps).toBe(1)
    expect(resBrief.fsm.getCounts().invalidReps).toBe(0)
    expect(resBrief.fsm.getCounts().unscoredCount).toBe(0)

    // Prolonged 700ms dropout mid-squat must abort unscored — NEVER penalised as rejected!
    const longDrop = new SyntheticTimeline(30)
      .stand(1000, { view: 'diagonal' })
      .segment(0, 1.05, 900, { view: 'diagonal' })
      .customFrames(21, (_i, ts) =>
        buildPoseFrame({ timestampMs: ts, depthFraction: 1.05, leftVis: 0.15, rightVis: 0.15 }),
      )
      .stand(500, { view: 'diagonal' })

    const resLong = runSequence(longDrop)
    expect(resLong.fsm.getCounts().validReps).toBe(0)
    expect(resLong.fsm.getCounts().invalidReps).toBe(0)
    expect(resLong.fsm.getCounts().unscoredCount).toBe(1)
    expect(resLong.events[0].outcome).toBe(RepOutcome.UNSCORED_TRACKING_LOSS)
    expect(resLong.events[0].reasonCode).toBe(RepReasonCode.TRACKING_LOSS_ABORT)
  })

  it('8. pauses on athlete moving out of frame and recovers cleanly without phantom counts', () => {
    const tl = new SyntheticTimeline(30)
      .stand(1000, { view: 'diagonal' })
      .squat(1.05, 1900, { view: 'diagonal' })
      .stand(300, { view: 'diagonal' })
      .customFrames(22, (_i, ts) =>
        buildPoseFrame({ timestampMs: ts, depthFraction: 0, offsetX: 1.15 }),
      )
      .stand(500, { view: 'diagonal' })
      .squat(1.05, 1900, { view: 'diagonal' })
      .stand(500, { view: 'diagonal' })

    const { fsm } = runSequence(tl)
    expect(fsm.getCounts().validReps).toBe(2)
    expect(fsm.getCounts().invalidReps).toBe(0)
    expect(fsm.getPhase()).toBe(SquatPhase.READY_STANDING)
  })

  it('9. accepts both fast (950ms) and slow (5500ms) controlled valid squats', () => {
    const tl = new SyntheticTimeline(30)
      .stand(1000, { view: 'diagonal' })
      .squat(1.05, 1000, { view: 'diagonal', holdBottomMs: 100 })
      .stand(500, { view: 'diagonal' })
      .squat(1.05, 5500, { view: 'diagonal', holdBottomMs: 400 })
      .stand(500, { view: 'diagonal' })

    const { fsm } = runSequence(tl)
    expect(fsm.getCounts().validReps).toBe(2)
    expect(fsm.getCounts().invalidReps).toBe(0)
  })

  it('10. calibrates across varied body heights / camera distances', () => {
    for (const scale of [0.72, 1.0, 1.2]) {
      const tl = new SyntheticTimeline(30)
        .stand(1000, { view: 'diagonal', scale, offsetY: 0.88 })
        .squat(1.05, 2000, { view: 'diagonal', scale, offsetY: 0.88 })
        .stand(500, { view: 'diagonal', scale, offsetY: 0.88 })

      const { fsm } = runSequence(tl)
      expect(fsm.getCounts().validReps).toBe(1)
    }
  })

  it('11. handles 90-degree side view with far-leg occlusion cleanly', () => {
    const tl = new SyntheticTimeline(30)
      .stand(1000, { view: 'side', leftVis: 0.96, rightVis: 0.2 })
      .squat(1.05, 2000, { view: 'side', leftVis: 0.96, rightVis: 0.2 })
      .stand(500, { view: 'side', leftVis: 0.96, rightVis: 0.2 })

    const { fsm } = runSequence(tl)
    expect(fsm.getCounts().validReps).toBe(1)
    expect(fsm.getCounts().invalidReps).toBe(0)
  })
})
