import { useEffect, useRef } from 'react'
import type { ExerciseId } from '../exercises/contract'
import type { TranslationDictionary } from '../i18n/types'

interface SetupGuideSvgProps {
  exerciseId?: ExerciseId
  variant?: 'compact' | 'blueprint' | 'pip'
  dict?: TranslationDictionary
}

const SVG_FONT = 'Anek Tamil Variable, Anek Latin Variable, sans-serif'
const MONO_FONT = "'Spline Sans Mono', ui-monospace, 'Cascadia Mono', 'SFMono-Regular', monospace"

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

function ease(t: number): number {
  return 0.5 * (1 - Math.cos(Math.PI * t))
}

function cyclePhase(u: number): number {
  if (u < 0.14) return 0
  if (u < 0.46) return ease((u - 0.14) / 0.32)
  if (u < 0.62) return 1
  if (u < 0.9) return 1 - ease((u - 0.62) / 0.28)
  return 0
}

function fmt(n: number): string {
  return n.toFixed(1)
}

function setJoint(group: SVGGElement, name: string, x: number, y: number): void {
  const c = group.querySelector(`[data-part="${name}"]`)
  if (c) {
    c.setAttribute('cx', fmt(x))
    c.setAttribute('cy', fmt(y))
  }
}

/**
 * Applies the exact Stitch kinematic Squat frame (p ∈ [0, 1]) directly to SVG DOM
 * nodes via refs for smooth 60 FPS motion with zero React re-renders per frame.
 */
function renderSquat(group: SVGGElement, ox: number, oy: number, s: number, p: number): void {
  const ax = ox
  const ay = oy - 3.5 * s
  const shinA = ((2 + 24 * p) * Math.PI) / 180
  const kx = ax - 23 * s * Math.sin(shinA)
  const ky = ay - 23 * s * Math.cos(shinA)
  const thighA = ((86 - 88 * p) * Math.PI) / 180
  const hx = kx + 24 * s * Math.cos(thighA)
  const hy = ky - 24 * s * Math.sin(thighA)
  const torsoA = ((3 + 29 * p) * Math.PI) / 180
  const sx = hx - 27 * s * Math.sin(torsoA)
  const sy = hy - 27 * s * Math.cos(torsoA)
  const cx = (hx + sx) * 0.5 + 2.4 * s
  const cy = (hy + sy) * 0.5 + 1.2 * s
  const headX = sx - 2.2 * s * Math.sin(torsoA)
  const headY = sy - 8.2 * s
  const armA = ((10 + 68 * p) * Math.PI) / 180
  const ex = sx - 13 * s * Math.sin(armA)
  const ey = sy + 13 * s * Math.cos(armA)
  const wx = ex - 12 * s * Math.sin(armA + 0.22)
  const wy = ey + 12 * s * Math.cos(armA + 0.22)

  group
    .querySelector('[data-part="foot"]')
    ?.setAttribute('d', `M${fmt(ox + 3.5 * s)} ${fmt(oy)} H${fmt(ox - 9.5 * s)} M${fmt(ax)} ${fmt(ay)} L${fmt(ox + 2 * s)} ${fmt(oy)}`)
  const leg = group.querySelector<SVGPathElement>('[data-part="leg"]')
  if (leg) {
    leg.setAttribute('d', `M${fmt(hx)} ${fmt(hy)} L${fmt(kx)} ${fmt(ky)} L${fmt(ax)} ${fmt(ay)}`)
    leg.style.stroke = p > 0.88 ? 'var(--status-valid-fill)' : ''
  }
  group
    .querySelector('[data-part="far-leg"]')
    ?.setAttribute(
      'd',
      `M${fmt(hx + 3 * s)} ${fmt(hy - 1 * s)} L${fmt(kx + 3 * s)} ${fmt(ky - 1 * s)} L${fmt(ax + 3.5 * s)} ${fmt(ay)}`,
    )
  group
    .querySelector('[data-part="torso"]')
    ?.setAttribute('d', `M${fmt(hx)} ${fmt(hy)} Q${fmt(cx)} ${fmt(cy)} ${fmt(sx)} ${fmt(sy)}`)
  group
    .querySelector('[data-part="arm"]')
    ?.setAttribute('d', `M${fmt(sx)} ${fmt(sy)} L${fmt(ex)} ${fmt(ey)} L${fmt(wx)} ${fmt(wy)}`)
  group
    .querySelector('[data-part="far-arm"]')
    ?.setAttribute(
      'd',
      `M${fmt(sx + 2.5 * s)} ${fmt(sy - 1 * s)} L${fmt(ex + 2.5 * s)} ${fmt(ey - 1 * s)} L${fmt(wx + 2 * s)} ${fmt(wy - 1 * s)}`,
    )
  const hd = group.querySelector('[data-part="head"]')
  if (hd) {
    hd.setAttribute('cx', fmt(headX))
    hd.setAttribute('cy', fmt(headY))
    hd.setAttribute('transform', `rotate(${fmt(-8 - 10 * p)} ${fmt(headX)} ${fmt(headY)})`)
  }
  setJoint(group, 'j-ankle', ax, ay)
  setJoint(group, 'j-knee', kx, ky)
  setJoint(group, 'j-hip', hx, hy)
  setJoint(group, 'j-shoulder', sx, sy)
}

/**
 * Applies the exact Stitch kinematic Sit-up frame (p ∈ [0, 1]) directly to SVG DOM
 * nodes via refs for smooth 60 FPS motion with zero React re-renders per frame.
 */
function renderSitup(group: SVGGElement, ox: number, oy: number, s: number, p: number): void {
  const hx = ox
  const hy = oy - 4 * s
  const kx = ox + 18.5 * s
  const ky = oy - 22.5 * s
  const ax = ox + 35 * s
  const ay = oy - 3.5 * s
  const ang = ((4 + 58 * p) * Math.PI) / 180
  const sx = hx - 27 * s * Math.cos(ang)
  const sy = hy - 27 * s * Math.sin(ang)
  const bow = 3.2 * s * Math.sin(Math.PI * p)
  const cx = (hx + sx) * 0.5 + bow * Math.sin(ang)
  const cy = (hy + sy) * 0.5 - bow * Math.cos(ang)
  const headA = ang + 0.28 * p
  const headX = sx - 7.8 * s * Math.cos(headA)
  const headY = sy - 7.8 * s * Math.sin(headA)
  const ex = sx + (11 * p - 2) * s
  const ey = sy + (9 - 3 * p) * s
  const wx = ex + (11 * p + 6) * s
  const wy = ey - (6 + 5 * p) * s

  group
    .querySelector('[data-part="foot"]')
    ?.setAttribute('d', `M${fmt(ax - 2 * s)} ${fmt(oy)} H${fmt(ax + 8.5 * s)} M${fmt(ax)} ${fmt(ay)} L${fmt(ax)} ${fmt(oy)}`)
  group
    .querySelector('[data-part="leg"]')
    ?.setAttribute('d', `M${fmt(hx)} ${fmt(hy)} L${fmt(kx)} ${fmt(ky)} L${fmt(ax)} ${fmt(ay)}`)
  group
    .querySelector('[data-part="far-leg"]')
    ?.setAttribute(
      'd',
      `M${fmt(hx + 2.5 * s)} ${fmt(hy - 1 * s)} L${fmt(kx + 2.5 * s)} ${fmt(ky - 1 * s)} L${fmt(ax + 2.5 * s)} ${fmt(ay)}`,
    )
  const torso = group.querySelector<SVGPathElement>('[data-part="torso"]')
  if (torso) {
    torso.setAttribute('d', `M${fmt(hx)} ${fmt(hy)} Q${fmt(cx)} ${fmt(cy)} ${fmt(sx)} ${fmt(sy)}`)
    torso.style.stroke = p > 0.84 ? 'var(--status-valid-fill)' : ''
  }
  group
    .querySelector('[data-part="arm"]')
    ?.setAttribute('d', `M${fmt(sx)} ${fmt(sy)} L${fmt(ex)} ${fmt(ey)} L${fmt(wx)} ${fmt(wy)}`)
  group
    .querySelector('[data-part="far-arm"]')
    ?.setAttribute(
      'd',
      `M${fmt(sx + 2 * s)} ${fmt(sy - 1.5 * s)} L${fmt(ex + 2 * s)} ${fmt(ey - 1.5 * s)} L${fmt(wx + 2 * s)} ${fmt(wy - 1.5 * s)}`,
    )
  const hd = group.querySelector('[data-part="head"]')
  if (hd) {
    hd.setAttribute('cx', fmt(headX))
    hd.setAttribute('cy', fmt(headY))
    hd.setAttribute('transform', `rotate(${fmt(-78 + 70 * p)} ${fmt(headX)} ${fmt(headY)})`)
  }
  setJoint(group, 'j-hip', hx, hy)
  setJoint(group, 'j-knee', kx, ky)
  setJoint(group, 'j-shoulder', sx, sy)
}

function isReducedMotionActive(): boolean {
  if (typeof window === 'undefined') return false
  const osReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  const appReduced = document.documentElement?.dataset.reducedMotion === '1'
  return osReduced || appReduced
}

function useKinematicPose(
  ref: React.RefObject<SVGGElement | null>,
  exerciseId: ExerciseId,
  ox: number,
  oy: number,
  scale: number,
  animated: boolean,
  staticPhase = 0,
): void {
  useEffect(() => {
    const group = ref.current
    if (!group) return

    const draw = (p: number) => {
      if (exerciseId === 'situp') {
        renderSitup(group, ox, oy, scale, p)
      } else {
        renderSquat(group, ox, oy, scale, p)
      }
    }

    if (!animated) {
      draw(staticPhase)
      return
    }

    let rafId: number | null = null
    let running = false
    const offsetMs = exerciseId === 'situp' ? 900 : 0

    const stop = () => {
      running = false
      if (rafId !== null) {
        cancelAnimationFrame(rafId)
        rafId = null
      }
    }

    const tick = (now: number) => {
      if (!running) return
      const u = ((now + offsetMs) % 3600) / 3600
      draw(cyclePhase(u))
      rafId = requestAnimationFrame(tick)
    }

    const syncMode = () => {
      if (isReducedMotionActive()) {
        stop()
        draw(1)
      } else if (!running) {
        running = true
        rafId = requestAnimationFrame(tick)
      }
    }

    syncMode()

    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const onMqChange = () => syncMode()
    mq?.addEventListener?.('change', onMqChange)

    const mo = new MutationObserver(syncMode)
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-reduced-motion'],
    })

    return () => {
      stop()
      mq?.removeEventListener?.('change', onMqChange)
      mo.disconnect()
    }
  }, [ref, exerciseId, ox, oy, scale, animated, staticPhase])
}

function AthleteFigureMarkup({ isSitup, highlightHip = true }: { isSitup: boolean; highlightHip?: boolean }) {
  return (
    <>
      <path data-part="far-leg" stroke="var(--demo-far)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.5" />
      <path data-part="far-arm" stroke="var(--demo-far)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.5" />
      <path data-part="foot" stroke="var(--demo-figure)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path data-part="leg" stroke="var(--demo-figure)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path data-part="torso" stroke="var(--demo-figure)" strokeWidth="3.2" strokeLinecap="round" fill="none" />
      <path data-part="arm" stroke="var(--demo-figure)" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <ellipse data-part="head" rx="4.2" ry="5" fill="var(--demo-figure)" stroke="none" />
      {!isSitup && (
        <circle data-part="j-ankle" r="1.9" fill="var(--demo-joint-fill)" stroke="var(--demo-muted)" strokeWidth="1.2" />
      )}
      <circle data-part="j-knee" r="2.1" fill="var(--demo-joint-fill)" stroke="var(--demo-muted)" strokeWidth="1.2" />
      <circle
        data-part="j-hip"
        r="2.2"
        fill="var(--demo-joint-fill)"
        stroke={highlightHip ? 'var(--status-valid-fill)' : 'var(--demo-muted)'}
        strokeWidth="1.4"
      />
      <circle data-part="j-shoulder" r="2.0" fill="var(--demo-joint-fill)" stroke="var(--demo-muted)" strokeWidth="1.2" />
    </>
  )
}

function SquatUnifiedBlueprint({ labels }: { labels: TranslationDictionary['demoSvg'] }) {
  const startRef = useRef<SVGGElement | null>(null)
  const animRef = useRef<SVGGElement | null>(null)
  useKinematicPose(startRef, 'squat', 180, 136, 1.15, false, 0)
  useKinematicPose(animRef, 'squat', 402, 136, 1.15, true, 1)

  return (
    <svg
      className="demo-unified-svg"
      viewBox="0 0 520 164"
      role="img"
      aria-label={labels.squatAria}
    >
      <rect x="0" y="0" width="520" height="164" fill="var(--demo-bg)" />

      {/* Labels */}
      <text x="115" y="16" fill="var(--demo-muted)" fontFamily={MONO_FONT} fontSize="10" textAnchor="middle">
        {labels.squatStartTag}
      </text>
      <text x="395" y="16" fill="var(--status-valid-text)" fontFamily={MONO_FONT} fontSize="10" textAnchor="middle">
        {labels.squatTargetTag}
      </text>

      {/* Left Phase: Static calibrated standing reference */}
      <rect x="28" y="76" width="22" height="16" rx="2" stroke="var(--demo-muted)" strokeWidth="1.5" fill="none" />
      <path d="M50 80L60 76V92L50 88Z" stroke="var(--demo-muted)" strokeWidth="1.5" fill="none" />
      <path d="M62 84L174 34M62 84L174 134" stroke="var(--demo-cone)" strokeWidth="1" strokeDasharray="3 3" opacity="0.65" />
      <line x1="145" y1="136" x2="215" y2="136" stroke="var(--demo-line)" strokeWidth="1.1" />
      <text x="180" y="28" fill="var(--demo-muted)" fontFamily={SVG_FONT} fontSize="9" textAnchor="middle">
        {labels.squatHoldTag}
      </text>
      <g ref={startRef}>
        <AthleteFigureMarkup isSitup={false} highlightHip={false} />
      </g>
      <text x="115" y="154" fill="var(--accent-blue)" fontFamily={MONO_FONT} fontSize="9" textAnchor="middle">
        {labels.squatDistTag}
      </text>

      {/* Transition arrow */}
      <path d="M248 84H268M264 80L268 84L264 88" stroke="var(--demo-far)" strokeWidth="1.5" fill="none" />

      {/* Right Phase: Live Squat Depth Cycle */}
      <line x1="295" y1="86" x2="465" y2="86" stroke="var(--status-reject-fill)" strokeWidth="1.2" strokeDasharray="4 3" opacity="0.85" />
      <text x="298" y="80" fill="var(--status-reject-text)" fontFamily={SVG_FONT} fontSize="9">
        {labels.squatShallowTag}
      </text>

      <line x1="295" y1="108" x2="465" y2="108" stroke="var(--status-valid-fill)" strokeWidth="1.3" strokeDasharray="4 3" />
      <text x="298" y="121" fill="var(--status-valid-text)" fontFamily={SVG_FONT} fontSize="9">
        {labels.squatParallelTag}
      </text>

      <line x1="340" y1="136" x2="465" y2="136" stroke="var(--demo-line)" strokeWidth="1.1" />
      <g ref={animRef}>
        <AthleteFigureMarkup isSitup={false} highlightHip />
      </g>
      <text x="395" y="154" fill="var(--demo-muted)" fontFamily={SVG_FONT} fontSize="9" textAnchor="middle">
        {labels.squatBottomCue}
      </text>
    </svg>
  )
}

function SitupUnifiedBlueprint({ labels }: { labels: TranslationDictionary['demoSvg'] }) {
  const startRef = useRef<SVGGElement | null>(null)
  const animRef = useRef<SVGGElement | null>(null)
  useKinematicPose(startRef, 'situp', 148, 136, 1.12, false, 0)
  useKinematicPose(animRef, 'situp', 378, 136, 1.12, true, 1)

  return (
    <svg
      className="demo-unified-svg"
      viewBox="0 0 520 164"
      role="img"
      aria-label={labels.situpAria}
    >
      <rect x="0" y="0" width="520" height="164" fill="var(--demo-bg)" />

      <text x="125" y="16" fill="var(--demo-muted)" fontFamily={MONO_FONT} fontSize="10" textAnchor="middle">
        {labels.situpStartTag}
      </text>
      <text x="395" y="16" fill="var(--status-valid-text)" fontFamily={MONO_FONT} fontSize="10" textAnchor="middle">
        {labels.situpTargetTag}
      </text>

      {/* Left Phase: Static Supine Reference */}
      <rect x="28" y="96" width="22" height="16" rx="2" stroke="var(--demo-muted)" strokeWidth="1.5" fill="none" />
      <path d="M50 100L60 96V112L50 108Z" stroke="var(--demo-muted)" strokeWidth="1.5" fill="none" />
      <path d="M62 104L188 74M62 104L188 134" stroke="var(--demo-cone)" strokeWidth="1" strokeDasharray="3 3" opacity="0.65" />
      <line x1="88" y1="136" x2="220" y2="136" stroke="var(--demo-line)" strokeWidth="1.1" />
      <g ref={startRef}>
        <AthleteFigureMarkup isSitup highlightHip={false} />
      </g>
      <text x="135" y="154" fill="var(--accent-blue)" fontFamily={SVG_FONT} fontSize="9" textAnchor="middle">
        {labels.situpCamTag}
      </text>

      {/* Transition arrow */}
      <path d="M248 96H268M264 92L268 96L264 100" stroke="var(--demo-far)" strokeWidth="1.5" fill="none" />

      {/* Right Phase: Live Sit-up Curl Cycle */}
      <line x1="305" y1="136" x2="465" y2="136" stroke="var(--demo-line)" strokeWidth="1.1" />
      <line x1="332" y1="131" x2="440" y2="131" stroke="var(--demo-far)" strokeWidth="1" strokeDasharray="3 3" opacity="0.65" />
      <path d="M342 131A34 34 0 0 1 360 99" stroke="var(--status-valid-fill)" strokeWidth="1.3" strokeDasharray="3 2" fill="none" />
      <text x="330" y="94" fill="var(--accent-blue)" fontFamily={MONO_FONT} fontSize="10">
        {labels.situpAngleTag}
      </text>
      <g ref={animRef}>
        <AthleteFigureMarkup isSitup highlightHip />
      </g>
      <line x1="370" y1="139" x2="386" y2="139" stroke="var(--status-valid-fill)" strokeWidth="2.2" />
      <line x1="418" y1="139" x2="434" y2="139" stroke="var(--status-valid-fill)" strokeWidth="2.2" />
      <text x="395" y="154" fill="var(--demo-muted)" fontFamily={SVG_FONT} fontSize="9" textAnchor="middle">
        {labels.situpBottomCue}
      </text>
    </svg>
  )
}

function CompactAnimatedDiagram({
  exerciseId,
  labels,
}: {
  exerciseId: ExerciseId
  labels: TranslationDictionary['demoSvg']
}) {
  const isSitup = exerciseId === 'situp'
  const animRef = useRef<SVGGElement | null>(null)
  useKinematicPose(animRef, exerciseId, isSitup ? 108 : 130, isSitup ? 78 : 80, 0.88, true, 1)

  return (
    <div className="compact-demo-well">
      <svg
        viewBox="0 0 180 96"
        className="compact-demo-svg"
        role="img"
        aria-label={isSitup ? labels.situpAria : labels.squatAria}
      >
        {isSitup ? (
          <>
            <rect x="14" y="54" width="20" height="14" rx="2" stroke="var(--demo-muted)" strokeWidth="1.5" fill="none" />
            <path d="M34 58L42 54V68L34 64Z" stroke="var(--demo-muted)" strokeWidth="1.5" fill="none" />
            <path d="M44 61L116 32M44 61L116 78" stroke="var(--demo-cone)" strokeWidth="1" strokeDasharray="3 3" opacity="0.65" />
            <line x1="68" y1="78" x2="166" y2="78" stroke="var(--demo-line)" strokeWidth="1.1" />
            <path d="M 80 74 A 28 28 0 0 1 92 50" stroke="var(--status-valid-fill)" strokeWidth="1.2" strokeDasharray="3 2" fill="none" opacity="0.65" />
          </>
        ) : (
          <>
            <rect x="14" y="40" width="20" height="14" rx="2" stroke="var(--demo-muted)" strokeWidth="1.5" fill="none" />
            <path d="M34 44L42 40V54L34 50Z" stroke="var(--demo-muted)" strokeWidth="1.5" fill="none" />
            <path d="M44 47L116 18M44 47L116 78" stroke="var(--demo-cone)" strokeWidth="1" strokeDasharray="3 3" opacity="0.65" />
            <line x1="90" y1="80" x2="164" y2="80" stroke="var(--demo-line)" strokeWidth="1.1" />
            <line x1="98" y1="58" x2="156" y2="58" stroke="var(--status-valid-fill)" strokeWidth="1.2" strokeDasharray="3 3" opacity="0.75" />
          </>
        )}
        <g ref={animRef}>
          <AthleteFigureMarkup isSitup={isSitup} highlightHip />
        </g>
      </svg>
      <span className="compact-demo-meta tabular">
        {isSitup ? labels.compactSitupDist : labels.compactSquatDist}
      </span>
    </div>
  )
}

function PipAnimatedDiagram({
  exerciseId,
  labels,
}: {
  exerciseId: ExerciseId
  labels: TranslationDictionary['demoSvg']
}) {
  const isSitup = exerciseId === 'situp'
  const animRef = useRef<SVGGElement | null>(null)
  useKinematicPose(animRef, exerciseId, isSitup ? 42 : 52, 66, 0.72, true, 1)

  return (
    <svg
      width="104"
      height="74"
      viewBox="0 0 104 74"
      role="img"
      aria-label={isSitup ? labels.pipSitupAria : labels.pipSquatAria}
    >
      <rect x="0" y="0" width="104" height="74" fill="#151613" />
      <line x1="12" y1="66" x2="92" y2="66" stroke="#383B34" strokeWidth="1" />
      {!isSitup && (
        <line x1="20" y1="48" x2="84" y2="48" stroke="#A8CA76" strokeWidth="1" strokeDasharray="2 2" opacity="0.75" />
      )}
      <g
        ref={animRef}
        style={{
          ['--demo-figure' as string]: '#F1F1EB',
          ['--demo-bg' as string]: '#151613',
          ['--demo-joint-fill' as string]: '#191A18',
          ['--demo-muted' as string]: '#B5B7AF',
          ['--demo-far' as string]: '#858980',
          ['--status-valid-fill' as string]: '#A8CA76',
        }}
      >
        <AthleteFigureMarkup isSitup={isSitup} highlightHip />
      </g>
    </svg>
  )
}

export function SetupGuideSvg({
  exerciseId = 'squat',
  variant = 'compact',
  dict,
}: SetupGuideSvgProps) {
  const isSitup = exerciseId === 'situp'
  const labels = dict?.demoSvg ?? DEFAULT_SVG_LABELS

  if (variant === 'pip') {
    return <PipAnimatedDiagram exerciseId={exerciseId} labels={labels} />
  }

  if (variant === 'blueprint' && dict) {
    return (
      <div className="demo-theater" aria-label={dict.demoSectionTitle}>
        <div className="demo-theater-head">
          <span className="demo-theater-title">{dict.demoSectionTitle}</span>
          <span className="status-tag">{dict.demoStaticBadge}</span>
        </div>
        <div className="demo-svg-well">
          {isSitup ? (
            <SitupUnifiedBlueprint labels={labels} />
          ) : (
            <SquatUnifiedBlueprint labels={labels} />
          )}
        </div>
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

  return <CompactAnimatedDiagram exerciseId={exerciseId} labels={labels} />
}
