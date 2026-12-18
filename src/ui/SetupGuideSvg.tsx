export function SetupGuideSvg() {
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
