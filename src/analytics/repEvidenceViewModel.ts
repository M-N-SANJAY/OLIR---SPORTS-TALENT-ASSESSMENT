import {
  EvidenceAvailability,
  type RepAttemptRecord,
} from '../exercises/types'

export interface ResolvedRepEvidenceView {
  attemptId: string
  isLegacy: boolean
  startTimestampMs: number
  bottomTimestampMs: number | null
  maxDepthTimestampMs: number | null
  ascentTimestampMs: number | null
  completionTimestampMs: number
  faultTimestampMs: number | null
  minKneeAngleDeg: number
  minDescentRatio: number
  durationMs: number
  landmarkConfidence: number
  availability: EvidenceAvailability
}

/**
 * Resolves a unified, backward-compatible view model for both modern attempts
 * carrying structured evidence and legacy IndexedDB records saved prior to Phase B.
 */
export function resolveAttemptEvidenceView(
  attempt: RepAttemptRecord,
  hasSourceVideo: boolean,
): ResolvedRepEvidenceView {
  const ev = attempt.evidence
  if (!ev) {
    const startMs = Math.max(0, Math.round(attempt.timestampMs - attempt.durationMs))
    return {
      attemptId: `rep-${attempt.seq}`,
      isLegacy: true,
      startTimestampMs: startMs,
      bottomTimestampMs: null,
      maxDepthTimestampMs: null,
      ascentTimestampMs: null,
      completionTimestampMs: Math.max(startMs, Math.round(attempt.timestampMs)),
      faultTimestampMs: null,
      minKneeAngleDeg: attempt.minKneeAngleDeg,
      minDescentRatio: attempt.minDescentRatio,
      durationMs: attempt.durationMs,
      landmarkConfidence: attempt.meanConfidence,
      availability: EvidenceAvailability.TIMESTAMPS_ONLY,
    }
  }

  return {
    attemptId: ev.attemptId,
    isLegacy: false,
    startTimestampMs: ev.startTimestampMs,
    bottomTimestampMs: ev.bottomTimestampMs,
    maxDepthTimestampMs: ev.maxDepthTimestampMs,
    ascentTimestampMs: ev.ascentTimestampMs,
    completionTimestampMs: ev.completionTimestampMs,
    faultTimestampMs: ev.faultTimestampMs,
    minKneeAngleDeg: ev.minKneeAngleDeg,
    minDescentRatio: ev.minDescentRatio,
    durationMs: ev.durationMs,
    landmarkConfidence: ev.landmarkConfidence,
    availability: hasSourceVideo
      ? EvidenceAvailability.VIDEO_SEEKABLE
      : EvidenceAvailability.TIMESTAMPS_ONLY,
  }
}

export interface EphemeralVideoPreviewDeps {
  createObjectUrl?: (file: Blob) => string
  revokeObjectUrl?: (url: string) => void
}

export interface EphemeralVideoPreviewController {
  attachFile(file: Blob | null): string | null
  getActiveUrl(): string | null
  nextSeekToken(): number
  isCurrentSeek(token: number): boolean
  clampSeekSeconds(targetMs: number, durationSec: number): number
  dispose(): void
}

/**
 * Pure controller managing a single ephemeral object URL for inspecting an
 * uploaded workout clip in memory without persisting athlete images or video.
 */
export function createEphemeralVideoPreviewController(
  deps?: EphemeralVideoPreviewDeps,
): EphemeralVideoPreviewController {
  const createUrl = deps?.createObjectUrl ?? ((file: Blob) => URL.createObjectURL(file))
  const revokeUrl = deps?.revokeObjectUrl ?? ((url: string) => URL.revokeObjectURL(url))

  let currentFile: Blob | null = null
  let currentUrl: string | null = null
  let seekToken = 0
  let disposed = false

  const revokeCurrent = () => {
    if (currentUrl !== null) {
      revokeUrl(currentUrl)
      currentUrl = null
    }
    currentFile = null
    seekToken += 1
  }

  return {
    attachFile(file: Blob | null): string | null {
      if (disposed) return null
      if (file === currentFile) return currentUrl
      revokeCurrent()
      if (!file) return null
      currentFile = file
      currentUrl = createUrl(file)
      return currentUrl
    },

    getActiveUrl(): string | null {
      return currentUrl
    },

    nextSeekToken(): number {
      seekToken += 1
      return seekToken
    },

    isCurrentSeek(token: number): boolean {
      return !disposed && token === seekToken
    },

    clampSeekSeconds(targetMs: number, durationSec: number): number {
      if (!Number.isFinite(targetMs) || targetMs <= 0) return 0
      if (!Number.isFinite(durationSec) || durationSec <= 0) return targetMs / 1000
      const upper = Math.max(0, durationSec - 0.001)
      return Math.min(upper, targetMs / 1000)
    },

    dispose(): void {
      if (disposed) return
      disposed = true
      revokeCurrent()
    },
  }
}
