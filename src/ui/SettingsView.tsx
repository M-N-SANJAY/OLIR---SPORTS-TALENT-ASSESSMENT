import type { VoiceAvailability } from '../coaching/audioEngine'
import type { Language, TranslationDictionary } from '../i18n/types'
import type { ThemeMode } from '../storage/sessionStore'
import { IconDownload, IconMoon, IconShield, IconSun, IconTrash, IconVolume, IconVolumeOff } from './Icons'

export interface AccessibilityPrefs {
  largeText: boolean
  reducedMotion: boolean
  highContrast: boolean
}

interface SettingsViewProps {
  lang: Language
  theme: ThemeMode
  muted: boolean
  voiceAvailability: VoiceAvailability
  a11y: AccessibilityPrefs
  sessionCount: number
  pwaUpdateReady: boolean
  pwaUpdating?: boolean
  dict: TranslationDictionary
  onToggleLang: () => void
  onToggleTheme: () => void
  onToggleMute: () => void
  onUpdateA11y: (next: AccessibilityPrefs) => void
  onExportBackup: () => void
  onRequestDeleteAll: () => void
  onApplyPwaUpdate: () => void
}

export function SettingsView({
  lang,
  theme,
  muted,
  voiceAvailability,
  a11y,
  sessionCount,
  pwaUpdateReady,
  pwaUpdating = false,
  dict,
  onToggleLang,
  onToggleTheme,
  onToggleMute,
  onUpdateA11y,
  onExportBackup,
  onRequestDeleteAll,
  onApplyPwaUpdate,
}: SettingsViewProps) {
  const s = dict.settingsPage

  const voiceBadge = muted
    ? { label: s.voiceStatusMuted, tone: 'caution' }
    : voiceAvailability === 'voice_ready'
      ? { label: s.voiceStatusReady, tone: 'valid' }
      : { label: s.voiceStatusTonesOnly, tone: 'info' }

  return (
    <div className="settings-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">{s.title}</h1>
          <p className="page-subtitle">{s.subtitle}</p>
        </div>
      </header>

      <section className="panel settings-group" aria-label={s.langAndVoiceTitle}>
        <h2 className="panel-title">{s.langAndVoiceTitle}</h2>
        <div className="settings-rows">
          <div className="settings-row">
            <div className="settings-row-copy">
              <strong>{s.languageRowLabel}</strong>
              <span className="muted-note">
                {lang === 'ta' ? 'தமிழ் (Anek Tamil)' : 'English (Anek Latin)'}
              </span>
            </div>
            <button type="button" className="btn-secondary" onClick={onToggleLang}>
              {dict.langSwitchLabel}
            </button>
          </div>

          <div className="settings-row">
            <div className="settings-row-copy">
              <strong>{s.voiceRowLabel}</strong>
              <span className="muted-note">{s.voiceDiagnosticsHint}</span>
            </div>
            <button type="button" className="btn-secondary" onClick={onToggleMute}>
              {muted ? <IconVolumeOff size={15} /> : <IconVolume size={15} />}
              <span>{muted ? dict.audioMuted : dict.audioOn}</span>
            </button>
          </div>

          <div className="settings-row">
            <div className="settings-row-copy">
              <strong>{s.voiceStatusLabel}</strong>
            </div>
            <span className={`status-tag ${voiceBadge.tone}`}>{voiceBadge.label}</span>
          </div>
        </div>
      </section>

      <section className="panel settings-group" aria-label={s.appearanceAndA11yTitle}>
        <h2 className="panel-title">{s.appearanceAndA11yTitle}</h2>
        <div className="settings-rows">
          <div className="settings-row">
            <div className="settings-row-copy">
              <strong>{s.themeRowLabel}</strong>
              <span className="muted-note">
                {theme === 'dark' ? dict.themeDarkLabel : dict.themeLightLabel}
              </span>
            </div>
            <button type="button" className="btn-secondary" onClick={onToggleTheme}>
              {theme === 'dark' ? <IconSun size={15} /> : <IconMoon size={15} />}
              <span>{theme === 'dark' ? dict.themeLightLabel : dict.themeDarkLabel}</span>
            </button>
          </div>

          <label className="settings-row settings-toggle-row">
            <div className="settings-row-copy">
              <strong>{s.largeTextLabel}</strong>
              <span className="muted-note">{s.largeTextDesc}</span>
            </div>
            <input
              type="checkbox"
              className="settings-checkbox"
              checked={a11y.largeText}
              onChange={(e) => onUpdateA11y({ ...a11y, largeText: e.target.checked })}
            />
          </label>

          <label className="settings-row settings-toggle-row">
            <div className="settings-row-copy">
              <strong>{s.reducedMotionLabel}</strong>
              <span className="muted-note">{s.reducedMotionDesc}</span>
            </div>
            <input
              type="checkbox"
              className="settings-checkbox"
              checked={a11y.reducedMotion}
              onChange={(e) => onUpdateA11y({ ...a11y, reducedMotion: e.target.checked })}
            />
          </label>

          <label className="settings-row settings-toggle-row">
            <div className="settings-row-copy">
              <strong>{s.highContrastLabel}</strong>
              <span className="muted-note">{s.highContrastDesc}</span>
            </div>
            <input
              type="checkbox"
              className="settings-checkbox"
              checked={a11y.highContrast}
              onChange={(e) => onUpdateA11y({ ...a11y, highContrast: e.target.checked })}
            />
          </label>
        </div>
      </section>

      <section
        id="privacy"
        className="panel settings-group"
        aria-label={s.privacyAndStorageTitle}
      >
        <div className="panel-title-row" style={{ marginBottom: 0 }}>
          <h2 className="panel-title">{s.privacyAndStorageTitle}</h2>
          <span className="status-tag valid">
            <IconShield size={12} />
            <span>{dict.home.localOnlyShort}</span>
          </span>
        </div>

        <p className="settings-privacy-headline">{s.localOnlyHeadline}</p>
        <ul className="settings-bullet-list">
          <li>{s.privacyBulletRam}</li>
          <li>{s.privacyBulletClips}</li>
          <li>{s.privacyBulletNoSync}</li>
        </ul>

        <div className="settings-action-bar">
          <button
            type="button"
            className="btn-secondary"
            disabled={sessionCount === 0}
            onClick={onExportBackup}
          >
            <IconDownload size={15} />
            <span>{s.exportBackupBtn}</span>
          </button>
          <span className="muted-note tabular">{sessionCount}</span>
        </div>
      </section>

      <section className="panel settings-group" aria-label={s.scopeAndDisclaimerTitle}>
        <h2 className="panel-title">{s.scopeAndDisclaimerTitle}</h2>
        <p className="muted-note">{dict.nonMedicalNotice}</p>
        <p className="muted-note">{s.adaptedProtocolNotice}</p>

        <div className="settings-row settings-pwa-row">
          <div className="settings-row-copy">
            <strong>{s.pwaStatusTitle}</strong>
            <span className="muted-note">{s.pwaCurrentNote}</span>
          </div>
          {pwaUpdateReady && (
            <button
              type="button"
              className="btn-primary"
              disabled={pwaUpdating}
              onClick={onApplyPwaUpdate}
            >
              {dict.pwaUpdateBtn}
            </button>
          )}
        </div>
      </section>

      <section className="panel settings-group settings-danger-zone" aria-label={s.dangerZoneTitle}>
        <div className="settings-row">
          <div className="settings-row-copy">
            <strong className="ap-text-warn">{s.dangerZoneTitle}</strong>
            <span className="muted-note">{dict.profile.deleteAllHint}</span>
          </div>
          <button type="button" className="btn-danger" onClick={onRequestDeleteAll}>
            <IconTrash size={15} />
            <span>{dict.deleteAllBtn}</span>
          </button>
        </div>
      </section>
    </div>
  )
}
