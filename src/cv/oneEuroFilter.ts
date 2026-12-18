function smoothingFactor(dtSec: number, cutoffHz: number): number {
  const r = 2 * Math.PI * cutoffHz * dtSec
  return r / (r + 1)
}

/**
 * Causal velocity-adaptive One Euro Filter (Casiez et al., CHI 2012).
 * Dampens low-velocity standing/bottom jitter while expanding bandwidth
 * during rapid squat descents/ascents to preserve peak depth without lookahead lag.
 */
export class OneEuroFilter {
  private readonly minCutoff: number
  private readonly beta: number
  private readonly dCutoff: number
  private lastTimestampMs: number | null
  private lastRaw: number | null
  private lastFiltered: number | null
  private lastDerivative: number

  constructor(minCutoff = 1.3, beta = 0.035, dCutoff = 1.0) {
    this.minCutoff = minCutoff
    this.beta = beta
    this.dCutoff = dCutoff
    this.lastTimestampMs = null
    this.lastRaw = null
    this.lastFiltered = null
    this.lastDerivative = 0
  }

  filter(value: number, timestampMs: number): number {
    if (!Number.isFinite(value) || !Number.isFinite(timestampMs)) {
      return this.lastFiltered ?? value
    }

    if (
      this.lastTimestampMs === null ||
      this.lastRaw === null ||
      this.lastFiltered === null
    ) {
      this.lastTimestampMs = timestampMs
      this.lastRaw = value
      this.lastFiltered = value
      this.lastDerivative = 0
      return value
    }

    const dtSec = (timestampMs - this.lastTimestampMs) / 1000
    if (dtSec <= 0 || dtSec > 1.0) {
      // Reset cleanly after timestamp discontinuity or long pause.
      this.lastTimestampMs = timestampMs
      this.lastRaw = value
      this.lastFiltered = value
      this.lastDerivative = 0
      return value
    }

    const rawDerivative = (value - this.lastRaw) / dtSec
    const dAlpha = smoothingFactor(dtSec, this.dCutoff)
    const filteredDerivative =
      dAlpha * rawDerivative + (1 - dAlpha) * this.lastDerivative

    const adaptiveCutoff = this.minCutoff + this.beta * Math.abs(filteredDerivative)
    const alpha = smoothingFactor(dtSec, adaptiveCutoff)
    const filteredValue = alpha * value + (1 - alpha) * this.lastFiltered

    this.lastTimestampMs = timestampMs
    this.lastRaw = value
    this.lastFiltered = filteredValue
    this.lastDerivative = filteredDerivative
    return filteredValue
  }

  reset(): void {
    this.lastTimestampMs = null
    this.lastRaw = null
    this.lastFiltered = null
    this.lastDerivative = 0
  }
}
