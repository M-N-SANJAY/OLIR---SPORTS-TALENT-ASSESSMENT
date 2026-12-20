import type { ExerciseId } from '../exercises/contract'
import type { TranslationDictionary } from '../i18n/types'

interface SetupGuideSvgProps {
  exerciseId?: ExerciseId
  variant?: 'compact' | 'blueprint'
  dict?: TranslationDictionary
}

function SquatStartSvg({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="220"
      height="136"
      viewBox="0 0 220 136"
      role="img"
      aria-label="Camera positioned 2 meters away at a 35 to 45 degree diagonal angle showing an upright standing athlete"
    >
      <rect x="1" y="1" width="218" height="134" rx="3" fill="var(--demo-bg)" stroke="var(--demo-line)" />
      {/* Floor reference line */}
      <line x1="14" y1="112" x2="206" y2="112" stroke="var(--demo-line)" strokeWidth="1.5" />
      {/* Camera block */}
      <rect x="18" y="54" width="24" height="18" rx="2" fill="var(--bg-elevated)" stroke="var(--accent-primary)" strokeWidth="1.6" />
      <polygon points="42,59 52,53 52,73 42,67" fill="var(--accent-primary)" opacity="0.9" />
      {/* Optical framing cone */}
      <path
        d="M53 57 L166 18 M53 69 L166 112"
        stroke="var(--accent-primary)"
        strokeWidth="1"
        strokeDasharray="4 4"
        opacity="0.5"
      />
      {/* Distance line */}
      <line x1="54" y1="122" x2="162" y2="122" stroke="var(--demo-muted)" strokeWidth="1" />
      <text x="108" y="131" textAnchor="middle" fill="var(--demo-muted)" fontSize="9.5" fontFamily="Anek Latin Variable, sans-serif">
        ~2.0 m · 35°–45°
      </text>
      {/* Upright standing silhouette */}
      <circle cx="164" cy="30" r="8" fill="var(--demo-figure)" />
      <line x1="164" y1="38" x2="164" y2="70" stroke="var(--demo-figure)" strokeWidth="4.5" strokeLinecap="round" />
      <line x1="164" y1="46" x2="150" y2="62" stroke="var(--demo-muted)" strokeWidth="3" strokeLinecap="round" />
      <line x1="164" y1="70" x2="162" y2="91" stroke="var(--status-valid-chart)" strokeWidth="4" strokeLinecap="round" />
      <line x1="162" y1="91" x2="164" y2="110" stroke="var(--status-valid-chart)" strokeWidth="4" strokeLinecap="round" />
      <line x1="164" y1="110" x2="174" y2="110" stroke="var(--demo-figure)" strokeWidth="3.2" strokeLinecap="round" />
      {/* Calibration ticks */}
      <line x1="146" y1="70" x2="182" y2="70" stroke="var(--accent-primary)" strokeWidth="1" strokeDasharray="2 3" opacity="0.6" />
      <text x="164" y="16" textAnchor="middle" fill="var(--status-valid-chart)" fontSize="9" fontWeight="700" fontFamily="Anek Latin Variable, sans-serif">
        ~1s
      </text>
    </svg>
  )
}

function SquatTargetSvg({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="220"
      height="136"
      viewBox="0 0 220 136"
      role="img"
      aria-label="Parallel squat target showing thigh crease reaching knee level in green and shallow stop above parallel in red"
    >
      <rect x="1" y="1" width="218" height="134" rx="3" fill="var(--demo-bg)" stroke="var(--demo-line)" />
      {/* Floor line */}
      <line x1="14" y1="112" x2="206" y2="112" stroke="var(--demo-line)" strokeWidth="1.5" />
      {/* Shallow threshold line (rejected) */}
      <line x1="58" y1="62" x2="162" y2="62" stroke="var(--status-reject-chart)" strokeWidth="1.2" strokeDasharray="4 3" opacity="0.85" />
      <text x="60" y="57" fill="var(--status-reject-chart)" fontSize="8.5" fontWeight="700" fontFamily="Anek Latin Variable, sans-serif">
        × shallow
      </text>
      {/* Parallel depth target line (accepted) */}
      <line x1="58" y1="80" x2="168" y2="80" stroke="var(--status-valid-chart)" strokeWidth="1.5" strokeDasharray="3 2" />
      <text x="60" y="92" fill="var(--status-valid-chart)" fontSize="8.5" fontWeight="700" fontFamily="Anek Latin Variable, sans-serif">
        parallel
      </text>
      {/* Athlete at valid parallel squat */}
      <circle cx="132" cy="40" r="8" fill="var(--demo-figure)" />
      <line x1="130" y1="48" x2="146" y2="80" stroke="var(--demo-figure)" strokeWidth="4.5" strokeLinecap="round" />
      <line x1="134" y1="54" x2="108" y2="56" stroke="var(--demo-muted)" strokeWidth="3" strokeLinecap="round" />
      {/* Thigh parallel line */}
      <line x1="146" y1="80" x2="114" y2="81" stroke="var(--status-valid-chart)" strokeWidth="4.4" strokeLinecap="round" />
      {/* Shin */}
      <line x1="114" y1="81" x2="122" y2="110" stroke="var(--status-valid-chart)" strokeWidth="4.2" strokeLinecap="round" />
      {/* Foot */}
      <line x1="122" y1="110" x2="136" y2="110" stroke="var(--demo-figure)" strokeWidth="3.2" strokeLinecap="round" />
      {/* Joint emphasis */}
      <circle cx="146" cy="80" r="3.5" fill="var(--accent-primary)" />
      <circle cx="114" cy="81" r="3.5" fill="var(--status-valid-chart)" />
      {/* Up/down motion arrow */}
      <path d="M180 48 L180 80" stroke="var(--accent-primary)" strokeWidth="1.5" />
      <polygon points="180,85 176,77 184,77" fill="var(--accent-primary)" />
      <text x="110" y="128" textAnchor="middle" fill="var(--demo-muted)" fontSize="9" fontFamily="Anek Latin Variable, sans-serif">
        hip ≤ knee → stand tall
      </text>
    </svg>
  )
}

function SitupStartSvg({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="220"
      height="136"
      viewBox="0 0 220 136"
      role="img"
      aria-label="Low floor-level side camera 2 meters away showing athlete lying supine with knees bent and feet planted"
    >
      <rect x="1" y="1" width="218" height="134" rx="3" fill="var(--demo-bg)" stroke="var(--demo-line)" />
      {/* Floor line */}
      <line x1="14" y1="100" x2="206" y2="100" stroke="var(--demo-line)" strokeWidth="1.5" />
      {/* Low camera */}
      <rect x="16" y="76" width="24" height="17" rx="2" fill="var(--bg-elevated)" stroke="var(--accent-primary)" strokeWidth="1.6" />
      <polygon points="40,81 49,76 49,93 40,88" fill="var(--accent-primary)" opacity="0.9" />
      {/* Framing cone */}
      <path
        d="M50 78 L186 42 M50 90 L196 102"
        stroke="var(--accent-primary)"
        strokeWidth="1"
        strokeDasharray="4 4"
        opacity="0.45"
      />
      {/* Supine athlete */}
      <circle cx="80" cy="88" r="7.5" fill="var(--demo-figure)" />
      <line x1="88" y1="92" x2="128" y2="94" stroke="var(--demo-figure)" strokeWidth="4.5" strokeLinecap="round" />
      {/* Bent knees & grounded feet */}
      <line x1="128" y1="94" x2="152" y2="62" stroke="var(--status-valid-chart)" strokeWidth="4" strokeLinecap="round" />
      <line x1="152" y1="62" x2="176" y2="96" stroke="var(--status-valid-chart)" strokeWidth="4" strokeLinecap="round" />
      <line x1="176" y1="96" x2="188" y2="96" stroke="var(--demo-figure)" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="128" cy="94" r="3" fill="var(--accent-primary)" />
      <text x="110" y="122" textAnchor="middle" fill="var(--demo-muted)" fontSize="9.5" fontFamily="Anek Latin Variable, sans-serif">
        ~2.0 m · 45°–90° side
      </text>
    </svg>
  )
}

function SitupTargetSvg({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="220"
      height="136"
      viewBox="0 0 220 136"
      role="img"
      aria-label="Valid sit-up showing torso curled upward at least 54 degrees toward bent knees with hips and feet grounded"
    >
      <rect x="1" y="1" width="218" height="134" rx="3" fill="var(--demo-bg)" stroke="var(--demo-line)" />
      {/* Floor line */}
      <line x1="14" y1="100" x2="206" y2="100" stroke="var(--demo-line)" strokeWidth="1.5" />
      {/* Supine baseline ghost */}
      <line x1="68" y1="94" x2="116" y2="94" stroke="var(--demo-muted)" strokeWidth="2.5" strokeDasharray="3 3" opacity="0.55" />
      {/* Rise angle arc */}
      <path d="M84 94 A 34 34 0 0 1 104 60" fill="none" stroke="var(--accent-primary)" strokeWidth="1.6" strokeDasharray="3 2" />
      <text x="72" y="64" fill="var(--accent-primary-text)" fontSize="9.5" fontWeight="700" fontFamily="Anek Latin Variable, sans-serif">
        ≥ 54°
      </text>
      {/* Curled torso at validated top */}
      <circle cx="102" cy="48" r="7.5" fill="var(--demo-figure)" />
      <line x1="105" y1="56" x2="118" y2="94" stroke="var(--status-valid-chart)" strokeWidth="4.5" strokeLinecap="round" />
      {/* Arms */}
      <line x1="109" y1="64" x2="128" y2="66" stroke="var(--demo-muted)" strokeWidth="3" strokeLinecap="round" />
      {/* Bent knees & grounded feet */}
      <line x1="118" y1="94" x2="144" y2="62" stroke="var(--status-valid-chart)" strokeWidth="4" strokeLinecap="round" />
      <line x1="144" y1="62" x2="168" y2="96" stroke="var(--status-valid-chart)" strokeWidth="4" strokeLinecap="round" />
      <line x1="168" y1="96" x2="180" y2="96" stroke="var(--demo-figure)" strokeWidth="3.2" strokeLinecap="round" />
      {/* Grounded contact markers */}
      <line x1="110" y1="104" x2="126" y2="104" stroke="var(--status-valid-chart)" strokeWidth="2.2" />
      <line x1="164" y1="104" x2="184" y2="104" stroke="var(--status-valid-chart)" strokeWidth="2.2" />
      <text x="110" y="124" textAnchor="middle" fill="var(--demo-muted)" fontSize="9" fontFamily="Anek Latin Variable, sans-serif">
        hips & feet grounded → return flat
      </text>
    </svg>
  )
}

export function SetupGuideSvg({
  exerciseId = 'squat',
  variant = 'compact',
  dict,
}: SetupGuideSvgProps) {
  if (variant === 'blueprint' && dict) {
    const isSitup = exerciseId === 'situp'
    return (
      <div className="demo-blueprint-card" aria-label={dict.demoSectionTitle}>
        <div className="demo-blueprint-head">
          <span className="demo-blueprint-title">{dict.demoSectionTitle}</span>
          <span className="status-tag">{dict.demoStaticBadge}</span>
        </div>
        <div className="demo-blueprint-grid">
          <figure className="demo-phase-tile">
            <figcaption className="demo-phase-label">{dict.demoPhase1Label}</figcaption>
            {isSitup ? (
              <SitupStartSvg className="demo-phase-svg" />
            ) : (
              <SquatStartSvg className="demo-phase-svg" />
            )}
            <p className="demo-phase-desc">
              {isSitup ? dict.demoSitupPhase1Desc : dict.demoSquatPhase1Desc}
            </p>
          </figure>

          <figure className="demo-phase-tile">
            <figcaption className="demo-phase-label">{dict.demoPhase2Label}</figcaption>
            {isSitup ? (
              <SitupTargetSvg className="demo-phase-svg" />
            ) : (
              <SquatTargetSvg className="demo-phase-svg" />
            )}
            <p className="demo-phase-desc">
              {isSitup ? dict.demoSitupPhase2Desc : dict.demoSquatPhase2Desc}
            </p>
          </figure>
        </div>
      </div>
    )
  }

  if (exerciseId === 'situp') {
    return (
      <svg
        width="124"
        height="88"
        viewBox="0 0 220 136"
        role="img"
        aria-label="Camera positioned low at floor level 2 meters away at a side or diagonal angle showing a supine athlete with bent knees"
      >
        <rect x="1" y="1" width="218" height="134" rx="4" fill="var(--demo-bg)" stroke="var(--demo-line)" />
        <line x1="14" y1="100" x2="206" y2="100" stroke="var(--demo-line)" strokeWidth="2" />
        <rect x="16" y="76" width="24" height="17" rx="2" fill="var(--bg-elevated)" stroke="var(--accent-primary)" strokeWidth="2" />
        <polygon points="40,81 49,76 49,93 40,88" fill="var(--accent-primary)" opacity="0.9" />
        <circle cx="80" cy="88" r="8" fill="var(--demo-figure)" />
        <line x1="88" y1="92" x2="128" y2="94" stroke="var(--demo-figure)" strokeWidth="5" strokeLinecap="round" />
        <line x1="128" y1="94" x2="152" y2="62" stroke="var(--status-valid-chart)" strokeWidth="5" strokeLinecap="round" />
        <line x1="152" y1="62" x2="176" y2="96" stroke="var(--status-valid-chart)" strokeWidth="5" strokeLinecap="round" />
        <text x="110" y="122" textAnchor="middle" fill="var(--demo-muted)" fontSize="12" fontFamily="Anek Latin Variable, sans-serif">
          ~2.0 m · 45°–90°
        </text>
      </svg>
    )
  }

  return (
    <svg
      width="124"
      height="88"
      viewBox="0 0 220 136"
      role="img"
      aria-label="Camera positioned 2 meters away at a 35 to 45 degree diagonal angle showing full body"
    >
      <rect x="1" y="1" width="218" height="134" rx="4" fill="var(--demo-bg)" stroke="var(--demo-line)" />
      <line x1="14" y1="112" x2="206" y2="112" stroke="var(--demo-line)" strokeWidth="2" />
      <rect x="18" y="54" width="24" height="18" rx="2" fill="var(--bg-elevated)" stroke="var(--accent-primary)" strokeWidth="2" />
      <polygon points="42,59 52,53 52,73 42,67" fill="var(--accent-primary)" opacity="0.9" />
      <line x1="116" y1="80" x2="180" y2="80" stroke="var(--status-valid-chart)" strokeWidth="2" strokeDasharray="4 3" />
      <circle cx="152" cy="40" r="8" fill="var(--demo-figure)" />
      <line x1="150" y1="48" x2="164" y2="80" stroke="var(--demo-figure)" strokeWidth="5" strokeLinecap="round" />
      <line x1="164" y1="80" x2="132" y2="81" stroke="var(--status-valid-chart)" strokeWidth="5" strokeLinecap="round" />
      <line x1="132" y1="81" x2="140" y2="110" stroke="var(--status-valid-chart)" strokeWidth="5" strokeLinecap="round" />
      <text x="110" y="128" textAnchor="middle" fill="var(--demo-muted)" fontSize="12" fontFamily="Anek Latin Variable, sans-serif">
        ~2.0 m · 35°–45°
      </text>
    </svg>
  )
}
