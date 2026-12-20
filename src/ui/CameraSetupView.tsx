import type { ChangeEvent } from 'react'
import type { VoiceAvailability } from '../coaching/audioEngine'
import type { CameraFacingMode } from '../cv/cameraLifecycle'
import type { ExerciseId } from '../exercises/contract'
import { WorkoutMode } from '../exercises/types'
import type { TranslationDictionary } from '../i18n/types'
import {
  IconArrowLeft,
  IconCamera,
  IconChevronDown,
  IconShield,
  IconUpload,
  IconVolume,
} from './Icons'
import { SetupGuideSvg } from './SetupGuideSvg'

interface AvailableExerciseEntry {
  readonly id: ExerciseId
  readonly available: boolean
}

interface CameraSetupViewProps {
  exerciseId: ExerciseId
  availableExercises: readonly AvailableExerciseEntry[]
  supportedModes: readonly WorkoutMode[]
  mode: WorkoutMode
  cameraFacing: CameraFacingMode
  loadingExercise: boolean
  loadingTargetId: ExerciseId | null
  muted: boolean
  voiceAvailability: VoiceAvailability
  dict: TranslationDictionary
  onBack: () => void
  onSelectExercise: (id: ExerciseId) => void
  onSelectMode: (mode: WorkoutMode) => void
  onSelectCameraFacing: (facing: CameraFacingMode) => void
  onStartWebcam: () => void
  onSelectLocalVideo: (e: ChangeEvent<HTMLInputElement>) => void
  onPlaySetupGuide?: () => void
}

function getExerciseLabel(id: ExerciseId, dict: TranslationDictionary): string {
  if (id === 'situp') return dict.exerciseSitup
  return dict.exerciseSquat
}

export function CameraSetupView({
  exerciseId,
  availableExercises,
  supportedModes,
  mode,
  cameraFacing,
  loadingExercise,
  loadingTargetId,
  muted,
  voiceAvailability,
  dict,
  onBack,
  onSelectExercise,
  onSelectMode,
  onSelectCameraFacing,
  onStartWebcam,
  onSelectLocalVideo,
  onPlaySetupGuide,
}: CameraSetupViewProps) {
  const isSitup = exerciseId === 'situp'
  const isLoadingThis = loadingExercise && loadingTargetId === exerciseId

  return (
    <div className="setup-page" aria-label={dict.setupPage.stepLabel}>
      <div className="setup-top-row">
        <button type="button" className="chip-btn" onClick={onBack}>
          <IconArrowLeft size={15} />
          <span>{dict.setupPage.backToExercises}</span>
        </button>
        {onPlaySetupGuide && (
          <button
            type="button"
            className="chip-btn"
            disabled={muted}
            onClick={onPlaySetupGuide}
          >
            <IconVolume size={14} />
            <span>{dict.voiceUi.listenSetupBtn}</span>
          </button>
        )}
        <span className="privacy-indicator setup-privacy-pill">
          <IconShield size={13} />
          <span>{dict.home.localOnlyShort}</span>
        </span>
      </div>

      <div className="setup-grid">
        <section className="setup-primary-card">
          <div className="setup-heading-block">
            <h1 className="setup-title">
              {isSitup ? dict.situpHeroTitle : dict.heroTitle}
            </h1>
            <p className="setup-lead">
              {isSitup ? dict.situpHeroLead : dict.heroLead}
            </p>
          </div>

          <div className="setup-config-bar" role="region" aria-label={dict.setupPage.stepLabel}>
            <div className="setup-config-group">
              <span className="config-label">{dict.exerciseLabel}</span>
              <div className="seg-pill-group">
                {availableExercises.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    className={`seg-pill ${exerciseId === entry.id ? 'active' : ''}`}
                    disabled={loadingExercise}
                    aria-pressed={exerciseId === entry.id}
                    onClick={() => onSelectExercise(entry.id)}
                  >
                    {exerciseId === entry.id && (
                      <span className="seg-coral-dot" aria-hidden="true" />
                    )}
                    <span>
                      {loadingExercise && loadingTargetId === entry.id
                        ? dict.loadingExercise
                        : getExerciseLabel(entry.id, dict)}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="setup-config-group">
              <span className="config-label">{dict.modeLabel}</span>
              <div className="seg-pill-group">
                {(
                  [
                    [WorkoutMode.UNLIMITED, dict.modeUnlimited],
                    [WorkoutMode.TIMED_30, dict.modeTimed30],
                    [WorkoutMode.TIMED_60, dict.modeTimed60],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    className={`seg-pill ${mode === m ? 'active' : ''}`}
                    disabled={!supportedModes.includes(m)}
                    aria-pressed={mode === m}
                    onClick={() => onSelectMode(m)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="setup-config-group">
              <span className="config-label">{dict.cameraFacingLabel}</span>
              <div className="seg-pill-group">
                <button
                  type="button"
                  className={`seg-pill ${cameraFacing === 'user' ? 'active' : ''}`}
                  aria-pressed={cameraFacing === 'user'}
                  onClick={() => onSelectCameraFacing('user')}
                >
                  {dict.cameraFront}
                </button>
                <button
                  type="button"
                  className={`seg-pill ${cameraFacing === 'environment' ? 'active' : ''}`}
                  aria-pressed={cameraFacing === 'environment'}
                  onClick={() => onSelectCameraFacing('environment')}
                >
                  {dict.cameraRear}
                </button>
              </div>
            </div>
          </div>

          {/* Placed immediately after compact config pills so Start Webcam is guaranteed
              above the fold on 360×800 Tamil mobile without scrolling. */}
          <div className="setup-cta-block">
            <button
              type="button"
              className="btn-primary setup-start-btn"
              disabled={loadingExercise}
              onClick={onStartWebcam}
            >
              <IconCamera size={17} />
              <span>{isLoadingThis ? dict.loadingExercise : dict.startCamera}</span>
            </button>
            <label className="btn-secondary file-btn-label setup-upload-btn">
              <IconUpload size={16} />
              <span>{dict.testVideoBtn}</span>
              <input
                className="sr-only-input"
                type="file"
                accept="video/*"
                disabled={loadingExercise}
                onChange={onSelectLocalVideo}
              />
            </label>
          </div>

          <p className="muted-note setup-perm-note">{dict.setupPage.cameraPermNote}</p>

          <div className="setup-blueprint-wrap">
            <SetupGuideSvg exerciseId={exerciseId} variant="blueprint" dict={dict} />
          </div>

          {!muted && voiceAvailability === 'tones_only' && (
            <div className="studio-voice-note" role="status">
              {dict.audioUnavailableHint}
            </div>
          )}
        </section>

        <aside className="coach-sheet setup-brief-card" aria-label={dict.setupPage.readyTitle}>
          <div className="panel-title-row" style={{ marginBottom: 0 }}>
            <h2 className="panel-title">{dict.coachBriefTitle}</h2>
            <span className="status-tag bronze">{getExerciseLabel(exerciseId, dict)}</span>
          </div>

          <div className="coach-section">
            <h3 className="coach-block-title">{dict.coachPositioningTitle}</h3>
            <ol className="numbered-step-list">
              {(isSitup
                ? [dict.situpGuideTip1, dict.situpGuideTip2, dict.situpGuideTip3]
                : [dict.guideTip1, dict.guideTip2, dict.guideTip3]
              ).map((tip, idx) => (
                <li key={tip} className="numbered-step">
                  <span className="step-num tabular">0{idx + 1}</span>
                  <span>{tip}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="coach-section">
            <h3 className="coach-block-title">{dict.coachAssessingTitle}</h3>
            <p className="muted-note">
              {isSitup ? dict.situpAssessingSummary : dict.squatAssessingSummary}
            </p>
          </div>

          <div className="coach-section">
            <h3 className="coach-block-title">{dict.coachMistakesTitle}</h3>
            <ul className="mistake-list">
              {(isSitup ? dict.situpMistakes : dict.squatMistakes).map((item) => (
                <li key={item} className="mistake-item">
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="coach-section">
            <details className="drawer-details">
              <summary>
                <span>{dict.uploadGuideTitle}</span>
                <span className="drawer-chevron" aria-hidden="true">
                  <IconChevronDown size={15} />
                </span>
              </summary>
              <div className="upload-guide">
                <p className="muted-note" style={{ marginBottom: 6 }}>
                  {dict.testVideoNote}
                </p>
                <ul className="upload-guide-list">
                  {(isSitup ? dict.situpUploadGuideSteps : dict.uploadGuideSteps).map(
                    (stepText) => (
                      <li key={stepText}>{stepText}</li>
                    ),
                  )}
                </ul>
              </div>
            </details>
          </div>
        </aside>
      </div>
    </div>
  )
}
