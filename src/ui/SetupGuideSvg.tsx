import type { ExerciseId } from '../exercises/contract'
import type { TranslationDictionary } from '../i18n/types'

interface SetupGuideSvgProps {
  exerciseId?: ExerciseId
  variant?: 'compact' | 'blueprint' | 'pip'
  dict?: TranslationDictionary
}

const SVG_FONT = 'Anek Tamil Variable, Anek Latin Variable, sans-serif'

function SquatUnifiedBlueprint({ labels }: { labels: TranslationDictionary['demoSvg'] }) {
  return (
    <svg
      className="demo-unified-svg"
      width="520"
      height="186"
      viewBox="0 0 520 186"
      role="img"
      aria-label={labels.squatAria}
    >
      <defs>
        <linearGradient id="olirConeGrad" x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stopColor="#F07859" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#F07859" stopOpacity="0" />
        </linearGradient>
      </defs>

      <rect x="0" y="0" width="520" height="186" fill="var(--demo-bg)" />

      {/* Subtle architectural floor baseline */}
      <line x1="20" y1="150" x2="500" y2="150" stroke="var(--demo-line)" strokeWidth="1.4" />
      {/* Center divider */}
      <line x1="258" y1="18" x2="258" y2="164" stroke="var(--demo-line)" strokeWidth="1" strokeDasharray="3 5" opacity="0.7" />
      <path d="M254 90 L264 90 M261 85 L266 90 L261 95" stroke="#B8A58B" strokeWidth="1.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />

      {/* PHASE 01: CALIBRATED START */}
      <text x="24" y="26" fill="#B8A58B" fontSize="9.5" fontWeight="700" fontFamily={SVG_FONT}>
        {labels.squatStartTag}
      </text>
      {/* Camera silhouette */}
      <polygon points="62,74 176,34 176,150 62,92" fill="url(#olirConeGrad)" />
      <rect x="34" y="72" width="26" height="20" rx="4" fill="#1E2430" stroke="#F07859" strokeWidth="1.5" />
      <polygon points="60,78 70,72 70,92 60,86" fill="#E9A36F" opacity="0.92" />
      {/* Distance label */}
      <line x1="68" y1="164" x2="178" y2="164" stroke="var(--demo-muted)" strokeWidth="1" />
      <text x="123" y="176" textAnchor="middle" fill="var(--demo-muted)" fontSize="9" fontFamily={SVG_FONT}>
        {labels.squatDistTag}
      </text>
      {/* Upright figure */}
      <circle cx="182" cy="48" r="9.5" fill="var(--demo-figure)" />
      <line x1="182" y1="58" x2="182" y2="96" stroke="var(--demo-figure)" strokeWidth="5.2" strokeLinecap="round" />
      <line x1="182" y1="68" x2="164" y2="86" stroke="#9EA5B1" strokeWidth="3.4" strokeLinecap="round" />
      <line x1="182" y1="96" x2="180" y2="122" stroke="#E9A36F" strokeWidth="4.6" strokeLinecap="round" />
      <line x1="180" y1="122" x2="182" y2="147" stroke="#E9A36F" strokeWidth="4.6" strokeLinecap="round" />
      <line x1="182" y1="147" x2="195" y2="147" stroke="var(--demo-figure)" strokeWidth="3.6" strokeLinecap="round" />
      <circle cx="182" cy="96" r="3.6" fill="#10141C" stroke="#E9A36F" strokeWidth="1.8" />
      <text x="182" y="30" textAnchor="middle" fill="#E9A36F" fontSize="9" fontWeight="700" fontFamily={SVG_FONT}>
        {labels.squatHoldTag}
      </text>

      {/* PHASE 02: VALIDATED TARGET */}
      <text x="278" y="26" fill="#66CFA0" fontSize="9.5" fontWeight="700" fontFamily={SVG_FONT}>
        {labels.squatTargetTag}
      </text>
      {/* Shallow rejected reference */}
      <line x1="278" y1="84" x2="438" y2="84" stroke="#E5485B" strokeWidth="1.2" strokeDasharray="4 4" opacity="0.88" />
      <text x="278" y="75" fill="#FF8594" fontSize="8.2" fontWeight="600" fontFamily={SVG_FONT}>
        {labels.squatShallowTag}
      </text>
      {/* Parallel accepted line */}
      <line x1="278" y1="108" x2="452" y2="108" stroke="#38C988" strokeWidth="1.5" strokeDasharray="4 3" opacity="0.92" />
      <text x="278" y="122" fill="#66CFA0" fontSize="8.4" fontWeight="700" fontFamily={SVG_FONT}>
        {labels.squatParallelTag}
      </text>
      {/* Squatted figure */}
      <circle cx="386" cy="58" r="9.5" fill="var(--demo-figure)" />
      <line x1="384" y1="68" x2="404" y2="107" stroke="var(--demo-figure)" strokeWidth="5.2" strokeLinecap="round" />
      <line x1="389" y1="74" x2="365" y2="79" stroke="#9EA5B1" strokeWidth="3.4" strokeLinecap="round" />
      <line x1="404" y1="107" x2="364" y2="108" stroke="#38C988" strokeWidth="5" strokeLinecap="round" />
      <line x1="364" y1="108" x2="375" y2="147" stroke="#38C988" strokeWidth="4.8" strokeLinecap="round" />
      <line x1="375" y1="147" x2="391" y2="147" stroke="var(--demo-figure)" strokeWidth="3.6" strokeLinecap="round" />
      <circle cx="404" cy="107" r="4" fill="#10141C" stroke="#F07859" strokeWidth="2" />
      <circle cx="364" cy="108" r="4" fill="#10141C" stroke="#38C988" strokeWidth="2" />
      {/* Vertical motion cue */}
      <path d="M466 64 L466 108" stroke="#F07859" strokeWidth="1.6" strokeLinecap="round" />
      <polygon points="466,114 461,105 471,105" fill="#F07859" />
      <text x="392" y="176" textAnchor="middle" fill="var(--demo-muted)" fontSize="9" fontFamily={SVG_FONT}>
        {labels.squatBottomCue}
      </text>
    </svg>
  )
}

function SitupUnifiedBlueprint({ labels }: { labels: TranslationDictionary['demoSvg'] }) {
  return (
    <svg
      className="demo-unified-svg"
      width="520"
      height="186"
      viewBox="0 0 520 186"
      role="img"
      aria-label={labels.situpAria}
    >
      <defs>
        <linearGradient id="olirSitupCone" x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stopColor="#F07859" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#F07859" stopOpacity="0" />
        </linearGradient>
      </defs>

      <rect x="0" y="0" width="520" height="186" fill="var(--demo-bg)" />
      <line x1="20" y1="142" x2="500" y2="142" stroke="var(--demo-line)" strokeWidth="1.4" />
      <line x1="258" y1="18" x2="258" y2="164" stroke="var(--demo-line)" strokeWidth="1" strokeDasharray="3 5" opacity="0.7" />
      <path d="M254 90 L264 90 M261 85 L266 90 L261 95" stroke="#B8A58B" strokeWidth="1.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />

      {/* PHASE 01: SUPINE START */}
      <text x="24" y="26" fill="#B8A58B" fontSize="9.5" fontWeight="700" fontFamily={SVG_FONT}>
        {labels.situpStartTag}
      </text>
      <polygon points="56,114 218,76 218,144 56,130" fill="url(#olirSitupCone)" />
      <rect x="30" y="112" width="24" height="19" rx="4" fill="#1E2430" stroke="#F07859" strokeWidth="1.5" />
      <polygon points="54,118 64,112 64,131 54,125" fill="#E9A36F" opacity="0.92" />
      {/* Athlete lying supine */}
      <circle cx="96" cy="128" r="8.5" fill="var(--demo-figure)" />
      <line x1="105" y1="133" x2="152" y2="136" stroke="var(--demo-figure)" strokeWidth="5" strokeLinecap="round" />
      <line x1="152" y1="136" x2="180" y2="96" stroke="#E9A36F" strokeWidth="4.6" strokeLinecap="round" />
      <line x1="180" y1="96" x2="208" y2="138" stroke="#E9A36F" strokeWidth="4.6" strokeLinecap="round" />
      <line x1="208" y1="138" x2="222" y2="138" stroke="var(--demo-figure)" strokeWidth="3.6" strokeLinecap="round" />
      <circle cx="152" cy="136" r="3.6" fill="#10141C" stroke="#E9A36F" strokeWidth="1.8" />
      <text x="132" y="170" textAnchor="middle" fill="var(--demo-muted)" fontSize="9" fontFamily={SVG_FONT}>
        {labels.situpCamTag}
      </text>

      {/* PHASE 02: TARGET RISE */}
      <text x="278" y="26" fill="#66CFA0" fontSize="9.5" fontWeight="700" fontFamily={SVG_FONT}>
        {labels.situpTargetTag}
      </text>
      {/* Flat supine ghost */}
      <line x1="306" y1="135" x2="366" y2="135" stroke="var(--demo-muted)" strokeWidth="2.8" strokeDasharray="3 4" opacity="0.55" />
      {/* Rise angle arc */}
      <path d="M326 135 A 44 44 0 0 1 350 92" fill="none" stroke="#F07859" strokeWidth="1.8" strokeDasharray="3 2" />
      <text x="308" y="96" fill="#F07859" fontSize="10.5" fontWeight="700" fontFamily={SVG_FONT}>
        {labels.situpAngleTag}
      </text>
      {/* Curled torso */}
      <circle cx="348" cy="74" r="8.5" fill="var(--demo-figure)" />
      <line x1="352" y1="84" x2="368" y2="135" stroke="#38C988" strokeWidth="5.2" strokeLinecap="round" />
      <line x1="356" y1="94" x2="380" y2="96" stroke="#9EA5B1" strokeWidth="3.4" strokeLinecap="round" />
      <line x1="368" y1="135" x2="400" y2="96" stroke="#38C988" strokeWidth="4.6" strokeLinecap="round" />
      <line x1="400" y1="96" x2="428" y2="138" stroke="#38C988" strokeWidth="4.6" strokeLinecap="round" />
      <line x1="428" y1="138" x2="442" y2="138" stroke="var(--demo-figure)" strokeWidth="3.6" strokeLinecap="round" />
      {/* Grounded contact markers */}
      <line x1="358" y1="147" x2="378" y2="147" stroke="#38C988" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="424" y1="147" x2="446" y2="147" stroke="#38C988" strokeWidth="2.5" strokeLinecap="round" />
      <text x="392" y="170" textAnchor="middle" fill="var(--demo-muted)" fontSize="9" fontFamily={SVG_FONT}>
        {labels.situpBottomCue}
      </text>
    </svg>
  )
}

const DEFAULT_SVG_LABELS: TranslationDictionary['demoSvg'] = {
  squatStartTag: '01 · START',
  squatHoldTag: '~1s hold',
  squatDistTag: '~2.0 m · 35°–45°',
  squatTargetTag: '02 · PARALLEL',
  squatShallowTag: 'shallow (rejected)',
  squatParallelTag: 'parallel depth',
  squatBottomCue: 'hip crease ≤ knee → stand fully tall',
  squatAria:
    'Two-phase squat setup and target depth diagram: standing upright 2 meters away at 35 to 45 degrees, then lowering hips to parallel knee level',
  situpStartTag: '01 · SUPINE START',
  situpCamTag: 'low camera · 45°–90° side (~2.0 m)',
  situpTargetTag: '02 · TOP VALIDATED',
  situpAngleTag: '≥ 54°',
  situpBottomCue: 'hips & feet grounded → lower fully flat',
  situpAria:
    'Two-phase sit-up setup and target rise diagram: low side camera showing athlete supine with bent knees, then curling torso at least 54 degrees toward knees',
  compactSquatDist: '~2.0 m · 35°–45°',
  compactSitupDist: '~2.0 m · 45°–90°',
  pipSquatAria: 'Squat target form reference',
  pipSitupAria: 'Sit-up target form reference',
}

export function SetupGuideSvg({
  exerciseId = 'squat',
  variant = 'compact',
  dict,
}: SetupGuideSvgProps) {
  const isSitup = exerciseId === 'situp'
  const labels = dict?.demoSvg ?? DEFAULT_SVG_LABELS

  if (variant === 'pip') {
    return (
      <svg
        width="68"
        height="50"
        viewBox="0 0 68 50"
        role="img"
        aria-label={isSitup ? labels.pipSitupAria : labels.pipSquatAria}
      >
        <rect x="0" y="0" width="68" height="50" fill="rgba(13, 16, 23, 0.9)" />
        <line x1="8" y1="42" x2="60" y2="42" stroke="#39434D" strokeWidth="1" />
        {isSitup ? (
          <>
            <circle cx="24" cy="18" r="3.5" fill="#F1EFEA" />
            <line x1="26" y1="22" x2="32" y2="39" stroke="#38C988" strokeWidth="2.4" strokeLinecap="round" />
            <line x1="32" y1="39" x2="43" y2="25" stroke="#38C988" strokeWidth="2.2" strokeLinecap="round" />
            <line x1="43" y1="25" x2="53" y2="40" stroke="#38C988" strokeWidth="2.2" strokeLinecap="round" />
          </>
        ) : (
          <>
            <line x1="14" y1="28" x2="54" y2="28" stroke="#38C988" strokeWidth="0.9" strokeDasharray="2 2" />
            <circle cx="34" cy="11" r="3.5" fill="#F1EFEA" />
            <line x1="33" y1="15" x2="40" y2="28" stroke="#F1EFEA" strokeWidth="2.4" strokeLinecap="round" />
            <line x1="40" y1="28" x2="26" y2="28" stroke="#38C988" strokeWidth="2.4" strokeLinecap="round" />
            <line x1="26" y1="28" x2="30" y2="41" stroke="#38C988" strokeWidth="2.2" strokeLinecap="round" />
          </>
        )}
      </svg>
    )
  }

  if (variant === 'blueprint' && dict) {
    return (
      <div className="demo-theater" aria-label={dict.demoSectionTitle}>
        <div className="demo-theater-head">
          <span className="demo-theater-title">{dict.demoSectionTitle}</span>
          <span className="status-tag">{dict.demoStaticBadge}</span>
        </div>
        {isSitup ? (
          <SitupUnifiedBlueprint labels={labels} />
        ) : (
          <SquatUnifiedBlueprint labels={labels} />
        )}
        <div className="demo-captions-row">
          <div className="demo-caption-col">
            <span className="demo-caption-label">{dict.demoPhase1Label}</span>
            <p className="demo-caption-desc">
              {isSitup ? dict.demoSitupPhase1Desc : dict.demoSquatPhase1Desc}
            </p>
          </div>
          <div className="demo-caption-col">
            <span className="demo-caption-label">{dict.demoPhase2Label}</span>
            <p className="demo-caption-desc">
              {isSitup ? dict.demoSitupPhase2Desc : dict.demoSquatPhase2Desc}
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (isSitup) {
    return (
      <svg
        width="124"
        height="88"
        viewBox="0 0 220 136"
        role="img"
        aria-label={labels.situpAria}
      >
        <rect x="1" y="1" width="218" height="134" rx="10" fill="var(--demo-bg)" stroke="var(--demo-line)" />
        <line x1="14" y1="100" x2="206" y2="100" stroke="var(--demo-line)" strokeWidth="2" />
        <rect x="16" y="76" width="24" height="17" rx="3" fill="#1E2430" stroke="#F07859" strokeWidth="2" />
        <polygon points="40,81 49,76 49,93 40,88" fill="#E9A36F" opacity="0.9" />
        <circle cx="80" cy="88" r="8" fill="var(--demo-figure)" />
        <line x1="88" y1="92" x2="128" y2="94" stroke="var(--demo-figure)" strokeWidth="5" strokeLinecap="round" />
        <line x1="128" y1="94" x2="152" y2="62" stroke="#38C988" strokeWidth="5" strokeLinecap="round" />
        <line x1="152" y1="62" x2="176" y2="96" stroke="#38C988" strokeWidth="5" strokeLinecap="round" />
        <text x="110" y="122" textAnchor="middle" fill="var(--demo-muted)" fontSize="11.5" fontFamily={SVG_FONT}>
          {labels.compactSitupDist}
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
      aria-label={labels.squatAria}
    >
      <rect x="1" y="1" width="218" height="134" rx="10" fill="var(--demo-bg)" stroke="var(--demo-line)" />
      <line x1="14" y1="112" x2="206" y2="112" stroke="var(--demo-line)" strokeWidth="2" />
      <rect x="18" y="54" width="24" height="18" rx="3" fill="#1E2430" stroke="#F07859" strokeWidth="2" />
      <polygon points="42,59 52,53 52,73 42,67" fill="#E9A36F" opacity="0.9" />
      <line x1="116" y1="80" x2="180" y2="80" stroke="#38C988" strokeWidth="2" strokeDasharray="4 3" />
      <circle cx="152" cy="40" r="8" fill="var(--demo-figure)" />
      <line x1="150" y1="48" x2="164" y2="80" stroke="var(--demo-figure)" strokeWidth="5" strokeLinecap="round" />
      <line x1="164" y1="80" x2="132" y2="81" stroke="#38C988" strokeWidth="5" strokeLinecap="round" />
      <line x1="132" y1="81" x2="140" y2="110" stroke="#38C988" strokeWidth="5" strokeLinecap="round" />
      <text x="110" y="128" textAnchor="middle" fill="var(--demo-muted)" fontSize="11.5" fontFamily={SVG_FONT}>
        {labels.compactSquatDist}
      </text>
    </svg>
  )
}
