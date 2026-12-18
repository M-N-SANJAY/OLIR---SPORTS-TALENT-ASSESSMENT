import { VerificationStatus } from '../exercises/types'

export interface ContinuitySnapshot {
  source: 'webcam' | 'local_video'
  startedWallMs: number
  startedPerfMs: number
  tabHiddenCount: number
  streamDisconnected: boolean
}

/**
 * Proportionate non-accusatory verification status classifier (REQ-040).
 * Hardware glitches, camera dropouts, lighting loss, and low confidence are
 * NEVER classified as cheating or fraud.
 */
export function resolveVerificationStatus(
  snapshot: ContinuitySnapshot,
  endedWallMs: number,
  endedPerfMs: number,
): VerificationStatus {
  if (snapshot.source === 'local_video') {
    return VerificationStatus.UNVERIFIED_UPLOAD
  }

  const wallDelta = endedWallMs - snapshot.startedWallMs
  const perfDelta = endedPerfMs - snapshot.startedPerfMs
  const clockSkewMs = Math.abs(wallDelta - perfDelta)

  // Only extreme clock tampering (> 10s drift in a short session) or excessive tab switches
  // requests neutral human review — never labelled fraud.
  if (clockSkewMs > 10_000 || snapshot.tabHiddenCount >= 5) {
    return VerificationStatus.FLAGGED_FOR_REVIEW
  }

  return VerificationStatus.LIVE_VERIFIED
}
