import { formatClock, type StoredWorkoutSession } from '../analytics/sessionMetrics'
import type { CameraFacingMode } from '../cv/cameraLifecycle'
import type { AnyExerciseModule, ExerciseAttemptBase, ExerciseId } from '../exercises/contract'
import { isSitupMeasurements } from '../exercises/situp/situpTypes'
import {
  WorkoutMode,
  type PoseFrameInput,
  type ReadinessEvaluation,
  type RuntimeTelemetry,
} from '../exercises/types'
import type { Language, TranslationDictionary } from '../i18n/types'
import {
  IconArrowLeft,
  IconCheck,
  IconChevronDown,
  IconPause,
  IconPauseCircle,
  IconPlay,
  IconRefresh,
  IconRejectDiamond,
  IconSwitchCamera,
  IconTarget,
  IconVolume,
  IconVolumeOff,
} from './Icons'
import { PoseStageCanvas, type StageOverlayStep } from './PoseStageCanvas'
import { ReadinessChecklist } from './ReadinessChecklist'
import type { LiveStatusResult } from './router'
import { SetupGuideSvg } from './SetupGuideSvg'
import { UploadedVideoStage } from './UploadedVideoStage'
import type { CameraErrorCode } from './stageTypes'

export type LiveCueTone = 'default' | 'valid' | 'rejected' | 'caution' | 'info'

export interface LiveCueViewState {
  primaryText: string
  secondaryReason: string | null
  tone: LiveCueTone
}

interface LiveAssessmentStudioProps {
  visible: boolean
  exerciseId: ExerciseId
  exerciseModule: AnyExerciseModule
  source: 'webcam' | 'local_video' | null
  mode: WorkoutMode
  pendingVideoFile: File | null
  stageBootKey: number
  manualPaused: boolean
  visibilityPaused: boolean
  cameraStreamReleased: boolean
  cameraReacquiring: boolean
  cameraError: CameraErrorCode | null
  cameraFacing: CameraFacingMode
  videoAspect: 'portrait' | 'landscape'
  frameEpoch: number
  backgroundReleaseToken: number
  reacquireToken: number
  modelLoading: boolean
  isCalibrated: boolean
  calibrationProgress: number
  readiness: ReadinessEvaluation | null
  validReps: number
  invalidReps: number
  unscoredCount: number
  elapsedActiveMs: number
  remainingMs: number | null
  romProgress: number
  kneeAngleDeg: number | null
  descentRatio: number | null
  activeLeg: 'L' | 'R' | 'BOTH' | 'NONE'
  viewpoint: string
  measurements: unknown
  telemetry: RuntimeTelemetry
  attemptsCount: number
  showLivePip: boolean
  muted: boolean
  athleteName: string
  lang: Language
  dict: TranslationDictionary
  liveStatus: LiveStatusResult
  effectiveCue: LiveCueViewState
  onRequestExit: () => void
  onRequestDiscard: () => void
  onTogglePip: () => void
  onToggleMute: () => void
  onSwitchCameraFacing: () => void
  onTogglePause: () => void
  onFinishAndSave: () => void
  onRecalibrate: () => void
  onRestartCount: () => void
  onRetryCamera: () => void
  onModelStatus: (loading: boolean, delegate: 'GPU' | 'CPU' | 'NONE') => void
  onCameraError: (code: CameraErrorCode | null) => void
  onPoseFrame: (
    frame: PoseFrameInput,
    frameEpoch: number,
    telemetry: RuntimeTelemetry,
  ) => StageOverlayStep | null
  onVideoAspectChange: (aspect: 'portrait' | 'landscape') => void
  onCameraStreamReady: () => void
  onCameraReacquiringChange: (reacquiring: boolean) => void
  onUploadedVideoComplete: (
    session: StoredWorkoutSession<ExerciseAttemptBase>,
    sourceFile: File,
  ) => void
  onUploadedVideoCancel: () => void
}

function getExerciseLabel(id: ExerciseId, dict: TranslationDictionary): string {
  return id === 'situp' ? dict.exerciseSitup : dict.exerciseSquat
}

function getModeShortLabel(mode: WorkoutMode, dict: TranslationDictionary): string {
  if (mode === WorkoutMode.TIMED_30) return dict.modeTimed30
  if (mode === WorkoutMode.TIMED_60) return dict.modeTimed60
  return dict.modeUnlimited
}

/**
 * Full-viewport immersive live assessment & local-video analyzer shell.
 * Eliminates global navigation chrome, duplicate counters/cues/camera-switches,
 * contradictory status pills, and unconfirmed destructive discard actions.
 */
export function LiveAssessmentStudio({
  visible,
  exerciseId,
  exerciseModule,
  source,
  mode,
  pendingVideoFile,
  stageBootKey,
  manualPaused,
  visibilityPaused,
  cameraStreamReleased,
  cameraReacquiring,
  cameraError,
  cameraFacing,
  videoAspect,
  frameEpoch,
  backgroundReleaseToken,
  reacquireToken,
  modelLoading,
  isCalibrated,
  calibrationProgress,
  readiness,
  validReps,
  invalidReps,
  unscoredCount,
  elapsedActiveMs,
  remainingMs,
  romProgress,
  kneeAngleDeg,
  descentRatio,
  activeLeg,
  viewpoint,
  measurements,
  telemetry,
  attemptsCount,
  showLivePip,
  muted,
  athleteName,
  lang,
  dict,
  liveStatus,
  effectiveCue,
  onRequestExit,
  onRequestDiscard,
  onTogglePip,
  onToggleMute,
  onSwitchCameraFacing,
  onTogglePause,
  onFinishAndSave,
  onRecalibrate,
  onRestartCount,
  onRetryCamera,
  onModelStatus,
  onCameraError,
  onPoseFrame,
  onVideoAspectChange,
  onCameraStreamReady,
  onCameraReacquiringChange,
  onUploadedVideoComplete,
  onUploadedVideoCancel,
}: LiveAssessmentStudioProps) {
  const isSitup = exerciseId === 'situp'
  const situpMeas = isSitupMeasurements(measurements) ? measurements : null
  const romPct = Math.min(100, Math.round(romProgress * 100))
  const showCountdownPill =
    source !== null && remainingMs !== null && remainingMs <= 5000 && remainingMs > 0
  const countdownDisplaySec = showCountdownPill ? Math.ceil(remainingMs / 1000) : null
  const isUploadActive = pendingVideoFile !== null

  return (
    <div
      className="live-studio-shell"
      style={visible ? undefined : { display: 'none' }}
      aria-label={isSitup ? dict.situpHeroTitle : dict.heroTitle}
    >
      {/* Slim 48px immersive HUD top bar — only one camera flip control lives here */}
      <header className="live-hud-topbar">
        <div className="live-hud-left">
          <button type="button" className="live-hud-btn" onClick={onRequestExit}>
            <IconArrowLeft size={16} />
            <span>{dict.liveHud.exitBtn}</span>
          </button>
          <span className="live-hud-protocol">
            {getExerciseLabel(exerciseId, dict)} · {getModeShortLabel(mode, dict)}
          </span>
          <span
            className={`live-status-pill ${liveStatus.tone}`}
            role="status"
            aria-live="polite"
          >
            <span className="phase-dot" aria-hidden="true" />
            <span>{liveStatus.label}</span>
          </span>
        </div>

        <div className="live-hud-right">
          {source === 'webcam' && !isUploadActive && (
            <>
              <button
                type="button"
                className="live-hud-btn live-form-toggle-btn"
                onClick={onTogglePip}
                aria-pressed={showLivePip}
                aria-label={dict.demoStaticBadge}
                title={dict.demoStaticBadge}
              >
                <span className="live-hud-btn-label">{dict.liveHud.formGuideBtn}</span>
              </button>
              <button
                type="button"
                className="live-hud-btn live-flip-btn"
                aria-label={dict.cameraSwitchAria}
                disabled={cameraReacquiring || modelLoading}
                onClick={onSwitchCameraFacing}
                title={`${dict.cameraFacingLabel}: ${
                  cameraFacing === 'user' ? dict.cameraFront : dict.cameraRear
                }`}
              >
                <IconSwitchCamera size={16} />
                <span className="live-hud-btn-label">
                  {cameraFacing === 'user' ? dict.cameraFront : dict.cameraRear}
                </span>
              </button>
            </>
          )}
          <button
            type="button"
            className={`live-hud-btn live-icon-btn ${!muted ? 'is-on' : ''}`}
            onClick={onToggleMute}
            aria-pressed={!muted}
            aria-label={muted ? dict.audioMuted : dict.audioOn}
          >
            {muted ? <IconVolumeOff size={16} /> : <IconVolume size={16} />}
          </button>
        </div>
      </header>

      {(source === 'local_video' || isUploadActive) && (
        <div className="notice-banner amber live-inline-banner" role="status">
          {dict.uploadBanner}
        </div>
      )}
      {cameraStreamReleased && source === 'webcam' && !cameraError && (
        <div className="notice-banner cyan live-inline-banner" role="status">
          {dict.cameraReleasedBackgroundNotice}
        </div>
      )}
      {visibilityPaused && !cameraStreamReleased && source === 'webcam' && (
        <div className="notice-banner cyan live-inline-banner" role="status">
          {dict.cameraPausedVisibility}
        </div>
      )}

      <main className="live-studio-grid">
        {/* Camera stage + single authoritative coaching cue bar */}
        <section className="live-stage-column">
          <div className={`stage-viewport is-live aspect-${videoAspect}`}>
            {isUploadActive && pendingVideoFile && (
              <UploadedVideoStage
                file={pendingVideoFile}
                mode={mode}
                athleteName={athleteName}
                lang={lang}
                dict={dict}
                exerciseModule={exerciseModule}
                onComplete={onUploadedVideoComplete}
                onCancel={onUploadedVideoCancel}
              />
            )}

            {!isUploadActive && source === 'webcam' && (
              <PoseStageCanvas
                key={stageBootKey}
                source="webcam"
                videoFileUrl={null}
                manualPaused={manualPaused}
                frameEpoch={frameEpoch}
                cameraFacing={cameraFacing}
                backgroundReleaseToken={backgroundReleaseToken}
                reacquireToken={reacquireToken}
                onModelStatus={onModelStatus}
                onCameraError={onCameraError}
                onPoseFrame={onPoseFrame}
                onVideoAspectChange={onVideoAspectChange}
                onCameraStreamReady={onCameraStreamReady}
                onCameraReacquiringChange={onCameraReacquiringChange}
              />
            )}

            {/* Minimal clean overlays: optional PiP form guide + final-5s countdown only.
                Duplicate floating cue, duplicate rep ring, and GPU/FPS badge removed. */}
            {!isUploadActive &&
              source === 'webcam' &&
              !cameraError &&
              !cameraStreamReleased && (
                <div className="stage-top-badges">
                  <div className="stage-left-cluster">
                    {showLivePip && (
                      <button
                        type="button"
                        className="stage-pip-btn"
                        onClick={onTogglePip}
                        aria-label={dict.demoStaticBadge}
                      >
                        <SetupGuideSvg exerciseId={exerciseId} variant="pip" dict={dict} />
                      </button>
                    )}
                  </div>
                  <div className="stage-right-badges">
                    {countdownDisplaySec !== null && (
                      <div
                        className="countdown-corner-pill"
                        role="status"
                        aria-live="assertive"
                      >
                        <span>{dict.countdownFinalLabel}</span>
                        <strong className="tabular">{countdownDisplaySec}</strong>
                      </div>
                    )}
                  </div>
                </div>
              )}

            {!isUploadActive &&
              source === 'webcam' &&
              !cameraError &&
              cameraStreamReleased && (
                <div className="stage-overlay-state" role="status">
                  <span className="status-tag info">{dict.cameraFacingLabel}</span>
                  <p>
                    {cameraReacquiring
                      ? dict.cameraReacquiring
                      : dict.cameraReleasedBackgroundNotice}
                  </p>
                  <div className="stage-cta-row">
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={cameraReacquiring}
                      onClick={onTogglePause}
                    >
                      <IconPlay size={15} />
                      <span>
                        {cameraReacquiring ? dict.cameraReacquiring : dict.btnResume}
                      </span>
                    </button>
                    {attemptsCount > 0 && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={onFinishAndSave}
                      >
                        {dict.btnFinish}
                      </button>
                    )}
                  </div>
                </div>
              )}

            {cameraError && (
              <div className="stage-overlay-state" role="alert">
                <span className="status-tag rejected">{dict.cameraFacingLabel}</span>
                <p>{dict.cameraErrors[cameraError]}</p>
                <div className="stage-cta-row">
                  {attemptsCount > 0 && (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={onFinishAndSave}
                    >
                      {dict.btnFinish}
                    </button>
                  )}
                  <button type="button" className="btn-primary" onClick={onRetryCamera}>
                    <IconRefresh size={15} />
                    <span>{dict.btnRetryCamera}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-danger"
                    onClick={onRequestDiscard}
                  >
                    {dict.liveHud.discardBtn}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Single authoritative coaching cue readout */}
          <div className={`cue-bar live-single-cue ${effectiveCue.tone}`} aria-live="polite">
            <div className="cue-copy">
              {effectiveCue.tone !== 'default' && (
                <span className={`cue-icon ${effectiveCue.tone}`} aria-hidden="true">
                  {effectiveCue.tone === 'valid' ? (
                    <IconCheck size={16} />
                  ) : effectiveCue.tone === 'rejected' ? (
                    <IconRejectDiamond size={13} />
                  ) : effectiveCue.tone === 'info' ? (
                    <IconPauseCircle size={15} />
                  ) : (
                    <IconTarget size={15} />
                  )}
                </span>
              )}
              <div className="cue-text-stack">
                <span className={`cue-text ${effectiveCue.tone}`}>
                  {effectiveCue.primaryText}
                </span>
                {effectiveCue.secondaryReason && (
                  <span className="cue-secondary">{effectiveCue.secondaryReason}</span>
                )}
              </div>
            </div>
            {!isSitup && kneeAngleDeg !== null && (
              <span className="status-tag tabular">{Math.round(kneeAngleDeg)}°</span>
            )}
            {isSitup &&
              situpMeas?.trunkElevationDeg !== null &&
              situpMeas?.trunkElevationDeg !== undefined && (
                <span className="status-tag tabular">
                  +{Math.round(situpMeas.trunkElevationDeg)}°
                </span>
              )}
          </div>
        </section>

        {/* Right rail on desktop (Readiness above Dock) / Compact thumb zone on mobile (Dock above Readiness) */}
        <aside className="live-hud-rail">
          {!isUploadActive && (
            <div className="live-readiness-slot">
              <ReadinessChecklist
                readiness={readiness}
                calibrationProgress={calibrationProgress}
                isCalibrated={isCalibrated}
                exerciseId={exerciseId}
                situpCalibrationBlockReason={situpMeas?.calibrationBlockReason ?? null}
                dict={dict}
              />
            </div>
          )}

          <section className="command-dock live-command-dock" aria-label={dict.validRepsLabel}>
            <div className="live-metrics-row">
              <div className="live-hero-counter">
                <span className="dock-stat-label">{dict.validRepsLabel}</span>
                <strong className="live-hero-rep-value tabular">{validReps}</strong>
              </div>

              <div className="live-side-metrics">
                <div className="live-mini-metric">
                  <span className="dock-stat-label">
                    {remainingMs !== null ? dict.timeLeftLabel : dict.elapsedLabel}
                  </span>
                  <strong
                    className={`live-mini-clock tabular ${
                      remainingMs !== null && remainingMs <= 5000 && remainingMs > 0
                        ? 'urgent'
                        : ''
                    }`}
                  >
                    {formatClock(remainingMs ?? elapsedActiveMs)}
                  </strong>
                </div>
                <div className="live-mini-metric">
                  <span className="dock-stat-label live-reject-label">
                    <IconRejectDiamond size={9} />
                    <span>{dict.rejectedLabel}</span>
                  </span>
                  <strong className="live-mini-val rejected tabular">{invalidReps}</strong>
                </div>
                <div className="live-mini-metric">
                  <span className="dock-stat-label">{dict.unscoredLabel}</span>
                  <strong className="live-mini-val info tabular">{unscoredCount}</strong>
                </div>
              </div>
            </div>

            <div className="live-rom-block">
              <div className="rom-header">
                <span>{isSitup ? dict.situpRomGaugeLabel : dict.depthGaugeLabel}</span>
                <span className="tabular">{romPct}%</span>
              </div>
              <div className="progress-track live-rom-track">
                <div
                  className={`progress-fill ${
                    romPct >= 96 ? 'valid' : romPct >= 45 ? '' : 'caution'
                  }`}
                  style={{ width: `${romPct}%` }}
                />
              </div>
            </div>

            {source && !isUploadActive && (
              <>
                <div className="live-primary-controls">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={onTogglePause}
                  >
                    {manualPaused ? <IconPlay size={15} /> : <IconPause size={15} />}
                    <span>{manualPaused ? dict.btnResume : dict.btnPause}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={onFinishAndSave}
                  >
                    <IconCheck size={16} />
                    <span>{dict.btnFinish}</span>
                  </button>
                </div>

                <div className="live-secondary-controls">
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={onRecalibrate}
                  >
                    <IconTarget size={14} />
                    <span>{dict.btnRecalibrate}</span>
                  </button>
                  <button
                    type="button"
                    className="chip-btn"
                    title={dict.restartCountHint}
                    onClick={onRestartCount}
                  >
                    <IconRefresh size={14} />
                    <span>{dict.btnReset}</span>
                  </button>
                  <button
                    type="button"
                    className="chip-btn live-discard-chip"
                    onClick={onRequestDiscard}
                  >
                    <span>{dict.liveHud.discardBtn}</span>
                  </button>
                </div>
              </>
            )}
          </section>

          <div className="live-drawers-slot">
            <section className="panel live-drawer-panel">
              <details className="drawer-details">
                <summary>
                  <span>{dict.guideTitle}</span>
                  <span className="drawer-chevron" aria-hidden="true">
                    <IconChevronDown size={15} />
                  </span>
                </summary>
                <div className="guide-card">
                  <SetupGuideSvg exerciseId={exerciseId} variant="compact" dict={dict} />
                  <ul className="guide-list">
                    <li>{isSitup ? dict.situpGuideTip1 : dict.guideTip1}</li>
                    <li>{isSitup ? dict.situpGuideTip2 : dict.guideTip2}</li>
                    <li>{isSitup ? dict.situpGuideTip3 : dict.guideTip3}</li>
                  </ul>
                </div>
              </details>
            </section>

            <section className="panel live-drawer-panel">
              <details className="drawer-details">
                <summary>
                  <span>{dict.telemetryToggle}</span>
                  <span className="drawer-chevron" aria-hidden="true">
                    <IconChevronDown size={15} />
                  </span>
                </summary>
                <p className="muted-note" style={{ marginTop: 6 }}>
                  {dict.telemetryNote}
                </p>
                <div className="telemetry-grid">
                  <div className="telemetry-cell">
                    <span>{dict.delegateLabel}</span>
                    <strong>{telemetry.activeDelegate}</strong>
                  </div>
                  <div className="telemetry-cell">
                    <span>{dict.fpsLabel}</span>
                    <strong className="tabular">
                      {telemetry.measuredFps > 0 ? telemetry.measuredFps.toFixed(1) : '—'}
                    </strong>
                  </div>
                  <div className="telemetry-cell">
                    <span>{dict.meanInfLabel}</span>
                    <strong className="tabular">
                      {telemetry.meanInferenceMs > 0
                        ? `${telemetry.meanInferenceMs.toFixed(1)} ms`
                        : '—'}
                    </strong>
                  </div>
                  <div className="telemetry-cell">
                    <span>{dict.p95InfLabel}</span>
                    <strong className="tabular">
                      {telemetry.p95InferenceMs > 0
                        ? `${telemetry.p95InferenceMs.toFixed(1)} ms`
                        : '—'}
                    </strong>
                  </div>
                  <div className="telemetry-cell">
                    <span>{dict.availLabel}</span>
                    <strong className="tabular">
                      {telemetry.processedFrames > 0
                        ? `${telemetry.trackingAvailabilityPct.toFixed(0)}%`
                        : '—'}
                    </strong>
                  </div>
                  {isSitup ? (
                    <>
                      <div className="telemetry-cell">
                        <span>{dict.situpTrunkAngleLabel}</span>
                        <strong className="tabular">
                          {situpMeas?.trunkElevationDeg != null
                            ? `+${situpMeas.trunkElevationDeg.toFixed(1)}°`
                            : '—'}
                        </strong>
                      </div>
                      <div className="telemetry-cell">
                        <span>{dict.situpHipAngleLabel}</span>
                        <strong className="tabular">
                          {situpMeas?.hipAngleDeg != null
                            ? `${situpMeas.hipAngleDeg.toFixed(1)}°`
                            : '—'}
                        </strong>
                      </div>
                      <div className="telemetry-cell">
                        <span>{dict.situpSkRatioLabel}</span>
                        <strong className="tabular">
                          {situpMeas?.shoulderKneeRatio != null
                            ? situpMeas.shoulderKneeRatio.toFixed(2)
                            : '—'}
                        </strong>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="telemetry-cell">
                        <span>{dict.angleLabel}</span>
                        <strong className="tabular">
                          {kneeAngleDeg != null ? `${kneeAngleDeg.toFixed(1)}°` : '—'}
                        </strong>
                      </div>
                      <div className="telemetry-cell">
                        <span>{dict.descentRatioLabel}</span>
                        <strong className="tabular">
                          {descentRatio != null ? descentRatio.toFixed(2) : '—'}
                        </strong>
                      </div>
                    </>
                  )}
                  <div className="telemetry-cell">
                    <span>
                      {dict.activeLegLabel} / {dict.viewpointLabel}
                    </span>
                    <strong>{source ? `${activeLeg} · ${viewpoint}` : '—'}</strong>
                  </div>
                </div>
              </details>
            </section>
          </div>
        </aside>
      </main>
    </div>
  )
}
