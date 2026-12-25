import type { SessionHighlightId } from '../analytics/milestones'
import {
  formatClock,
  formatSeconds,
  type StoredWorkoutSession,
} from '../analytics/sessionMetrics'
import type { ExerciseAttemptBase } from '../exercises/contract'
import { WorkoutMode } from '../exercises/types'
import type { Language, TranslationDictionary } from '../i18n/types'

interface ScorecardPosterOptions {
  session: StoredWorkoutSession<ExerciseAttemptBase>
  athleteName: string
  highlights: readonly SessionHighlightId[]
  lang: Language
  dict: TranslationDictionary
  share?: boolean
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function getExerciseLabel(id: string, dict: TranslationDictionary): string {
  return id === 'situp' ? dict.exerciseSitup : dict.exerciseSquat
}

function getModeLabel(mode: WorkoutMode, dict: TranslationDictionary): string {
  if (mode === WorkoutMode.TIMED_30) return dict.modeTimed30
  if (mode === WorkoutMode.TIMED_60) return dict.modeTimed60
  return dict.modeUnlimited
}

function highlightLabel(id: SessionHighlightId, dict: TranslationDictionary): string {
  if (id === 'personal_best') return dict.milestones.personalBestBadge
  if (id === 'clean_form_set') return dict.milestones.cleanSetTitle
  return dict.milestones.tempo90Title
}

/**
 * Generates an honest, presentation-ready 1200×675 OLIR Athlete Scorecard PNG
 * directly from real measured session data using bundled Anek fonts.
 */
export async function exportScorecardPng({
  session,
  athleteName,
  highlights,
  lang,
  dict,
  share = false,
}: ScorecardPosterOptions): Promise<'shared' | 'downloaded'> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready
    } catch {
      // Proceed with loaded fonts if font readiness rejects.
    }
  }

  const width = 1200
  const height = 675
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable')
  }

  const fontStack =
    lang === 'ta'
      ? "'Anek Tamil Variable', 'Anek Latin Variable', 'Nirmala UI', sans-serif"
      : "'Anek Latin Variable', 'Anek Tamil Variable', system-ui, sans-serif"

  // Stitch OLIR Color System V2 Light-primary Editorial canvas palette
  ctx.fillStyle = '#F4F6F0'
  ctx.fillRect(0, 0, width, height)

  // Brand Olive Green top accent rule
  ctx.fillStyle = '#4F7947'
  ctx.fillRect(0, 0, width, 6)

  // Outer flat card with 1px organic hairline
  ctx.fillStyle = '#FFFFFF'
  roundRect(ctx, 44, 40, width - 88, height - 80, 6)
  ctx.fill()
  ctx.strokeStyle = '#E1E6DD'
  ctx.lineWidth = 2
  ctx.stroke()

  // Approved Stitch OLIR Brand Mark (V2 Olive Green tile + white/soft-green aperture)
  ctx.fillStyle = '#4F7947'
  roundRect(ctx, 88, 82, 56, 56, 6)
  ctx.fill()
  ctx.strokeStyle = '#3F6739'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.save()
  ctx.translate(98, 92)
  ctx.scale(36 / 24, 36 / 24)
  ctx.lineCap = 'round'

  ctx.strokeStyle = '#FFFFFF'
  ctx.lineWidth = 1.9
  ctx.beginPath()
  ctx.arc(12, 12, 8.25, 0, Math.PI * 1.5, false)
  ctx.stroke()

  ctx.strokeStyle = '#E3EEDF'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.arc(12, 12, 4.6, -Math.PI / 2, Math.PI, false)
  ctx.stroke()

  ctx.strokeStyle = '#FFFFFF'
  ctx.lineWidth = 1.7
  ctx.beginPath()
  ctx.moveTo(14.75, 9.25)
  ctx.lineTo(18.75, 5.25)
  ctx.stroke()

  ctx.fillStyle = '#FFFFFF'
  ctx.beginPath()
  ctx.arc(12, 12, 1.8, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // Brand Header Text
  ctx.fillStyle = '#1C261E'
  ctx.font = `700 32px ${fontStack}`
  ctx.fillText(dict.brandName, 162, 108)
  ctx.fillStyle = '#2D7772'
  ctx.font = `600 17px ${fontStack}`
  ctx.fillText(dict.scorecardTitle, 162, 134)

  // Right-side Verification Badge (architectural 4px radius)
  const verifText = dict.verificationLabels[session.verificationStatus]
  ctx.font = `600 16px ${fontStack}`
  const verifW = Math.min(390, ctx.measureText(verifText).width + 36)
  const verifX = width - 88 - verifW
  const isLiveVerified = session.verificationStatus === 'LIVE_VERIFIED'
  ctx.fillStyle = isLiveVerified ? '#E3EEDF' : '#FFFFFF'
  roundRect(ctx, verifX, 90, verifW, 42, 4)
  ctx.fill()
  ctx.strokeStyle = isLiveVerified ? '#4F7947' : '#98631F'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.fillStyle = isLiveVerified ? '#3F6739' : '#98631F'
  ctx.fillText(verifText, verifX + 18, 117)

  // Horizontal hairline divider
  ctx.strokeStyle = '#E1E6DD'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(88, 162)
  ctx.lineTo(width - 88, 162)
  ctx.stroke()

  // Athlete & session identity line
  const displayName = athleteName.trim() || dict.brandName
  ctx.fillStyle = '#1C261E'
  ctx.font = `700 38px ${fontStack}`
  ctx.fillText(displayName, 88, 222)

  const dateStr = new Date(session.endedAtIso).toLocaleString(
    lang === 'ta' ? 'ta-IN' : 'en-IN',
    {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    },
  )
  ctx.fillStyle = '#59665C'
  ctx.font = `500 20px ${fontStack}`
  ctx.fillText(
    `${getExerciseLabel(session.exerciseId, dict)} · ${getModeLabel(session.mode, dict)} · ${dateStr}`,
    88,
    258,
  )

  // 2×3 Metric cells in V2 elevated surface hairline grid with exact semantic colors
  const cells = [
    {
      label: dict.validRepsLabel,
      value: String(session.metrics.validReps),
      color: '#4F7947',
    },
    {
      label: dict.rejectedLabel,
      value: String(session.metrics.invalidReps),
      color: session.metrics.invalidReps > 0 ? '#A64E45' : '#1C261E',
    },
    {
      label: dict.unscoredLabel,
      value: String(session.metrics.unscoredCount),
      color: '#98631F',
    },
    {
      label: dict.elapsedLabel,
      value: formatClock(session.workoutDurationMs),
      color: '#2D7772',
    },
    {
      label: dict.avgValidDurLabel,
      value: formatSeconds(session.metrics.avgValidDurationMs),
      color: '#2D7772',
    },
    {
      label: dict.consistencyLabel,
      value:
        session.metrics.tempoConsistencyPct !== null
          ? `${session.metrics.tempoConsistencyPct}%`
          : '—',
      color: '#98631F',
    },
  ]

  const gridX = 88
  const gridY = 294
  const cellW = (width - 176 - 32) / 3
  const cellH = 112
  cells.forEach((cell, idx) => {
    const col = idx % 3
    const row = Math.floor(idx / 3)
    const cx = gridX + col * (cellW + 16)
    const cy = gridY + row * (cellH + 16)

    ctx.fillStyle = '#F8FAF6'
    roundRect(ctx, cx, cy, cellW, cellH, 4)
    ctx.fill()
    ctx.strokeStyle = '#D0D9CD'
    ctx.lineWidth = 1.5
    ctx.stroke()

    ctx.fillStyle = '#59665C'
    ctx.font = `500 16px ${fontStack}`
    ctx.fillText(cell.label, cx + 22, cy + 36)

    ctx.fillStyle = cell.color
    ctx.font = `700 42px ${fontStack}`
    ctx.fillText(cell.value, cx + 22, cy + 88)
  })

  // Optional earned highlight badges (4px architectural radius, V2 soft green)
  if (highlights.length > 0) {
    let pillX = 88
    const pillY = 550
    ctx.font = `600 15px ${fontStack}`
    for (const hid of highlights) {
      const label = highlightLabel(hid, dict)
      const pw = ctx.measureText(label).width + 32
      if (pillX + pw > width - 88) break
      ctx.fillStyle = '#E3EEDF'
      roundRect(ctx, pillX, pillY, pw, 36, 4)
      ctx.fill()
      ctx.strokeStyle = 'rgba(79, 121, 71, 0.35)'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.fillStyle = '#3F6739'
      ctx.fillText(label, pillX + 16, pillY + 23)
      pillX += pw + 12
    }
  }

  // Honest footer disclaimer
  ctx.fillStyle = '#59665C'
  ctx.font = `500 14px ${fontStack}`
  ctx.fillText(
    `${dict.provenanceMeasured} · ${dict.savedLocalBadge} · ${dict.nonMedicalNotice}`,
    88,
    height - 54,
  )

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png')
  })

  const fileName = `olir-scorecard-${session.exerciseId}-${session.sessionId.slice(0, 8)}.png`

  if (share && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const file = new File([blob], fileName, { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({
        title: dict.scorecardTitle,
        text: `${dict.brandName} · ${getExerciseLabel(session.exerciseId, dict)}`,
        files: [file],
      })
      return 'shared'
    }
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  return 'downloaded'
}
