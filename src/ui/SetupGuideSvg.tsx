import type { ExerciseId } from '../exercises/contract'

interface SetupGuideSvgProps {
  exerciseId?: ExerciseId
}

export function SetupGuideSvg({ exerciseId = 'squat' }: SetupGuideSvgProps) {
  if (exerciseId === 'vertical_jump') {
    return (
      <svg
        width="120"
        height="92"
        viewBox="0 0 120 92"
        role="img"
        aria-label="Camera positioned 2.5 meters away at a side or diagonal angle with headroom above the standing athlete and both feet visible"
      >
        <rect x="2" y="2" width="116" height="88" rx="10" fill="#0d1014" stroke="#28303e" />
        {/* Headroom zone */}
        <rect x="66" y="8" width="42" height="22" fill="rgba(200, 255, 46, 0.08)" stroke="#c8ff2e" strokeWidth="1" strokeDasharray="3 3" />
        {/* Floor line */}
        <line x1="12" y1="72" x2="108" y2="72" stroke="#28303e" strokeWidth="1.5" />
        {/* Camera icon */}
        <rect x="10" y="38" width="15" height="11" rx="2.5" fill="#28303e" stroke="#c8ff2e" strokeWidth="1.5" />
        <polygon points="25,41 31,38 31,49 25,46" fill="#c8ff2e" opacity="0.85" />
        {/* Sightline cone */}
        <path d="M32 40 L98 10 M32 47 L102 72" stroke="#c8ff2e" strokeWidth="1" strokeDasharray="3 3" opacity="0.38" />
        {/* Upward jump arrow */}
        <line x1="74" y1="42" x2="74" y2="15" stroke="#c8ff2e" strokeWidth="1.6" strokeDasharray="3 2" />
        <polygon points="74,11 70,18 78,18" fill="#c8ff2e" />
        {/* Standing athlete silhouette with both feet planted */}
        <circle cx="91" cy="34" r="4.5" fill="#f3f5f8" />
        <line x1="91" y1="39" x2="91" y2="55" stroke="#f3f5f8" strokeWidth="3.2" strokeLinecap="round" />
        <line x1="91" y1="55" x2="88" y2="70" stroke="#c8ff2e" strokeWidth="2.8" strokeLinecap="round" />
        <line x1="91" y1="55" x2="95" y2="70" stroke="#c8ff2e" strokeWidth="2.8" strokeLinecap="round" />
        <line x1="88" y1="70" x2="92" y2="70" stroke="#f3f5f8" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="95" y1="70" x2="99" y2="70" stroke="#f3f5f8" strokeWidth="2.4" strokeLinecap="round" />
        <text x="61" y="84" textAnchor="middle" fill="#939faf" fontSize="8" fontFamily="Anek Latin Variable, sans-serif">
          ~2.5 m · Headroom
        </text>
      </svg>
    )
  }

  if (exerciseId === 'situp') {
    return (
      <svg
        width="120"
        height="92"
        viewBox="0 0 120 92"
        role="img"
        aria-label="Camera positioned low at floor level 2 meters away at a side or diagonal angle showing a supine athlete with bent knees"
      >
        <rect x="2" y="2" width="116" height="88" rx="10" fill="#0d1014" stroke="#28303e" />
        {/* Floor line */}
        <line x1="12" y1="70" x2="108" y2="70" stroke="#28303e" strokeWidth="1.5" />
        {/* Low floor-level camera icon */}
        <rect x="10" y="54" width="14" height="10" rx="2.5" fill="#28303e" stroke="#c8ff2e" strokeWidth="1.5" />
        <polygon points="24,57 30,54 30,64 24,61" fill="#c8ff2e" opacity="0.85" />
        {/* Sightline cone */}
        <path d="M31 56 L98 32 M31 62 L102 70" stroke="#c8ff2e" strokeWidth="1" strokeDasharray="3 3" opacity="0.4" />
        {/* Trunk-rise trajectory arc */}
        <path d="M48 64 Q56 36 74 34" fill="none" stroke="#c8ff2e" strokeWidth="1.5" strokeDasharray="3 2" opacity="0.85" />
        <polygon points="75,34 69,31 70,38" fill="#c8ff2e" />
        {/* Supine bent-knee silhouette */}
        <circle cx="44" cy="61" r="4.5" fill="#f3f5f8" />
        <line x1="49" y1="64" x2="70" y2="66" stroke="#f3f5f8" strokeWidth="3.2" strokeLinecap="round" />
        <line x1="70" y1="66" x2="84" y2="48" stroke="#c8ff2e" strokeWidth="3" strokeLinecap="round" />
        <line x1="84" y1="48" x2="97" y2="67" stroke="#c8ff2e" strokeWidth="3" strokeLinecap="round" />
        <line x1="97" y1="67" x2="103" y2="67" stroke="#f3f5f8" strokeWidth="2.5" strokeLinecap="round" />
        {/* Label */}
        <text x="61" y="84" textAnchor="middle" fill="#939faf" fontSize="8" fontFamily="Anek Latin Variable, sans-serif">
          ~2.0 m · 45°–90°
        </text>
      </svg>
    )
  }

  return (
    <svg
      width="120"
      height="92"
      viewBox="0 0 120 92"
      role="img"
      aria-label="Camera positioned 2 meters away at a 35 to 45 degree diagonal angle showing full body"
    >
      <rect x="2" y="2" width="116" height="88" rx="10" fill="#0d1014" stroke="#28303e" />
      {/* Camera icon */}
      <rect x="10" y="34" width="16" height="12" rx="3" fill="#28303e" stroke="#c8ff2e" strokeWidth="1.5" />
      <polygon points="26,38 33,34 33,46 26,42" fill="#c8ff2e" opacity="0.85" />
      {/* Sightline cone */}
      <path d="M34 36 L92 14 M34 44 L92 78" stroke="#c8ff2e" strokeWidth="1" strokeDasharray="3 3" opacity="0.45" />
      {/* Distance line */}
      <line x1="34" y1="78" x2="88" y2="78" stroke="#939faf" strokeWidth="1" />
      <text x="61" y="86" textAnchor="middle" fill="#939faf" fontSize="8" fontFamily="Anek Latin Variable, sans-serif">
        ~2.0 m · 35°–45°
      </text>
      {/* Parallel reference line */}
      <line x1="76" y1="52" x2="108" y2="52" stroke="#c8ff2e" strokeWidth="1.2" strokeDasharray="2 2" opacity="0.7" />
      {/* Athlete silhouette (diagonal squat) */}
      <circle cx="92" cy="22" r="5" fill="#f3f5f8" />
      <line x1="92" y1="27" x2="90" y2="48" stroke="#f3f5f8" strokeWidth="3.5" strokeLinecap="round" />
      <line x1="90" y1="48" x2="80" y2="52" stroke="#c8ff2e" strokeWidth="3" strokeLinecap="round" />
      <line x1="80" y1="52" x2="86" y2="71" stroke="#c8ff2e" strokeWidth="3" strokeLinecap="round" />
      <line x1="86" y1="71" x2="93" y2="71" stroke="#f3f5f8" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="91" y1="33" x2="80" y2="40" stroke="#939faf" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}
