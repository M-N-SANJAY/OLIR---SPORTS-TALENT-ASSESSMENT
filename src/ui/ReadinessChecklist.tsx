import type { ExerciseId } from '../exercises/contract'
import type { SitupCalibrationBlockReason } from '../exercises/situp/situpTypes'
import { ReadinessGateId, type ReadinessEvaluation } from '../exercises/types'
import type { TranslationDictionary } from '../i18n/types'

interface ReadinessChecklistProps {
  readiness: ReadinessEvaluation | null
  calibrationProgress: number
  isCalibrated: boolean
  dict: TranslationDictionary
  exerciseId?: ExerciseId
  situpCalibrationBlockReason?: SitupCalibrationBlockReason
}

const ORDERED_GATES: readonly ReadinessGateId[] = [
  ReadinessGateId.PERSON_DETECTED,
  ReadinessGateId.FULL_BODY_FRAMED,
  ReadinessGateId.DISTANCE_OK,
  ReadinessGateId.CONFIDENCE_AND_LIGHTING_OK,
  ReadinessGateId.VIEWPOINT_SUITABLE,
  ReadinessGateId.SINGLE_ATHLETE_FOREGROUND,
] as const

export function ReadinessChecklist({
  readiness,
  calibrationProgress,
  isCalibrated,
  dict,
  exerciseId = 'squat',
  situpCalibrationBlockReason = null,
}: ReadinessChecklistProps) {
  const allOk = readiness?.allPassed ?? false
  const calibPct = Math.round(calibrationProgress * 100)
  const isSitup = exerciseId === 'situp'
  const calibTitle = isSitup ? dict.situpCalibrationTitle : dict.calibrationTitle
  const calibHint = isSitup
    ? situpCalibrationBlockReason
      ? dict.situpCalibrationBlockReasons[situpCalibrationBlockReason]
      : dict.situpCalibrationHint
    : dict.calibrationHint

  return (
    <section className="panel" aria-label={dict.readinessTitle}>
      <div className="panel-title-row">
        <h2 className="panel-title">{dict.readinessTitle}</h2>
        <span className={`status-tag ${allOk ? 'lime' : 'amber'}`}>
          {allOk ? dict.readinessReady : dict.readinessAdjust}
        </span>
      </div>

      <ul className="gate-grid">
        {ORDERED_GATES.map((id) => {
          const ok = readiness?.gates[id] ?? false
          return (
            <li key={id} className={`gate-item ${ok ? 'pass' : ''}`}>
              <span className="gate-dot" aria-hidden="true" />
              <span>
                {id === ReadinessGateId.VIEWPOINT_SUITABLE
                  ? isSitup
                    ? dict.situpViewpointGate
                    : dict.gates[id]
                  : dict.gates[id]}
              </span>
            </li>
          )
        })}
      </ul>

      <div className="calib-box">
        <div className="rom-header">
          <span>{calibTitle}</span>
          <span className="tabular">{isCalibrated ? '100%' : `${calibPct}%`}</span>
        </div>
        <div className="progress-track" role="progressbar" aria-valuenow={calibPct} aria-valuemin={0} aria-valuemax={100}>
          <div
            className={`progress-fill ${isCalibrated ? 'lime' : ''}`}
            style={{ width: `${isCalibrated ? 100 : calibPct}%` }}
          />
        </div>
        {!isCalibrated && <p className="calib-hint">{calibHint}</p>}
      </div>
    </section>
  )
}
