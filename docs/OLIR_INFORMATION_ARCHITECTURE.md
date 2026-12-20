# ஒளிர் (OLIR) — Information Architecture & Navigation Spec

**Date:** 20 December 2026  
**Status:** Proposed Architecture (Awaiting Approval — Not Yet Implemented)  
**Source of Truth:** [PRODUCT_BRIEF.md](file:///c:/dev/olir/docs/PRODUCT_BRIEF.md) · [REQUIREMENTS_TRACEABILITY.md](file:///c:/dev/olir/docs/REQUIREMENTS_TRACEABILITY.md) · [UI_AUDIT.md](file:///c:/dev/olir/docs/UI_AUDIT.md)

---

## 1. Architectural Shift: From 3-Tab Monolith to Purpose-Built Pages

Today OLIR packs all functionality into **3 topbar tabs**, forcing `Athlete Profile` to **`5,517 px`** on mobile, mixing exercise discovery/configuration/live camera tracking on one crowded screen, and hiding Settings/Privacy/Accessibility altogether.

The proposed Information Architecture separates **normal browsing (`Operate / Read`)** from **active camera assessment (`Immersive Studio`)**, keeping every page compact, task-focused, and honest about what is live today (`P0/P1`) vs planned post-hackathon (`P2`).

---

## 2. Evaluation of All 11 Proposed Sections

| # | Proposed Section | Current Code Support | Release Status | IA Placement & Honest Scope |
|---|---|---|---|---|
| 1 | **Home** | Partial (currently dumps into Squat studio) | **Ship Now (P0/P1)** | **Primary Nav #1 (`/`)** — Concise action hub: greeting + athlete status, quick `Start Squat` / `Start Sit-up` cards, latest session snapshot, privacy/offline readiness indicator, honest 5-pillar summary for judges. **Zero marketing fluff.** |
| 2 | **Exercise Discovery** | Partial (`registry.ts`: `squat`, `situp`, `short_run:false`) | **Ship Now (P1)** | **Primary Nav #2 (`/exercises`)** — Catalog showing active protocols (**Squat**, **Sit-up** with calibration/angle rules & SVG preview), explicit planned **Push-up** & **Short Run** roadmap cards (no fake buttons!), and **future Sports Discovery** preview (`REQ-029` placeholder, zero fabricated match scores). **Vertical Jump stays retired.** |
| 3 | **Camera Setup** | Embedded inside `App.tsx` pre-workout view | **Ship Now (P0)** | **Pre-flight Route (`/setup/:exerciseId`)** — Dedicated single-task step: mode (`Unlimited`/`30s`/`60s`), camera (`Front`/`Rear`), visual localized framing guide, quick lighting/distance checklist, **optional local video clip upload**, and one unmistakable `Open Live Camera` CTA above the fold even at `360×800` TA. |
| 4 | **Live Assessment Studio** | Embedded in `App.tsx` `.workout-view` | **Ship Now (P0)** | **Immersive Full-Viewport Route (`/live/:exerciseId`)** — **No global sidebar/topbar/bottom nav.** Slim top bar (exit w/ confirm, exercise pill, camera flip, mute). Full-bleed centered camera stage, **one** hero valid counter, **one** cue banner, visible `ReadinessChecklist` until calibrated, reachable `Pause` / `Finish & Save` / `Recalibrate` / `Restart Count`. |
| 5 | **Assessment Results** | Existing `SessionResultsView.tsx` | **Ship Now (P0/P1)** | **Post-Session Route (`/results/:sessionId`)** — Focused **single-session report**: `SessionExecutionArc`, 2×3 hairline stats, interactive `RepTimelineSvg` + `RepEvidencePreview` (when ephemeral upload present), form-fault ledger, Warm-Ivory/Midnight-Slate scorecard artifact, `Export JSON`, and clear links to `History` / `Start Again`. |
| 6 | **Performance Analytics** | Embedded inside `AthleteProfileView.tsx` | **Ship Now (P1)** | **Primary Nav #3 (`/analytics`)** *(or sub-tab under Profile/Progress — see §3)* — Dedicated analytics view housing `(exercise × mode)` Personal Records, Comparable Session Trend bars+lines, deltas (`vsPrevious` / `vsPB`), and Exercise-Specific Biomechanics deep-dives. |
| 7 | **Assessment History** | Duplicated in `SessionResultsView` & `AthleteProfileView` | **Ship Now (P1)** | **Secondary / Sub-Route (`/history`)** — One authoritative filterable ledger (`exercise`, `mode`, `source`, `completion status`), tap any row → `/results/:sessionId`, honest empty state, **no duplicate ledger inside Results**. |
| 8 | **Athlete Portfolio** *(named `Athlete Profile` / `வீரர் சுயவிவரம்` in Phase 8)* | Existing `AthleteProfileView.tsx` | **Ship Now (P1)** | **Primary Nav #4 (`/profile`)** — Focused personal athletic dossier: avatar + identity, inclusive optional details, sport interests, athletic goals, cumulative **valid-only** volume breakdown, compact quick links to PRs/History/Settings, and lightweight **onboarding prompt** when empty (instead of a `2,239 px` raw form). |
| 9 | **Achievements** | Not implemented (`atPersonalBestLabel` only) | **Hybrid (P1 mini / P2 full)** | **Inside `/profile` & `/analytics` (no standalone nav tab)** — Surface strictly **derived real milestones** (`First Valid Session`, `Personal Best`, `10/25/50 Valid Reps`, `90%+ Tempo Consistency` with `>= 3` reps) only when earned from IndexedDB. Zero fabricated streaks/trophies. |
| 10 | **Leaderboard** | Not implemented (`REQ-031`, P2) | **Deferred (P2)** | **No primary nav slot** (prevents empty dead tab in demo!) — Accessible via clearly badged `"Roadmap"` card inside `/exercises` or `/analytics` explaining protocol-matching rules & anti-duplicate cloud requirement (zero fake rankings!). |
| 11 | **Settings & Accessibility** | Scattered across topbar & footers | **Ship Now (P1)** | **Primary Nav #5 on desktop / `Settings` icon or tab on mobile (`/settings`)** — Language (`தமிழ்`/`English`), Theme (`Dark`/`Light`), Voice & Caption diagnostics (honest `Sarvam Pack` / `Browser Voice` / `Tones + Captions` status), Motion & Text-Size preferences, **Privacy & Local-Only Data explainer** (with honest sync status + `Delete All Local Data` two-step confirmation dialog), **Non-Medical & Protocol Limitations notice**, and App/PWA update info. |

---

## 3. Recommended Navigation Structure

Keep primary navigation **strictly to 5 destinations maximum** so both desktop (`1024–1440 px`) and mobile (`360–412 px`) stay clean, single-row, and touch-friendly (`>= 48 px` targets, short Tamil labels!).

### 3.1 Desktop & Laptop (`>= 1024 px`)
- **Single-row slim header (`60 px`):**
  - Left: `BrandMarkSvg` + `ஒளிர்` / `OLIR` (links to Home `/`).
  - Center: 5 clean nav items: **`Home`** · **`Exercises`** · **`Analytics`** · **`Profile`** · **`Settings`** *(note: `History` sits as a sub-view tab alongside `Analytics` & `Results`, or inside `/analytics` header + Home `"Recent Sessions"` link so nav stays compact at 5 items!)*.
  - Right: Compact icon+text utilities — `தமிழ் / EN` toggle, Theme icon button, Voice status icon button (with green/amber dot; detailed voice info in Settings), and subtle Shield icon button linking straight to `/settings#privacy`.

### 3.2 Tablet (`768–1023 px`) & Mobile (`360–767 px`)
- **Slim mobile topbar (`52 px`):** Brand mark + wordmark on left; Voice icon + `தமிழ்/EN` compact pill on right. (Zero wrapped tabs! Zero wasted `109 px` 2-row headers!)
- **Fixed mobile bottom navigation bar (`64 px + env(safe-area-inset-bottom)`):** 5 equal columns with clear geometric SVG icons + short 1-word labels (`>= 48 px` tap height):
  1. `Home` / `முகப்பு`
  2. `Exercises` / `பயிற்சி`
  3. `Progress` / `முன்னேற்றம்` *(routes to Analytics / History toggle)*
  4. `Profile` / `சுயவிவரம்`
  5. `Settings` / `அமைப்பு`
  - *Tamil wrapping safety:* Every label fits comfortably in 1 line at `360 px` (`<= 9` short chars or concise icon-first spacing). Test at `360×800`!

### 3.3 Immersive Focus Shell (Active Routes `/live/:exerciseId` & `/upload/:exerciseId`)
- **Global topbar and mobile bottom navigation are completely hidden.**
- Active `<div className="live-studio-shell">` renders edge-to-edge (`min-height: 100svh`), keeping `WorkoutSessionController` and `<PoseStageCanvas>` uninterrupted.
- Slim translucent HUD bar (`48 px`) inside the studio: **Back/Exit button** (triggers confirmation if workout has progress), **Exercise + Mode pill**, **Audio Mute toggle**, **Camera Flip icon**.
- Leaving `/live/:exerciseId` intentionally cancels/confirms cleanly — accidental tab taps mid-squat are structurally impossible.

### 3.4 Routing Implementation Strategy (Incremental, Zero Dependency Bloat)
- **Recommended:** Lightweight **Hash Routing** (`window.location.hash` e.g. `#/`, `#/exercises`, `#/setup/squat`, `#/live/squat`, `#/results/:id`, `#/analytics`, `#/history`, `#/profile`, `#/settings`) via a tiny ~80-line pure hook `src/ui/router.ts`.
  - **Why Hash Routing instead of adding `react-router-dom`?** Zero new npm dependencies (`AGENTS.md` Rule 4), 100% compatible with Workbox `navigateFallback: 'index.html'`, supports Browser Back/Forward natively, works identically over `vite preview`, `adb reverse`, and static offline PWA launches, and avoids breaking `index.html` or `vite.config.ts`.
  - **Guard rail:** Intercept `hashchange` / exit clicks when `controller.getState().source !== null && (attempts.length > 0 || elapsedActiveMs >= 1000)` with the in-app confirmation modal.

---

## 4. Complete Route & Sub-Page Hierarchy

```text
#/                       Home Hub (quick actions, latest session, readiness/offline badge)
├── #/exercises          Exercise Discovery (Squat, Sit-up active; Push-up/Short Run/Sports Discovery honest roadmap)
│   └── #/setup/:id      Camera Setup (mode, front/rear, localized SVG framing guide, upload video CTA, Start Live)
│       ├── #/live/:id   Immersive Live Assessment Studio (no global nav)
│       └── #/upload/:id Immersive Local Video Analyzer (no global nav, abortable)
├── #/results/:sessionId Assessment Results (single-session arc, timeline, evidence, warm-ivory scorecard)
├── #/analytics          Performance Analytics (PR buckets, comparable trends, biomechanics, derived milestones)
│   └── #/history        Assessment History (single authoritative filterable session ledger)
├── #/profile            Athlete Profile / Dossier (identity, onboarding when empty, inclusive fields, valid volume)
│   └── #/profile/edit   Edit Profile form (focused full-page or clean sheet, never stacked above analytics)
└── #/settings           Settings, Accessibility & Privacy
                         ├── Language (EN / TA) & Voice Pack Diagnostics
                         ├── Appearance (Dark / Light) & Text/Motion Accessibility
                         ├── Storage, Offline Readiness & Sync Status (device-local honesty + future backup/import)
                         ├── Privacy Controls & Delete All Local Data (2-step modal)
                         └── Non-Medical Disclaimer, Protocol Limitations & PWA Version/Update
```

---

## 5. Six Primary User Journeys

### J1 — Judge 3-Minute Live Laptop Demo (`1366×768`)
`#/` (1-glance view of active modules, privacy guarantee, and `Start Squat` CTA) → `#/setup/squat` (verify framing guide + Unlimited/30s) → `#/live/squat` (slim HUD, 6-gate `ReadinessChecklist` visibly above the fold → `~1s` calibration → valid squat accepted / half squat rejected → `Finish & Save`) → `#/results/:id` (`SessionExecutionArc`, `RepTimelineSvg`, Warm-Ivory Scorecard) → optional quick hop to `#/analytics` (PRs & trends) & `#/settings` (honest privacy & offline check).

### J2 — First-Time Rural Tamil Athlete (`360×800`, Offline/Weak Network)
Open PWA (`#/`, Tamil already default if selected once; otherwise unmistakable top-right `தமிழ்` pill) → localized `ஸ்குவாட் தொடங்க` button **visible above the fold** → `#/setup/squat` (localized Tamil SVG framing diagram + audio readiness status) → `#/live/squat` (full-screen camera, bottom Tamil cue + Web Audio earcon / Sarvam clip, big reachable `இடைநிறுத்து` / `முடித்து சேமி`) → saved automatically to IndexedDB (`சாதனத்தில் சேமிக்கப்பட்டது`).

### J3 — Female Athlete Verifying Privacy Before First Recording
`#/` shows crisp compact shield pill (`100% On-Device`) → taps shield → `#/settings#privacy` clearly explains: *frames stay in RAM, zero raw video uploaded, zero cloud account required, uploaded test clips remain ephemeral in memory, one-tap Delete All Local Data* → returns confidently to `#/setup/squat`.

### J4 — Athlete Inspecting Form Mistakes & Uploaded Video Evidence
`#/setup/squat` → `Load Local Test Clip` → `#/upload/squat` (immersive progress + Cancel) → auto-routes to `#/results/:id` → clicks rejected rep `#3` on interactive `.rep-tick-strip` → inspects `RepEvidencePreview` side-by-side frame seek + knee/hip reference line → downloads JSON summary if desired.

### J5 — Athlete Tracking Personal Records & Progress
Bottom nav `Progress` → `#/analytics` → switches `Squat`/`Sit-up` and `Unlimited`/`30s`/`60s` segmented pills → compares rounded Coral PB bar against prior session deltas (`+2 valid reps`) → taps `History` sub-tab → `#/history` → filters & opens older session in `#/results/:id`.

### J6 — Athlete With Different Movement Needs / Accessibility Setup
`#/` or nav `Settings` → `#/settings#accessibility` → adjusts **Text Size**, **High-Contrast Mode**, **Reduced Motion**, **Large Captions** → reads clear non-medical protocol-scope notice (standard Squat & Sit-up thresholds are not validated adapted protocols; zero disability disclosure required).

---

## 6. Strict Design Guardrails for IA
1. **No empty dead navigation tabs:** Do **not** put `Leaderboard` or `Achievements` in the primary bottom nav while P2 backend / full badge engine remain deferred.
2. **One authoritative home per artifact:** History ledger lives only in `#/history`; `Delete All Local Data` lives only in `#/settings#privacy`; `Camera Readiness` lives visibly inside `#/live/:id` until calibrated.
3. **Preserve Vertical Jump retirement & zero Push-up mocks:** Show Push-up / Short Run strictly as non-interactive `"Planned"` roadmap items inside `#/exercises`. Never show mock timers or fake rankings.
