import { describe, expect, it } from 'vitest'
import { computeSessionMetrics } from '../src/analytics/sessionMetrics'
import { DepthTier, RepOutcome, RepReasonCode, ViewpointKind, type RepAttemptRecord } from '../src/exercises/types'
import { en } from '../src/i18n/en'
import { ta } from '../src/i18n/ta'

function makeAttempt(
  seq: number,
  outcome: RepOutcome,
  reasonCode: RepReasonCode,
  durationMs: number,
): RepAttemptRecord {
  return {
    seq,
    outcome,
    reasonCode,
    depthTier: outcome === RepOutcome.ACCEPTED_REP ? DepthTier.PARALLEL : DepthTier.HALF,
    durationMs,
    minKneeAngleDeg: 95,
    minDescentRatio: 0.12,
    returnAngleDeg: 174,
    meanConfidence: 0.92,
    viewpoint: ViewpointKind.DIAGONAL,
    timestampMs: seq * 2000,
  }
}

function flatKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const out: string[] = []
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out.push(...flatKeys(v as Record<string, unknown>, full))
    } else {
      out.push(full)
    }
  }
  return out.sort()
}

describe('computeSessionMetrics', () => {
  it('excludes rejected and unscored attempts from valid-rep averages and extrema', () => {
    const attempts: RepAttemptRecord[] = [
      makeAttempt(1, RepOutcome.ACCEPTED_REP, RepReasonCode.VALID_PARALLEL, 2000),
      makeAttempt(2, RepOutcome.REJECTED_REP, RepReasonCode.INSUFFICIENT_DEPTH_HALF, 500),
      makeAttempt(3, RepOutcome.UNSCORED_TRACKING_LOSS, RepReasonCode.TRACKING_LOSS_ABORT, 9000),
      makeAttempt(4, RepOutcome.ACCEPTED_REP, RepReasonCode.VALID_BELOW_PARALLEL, 2200),
    ]
    const metrics = computeSessionMetrics(attempts)
    expect(metrics.validReps).toBe(2)
    expect(metrics.invalidReps).toBe(1)
    expect(metrics.unscoredCount).toBe(1)
    expect(metrics.avgValidDurationMs).toBe(2100)
    expect(metrics.fastestValidMs).toBe(2000)
    expect(metrics.slowestValidMs).toBe(2200)
    expect(metrics.tempoConsistencyPct).toBeGreaterThan(90)
  })

  it('returns null (never NaN) when zero valid reps were completed', () => {
    const metrics = computeSessionMetrics([
      makeAttempt(1, RepOutcome.REJECTED_REP, RepReasonCode.INSUFFICIENT_DEPTH_QUARTER, 900),
    ])
    expect(metrics.validReps).toBe(0)
    expect(metrics.invalidReps).toBe(1)
    expect(metrics.avgValidDurationMs).toBeNull()
    expect(metrics.fastestValidMs).toBeNull()
    expect(metrics.slowestValidMs).toBeNull()
    expect(metrics.tempoConsistencyPct).toBeNull()
  })
})

describe('i18n parity & official brand identity', () => {
  it('preserves exact official brand names OLIR / ஒளிர்', () => {
    expect(en.brandName).toBe('OLIR')
    expect(ta.brandName).toBe('ஒளிர்')
    expect(ta.scorecardTitle).toContain('ஒளிர்')
  })

  it('has 100% key parity between English and Tamil dictionaries', () => {
    expect(flatKeys(ta as unknown as Record<string, unknown>)).toEqual(
      flatKeys(en as unknown as Record<string, unknown>),
    )
  })
})
