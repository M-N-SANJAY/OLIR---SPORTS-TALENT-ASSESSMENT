import { VerificationStatus } from '../exercises/types'

export interface ContinuitySnapshot {
  source: 'webcam' | 'local_video'
  activeElapsedMs: number
  wallElapsedMs: number
  pausedTotalMs: number
  tabHiddenCount: number
  streamDisconnected: boolean
}

/**
 * Proportionate non-accusatory verification status classifier (REQ-040).
 * Compares active (unpaused) workout duration against wall elapsed time minus
 * recorded pause duration so legitimate pauses are never flagged as tampering.
 * Hardware glitches, camera dropouts, lighting loss, and low confidence are
 * NEVER classified as cheating or fraud.
 */
export function resolveVerificationStatus(snapshot: ContinuitySnapshot): VerificationStatus {
  if (snapshot.source === 'local_video') {
    return VerificationStatus.UNVERIFIED_UPLOAD
  }

  const unpausedWallMs = Math.max(0, snapshot.wallElapsedMs - Math.max(0, snapshot.pausedTotalMs))
  const clockSkewMs = Math.abs(unpausedWallMs - Math.max(0, snapshot.activeElapsedMs))

  // Only extreme unexplained clock drift (> 10s) or excessive tab switches
  // requests neutral human review — never labelled fraud.
  if (clockSkewMs > 10_000 || snapshot.tabHiddenCount >= 5) {
    return VerificationStatus.FLAGGED_FOR_REVIEW
  }

  return VerificationStatus.LIVE_VERIFIED
}
