import type { ExerciseId } from '../exercises/contract'
import type { TranslationDictionary } from '../i18n/types'
import { IconCamera } from './Icons'
import { SetupGuideSvg } from './SetupGuideSvg'

interface ExerciseDiscoveryViewProps {
  dict: TranslationDictionary
  onConfigureExercise: (id: ExerciseId) => void
}

export function ExerciseDiscoveryView({
  dict,
  onConfigureExercise,
}: ExerciseDiscoveryViewProps) {
  const e = dict.exercisesPage

  const activeProtocols = [
    {
      id: 'squat' as ExerciseId,
      title: dict.exerciseSquat,
      summary: dict.squatAssessingSummary,
      cameraRule: e.squatCameraRule,
      calibRule: e.squatCalibRule,
      modes: `${dict.modeUnlimited} · ${dict.modeTimed30} · ${dict.modeTimed60}`,
    },
    {
      id: 'situp' as ExerciseId,
      title: dict.exerciseSitup,
      summary: dict.situpAssessingSummary,
      cameraRule: e.situpCameraRule,
      calibRule: e.situpCalibRule,
      modes: `${dict.modeUnlimited} · ${dict.modeTimed30} · ${dict.modeTimed60}`,
    },
  ]

  const plannedItems = [
    { title: e.pushupTitle, desc: e.pushupDesc },
    { title: e.shortRunTitle, desc: e.shortRunDesc },
    { title: e.sportsDiscoveryTitle, desc: e.sportsDiscoveryDesc },
    { title: e.leaderboardsTitle, desc: e.leaderboardsDesc },
  ]

  return (
    <div className="exercises-page">
      <header className="page-header exercises-page-header">
        <div>
          <h1 className="page-title">{e.title}</h1>
          <p className="page-subtitle">{e.subtitle}</p>
        </div>
        <div className="exercises-header-aside">
          <strong className="exercises-header-aside-title">{e.activeHeading}</strong>
          <span className="muted-note">{e.activeSub}</span>
        </div>
      </header>

      <section className="exercises-section" aria-label={e.activeHeading}>
        <div className="protocol-grid">
          {activeProtocols.map((item) => (
            <article key={item.id} className="protocol-card">
              <div className="protocol-card-body">
                <div className="protocol-card-head">
                  <h3 className="protocol-title">{item.title}</h3>
                  <span className="status-tag valid">{dict.provenanceMeasured}</span>
                </div>

                <SetupGuideSvg exerciseId={item.id} variant="blueprint" dict={dict} />

                <p className="protocol-summary">{item.summary}</p>

                <div className="protocol-table-wrap">
                  <table className="protocol-specs-table">
                    <tbody>
                      <tr>
                        <td>{e.cameraRuleLabel}</td>
                        <td className="tabular v2-blue">{item.cameraRule}</td>
                      </tr>
                      <tr>
                        <td>{e.calibrationRuleLabel}</td>
                        <td className="tabular">{item.calibRule}</td>
                      </tr>
                      <tr>
                        <td>{e.modesLabel}</td>
                        <td className="tabular">{item.modes}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <button
                type="button"
                className={
                  item.id === 'squat' ? 'btn-primary protocol-cta' : 'btn-bronze protocol-cta'
                }
                onClick={() => onConfigureExercise(item.id)}
              >
                <IconCamera size={16} />
                <span>{e.configureAndStart}</span>
              </button>
            </article>
          ))}
        </div>
      </section>

      <section className="panel roadmap-panel" aria-label={e.plannedHeading}>
        <div className="panel-title-row">
          <div>
            <h2 className="panel-title">{e.plannedHeading}</h2>
            <p className="muted-note">{e.plannedNote}</p>
          </div>
        </div>

        <ul className="roadmap-list">
          {plannedItems.map((item) => (
            <li key={item.title} className="roadmap-row">
              <div className="roadmap-row-copy">
                <strong>{item.title}</strong>
                <p className="muted-note">{item.desc}</p>
              </div>
              <span className="status-tag bronze">{e.plannedBadge}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
