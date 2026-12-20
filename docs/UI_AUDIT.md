# ஒளிர் (OLIR) — Phase 0 Master Product, UX & UI Audit

**Date:** 20 December 2026  
**Audited Baseline Commit:** `726ba1e` (`main`, ahead of `origin/main` by 11 commits; recovery checkpoint `c9182ca` and immutable squat baseline tag `squat-stable-e9c1b18` intact)  
**Product Source of Truth:** [PRODUCT_BRIEF.md](file:///c:/dev/olir/docs/PRODUCT_BRIEF.md) · [REQUIREMENTS_TRACEABILITY.md](file:///c:/dev/olir/docs/REQUIREMENTS_TRACEABILITY.md) · [AGENTS.md](file:///c:/dev/olir/AGENTS.md)  
**Phase Boundary:** Strictly read-only inspection, headless Chrome baseline capture, and documentation. **Zero application code, existing docs, dependencies, or protected systems were modified.**

---

## 1. Executive Summary

ஒளிர் (OLIR) already has a **strong, credible engineering foundation**: local-first MediaPipe pose inference, deterministic Squat and Sit-up state machines, monotonic `runGeneration`/`frameEpoch` session fencing, IndexedDB v2 persistence, zero runtime console errors, zero horizontal overflow across all 8 tested viewports, both mandatory bundled fonts (`Anek Latin Variable` and `Anek Tamil Variable`) actively loading, and `132/132` passing automated tests across 12 Vitest suites.

However, the **product experience, information architecture, and live-assessment ergonomics** fall short of a competition-winning sports-technology product in several concrete, evidence-verified ways:

1. **Monolithic vertical stacking** pushes core tasks far below the fold: the Athlete Profile reaches **`5,517 px`** on `390×844` Tamil mobile (`6.5×` viewport height) and **`3,271 px`** on `1366×768` desktop; Results reaches **`3,552 px`** on `360×800` Tamil mobile.
2. **Pre-workout Tamil mobile failure:** On `360×800` Tamil (`w-360x800-dark-ta.png`), the **primary `கேமராவைத் தொடங்கு` (Start Webcam) CTA is completely below the fold** because header + 3 stacked config rows + tall Tamil hero copy + vector diagram consume the entire screen.
3. **Non-immersive, duplicated Live Assessment HUD:** During active webcam tracking (`live-1366x768-dark-en.png`, `live-390x844-dark-en.png`), locked setup toolbars stay visible (wasting `~273 px` / `32%` of height on `390×844`), `"Move fully into the camera frame."` is displayed **twice**, valid rep count is shown **twice**, camera switch is duplicated, **`Camera Readiness` drops below the fold on `1366×768`**, **`Pause`/`Finish` drop below the fold on `390×844`**, and the green **`Active`** badge contradicts the orange **`Setup Required`** badge simultaneously.
4. **Hardcoded English inside SVG diagrams and date formatting:** `SetupGuideSvg.tsx` renders English-only diagram labels (`01 · START`, `shallow (rejected)`, `parallel depth`, `~1s hold`) even when Tamil is active, and `SessionResultsView.tsx` formats session dates via system default locale (`Dec 20, 10:30 AM` on a Tamil screen).
5. **Semantic color collision on Athlete Profile donut:** Squat valid volume (`#F07859` coral-orange) and Rejected reps (`#E75B5B` coral-red) sit side by side in the same ring with hues too close to separate cleanly at a glance (`p-1366x768-dark-en.png`, `p-390x844-dark-ta.png`).
6. **Zero cross-device sync & 6 HTTP 404 audio probes:** OLIR is **100% browser-local** (IndexedDB `olir-db` v2 + `localStorage['olir-theme']`) with no backend, auth, API, or offline sync queue — mobile and desktop cannot share data today. Additionally, `AudioEngine` fires **6 HTTP 404 `HEAD` requests** to missing `/audio/{en,ta}/*.mp3` clips because no Sarvam audio pack is present in `public/audio/`.
7. **Tooling & unused starter clutter:** `npm run lint` emits **200 warnings** because `.oxlintrc.json` scans vendored `.agent/` and `.gemini/` Impeccable scripts (`76` files instead of `66`), and leftover Vite starter files (`src/App.css`, `src/assets/{hero.png,react.svg,vite.svg}`) remain unreferenced in `src/`.

---

## 2. Existing Codebase & Architecture Inventory

### 2.1 Framework, Build & Dependencies
| Layer | Verified Implementation |
|---|---|
| Frontend framework | React `^19.3.1`, React DOM `^19.3.1`, TypeScript `~7.0.2` (`strict` via `tsconfig.app.json`) |
| Bundler & dev server | Vite `^8.4.3`, `@vitejs/plugin-react@^6.3.1`, `@vitejs/devtools@^0.9.2` (`apply: 'serve'`) |
| Routing | **None** — single-page component switching via React state `activeTab: 'workout' \| 'results' \| 'profile'` inside [App.tsx](file:///c:/dev/olir/src/App.tsx) (`2,014` lines). Active workout `<div className="workout-view">` stays mounted with `display: 'none'` when switching tabs mid-session. |
| Styling architecture | Single monolithic global stylesheet [index.css](file:///c:/dev/olir/src/index.css) (`3,579` lines, `3,085` non-blank lines; CSS custom properties under `:root` / `html[data-theme='dark']` and `html[data-theme='light']`). **No CSS Modules, no Tailwind, no styled-components.** Dead starter file [App.css](file:///c:/dev/olir/src/App.css) (`184` lines) is unimported. |
| Mandatory fonts | `@fontsource-variable/anek-latin@5.3.1` & `@fontsource-variable/anek-tamil@5.3.1` imported in [main.tsx](file:///c:/dev/olir/src/main.tsx) and bundled offline as `.woff2`. |
| Computer vision | `@mediapipe/tasks-vision@1.5.0` self-hosted under `public/mediapipe/` (`vision_wasm_internal.{js,wasm}` + `pose_landmarker_lite.task`). GPU delegate attempted first with CPU fallback (`src/cv/poseProvider.ts`). |
| Persistence | IndexedDB via `idb@8.0.4` (`olir-db`, schema v2: stores `sessions`, `drafts`, `settings`, `profile`) in [sessionStore.ts](file:///c:/dev/olir/src/storage/sessionStore.ts) + `localStorage['olir-theme']` cache for initial paint. |
| Authentication / Backend / API | **None.** Zero backend server, zero auth/login, zero REST/GraphQL endpoints, zero cloud database, zero WebSocket, zero sync outbox. Only outbound/local `fetch()` in `src/` is `HEAD /audio/{lang}/{cueId}.mp3` in [audioEngine.ts](file:///c:/dev/olir/src/coaching/audioEngine.ts#L118). |
| PWA & Offline | `vite-plugin-pwa@2.0.0` (`registerType: 'autoUpdate'`, `injectRegister: false`, `skipWaiting: true`, `clientsClaim: true`, Workbox `importScripts: ['sw-lifecycle.js']`). Runtime `CacheFirst` caches: `olir-mediapipe-v1.5.0` and `olir-audio-v1`. Wake Lock via `src/pwa/wakeLock.ts`. Note: `src/pwa/registerPwa.ts` is prod-only (`isProd: import.meta.env.PROD`). |
| Localization | Custom typed dictionaries [en.ts](file:///c:/dev/olir/src/i18n/en.ts) (`588` lines), [ta.ts](file:///c:/dev/olir/src/i18n/ta.ts) (`590` lines), [types.ts](file:///c:/dev/olir/src/i18n/types.ts). Exact brand `OLIR` / `ஒளிர்`. Verified 100% key parity via `tests/analyticsAndI18n.test.ts`. |
| Voice & Audio | [audioEngine.ts](file:///c:/dev/olir/src/coaching/audioEngine.ts) + [phraseCatalog.ts](file:///c:/dev/olir/src/coaching/phraseCatalog.ts) (27 cues). Fallback order: (1) `/audio/{lang}/{cueId}.mp3` (not generated yet), (2) guarded `speechSynthesis` (`voice.lang` prefix check so `en-US` never garbles Tamil), (3) Web Audio API earcons. Standalone CLI `scripts/generate-sarvam-audio.mjs` (never imported by `src/`). |
| Automated tests & commands | `npm test` (`vitest run`): **12/12 files, 132/132 tests passed (`3.75 s`)**. `npm run lint` (`oxlint`): **0 errors, 200 warnings** (all 200 from vendored `.agent/` and `.gemini/` Impeccable scripts; `src/` & `tests/` clean). `npm run build` (`tsc -b && vite build`): exit 0 at `726ba1e` (`precache 18 entries, 1059.77 KiB`). |

### 2.2 Complete Inventory of Existing Views, Controls, Drawers & Interactions
- **Global Topbar (`.topbar-wrap`):** `BrandMarkSvg` + `ஒளிர்/OLIR` wordmark, 3 tabs (`Assessment`, `Scorecard & History`, `Athlete Profile`), Privacy badge (`hidden <= 1080px`), Voice toggle (`Voice On` / `Tones + Captions` / `Muted`), Light/Dark toggle, Language toggle (`தமிழ்` / `English`).
- **Modals / Drawers:** **Zero modals or slide-over drawers exist.** Destructive actions (`Delete All Local Data`) use native browser `window.confirm()`. Collapsible `<details>` disclosures exist strictly for `"Before recording"` upload guide, `"Setup guide"` (when live), and `"Live Hardware & Biomechanics Telemetry"`.
- **Transient Banners:** PWA update banner (`pwaUpdateReady`), generic toast (`4 s` auto-dismiss), `cameraStreamReleased` banner, `visibilityPaused` banner, uploaded-video active banner, and `isWorkoutActive` banner inside Athlete Profile.
- **View 1 — Assessment (`.workout-view`):**
  - Pre-workout toolbar: Exercise (`Squat` | `Sit-up`), Mode (`Unlimited` | `30 sec` | `60 sec`), Camera (`Front` | `Rear`).
  - Pre-workout studio: Title, lead, 2-phase `SetupGuideSvg` blueprint, `Start Webcam` CTA, `Load Local Test Clip` hidden `<input type="file">`, optional voice-unavailable hint, Coach Briefing (`Positioning & Camera`, `What OLIR Assesses`, `Common Mistakes Rejected`, collapsible Upload Guide, collapsible Telemetry).
  - Live webcam state: `PoseStageCanvas` video + skeleton/ROM capsule canvas, top-left phase badge, toggleable PiP form inset (`showLivePip`), top-right delegate+FPS badge, countdown corner pill (`<= 5 s`), floating cue pill, bottom-left circular rep ring, bottom `.cue-bar`, Command Dock (`Elapsed`/`Time Left`, 3 counters, Depth/Rise progress bar, `Pause`/`Resume`, `Finish & Save`, `Recalibrate`, `Restart Count`, `Camera: Front → Rear`, `Stop Camera`), `ReadinessChecklist` (auto-compacts once calibrated & ready), collapsible Setup Guide, collapsible Telemetry.
  - Uploaded-video state: `UploadedVideoStage` sequential frame extraction + progress + cancel button (auto-navigates to Results on finish/failure).
  - Error/suspended overlays: `cameraError` retry/finish/stop overlay; `cameraStreamReleased` background-resume overlay.
- **View 2 — Scorecard & History (`SessionResultsView`):** Report header (`Athlete Profile` + `New Assessment`), empty state (`noSessionYet`), failed-upload alert, `openingPartialSkipped` notice, `SessionExecutionArc` + 2×3 hairline metrics, interactive `RepTimelineSvg` (hover/pin/keyboard roving, floating compact preview popover, `.rep-tick-strip` scrubber, full Attempt Inspector, `RepEvidencePreview` ephemeral video frame seeking with 4 buttons), Form & Execution Insights reason ledger, Warm-Ivory/Midnight-Slate `scorecard-warm` artifact (`Display Name` input, telemetry, non-medical notice, `Export Session JSON`), Session History ledger + `Delete All Local Data`.
- **View 3 — Athlete Profile (`AthleteProfileView`):** Active-workout banner, header (`Edit Profile` + `Start Assessment`), empty/edit form (name, location, optional age range, optional inclusive gender + self-describe, 5 avatar swatches, 10 sport presets + custom add, goals textarea), Dossier Banner + Volume Ring, Assessment Overview KPI strip, Personal Records (`exercise × mode` buckets + secondary PRs), Comparable History bar+line SVG chart with deltas, Selected Session Detail + biomechanics strip + duplicate-purpose Rep-by-Rep Timeline SVG (without video evidence) + separate Form-Fault vs Tracking-Pause breakdowns, filterable Session History (`exercise` × `mode`), Privacy footer + `Delete All Local Data`.

### 2.3 Unused / Legacy Assets Identified
- [src/App.css](file:///c:/dev/olir/src/App.css) (`184` lines) — unreferenced Vite starter stylesheet.
- `src/assets/hero.png`, `src/assets/react.svg`, `src/assets/vite.svg` — unreferenced Vite starter imagery.
- Note: `.oxlintrc.json` does not ignore `.agent/` or `.gemini/`, producing 200 warnings unrelated to OLIR source code.

---

## 3. Baseline Visual Inspection & Telemetry Report

**Tool:** Headless Chrome (`--headless=new`, `--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`) via CDP serving production `C:\dev\olir\dist` on ephemeral `http://127.0.0.1:58492` (`deviceScaleFactor: 1.5`).  
**Screenshots Directory:** `C:\Users\Admin\.gemini\antigravity\brain\63c40831-a49e-42c2-92af-1b0159dbdd31\scratch\audit-screenshots\`  
**Full JSON Telemetry:** `audit-report.json` (in same directory).

| Probe / View | URL | Viewport | Overflow | Doc Height | Header H | `<44px` Ctrls* | Fonts Loaded | Visually Inspected Screenshot | Key Defects Observed |
|---|---|---:|---:|---:|---:|---:|---:|---|---|
| Empty Results (EN, Dark) | `/` (tab: Results) | `1366×768` | `0 px` | `768 px` | `63 px` | `6` | `2` | `r-empty-1366x768-dark-en.png` | Stark empty state; squat-only copy; raw `"IndexedDB"` jargon; prominent Delete button with 0 data. |
| Empty Profile Form (EN, Dark) | `/` (tab: Profile) | `1366×768` | `0 px` | **`2,239 px`** | `63 px` | **`37`** | `2` | `p-empty-1366x768-dark-en.png` | Full setup form dumped with no welcome framing; `Charcoal` swatch blends into dark surface; no accessibility prefs. |
| Workout Squat (EN, Dark) | `/` | `1440×900` | `0 px` | `900 px` | `63 px` | `13` | `2` | — | Telemetry OK; same shell/duplication patterns as `1366×768`. |
| Workout Squat (EN, Dark) | `/` | `1366×768` | `0 px` | `768 px` | `63 px` | `13` | `2` | `w-1366x768-dark-en.png` | Clean above-the-fold fit; `Coach Briefing` repeats left-side blueprint captions; long privacy pill. |
| Workout Sit-up (EN, Dark) | `/` | `1366×768` | `0 px` | `768 px` | `63 px` | `13` | `2` | `situp-1366x768-dark-en.png` | Clean lazy load after 1.4 s; hardcoded English SVG labels; minor `"01 · SUPINE START"` duplication. |
| Workout Squat (EN, Dark) | `/` | `1024×768` | `0 px` | `850 px` | **`109 px`** | `13` | `2` | `w-1024x768-dark-en.png` | Header wraps awkwardly into 2 rows with empty space beside nav; privacy badge silently disappears. |
| Workout Squat (EN, Dark) | `/` | `768×1024` | `0 px` | `1,307 px` | **`109 px`** | `13` | `2` | `w-768x1024-dark-en.png` | Awkward 2-row header; Coach Briefing drops far below stage. |
| Workout Squat (EN, Dark) | `/` | `412×915` | `0 px` | `1,498 px` | **`103 px`** | `13` | `2` | — | Telemetry OK; toolbar stacks tall. |
| Workout Squat (EN, Dark) | `/` | `390×844` | `0 px` | `1,527 px` | **`103 px`** | `13` | `2` | — | Telemetry OK; same stacked header/toolbar height penalty. |
| Workout Squat (EN, Dark) | `/` | `375×812` | `0 px` | `1,565 px` | **`109 px`** | `13` | `2` | — | Nav pill height expands inconsistently (`40 px` vs `34 px` on sibling tab!). |
| Workout Squat (EN, Dark) | `/` | `360×800` | `0 px` | `1,577 px` | **`109 px`** | `13` | `2` | — | Stacked header + 3 config rows consume top ~300 px. |
| **Workout Squat (TA, Dark)** | `/` | `360×800` | `0 px` | **`1,905 px`** | **`109 px`** | `13` | `2` | `w-360x800-dark-ta.png` | **CRITICAL:** `கேமராவைத் தொடங்கு` (Start Webcam) button is **completely below the fold**! SVG text is hardcoded English. |
| Workout Squat (TA, Dark) | `/` | `412×915` | `0 px` | `1,779 px` | **`103 px`** | `13` | `2` | — | Telemetry OK; tall Tamil hero & toolbar push primary CTA near/below bottom edge. |
| Results Populated (EN, Dark) | `/` (tab: Results) | `1366×768` | `0 px` | `1,720 px` | `63 px` | `7` | `2` | `r-1366x768-dark-en.png` | Duplicate `Athlete Profile` button beside topbar tab; clean arc & contrast scorecard. |
| Results Populated (EN, Light) | `/` (tab: Results) | `1440×900` | `0 px` | `1,726 px` | `63 px` | `7` | `2` | `r-1440x900-light-en.png` | Strong cool-stone/warm-ivory light mode; dark contrast scorecard pops well; bright coral `Export` button competes with header `New Assessment`. |
| **Results Populated (TA, Dark)** | `/` (tab: Results) | `360×800` | `0 px` | **`3,552 px`** | **`109 px`** | `7` | `2` | `r-360x800-dark-ta.png` | Raw English timestamp **`Dec 20, 10:30 AM`** inside Tamil screen; redundant button stack before arc. |
| Profile Populated (EN, Dark) | `/` (tab: Profile) | `1366×768` | `0 px` | **`3,271 px`** | `63 px` | `19` | `2` | `p-1366x768-dark-en.png` | **Duplicate KPI counts (`13`, `3`)** across Dossier Ring & Overview strip; **Squat vs Rejected hue collision** in donut; monolithic scroll. |
| **Profile Populated (TA, Dark)** | `/` (tab: Profile) | `390×844` | `0 px` | **`5,517 px`** | **`109 px`** | `19` | `2` | `p-390x844-dark-ta.png` | **`6.5×` viewport scroll!** Stacked buttons push identity down; Squat vs Rejected hues collide. |
| **Live Camera HUD (EN, Dark)** | `/` (live fake cam) | `1366×768` | `0 px` | `1,064 px` | `63 px` | `13` | `2` | `live-1366x768-dark-en.png` | **CRITICAL:** Locked toolbar visible; duplicate cue; duplicate rep count; `Active` contradicts `Setup Required`; `Camera Readiness` below fold; asymmetric dark right strip inside `.stage-viewport`; unconfirmed destructive `Stop Camera`. |
| **Live Camera HUD (EN, Dark)** | `/` (live fake cam) | `390×844` | `0 px` | `1,655 px` | **`103 px`** | `13` | `2` | `live-390x844-dark-en.png` | **CRITICAL:** `273 px` (`32%`) consumed by header+locked toolbar; `Pause`/`Finish`/`Readiness` below fold; floating cue pill crowds right edge; `GPU · 4 fps` overlaps mirrored camera frame text. |

*\*Note on `<44px` controls:* Headless Chromium emulates fine-pointer CSS unless overridden, so desktop/mobile CSS heights read `34–40 px`. On **real touch devices**, `@media (pointer: coarse)` ([index.css](file:///c:/dev/olir/src/index.css#L3543-L3571)) raises most controls to **`min-height: 46px`**, which is still `2 px` short of OLIR's documented `>= 48 px` target (`REQ-035`) and **misses `.btn-primary`/`.btn-secondary`/`.btn-danger`**, text inputs on Results, and `<details>` padding checks beyond `44px`.

### 3.1 Console Errors & Network Failures
- **Console errors / warnings / uncaught exceptions:** **`0`**.
- **Network loading failures:** **`0`**.
- **HTTP `>= 400` responses:** **`6` HTTP `404` responses**:
  - `GET/HEAD http://127.0.0.1:58492/audio/en/calib_done.mp3` (**×4** — triggered repeatedly by `probeVoiceAvailability` across initial boot, reload, theme/tab/lang switches)
  - `HEAD http://127.0.0.1:58492/audio/ta/calib_done.mp3` (**×1**)
  - `HEAD http://127.0.0.1:58492/audio/en/setup_frame_full.mp3` (**×1** — triggered during live webcam start)
  - *Honest note:* Live counting and Web Audio earcons still work offline, and `AudioEngine` catches 404s silently — however, DevTools Network shows red 404s in front of judges, and repeated probes fire because `probeVoiceAvailability` runs before/across reload/mute changes.
- **Physical-device disclaimer:** Headless Chrome fake webcam cannot render real human pose skeletons, and real Samsung Galaxy M15 touch/camera/WebGL performance was **not** measured during this Phase 0 audit.

---

## 4. Nine-Persona UX Evaluation

| # | Persona | What Works Today | Concrete Friction & Failure Risks |
|---|---|---|---|
| 1 | **Young athlete, low-end Android phone** | Local-first PWA, GPU→CPU fallback, Wake Lock, rear/front camera support. | `360×800` header+toolbar eats `32%` of live screen; `Start Webcam` buried in Tamil; Profile is `5,517 px`; coarse touch floor is `46px` (not `48px`); no low-power/lite UI mode hint; two `RepTimeline` implementations add bundle weight (`index-6IVZA2mR.js` `728 kB` raw). |
| 2 | **First-time user unfamiliar with assessments** | Clear two-phase vector diagram, practical coaching tips, non-medical notice. | Drops straight into technical assessment studio with **no Home / welcome orientation**. Unexplained terms like `Unverified Upload`, `Delegation/GPU`, `CV%` / `Consistency`, `Supine`, `S-K`, `IndexedDB`, and `Protocol` appear without plain-language onboarding. |
| 3 | **Rural athlete, inconsistent internet** | Zero cloud dependency for live counting, Workbox runtime caches for MediaPipe & audio, IDB draft recovery. | No dedicated **Offline / Sync Status** explanation (shows `Saved locally on device`, no clear indicator of whether MediaPipe model is cached offline yet vs still waiting to download!). `audioEngine` emits silent 404s when audio pack absent. |
| 4 | **Tamil-speaking athlete preferring spoken cues** | Full EN/TA UI parity, **Anek Tamil Variable** (`line-height: 1.64`), exact brand `ஒளிர்`, Sarvam CLI ready, safe `ta` voice guard. | **Hardcoded English inside `SetupGuideSvg`** (`01 · START`, `shallow (rejected)`, `parallel depth`, `~1s hold`); **English date formatting** on Results (`Dec 20, 10:30 AM`); Tamil mobile CTA pushed below fold; Windows 10 host lacks native Tamil voice & no local MP3 pack generated yet (`Tones + Captions` is shown honestly, but no in-app tip explains it cleanly inside Settings). |
| 5 | **Athlete with disability or different movement capabilities** | Inclusive optional gender/age profile fields; zero gender/disability thresholds in CV engines; keyboard-accessible timeline nodes. | **No Settings & Accessibility screen**: no high-contrast boost, font-size scaler, caption-size control, reduced-motion UI toggle, or honest "Supported Protocols & Movement Limitations" statement explaining that adapted protocols are not yet validated (`REQ-034`). Seated/wheelchair users hit Squat/Sit-up standing/supine gates with zero upfront guidance. |
| 6 | **Female athlete concerned about recording privacy** | Zero video uploaded by default; frames processed in RAM; `"Delete All Local Data"` exists. | Privacy badge **disappears completely at `<= 1080px`** (all tablets & phones!). **Zero dedicated Privacy & Data Control screen** explaining exactly what is stored vs discarded, no one-screen confirmation/audit of ephemeral uploaded clips, and `Delete All Local Data` sits dangerously inside History & Profile footers without an explicit two-step modal explaining consequences. |
| 7 | **Athlete reviewing personal records & achievements** | Honest `(exercise × mode)` PR bucketing, tied-count badges, PB progression bars, valid-only math. | **No Achievements/Milestones view** (only `Personal Best` tag). Profile mixes identity, KPI overview, PRs, trends, duplicate timeline, and full history into **one `5,517 px` page**. Empty Profile throws a `2,239 px` form immediately instead of an inviting empty dossier. |
| 8 | **Judge evaluating on a laptop (`1366×768`)** | Sharp visual polish, honest non-fabricated metrics, instant local start, warm-ivory scorecard artifact. | **Live demo risk:** `Camera Readiness` falls **below the fold** on `1366×768`; `Active` contradicts `Setup Required`; `Stop Camera` discards a demo session with **one accidental click (zero confirm)**; **6 HTTP 404s** appear if judge opens DevTools Network; **no quick Home pitch overview** summarizing OLIR's 5 pillars + honest P2 roadmap (Leaderboard, Sports Discovery, Sync). |
| 9 | **Desktop athlete with webcam** | Clear camera-first composition, keyboard arrow support on Results timeline, hover preview, JSON export. | Duplicate `Coach Briefing` vs blueprint copy; duplicate cues & counts during live workout; asymmetric right dark strip inside `.stage-viewport.is-live`; duplicate timeline chart implementation on Profile (missing video evidence link without bouncing back to Results); no clean full-screen / focus mode button. |

---

## 5. Ranked Defect Register (Severity × Impact)

Severity rubric: **P0 Critical** (breaks core live demo, mobile first-action, safety/data loss, or semantic honesty) · **P1 High** (major UX/i18n/IA failure) · **P2 Medium** (visual hierarchy, consistency, or accessibility gap) · **P3 Low** (polish/hygiene).

### Global Shell & Navigation
| ID | Sev | Finding & Evidence | Recommended Correction |
|---|---|---|---|
| **G-01** | **P1** | Header wraps awkwardly into `103–109 px` 2-row block on `<= 1080px` (`w-1024`, `w-768`, `w-360-ta`), consuming up to `13.6%` of vertical viewport and hiding the Privacy pill completely (`display: none`). | Replace wide pill bar with clean single-row compact topbar (brand + status icon/drawer trigger + lang/theme) + **mobile bottom navigation bar** (`<= 768px`) and compact desktop navigation. Move privacy indicator into compact shield icon + dedicated Privacy/Settings page. |
| **G-02** | **P2** | Tab pills render unequal heights (`34 px` vs `40 px`) when Tamil or `Scorecard & History` wraps onto 2 lines at `360–375 px` (`audit-report.json`). | Shorten primary mobile nav labels (e.g., `Home`, `Assess`, `History`, `Profile`, `More`/`Settings`) and enforce uniform `height`/`min-height: 48px` on touch nav items. |
| **G-03** | **P2** | No URL routing — browser Back button exits the app completely instead of returning to the previous screen; deep-linking to Results/Profile/Settings is impossible. | Add lightweight hash/History routing (no heavy dependency needed) synchronized cleanly with PWA `navigateFallback: 'index.html'`, guarding active workouts via exit confirmation. |
| **G-04** | **P2** | Native `window.confirm()` used for `Delete All Local Data`, zero custom confirmation for `Stop Camera`, and no modal/sheet system. | Build a single accessible in-app Confirmation Dialog (focus-trapped, `Escape` closes, explicit safe vs destructive styling). |
| **G-05** | **P3** | `audioToggleBtn` displays green `"Voice On"` dot even though `/audio/{lang}/*.mp3` returned 404 (fallback relies on OS English TTS; user has no clear indication whether local Sarvam pack vs OS voice is speaking). | Distinguish audio states cleanly (`Sarvam Pack`, `Browser Voice`, `Tones + Captions`, `Muted`) inside Settings and fix missing-pack 404 probing (Phase 1). |

### Assessment Screen (Pre-Workout & Live Studio)
| ID | Sev | Finding & Evidence | Recommended Correction |
|---|---|---|---|
| **W-01** | **P0** | **`Start Webcam` / `கேமராவைத் தொடங்கு` is completely below the fold on `360×800` Tamil** (`w-360x800-dark-ta.png`). | Separate **Exercise Discovery / Setup** from **Camera Setup**; compact mobile summary + place sticky/prominent primary CTA above the fold on `360×800` in both EN and TA. |
| **W-02** | **P0** | **Live Assessment is not immersive:** locked `.session-toolbar` stays visible (`~273 px` wasted with header on `390×844`), pushing `Pause`/`Finish` below fold on mobile and `Camera Readiness` below fold on `1366×768` (`live-1366`, `live-390`). | Make **Live Assessment Studio** a dedicated full-viewport immersive mode (`min-height: 100svh`, minimal slim top HUD bar with back/confirm, hidden global nav & config toolbar). Pin `Camera Readiness` visibly until calibrated; keep primary controls reachable without scrolling. |
| **W-03** | **P0** | **Contradictory status labels:** green `"Active"` badge inside Command Dock appears simultaneously with orange `"Setup Required"` badge on camera (`live-1366`, `live-390`). | Derive both badges from a single honest lifecycle status (`Setup Required` → `Calibrating` → `Ready` → `Assessing` → `Paused` → `Tracking Lost`). Never display `"Active"` until calibration passes. |
| **W-04** | **P0** | **Unconfirmed destructive `Stop Camera`:** clicking `Stop Camera` immediately discards in-progress reps via `handleStopWithoutSave()` without warning, sitting directly under `Camera: Front → Rear` (`live-1366`). | Separate `Finish & Save` visually from `Discard Session`; gate discard behind confirmation dialog whenever `attempts.length > 0 || elapsedActiveMs >= 1000`. |
| **W-05** | **P1** | **Duplicate HUD signals:** cue text shown twice (`.stage-floating-cue` + `.cue-bar`), valid count shown twice (ring + dock), camera switch shown twice (toolbar + dock). Floating cue overlaps right camera edge at `390×844`. | Keep **one authoritative cue slot** (high-contrast bottom bar on mobile, non-overlapping top pill on wide stage — never both), **one hero valid counter**, and one camera-flip icon button in the slim HUD bar. |
| **W-06** | **P1** | **Hardcoded English text inside `SetupGuideSvg.tsx`** (`01 · START`, `~1s hold`, `02 · PARALLEL`, `shallow (rejected)`, `parallel depth`, `hip crease ≤ knee → stand fully tall`, `SUPINE START`, `TOP VALIDATED`, `low camera…`). | Pass `dict` SVG diagram label strings into `SetupGuideSvg` and add 100%-parity Tamil translations using `Anek Tamil Variable`. |
| **W-07** | **P1** | **Raw technical overlay on camera (`GPU · 3 fps`)** overlaps fake-camera frame text and intimidates first-time athletes; `stage-viewport.is-live` shows an asymmetric right-side dark strip on `1366×768`. | Move delegate/FPS strictly into optional Diagnostics/Telemetry drawer (keep live stage clean). Center `<video>` + `<canvas>` cleanly inside `.stage-viewport` and test both `4:3` and `16:9` camera streams. |
| **W-08** | **P2** | Pre-workout `Coach Briefing` (`01–03`) repeats the left-side `1. Calibrated Start / 2. Validated Target` captions verbatim, adding scan fatigue. | Deduplicate: Camera Setup shows visual framing + interactive pre-check tips once; Live Studio keeps brief collapsed quick-reference drawer. |
| **W-09** | **P2** | Coarse touch CSS floor is `min-height: 46px`, missing `REQ-035` (`>= 48 px`), and omits `.btn-primary`/`.btn-secondary`/`.btn-danger` explicitly in [index.css](file:///c:/dev/olir/src/index.css#L3543-L3571). | Standardize all interactive touch targets under `@media (pointer: coarse)` to `min-height: 48px; min-width: 48px`. |

### Assessment Results (`SessionResultsView`, `RepTimelineSvg`, `RepEvidencePreview`)
| ID | Sev | Finding & Evidence | Recommended Correction |
|---|---|---|---|
| **R-01** | **P1** | **English timestamp inside Tamil UI:** `SessionResultsView.tsx:281,589` calls `toLocaleString([])` / `toLocaleTimeString([])` instead of `lang === 'ta' ? 'ta-IN' : 'en-IN'`. | Pass `lang` prop into `SessionResultsView` and format all dates/times with explicit locale (`ta-IN` / `en-IN`). |
| **R-02** | **P1** | **Empty state UX & developer jargon:** `"Complete a squat session..."` ignores Sit-ups; `"Saved Sessions (IndexedDB)"` exposes browser internals; red `"Delete All Local Data"` sits visibly with zero saved sessions (`r-empty`). | Generalize empty copy to Squat & Sit-up, rename to `"Saved Sessions"` / `"Local History"`, hide Delete button when empty (and relocate global purge to **Settings & Privacy**). |
| **R-03** | **P2** | **Redundant header actions & long mobile scroll (`3,552 px` TA):** `Athlete Profile` button duplicates topbar tab; full Session History ledger + Delete button live inside the Results report page. | Split **Assessment Results** (single-session report + evidence) from **Assessment History** (filterable full list). Keep one clear next action (`Start Another` / `View Analytics`). |
| **R-04** | **P2** | **Light-mode contrast button conflict:** in `r-1440x900-light-en.png`, `.scorecard-warm .btn-secondary` (`Export Session JSON`) renders as bright coral-gradient — competing directly with the header's primary `New Assessment` CTA. | Keep `Export Session JSON` styled as a secondary high-contrast tonal/outline button inside the dark card so only one primary CTA dominates per screen. |

### Athlete Profile (`AthleteProfileView`)
| ID | Sev | Finding & Evidence | Recommended Correction |
|---|---|---|---|
| **P-01** | **P1** | **Extreme monolithic page height:** **`5,517 px`** on `390×844` TA (`6.5×` viewport), **`3,271 px`** on `1366×768` EN — combining Profile setup/identity, Overview KPIs, PRs, Trends, Selected Session Detail, a second Rep Timeline SVG, Fault Breakdowns, History Ledger, and Data Purge into one scroll. | Split into focused views/sub-tabs: **Profile / Portfolio** (identity, goals, sports, concise highlights), **Performance Analytics** (trends, PRs, biomechanical breakdowns), **Assessment History** (filterable session ledger), and **Settings & Privacy** (data purge). |
| **P-02** | **P1** | **Semantic color collision in Volume Ring:** `Squat (#F07859)` and `Rejected (#E75B5B)` share nearly identical warm orange-red hues (`p-1366`, `p-390-ta`), violating `AGENTS.md` Rule 6 (rejected must never resemble valid). | Restrict Volume Ring to **valid volume by exercise** (e.g., Coral `#F07859` = Squat Valid, Sage `#48C78E` or Slate-Blue `#7EA8D1` = Sit-up Valid) and keep **Rejected** clearly separated as a distinct Crimson-Red (`#E0464E`) stat/bar with diamond/cross shape marker. |
| **P-03** | **P1** | **First-run empty form overload (`2,239 px`, `37` controls `< 44px`):** new athletes land on a dense 8-field form immediately (`p-empty`). `Charcoal` avatar swatch blends into dark background (`border` contrast too weak). | Start with a clean concise **Create Profile** card (Display Name only required, `"Add optional details"` expandable) plus high-contrast swatch border ring. |
| **P-04** | **P2** | **Duplicate KPI strip & duplicate Timeline implementation:** `Valid Reps 13` / `Rejected 3` repeat identically in Dossier Banner and Assessment Overview. `AthleteProfileView.tsx` (`1,606` lines!) re-implements a second Rep Timeline SVG separate from `RepTimelineSvg.tsx`. | Eliminate duplicate Overview counts; reuse a single shared `RepTimelineSvg` component (enabling video evidence seamlessly from both Results and Analytics) and decompose `AthleteProfileView.tsx` into modular views. |

### Tooling, Audio & Synchronization
| ID | Sev | Finding & Evidence | Recommended Correction |
|---|---|---|---|
| **T-01** | **P1** | **6 HTTP 404 requests** from `AudioEngine` probing missing `/audio/{en,ta}/calib_done.mp3` and `setup_frame_full.mp3`. | Ship a tiny manifest (`public/audio/manifest.json` or build-time flag) so `AudioEngine` never fires blind `HEAD` 404s when no local Sarvam pack is installed; cache probe results cleanly across re-renders. |
| **T-02** | **P2** | **`oxlint` emits 200 warnings** scanning vendored `.agent/` and `.gemini/` Impeccable scripts; unreferenced `src/App.css` & `src/assets/*` remain in repo. | Add `ignorePatterns: [".agent/**", ".gemini/**", "dist/**"]` to `.oxlintrc.json` and remove dead starter files only with owner approval in Phase 1. |
| **T-03** | **P1** | **Zero cross-device sync (see Section 7).** UI implies future sync (`LOCAL_RECORDED_AWAITING_SYNC` wording) without a clear Settings explainer saying data is strictly local to *this browser on this device*. | Label sync status honestly (`Saved on this device only — cross-device sync planned`) in History & Settings; keep P2 sync contract documented cleanly. |

---

## 6. Mobile & Desktop Viewport Audit Summary (8 Target Viewports)

| Audit Dimension | `360×800` | `375×812` | `390×844` | `412×915` | `768×1024` | `1024×768` | `1366×768` | `1440×900` |
|---|---|---|---|---|---|---|---|---|
| Horizontal overflow | `0 px` | `0 px` | `0 px` | `0 px` | `0 px` | `0 px` | `0 px` | `0 px` |
| Navigation bar | 2-row `109px` wrapped | 2-row `109px`, uneven pill height | 2-row `103px` | 2-row `103px` | 2-row `109px`, left-heavy | 2-row `109px`, privacy hidden | 1-row `63px` clean | 1-row `63px` clean |
| Typography (`Anek`) | Loaded; TA readable | Loaded | Loaded | Loaded | Loaded | Loaded | Loaded | Loaded |
| Content width | `100%` − 24px pad | `100%` − 24px pad | `100%` − 24px pad | `100%` − 24px pad | Single column | 2-col tight | `1.62fr / 0.78fr` good | Balanced w/ breathing room |
| Touch target sizes (`pointer: coarse`) | `46px` (short of `48px`) | `46px` | `46px` | `46px` | `46px` | Fine-pointer `34px` | Fine-pointer `34px` | Fine-pointer `34px` |
| Camera preview | Crowded by locked chrome | Same | Same; cue crowds right edge | Acceptable | Portrait good | Tight side rail | Right dark strip artifact | Wide, clean |
| Workout controls | `Start` (TA) & `Pause`/`Finish` (live) **below fold** | Same risk | `Pause`/`Finish` **below fold** | Borderline | Good | Good | `Readiness` **below fold** | Fits cleanly |
| Charts (`RepTimeline`, Trend) | Horizontal SVG shrinks; legible ticks | Legible | Legible; good tick strip | Good | Good | Good | Crisp | Crisp |
| Bottom navigation | **Absent** | **Absent** | **Absent** | **Absent** | **Absent** | N/A | N/A | N/A |
| Safe areas (`viewport-fit=cover`) | Top/content insets present; bottom nav N/A | Same | Same | Same | Same | N/A | N/A | N/A |
| Keyboard / focus | Visible focus + timeline arrow keys; **no modal focus trap** | Same | Same | Same | Same | Good | Good | Good |
| Tamil text wrapping | **Good glyph shaping**; SVG & dates still EN | Good | Good | Good | Good | Good | Good | Good |

---

## 7. Separate Investigation: Mobile ↔ Desktop Synchronization

### 7.1 Current Persistence & Caching Architecture (Verified From Source)
| Mechanism | Present? | Exact Implementation & File |
|---|---|---|
| Shared backend database | **No** | Zero server, zero DB client, zero `.env` API URLs used by `src/`. |
| Authentication / user accounts | **No** | No login, session cookie, OAuth, JWT, or user ID. `athlete_profile` is a single hardcoded local key (`id: 'athlete_profile'`). |
| API-based synchronization | **No** | Zero `fetch()` calls for sessions/profiles. Only `fetch('/audio/...')` HEAD check exists ([audioEngine.ts](file:///c:/dev/olir/src/coaching/audioEngine.ts#L118)). |
| Offline sync queue / outbox | **No** | `syncState: 'SAVED_LOCAL'` and `VerificationStatus.LOCAL_RECORDED_AWAITING_SYNC` are static metadata fields only — no queue worker, retry timer, or conflict resolver exists. |
| IndexedDB persistence | **Yes (local only)** | `olir-db` v2 ([sessionStore.ts](file:///c:/dev/olir/src/storage/sessionStore.ts)) stores `sessions`, `drafts`, `settings`, `profile` strictly inside the current browser origin. |
| `localStorage` | **Yes (theme only)** | `localStorage['olir-theme']` mirrors `dark \| light` for instant theme hydration ([App.tsx](file:///c:/dev/olir/src/App.tsx#L162)). |
| Service Worker caching | **Yes (assets only)** | `vite-plugin-pwa` caches static app shell (`precache 18 entries`), `/mediapipe/*` (`olir-mediapipe-v1.5.0`), and `/audio/*` (`olir-audio-v1`). Does **not** cache or replicate IndexedDB records across devices. |

### 7.2 Concrete Reasons Mobile and Desktop Do Not Display the Same Data
1. **Isolated browser origins & device storage:** IndexedDB is sandboxed per `(protocol, host, port, browser profile)`. Desktop `http://localhost:4173`, LAN IP `https://192.168.x.x:4173`, `adb reverse` `http://localhost:4173` on Android, and a deployed HTTPS domain are **completely separate storage silos**.
2. **No backend or identity layer:** There is no server database (e.g., Neon PostgreSQL — deferred `REQ-039`) or account ID linking a phone session to a laptop session.
3. **Different HTTP vs HTTPS / incognito profiles:** Switching from `localhost` to a tunnel URL, or opening an incognito/guest window, creates an empty `olir-db`.
4. **No cross-device import/export loop for full backup:** `Export Session JSON` exports **one single session** ([App.tsx](file:///c:/dev/olir/src/App.tsx#L1014)) — there is **no Import JSON** or full-profile backup/restore flow (a future lightweight P1 option even before cloud sync!).
5. **Ephemeral uploaded video evidence:** `ephemeralVideo` lives solely in React memory (`File` object) — refreshing the page or viewing the session on another tab/device loses video playback forever (intentional privacy rule `REQ-036`, only derived compact coordinates/timestamps survive).
6. **Stale service worker risk mitigated, NOT data sync:** `public/sw-lifecycle.js` transitions stale JS/CSS shells across upgrades, but does not merge or sync athlete records.

*Recommendation (no code changed in Phase 0):* In the Settings & Privacy screen, explain clearly that OLIR is **device-local by default** and optionally offer **Export All Data / Import Backup JSON** (pure client-side, zero cloud risk) in Phase 7 before P2 Neon PostgreSQL sync (`REQ-039`).

---

## 8. Immediate Decisions Required Before Phase 1
See [UI_REBUILD_ROADMAP.md](file:///c:/dev/olir/docs/UI_REBUILD_ROADMAP.md#section-decisions) for the concise approval checklist covering navigation model, visual palette adjustment for `Squat` vs `Rejected`, terminology (`Athlete Profile` vs `Athlete Portfolio`), and whether to add zero-cloud JSON Backup/Import.
