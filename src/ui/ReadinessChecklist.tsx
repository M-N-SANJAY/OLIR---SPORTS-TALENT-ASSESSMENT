import { useState } from 'react'
import type { ExerciseId } from '../exercises/contract'
import type { SitupCalibrationBlockReason } from '../exercises/situp/situpTypes'
import { ReadinessGateId, type ReadinessEvaluation } from '../exercises/types'
import type { TranslationDictionary } from '../i18n/types'
import { IconCheck } from './Icons'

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
  const [expandedWhileReady, setExpandedWhileReady] = useState(false)

  const allOk = readiness?.allPassed ?? false
  const calibPct = Math.round(calibrationProgress * 100)
  const isSitup = exerciseId === 'situp'
  const calibTitle = isSitup ? dict.situpCalibrationTitle : dict.calibrationTitle
  const calibHint = isSitup
    ? situpCalibrationBlockReason
      ? dict.situpCalibrationBlockReasons[situpCalibrationBlockReason]
      : dict.situpCalibrationHint
    : dict.calibrationHint

  if (isCalibrated && allOk && !expandedWhileReady) {
    return (
      <section className="readiness-compact-bar" aria-label={dict.readinessTitle}>
        <span className="readiness-compact-label">
          <IconCheck size={15} />
          <span>{dict.readinessCompactReady}</span>
        </span>
        <button
          type="button"
          className="chip-btn is-compact"
          onClick={() => setExpandedWhileReady(true)}
        >
          {dict.readinessShowChecks}
        </button>
      </section>
    )
  }

  return (
    <section className="panel" aria-label={dict.readinessTitle}>
      <div className="panel-title-row">
        <h2 className="panel-title">{dict.readinessTitle}</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className={`status-tag ${allOk ? 'valid' : 'caution'}`}>
            {allOk ? dict.readinessReady : dict.readinessAdjust}
          </span>
          {isCalibrated && allOk && (
            <button
              type="button"
              className="chip-btn is-compact"
              onClick={() => setExpandedWhileReady(false)}
            >
              {dict.readinessHideChecks}
            </button>
          )}
        </div>
      </div>

      <ul className="gate-grid">
        {ORDERED_GATES.map((id) => {
          const ok = readiness?.gates[id] ?? false
          return (
            <li key={id} className={`gate-item ${ok ? 'pass' : ''}`}>
              <span className="gate-marker" aria-hidden="true">
                {ok ? <IconCheck size={13} /> : <span className="gate-dot-pending" />}
              </span>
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
        <div
          className="progress-track"
          role="progressbar"
          aria-valuenow={isCalibrated ? 100 : calibPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={`progress-fill ${isCalibrated ? 'valid' : ''}`}
            style={{ width: `${isCalibrated ? 100 : calibPct}%` }}
          />
        </div>
        {!isCalibrated && <p className="calib-hint">{calibHint}</p>}
      </div>
    </section>
  )
}
