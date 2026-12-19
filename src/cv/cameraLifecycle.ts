import type { CameraErrorCode } from '../ui/stageTypes'

export type CameraFacingMode = 'user' | 'environment'

export type CameraStreamState =
  | 'idle'
  | 'acquiring'
  | 'streaming'
  | 'released_background'
  | 'error'

export interface CameraMediaTrackLike {
  onended: ((this: MediaStreamTrack, ev: Event) => unknown) | null
  stop(): void
  getSettings?(): { facingMode?: string }
}

export interface CameraMediaStreamLike {
  getTracks(): CameraMediaTrackLike[]
  getVideoTracks(): CameraMediaTrackLike[]
}

export interface CameraAcquireResult {
  ok: boolean
  cancelled?: boolean
  stream?: CameraMediaStreamLike
  mirrored: boolean
  reportedFacing: string | undefined
  errorCode?: CameraErrorCode
}

export interface CameraLifecycleOptions {
  initialFacing?: CameraFacingMode
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<CameraMediaStreamLike>
  isSecureContext?: () => boolean
  onUnexpectedDisconnect?: (code: CameraErrorCode) => void
}

export function mapMediaError(err: unknown): CameraErrorCode {
  const name = err instanceof Error ? err.name : (err as { name?: string } | null)?.name ?? ''
  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'SecurityError'
  ) {
    return 'PERMISSION_DENIED'
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return 'CAMERA_IN_USE'
  }
  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    name === 'OverconstrainedError'
  ) {
    return 'NO_CAMERA_FOUND'
  }
  return 'UNKNOWN'
}

export function buildCameraVideoConstraints(facingMode: CameraFacingMode): MediaStreamConstraints {
  return {
    video: {
      width: { ideal: 640 },
      height: { ideal: 480 },
      frameRate: { ideal: 30, max: 30 },
      facingMode: { ideal: facingMode },
    },
    audio: false,
  }
}

export function shouldMirrorPreview(
  source: 'webcam' | 'local_video' | null,
  requestedFacing: CameraFacingMode,
  reportedTrackFacing?: string,
): boolean {
  if (source !== 'webcam') return false
  if (reportedTrackFacing === 'environment') return false
  if (reportedTrackFacing === 'user') return true
  return requestedFacing === 'user'
}

function getDefaultGetUserMedia():
  | ((constraints: MediaStreamConstraints) => Promise<CameraMediaStreamLike>)
  | undefined {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return undefined
  }
  return (constraints) => navigator.mediaDevices.getUserMedia(constraints)
}

function getErrorName(err: unknown): string {
  return err instanceof Error ? err.name : (err as { name?: string } | null)?.name ?? ''
}

function stopTracksQuietly(stream: CameraMediaStreamLike): void {
  for (const track of stream.getTracks()) {
    track.onended = null
    try {
      track.stop()
    } catch {
      // Ignore track stop errors during teardown.
    }
  }
}

/**
 * Manages webcam stream acquisition, front/rear switching, intentional
 * background track release (without false CAMERA_DISCONNECTED errors),
 * and safe user-initiated reacquisition.
 */
export class CameraLifecycleController {
  private readonly getUserMediaImpl:
    | ((constraints: MediaStreamConstraints) => Promise<CameraMediaStreamLike>)
    | undefined
  private readonly isSecureContextImpl: () => boolean
  private readonly onUnexpectedDisconnect: ((code: CameraErrorCode) => void) | undefined

  private state: CameraStreamState
  private requestedFacing: CameraFacingMode
  private reportedTrackFacing: string | undefined
  private mirrored: boolean
  private activeStream: CameraMediaStreamLike | null
  private requestGeneration: number
  private intentionalStop: boolean

  constructor(options: CameraLifecycleOptions = {}) {
    this.getUserMediaImpl = options.getUserMedia ?? getDefaultGetUserMedia()
    this.isSecureContextImpl =
      options.isSecureContext ??
      (() => (typeof window !== 'undefined' ? window.isSecureContext : false))
    this.onUnexpectedDisconnect = options.onUnexpectedDisconnect

    this.state = 'idle'
    this.requestedFacing = options.initialFacing ?? 'user'
    this.reportedTrackFacing = undefined
    this.mirrored = shouldMirrorPreview('webcam', this.requestedFacing)
    this.activeStream = null
    this.requestGeneration = 0
    this.intentionalStop = false
  }

  getState(): CameraStreamState {
    return this.state
  }

  getRequestedFacing(): CameraFacingMode {
    return this.requestedFacing
  }

  getReportedFacing(): string | undefined {
    return this.reportedTrackFacing
  }

  isMirrored(): boolean {
    return this.mirrored
  }

  getActiveStream(): CameraMediaStreamLike | null {
    return this.activeStream
  }

  async acquire(facingMode?: CameraFacingMode): Promise<CameraAcquireResult> {
    if (facingMode) {
      this.requestedFacing = facingMode
    }
    const targetFacing = this.requestedFacing

    // Release any existing sensor stream first so Android single-ISP hardware
    // never throws NotReadableError when switching front <-> rear.
    this.detachAndStopStream(true)

    const gen = ++this.requestGeneration
    this.intentionalStop = false
    this.state = 'acquiring'
    this.reportedTrackFacing = undefined
    this.mirrored = shouldMirrorPreview('webcam', targetFacing)

    if (!this.isSecureContextImpl() || !this.getUserMediaImpl) {
      this.state = 'error'
      return {
        ok: false,
        mirrored: this.mirrored,
        reportedFacing: undefined,
        errorCode: 'INSECURE_CONTEXT',
      }
    }

    let stream: CameraMediaStreamLike
    try {
      stream = await this.getUserMediaImpl(buildCameraVideoConstraints(targetFacing))
    } catch (err) {
      if (gen !== this.requestGeneration) {
        return {
          ok: false,
          cancelled: true,
          mirrored: this.mirrored,
          reportedFacing: undefined,
        }
      }
      if (getErrorName(err) === 'OverconstrainedError') {
        try {
          stream = await this.getUserMediaImpl({
            video: { facingMode: { ideal: targetFacing } },
            audio: false,
          })
        } catch (retryErr) {
          if (gen !== this.requestGeneration) {
            return {
              ok: false,
              cancelled: true,
              mirrored: this.mirrored,
              reportedFacing: undefined,
            }
          }
          if (getErrorName(retryErr) === 'OverconstrainedError') {
            try {
              stream = await this.getUserMediaImpl({ video: true, audio: false })
            } catch (finalErr) {
              if (gen !== this.requestGeneration) {
                return {
                  ok: false,
                  cancelled: true,
                  mirrored: this.mirrored,
                  reportedFacing: undefined,
                }
              }
              this.state = 'error'
              return {
                ok: false,
                mirrored: this.mirrored,
                reportedFacing: undefined,
                errorCode: mapMediaError(finalErr),
              }
            }
          } else {
            this.state = 'error'
            return {
              ok: false,
              mirrored: this.mirrored,
              reportedFacing: undefined,
              errorCode: mapMediaError(retryErr),
            }
          }
        }
      } else {
        this.state = 'error'
        return {
          ok: false,
          mirrored: this.mirrored,
          reportedFacing: undefined,
          errorCode: mapMediaError(err),
        }
      }
    }

    // If background release, stop, or newer acquire ran while getUserMedia was pending,
    // immediately stop this obsolete stream without firing CAMERA_DISCONNECTED.
    if (gen !== this.requestGeneration) {
      stopTracksQuietly(stream)
      return {
        ok: false,
        cancelled: true,
        mirrored: this.mirrored,
        reportedFacing: undefined,
      }
    }

    this.activeStream = stream
    this.state = 'streaming'

    const primaryTrack = stream.getVideoTracks()[0]
    const reported = primaryTrack?.getSettings?.()?.facingMode
    this.reportedTrackFacing = reported
    this.mirrored = shouldMirrorPreview('webcam', targetFacing, reported)

    if (primaryTrack) {
      primaryTrack.onended = () => {
        if (
          this.intentionalStop ||
          gen !== this.requestGeneration ||
          this.state !== 'streaming'
        ) {
          return
        }
        this.activeStream = null
        this.state = 'error'
        this.onUnexpectedDisconnect?.('CAMERA_DISCONNECTED')
      }
    }

    return {
      ok: true,
      stream,
      mirrored: this.mirrored,
      reportedFacing: reported,
    }
  }

  /**
   * Intentionally releases camera tracks when the page enters background.
   * Detaches track.onended before calling stop() so no false CAMERA_DISCONNECTED occurs.
   */
  releaseForBackground(): void {
    this.requestGeneration += 1
    this.detachAndStopStream(true)
    this.state = 'released_background'
  }

  reacquireFromUserResume(): Promise<CameraAcquireResult> {
    return this.acquire(this.requestedFacing)
  }

  async switchFacing(nextFacing: CameraFacingMode): Promise<CameraAcquireResult | null> {
    this.requestedFacing = nextFacing
    this.mirrored = shouldMirrorPreview('webcam', nextFacing)
    if (this.state === 'idle' || this.state === 'released_background') {
      return null
    }
    return this.acquire(nextFacing)
  }

  stop(): void {
    this.requestGeneration += 1
    this.detachAndStopStream(true)
    this.state = 'idle'
    this.reportedTrackFacing = undefined
  }

  private detachAndStopStream(intentional: boolean): void {
    this.intentionalStop = intentional
    const current = this.activeStream
    this.activeStream = null
    if (current) {
      stopTracksQuietly(current)
    }
  }
}
