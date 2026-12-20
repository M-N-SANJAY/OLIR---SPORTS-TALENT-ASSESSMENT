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

  // Midnight Ink editorial background
  ctx.fillStyle = '#0D1017'
  ctx.fillRect(0, 0, width, height)

  // Subtle top accent hairline
  const grad = ctx.createLinearGradient(0, 0, width, 0)
  grad.addColorStop(0, '#F07859')
  grad.addColorStop(0.55, '#E9A36F')
  grad.addColorStop(1, '#38C988')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, width, 6)

  // Outer warm-ivory editorial frame card
  ctx.fillStyle = '#151923'
  roundRect(ctx, 44, 40, width - 88, height - 80, 20)
  ctx.fill()
  ctx.strokeStyle = '#29303D'
  ctx.lineWidth = 2
  ctx.stroke()

  // Brand Mark (vector geometric mark matching Icons.tsx)
  ctx.fillStyle = '#1C2230'
  roundRect(ctx, 88, 82, 56, 56, 14)
  ctx.fill()
  ctx.strokeStyle = '#39434D'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.strokeStyle = '#F1EFEA'
  ctx.lineWidth = 3.5
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(103, 122)
  ctx.quadraticCurveTo(108, 102, 116, 96)
  ctx.quadraticCurveTo(124, 102, 129, 122)
  ctx.stroke()

  ctx.strokeStyle = '#F07859'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(109, 122)
  ctx.quadraticCurveTo(112, 111, 116, 106)
  ctx.quadraticCurveTo(120, 111, 123, 122)
  ctx.stroke()

  ctx.fillStyle = '#FFCC00'
  ctx.beginPath()
  ctx.arc(116, 93, 2.8, 0, Math.PI * 2)
  ctx.fill()

  // Brand Header Text
  ctx.fillStyle = '#FAF9F6'
  ctx.font = `800 32px ${fontStack}`
  ctx.fillText(dict.brandName, 162, 108)
  ctx.fillStyle = '#B8A58B'
  ctx.font = `600 17px ${fontStack}`
  ctx.fillText(dict.scorecardTitle, 162, 134)

  // Right-side Verification Badge
  const verifText = dict.verificationLabels[session.verificationStatus]
  ctx.font = `700 16px ${fontStack}`
  const verifW = Math.min(390, ctx.measureText(verifText).width + 36)
  const verifX = width - 88 - verifW
  ctx.fillStyle =
    session.verificationStatus === 'LIVE_VERIFIED'
      ? 'rgba(53, 183, 121, 0.16)'
      : 'rgba(233, 163, 111, 0.16)'
  roundRect(ctx, verifX, 90, verifW, 42, 21)
  ctx.fill()
  ctx.strokeStyle =
    session.verificationStatus === 'LIVE_VERIFIED'
      ? 'rgba(53, 183, 121, 0.5)'
      : 'rgba(233, 163, 111, 0.5)'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.fillStyle =
    session.verificationStatus === 'LIVE_VERIFIED' ? '#66CFA0' : '#F0B588'
  ctx.fillText(verifText, verifX + 18, 117)

  // Horizontal divider
  ctx.strokeStyle = 'rgba(241, 239, 234, 0.1)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(88, 162)
  ctx.lineTo(width - 88, 162)
  ctx.stroke()

  // Athlete & session identity line
  const displayName = athleteName.trim() || dict.brandName
  ctx.fillStyle = '#FAF9F6'
  ctx.font = `800 38px ${fontStack}`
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
  ctx.fillStyle = '#B4BAC4'
  ctx.font = `600 20px ${fontStack}`
  ctx.fillText(
    `${getExerciseLabel(session.exerciseId, dict)} · ${getModeLabel(session.mode, dict)} · ${dateStr}`,
    88,
    258,
  )

  // 2×3 Metric cells in Warm-Ivory panel on dark surface
  const cells = [
    {
      label: dict.validRepsLabel,
      value: String(session.metrics.validReps),
      color: '#48C78E',
    },
    {
      label: dict.rejectedLabel,
      value: String(session.metrics.invalidReps),
      color: '#FF8594',
    },
    {
      label: dict.unscoredLabel,
      value: String(session.metrics.unscoredCount),
      color: '#94B8DC',
    },
    {
      label: dict.elapsedLabel,
      value: formatClock(session.workoutDurationMs),
      color: '#FAF9F6',
    },
    {
      label: dict.avgValidDurLabel,
      value: formatSeconds(session.metrics.avgValidDurationMs),
      color: '#FAF9F6',
    },
    {
      label: dict.consistencyLabel,
      value:
        session.metrics.tempoConsistencyPct !== null
          ? `${session.metrics.tempoConsistencyPct}%`
          : '—',
      color: '#F6977D',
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

    ctx.fillStyle = '#1C2230'
    roundRect(ctx, cx, cy, cellW, cellH, 14)
    ctx.fill()
    ctx.strokeStyle = '#29303D'
    ctx.lineWidth = 1.5
    ctx.stroke()

    ctx.fillStyle = '#8B93A0'
    ctx.font = `600 16px ${fontStack}`
    ctx.fillText(cell.label, cx + 22, cy + 36)

    ctx.fillStyle = cell.color
    ctx.font = `800 42px ${fontStack}`
    ctx.fillText(cell.value, cx + 22, cy + 88)
  })

  // Optional earned highlight pills
  if (highlights.length > 0) {
    let pillX = 88
    const pillY = 550
    ctx.font = `700 15px ${fontStack}`
    for (const hid of highlights) {
      const label = highlightLabel(hid, dict)
      const pw = ctx.measureText(label).width + 32
      if (pillX + pw > width - 88) break
      ctx.fillStyle = 'rgba(240, 120, 89, 0.16)'
      roundRect(ctx, pillX, pillY, pw, 36, 18)
      ctx.fill()
      ctx.strokeStyle = 'rgba(240, 120, 89, 0.5)'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.fillStyle = '#F6977D'
      ctx.fillText(label, pillX + 16, pillY + 23)
      pillX += pw + 12
    }
  }

  // Honest footer disclaimer
  ctx.fillStyle = '#8B93A0'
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
