import { CuePriority, type CoachingCueId } from './phraseCatalog'

export interface CueProposal {
  cueId: CoachingCueId
  priority: CuePriority
  timestampMs: number
  isFormCorrection?: boolean
  forceSpeak?: boolean
}

export interface ArbitratedCue {
  cueId: CoachingCueId
  priority: CuePriority
  shouldSpeak: boolean
  issuedAtMs: number
}

/**
 * Priority-arbitrated, non-repetitive coaching gate (REQ-023).
 * Suppresses form corrections during low confidence and throttles identical
 * cues so athletes hear calm, actionable instructions rather than spam.
 */
export class CoachingArbiter {
  private readonly formCooldownMs: number
  private readonly sameCueCooldownMs: number
  private lastFormCueMs: number
  private lastCueTimes: Map<CoachingCueId, number>
  private activeCue: ArbitratedCue | null

  constructor(formCooldownMs = 2600, sameCueCooldownMs = 5500) {
    this.formCooldownMs = formCooldownMs
    this.sameCueCooldownMs = sameCueCooldownMs
    this.lastFormCueMs = Number.NEGATIVE_INFINITY
    this.lastCueTimes = new Map()
    this.activeCue = null
  }

  reset(): void {
    this.lastFormCueMs = Number.NEGATIVE_INFINITY
    this.lastCueTimes.clear()
    this.activeCue = null
  }

  getActiveCue(): ArbitratedCue | null {
    return this.activeCue
  }

  evaluate(
    proposal: CueProposal,
    context: { trackingConfident: boolean },
  ): ArbitratedCue | null {
    // Never issue a form correction when confidence is too low to justify it.
    if (proposal.isFormCorrection && !context.trackingConfident) {
      return null
    }

    const lastSame = this.lastCueTimes.get(proposal.cueId) ?? Number.NEGATIVE_INFINITY
    const bypassCooldown = proposal.priority >= CuePriority.COUNTDOWN || Boolean(proposal.forceSpeak)

    if (!bypassCooldown) {
      if (proposal.timestampMs - lastSame < this.sameCueCooldownMs) {
        return null
      }
      if (
        proposal.isFormCorrection &&
        proposal.timestampMs - this.lastFormCueMs < this.formCooldownMs
      ) {
        return null
      }
      if (
        this.activeCue &&
        proposal.priority < this.activeCue.priority &&
        proposal.timestampMs - this.activeCue.issuedAtMs < 1800
      ) {
        return null
      }
    }

    const cue: ArbitratedCue = {
      cueId: proposal.cueId,
      priority: proposal.priority,
      shouldSpeak: true,
      issuedAtMs: proposal.timestampMs,
    }
    this.activeCue = cue
    this.lastCueTimes.set(proposal.cueId, proposal.timestampMs)
    if (proposal.isFormCorrection) {
      this.lastFormCueMs = proposal.timestampMs
    }
    return cue
  }
}
