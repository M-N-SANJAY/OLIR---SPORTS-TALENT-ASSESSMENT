# ஒளிர் (OLIR) — Incremental UI Rebuild Roadmap

**Date:** 20 December 2026  
**Baseline Commit:** `726ba1e` (recovery checkpoint `c9182ca`; immutable squat tag `squat-stable-e9c1b18`)  
**Execution Model:** Strictly sequential, one active developer in `C:\dev\olir`, zero parallel agents/subagents/swarms/worktrees, zero new npm dependencies unless explicitly approved ([AGENTS.md](file:///c:/dev/olir/AGENTS.md)).  
**Reference Specs:** [UI_AUDIT.md](file:///c:/dev/olir/docs/UI_AUDIT.md) · [OLIR_INFORMATION_ARCHITECTURE.md](file:///c:/dev/olir/docs/OLIR_INFORMATION_ARCHITECTURE.md) · [OLIR_DESIGN_DIRECTION.md](file:///c:/dev/olir/docs/OLIR_DESIGN_DIRECTION.md) · [PROTECTED_SYSTEMS.md](file:///c:/dev/olir/docs/PROTECTED_SYSTEMS.md)

> **Important:** Zero phases below rewrite React, Vite, MediaPipe, Squat/Sit-up engines, `WorkoutSessionController`, IndexedDB v2 schema, or Workbox PWA caching. Every phase is independently testable and locally committable as a rollback-safe checkpoint.

---

## 1. Ordered Implementation Phases

### Phase 1 — Foundation Hygiene, Zero-404 Audio Check & Design-System Token Fixes
- **Dependencies:** Approval of Decisions D1–D5 below.
- **Audit Defects Closed:** `T-01`, `T-02`, `P-02`, `W-06`, `W-09`, `R-01`.
- **Scope (Small, Surgical):**
  - Update `.oxlintrc.json` to ignore `.agent/**`, `.gemini/**`, and `dist/**` so `npm run lint` returns **`0 warnings, 0 errors`** on OLIR source.
  - Delete unreferenced Vite starter files (`src/App.css`, `src/assets/{hero.png,react.svg,vite.svg}`) after confirming zero imports.
  - Fix `AudioEngine` missing-pack **HTTP 404 HEAD requests** (`T-01`) via an explicit local manifest flag (e.g., `public/audio/manifest.json` or `hasLocalAudioPack` check — **keep exact fallback order & all `tests/phase9UiAndVoice.test.ts` contracts passing**).
  - Fix semantic tokens in `src/index.css`: shift Rejected to **Crimson-Rose (`#E5485B` dark / `#C2273B` light)**, separate Sit-up valid color cleanly from Coral Squat, raise muted dark ink `#7F8794 → #8B93A0` for safer AA contrast, bump `--bg-topbar` opacity (`>= 0.94`), and standardize `@media (pointer: coarse)` to **`min-height: 48px; min-width: 48px`** across **all** interactive controls (incl. `.btn-primary`, `.btn-secondary`, `.btn-danger`, inputs, `<select>`, `<summary>`).
  - Localize all hardcoded English labels inside `src/ui/SetupGuideSvg.tsx` (`01 · START`, `shallow (rejected)`, `parallel depth`, etc.) via `dict` keys (preserving 100% EN/TA parity).
  - Pass `lang` into `SessionResultsView.tsx` so dates/times format with explicit `ta-IN` / `en-IN` locale (`R-01`).
- **Acceptance Criteria:**
  - `npm run lint` reports `0 warnings, 0 errors`.
  - DevTools Network reports **`0` HTTP 404s** on fresh EN/TA boot & live webcam start when no MP3 pack is installed.
  - Tamil Setup diagram renders 100% Tamil labels with zero clipping.
  - Tamil Results timestamps render Tamil-locale formatting.
- **Required Tests:** `npm test` (`12/12`, `132/132` incl. `analyticsAndI18n` & `phase9UiAndVoice`), `npm run lint`, `npm run build`, targeted headless Network + screenshot check.

### Phase 2 — Lightweight Hash Router, Navigation Shell & Modal Primitive
- **Dependencies:** Phase 1 committed.
- **Audit Defects Closed:** `G-01`, `G-02`, `G-03`, `G-04`.
- **Scope:**
  - Add pure ~80-line hash router `src/ui/router.ts` (`#/`, `#/exercises`, `#/setup/:id`, `#/live/:id`, `#/upload/:id`, `#/results/:id`, `#/analytics`, `#/history`, `#/profile`, `#/profile/edit`, `#/settings`). Zero new npm dependencies.
  - Build single-row desktop header (`60 px`, 5 compact nav links + utilities) and slim mobile topbar (`52 px`) + fixed **5-tab mobile bottom nav bar** (`64 px + env(safe-area-inset-bottom)`, equal `>= 48px` targets, short 1-word EN/TA labels).
  - Build reusable accessible `<ConfirmDialog>` (`role="alertdialog"`, focus trap, `Escape` closes) replacing native `window.confirm()`.
  - Implement active-workout route-leave guard keeping `WorkoutSessionController` + `<PoseStageCanvas>` mounted safely if a user confirms/cancels leaving `#/live/:id`.
  - Add minimal modular CSS organization (or clean sectioned stylesheets imported in `main.tsx`) only where it reduces monolithic `index.css` drift without changing build toolchains.
- **Acceptance Criteria:**
  - Single-row header on `1024–1440 px` (no awkward 2-row wrap!).
  - Clean `52 px` topbar + fixed bottom nav on `360–767 px` with zero overlap/overflow.
  - Browser Back/Forward navigates cleanly across views.
- **Required Tests:** Unit tests for `src/ui/router.ts` parsing/guard logic + `npm test`, `npm run lint`, `npm run build`, 8-viewport navigation screenshot check (EN + TA).

### Phase 3 — Home Hub & Exercise Discovery Pages
- **Dependencies:** Phase 2 committed.
- **Audit Defects Closed:** First-time user orientation (`Persona #2`), Judge pitch clarity (`Persona #8`).
- **Scope:**
  - Build `src/ui/HomeView.tsx` (`#/`): concise editorial launchpad — greeting/athlete status, `Start Squat` & `Start Sit-up` launch cards, compact Warm-Ivory/Slate **Last Session Snapshot**, crisp always-visible `100% On-Device` + offline readiness strip, and quick links to Exercise Discovery & Privacy.
  - Build `src/ui/ExerciseDiscoveryView.tsx` (`#/exercises`): active **Squat** & **Sit-up** protocol cards (rules, angle diagram thumbnail, modes, launch to `#/setup/:id`), plus honest non-interactive **Planned Roadmap** entries (**Push-up**, **Short Run**, **Rule-Based Sports Discovery `REQ-029`**, **District/College Leaderboards `REQ-031`**). **Zero fake rankings or mock timers; Vertical Jump stays retired.**
- **Acceptance Criteria:** Fits cleanly above the fold on `1366×768` and puts at least the primary `Start Squat` action comfortably above the fold on `360×800` in both EN and TA.
- **Required Tests:** `npm test`, `npm run lint`, `npm run build`, screenshots at `360×800`, `390×844`, `1366×768`, `1440×900` (EN/TA, Dark/Light).

### Phase 4 — Dedicated Camera Setup & Immersive Live Assessment Studio
- **Dependencies:** Phase 3 committed. *(Highest competition-demo priority!)*
- **Audit Defects Closed:** `W-01`, `W-02`, `W-03`, `W-04`, `W-05`, `W-07`, `W-08`.
- **Scope:**
  - Build `src/ui/CameraSetupView.tsx` (`#/setup/:id`): single-task pre-flight sheet with Mode (`Unlimited`/`30s`/`60s`), Camera (`Front`/`Rear`), localized `SetupGuideSvg` blueprint, concise 3-item check (deduplicated!), `Load Local Test Clip` secondary action, and sticky mobile-bottom primary **`Start Live Camera`** CTA (100% visible above fold on `360×800` TA!).
  - Refactor live webcam & uploaded-video views in `src/App.tsx` into **`#/live/:id`** and **`#/upload/:id`** **immersive focus shells** (global topbar & bottom nav **completely hidden**!):
    - Slim `48 px` top HUD bar: Exit (triggers `<ConfirmDialog>` if progress exists), Exercise+Mode badge, Mute toggle, Camera Flip icon.
    - **Single authoritative lifecycle status** (never show `Active` while `Setup Required`!).
    - **Single** cue banner (no duplicate floating pill + bottom bar!).
    - **Single** hero valid counter + right-edge ROM capsule.
    - **`Camera Readiness`** pinned visibly above the fold on `1366×768` until calibrated, auto-compacting once ready.
    - Move `GPU · FPS` strictly inside collapsible Diagnostics drawer (clean athlete video stage!).
    - Center `<video>` + `<canvas>` cleanly across `4:3` and `16:9` frames inside `.stage-viewport.is-live` (resolve right-edge dark strip!).
    - Keep `Finish & Save` visually primary and **isolate `Discard Session`** with `<ConfirmDialog>`.
- **Acceptance Criteria:**
  - Live `Pause` / `Finish & Save` + camera visible simultaneously on `390×844` without scrolling.
  - Live camera + `Camera Readiness` + counters + `Finish & Save` visible simultaneously on `1366×768`.
  - Zero duplicate cues, counts, or camera switches.
  - Squat live, Sit-up live, Upload video, Pause/Resume, Recalibrate, Restart Count, Camera error retry, and Background track release ALL work identically.
- **Required Tests:** Full `npm test` (incl. `workoutLifecycleRegression.test.ts` & `phase3AndroidPwa.test.ts`), `npm run lint`, `npm run build`, fake-webcam headless capture at `360×800`, `390×844`, `1366×768`, `1440×900` + **mandatory manual laptop webcam check**.

### Phase 5 — Assessment Results & Single-Source History Split
- **Dependencies:** Phase 4 committed.
- **Audit Defects Closed:** `R-02`, `R-03`, `R-04`.
- **Scope:**
  - Streamline `SessionResultsView.tsx` (`#/results/:sessionId`) into a **pure single-session report**: remove embedded full History ledger and `Delete All Local Data` button, remove redundant `Athlete Profile` header button, fix empty-state copy (`Squat or Sit-up`, no `"IndexedDB"` jargon!), and tone down `Export Session JSON` in Light Mode so only one primary CTA dominates.
  - Extract `src/ui/HistoryView.tsx` (`#/history`) as the **single authoritative filterable session ledger** (exercise, mode, source, completion status; click row → `#/results/:sessionId`), with clear `Saved on this device only` status badge.
- **Acceptance Criteria:** Results page height drops dramatically (no trailing full-history dump); History filtering works cleanly on empty and multi-session stores; `RepTimelineSvg` + `RepEvidencePreview` video seeking remain intact.
- **Required Tests:** `npm test`, `npm run lint`, `npm run build`, Results (empty + populated + failed upload + Light/Dark + EN/TA) and History screenshots.

### Phase 6 — Modular Athlete Profile, Performance Analytics & Honest Milestones
- **Dependencies:** Phase 5 committed.
- **Audit Defects Closed:** `P-01`, `P-02`, `P-03`, `P-04`.
- **Scope:**
  - Split `AthleteProfileView.tsx` (`1,606` lines) into focused modules:
    - `src/ui/AthleteProfileView.tsx` (`#/profile`): crisp identity dossier, valid-only **Cumulative Volume Ring** (Coral Squat + Sage/Slate-Blue Sit-up — zero hue collision with Crimson Rejected!), sports/goals, concise **derived earned milestones** (strictly computed from real IndexedDB data — zero fake streaks/badges!), quick links to Analytics/History, and welcoming **Name-first onboarding** when empty.
    - `src/ui/ProfileEditorView.tsx` (`#/profile/edit`): focused form with high-contrast avatar swatches and clear optional tags.
    - `src/ui/AnalyticsView.tsx` (`#/analytics`): PR buckets (`exercise × mode`), comparable session bars+lines + deltas, exercise-specific biomechanics, reusing **`RepTimelineSvg.tsx`** directly (deleting the duplicate timeline SVG implementation!).
- **Acceptance Criteria:**
  - Profile mobile height drops from **`5,517 px`** to **`~900–1,400 px`** (under 2 screens!).
  - Zero duplicate KPI counts across Dossier Ring & Overview.
  - Valid exercise hues cleanly separated from Crimson Rejected.
- **Required Tests:** `npm test` (incl. `athleteProfileAndAnalytics.test.ts`), `npm run lint`, `npm run build`, screenshots across `360×800`, `390×844`, `1366×768` (EN/TA, Dark/Light, Empty & Populated).

### Phase 7 — Settings, Accessibility, Privacy & Optional Local Backup
- **Dependencies:** Phase 6 committed.
- **Audit Defects Closed:** `G-05`, `T-03`, `Persona #5`, `Persona #6`.
- **Scope:**
  - Build `src/ui/SettingsView.tsx` (`#/settings`): Language (`தமிழ்`/`English`), Theme (`Dark`/`Light`), Voice & Caption diagnostics (honest `Sarvam Pack` / `Browser Voice` / `Tones + Captions` + why Windows lacks Tamil TTS), Accessibility preferences (`Text Size`, `High Contrast`, `Reduced Motion`, `Larger Live Captions` — persisted in `localStorage` / optional `AppSettings` fields without breaking IDB v2), **Privacy & Sync Honesty** section (frames in RAM, zero raw uploads, device-local storage explanation, PWA offline cache status, future P2 sync note), `Non-Medical & Protocol Limitations` notice, `Delete All Local Data` gated by `<ConfirmDialog>`, PWA update button when available.
  - *Optional (Pending Decision D4):* Client-side **Export All Data (JSON)** / **Import Backup (JSON)** with schema validation & duplicate-safe session upsert for safe laptop ↔ phone manual transfer before P2 Neon sync.
- **Acceptance Criteria:** Every privacy, accessibility, audio, sync-honesty, and deletion control has one obvious discoverable home; zero raw cloud-sync mocks.
- **Required Tests:** Unit test backup/import sanitizer (if D4 approved) + accessibility preference persistence + `npm test`, `npm run lint`, `npm run build`.

### Phase 8 — Full Visual QA, Physical-Device Verification & Release Checkpoint
- **Dependencies:** Phases 1–7 committed.
- **Scope:**
  - Full 8-viewport headless Chrome matrix (`360×800`, `375×812`, `390×844`, `412×915`, `768×1024`, `1024×768`, `1366×768`, `1440×900`) × Dark/Light × EN/TA × Empty/Populated/Live/Upload states. Confirm `0` overflow, `0` console errors, `0` HTTP 404s.
  - **Mandatory physical-device walkthrough (never claim passed before actually running!):**
    - Windows 10 laptop Chrome (`1366×768` / `1280×720`) built-in webcam: full live Squat + Sit-up assessment, half-squat rejection, Refresh draft recovery, Camera permission denied/restored, Offline cold reload.
    - **Samsung Galaxy M15** Android Chrome (`adb reverse` or HTTPS): portrait/landscape live camera, front/rear flip, bottom nav safe area, `>= 48 px` touch comfort, Wake Lock, background track release/resume, Tamil font rendering & Airplane Mode reload.
  - Update [HANDOFF.md](file:///c:/dev/olir/docs/HANDOFF.md) and [REQUIREMENTS_TRACEABILITY.md](file:///c:/dev/olir/docs/REQUIREMENTS_TRACEABILITY.md); tag/commit clean checkpoint on `main` (do **not** push without permission).

---

## 2. Recommended Implementation Sequence (Highest Judge-Demo ROI First)
If sprint time tightens before CODE-AI 7 rehearsal, execute in this order and ship a clean checkpoint after each step:
1. **Phase 1** (clean lint, zero 404s, hue collision fix, Tamil SVG/dates, `48px` touch floor) — fast, huge credibility win.
2. **Phase 2** (hash router, slim mobile header + bottom nav, `<ConfirmDialog>`).
3. **Phase 4** *(if demo is imminent, prioritize right after Phase 2!)* — **Immersive Live Studio** & Camera Setup fixes the highest-risk P0 judge-demo defects (`W-01`..`W-05`).
4. **Phase 3** (Home Hub & Exercise Discovery).
5. **Phase 5 + Phase 6** (split Results/History & split Profile/Analytics).
6. **Phase 7** (Settings, Accessibility & Privacy).
7. **Phase 8** (Full QA + physical devices + demo rehearsal).

---

<a id="section-decisions"></a>
## 3. Approved Product-Owner Decisions (Approved 2026-12-20)

1. **D1 — Navigation and Live Studio (Approved):** Approve all five destinations (**`Home` · `Exercises` · `Progress` · `Profile` · `Settings`**); fixed 5-item mobile bottom navigation; slim single-row desktop header; full-screen immersive Live Assessment with normal navigation hidden; Camera Setup and Live Assessment as separate experiences.
2. **D2 — Athlete Profile Naming (Approved):** Keep **`Athlete Profile` / `வீரர் சுயவிவரம்`**, crafted as a premium personal athletic record (identity, achievements, personal records, assessment history highlights, and progress).
3. **D3 — Volume Ring Semantics (Approved):** Approve the Crimson-Rose rejected color (`#E5485B` dark / `#C2273B` light); keep the Profile Volume Ring strictly valid-rep volume; display rejected attempts separately with a diamond icon (never mix valid and rejected counts into one misleading metric).
4. **D4 — Local Backup Bridge (Approved — with safeguards for Phase 7):** Include `Export All Data` and `Import Backup JSON` in Phase 7 with explicit user-initiated export/import, versioned backup format, full validation before import, preview of what will be imported, confirmation before overwriting or merging existing data, zero implication of automatic cloud sync, and videos excluded from the JSON backup unless a separate clearly explained media-export feature is designed.
5. **D5 — Repository Hygiene (Approved):** Ignore `.agent/**` and `.gemini/**` (plus `.agents/**`, `.impeccable/**`, `dist/**`) in Oxlint and remove verified-unreferenced Vite starter files (`src/App.css`, `src/assets/{hero.png,react.svg,vite.svg}`) after verifying nothing imports or references them.
6. **D6 — Sarvam Audio Pack (Conditional Decision):** Optimize the demo around `Tones + Captions + OS English TTS` fallback with zero dependency on a Sarvam API key or generated audio assets. Keep the audio architecture ready for Sarvam so if an audio pack becomes available before Phase 8, it can be tested as an additional capability.
