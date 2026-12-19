# ஒளிர் (OLIR) — Conversation & Phase Handoff Record

**Last Updated:** 2026-12-19 (Preparation & Calibration Boundary Fix for Uploaded Videos)  
**Current Phase:** `Phase 1B Reliability Hardening — Pre-Workout Boundary Fixed & Regression-Tested (Pending Real-Video Re-Test)`  
**Canonical Workspace:** `C:\dev\olir`  
**Workflow Mode:** One active developer, strictly sequential, zero parallel agents/subagents/swarms/worktrees.  
**Official Brand & Typography:** **ஒளிர்** (Tamil) / **OLIR** (English/Latin) · **Anek Tamil Variable** (`@fontsource-variable/anek-tamil@5.3.1`) & **Anek Latin Variable** (`@fontsource-variable/anek-latin@5.3.1`), bundled locally via Vite for offline rendering.  
**Verified CODE-AI 7 Rubric:** Live demo **30%** · Innovation & AI **20%** · Real-world impact **20%** · User experience **15%** · Pitch & teamwork **15%** · **3-minute pitch** · **Mandatory recorded backup demo** · Sunday afternoon (20 Dec 2026) demo-testing & rehearsal slot.

---

## 1. Sprint Time & Status Summary

- **Remaining-time budget:** ~1 day remaining before Sunday afternoon (20 December 2026) demo-testing & rehearsal slot.
- **Completed work:**
  - Milestone 0: `.gitignore`, `.env.example`, official **ஒளிர் (OLIR)** & Anek font rules + verified CODE-AI 7 rubric committed (`020d353`).
  - Milestone 1: Installed exact pinned `@mediapipe/tasks-vision@1.5.0`, `@fontsource-variable/anek-latin@5.3.1`, `@fontsource-variable/anek-tamil@5.3.1`, `idb@8.0.4`, and dev `vitest@5.1.2`. Self-hosted WASM + `pose_landmarker_lite.task` (`5,777,746` bytes) via `npm run setup:mediapipe`. Added standalone CLI `scripts/generate-sarvam-audio.mjs` (`bulbul:v4-flash`, zero client secrets).
  - Milestone 2: Implemented modular CV pipeline (`src/cv/{oneEuroFilter,featureExtractor,cameraReadiness,poseProvider}.ts`), declarative Squat protocol & pure deterministic FSM (`src/exercises/{types,squat/squatProtocol,squat/squatStateMachine}.ts`), bilingual i18n (`src/i18n/{types,en,ta}.ts`), priority coaching arbiter & offline-safe audio engine (`src/coaching/*`), valid-only analytics (`src/analytics/sessionMetrics.ts`), continuity verification (`src/integrity/sessionContinuity.ts`), and IndexedDB persistence (`src/storage/sessionStore.ts`).
  - Milestone 3: Added 3 Vitest suites (`tests/`) covering all 12 synthetic squat scenarios, 6 readiness gates, coaching cooldown/suppression, analytics valid-only math, exact brand identity (`OLIR` / `ஒளிர்`), and 100% TA/EN key parity. Caught & fixed realistic quarter-squat cosine-flatness entry threshold (`descentStartRatioMax: 0.93`, `descentStartAngleDropDeg: 18`, `quarterRepRatioMax: 0.92`, `quarterRepAngleDropDeg: 22`) without weakening valid depth acceptance.
  - Milestone 4: Built Charcoal/Electric-Lime sports-telemetry UI (`src/index.css`, `src/ui/*`, `src/App.tsx`) with Anek Latin/Tamil fonts, camera stage (`640×480 @ 30 fps`, `video.currentTime` dedup, imperative canvas overlay decoupled from React state), local test-clip loader, 6-gate checklist, original SVG setup guide, Unlimited / 30s / 60s modes, spoken final-5s countdown hook, Pause/Resume/Finish/Recalibrate/Reset, `visibilitychange` auto-pause, `beforeunload` draft protection, interactive Monkeytype-inspired Per-Repetition Timeline SVG, **ஒளிர் / OLIR** Athlete Scorecard, JSON export, and `"Delete All Local Data"`.
  - Milestone 5 (Restart Count & Lifecycle Reliability Audit): Identified and fixed 4 compounding root causes behind stale repetition counts on Restart Count (`f3828a2`). Introduced authoritative `WorkoutSessionController` with `attemptGeneration` + `frameEpoch` fencing, hardened `sessionStore.ts` with serialized draft writes & generation-fenced clearing + idempotent single-flight draft recovery, added `SquatStateMachine.abortInFlightCycleOnPause()`, fixed pause-aware clock-skew verification in `sessionContinuity.ts`, and refactored `PoseStageCanvas.tsx` & `App.tsx` onto controller state (zero ref reads during render). Added `tests/workoutLifecycleRegression.test.ts` (all 10 lifecycle scenarios).
  - Milestone 6 (Uploaded-Video Sequential Analysis & Two-Path Calibration): Resolved Defects A–E (`30a4622`) without altering live webcam code (`PoseStageCanvas.tsx`, `workoutSessionController.ts`, `squatProtocol.ts`, `featureExtractor.ts`, `oneEuroFilter.ts`, `cameraReadiness.ts` all unchanged).
  - Milestone 7 (Preparation & Calibration Boundary Fix): Fixed real uploaded-video false rejected Attempt #1 (`INSUFFICIENT_DEPTH_QUARTER`) and `4s` lead-in misclassification as `RECOVERED_UPRIGHT_HOLD`. Added `scoringStartTimestampMs` pre-scoring warmup guard in `squatStateMachine.ts`; updated `uploadedVideoAnalyzer.ts` to align lead-in criteria with `DEFAULT_SQUAT_PROTOCOL.calibrationMaxSpreadDeg` (`16°`) + ankle-X stability, ignore unplanted/walk-in/settling frames via `hasPlantedSquatBefore()` (requiring `>= 2` planted standing frames before a deep run, or mid-squat opening at `index <= 5`), advance `dwellEndIndex` through the full standing dwell via `advanceStandingDwellEnd()`, refine baseline over the quietest `<= 1500 ms` sub-window, and resolve deliberate recovery replay boundaries via `resolveRecoveredReplayBoundary()`. Added 7 focused tests in `tests/uploadedVideoAnalysis.test.ts` (50/50 total).
- **Current blocker:** None for code. Re-test live webcam (Restart Count, Pause/Resume, Timed mode, disconnects) AND real uploaded videos (with lead-in, starting directly with squats, mid-squat start, and clipped/invalid clips) on the `i3-10110U` laptop.
- **Next highest-value task:**
  1. Run `npm run build && npm run preview` → open `http://localhost:4173` on this `i3-10110U` laptop, test live webcam squats (valid, half, quarter, bottom bounce, dim lighting, bystander, walk-out-of-frame, permission denied/retry, tab refresh), record real measured FPS / `meanInferenceMs` / `p95InferenceMs` / FAR / FRR from the telemetry drawer & exported JSON, and report any miscounted clip for targeted FSM tuning.
  2. Optionally run `$env:SARVAM_API_KEY="..."; npm run generate:audio` locally (never paste the key into Antigravity) to populate `public/audio/{en,ta}/*.mp3`.
- **Deferred features (preserved in `docs/REQUIREMENTS_TRACEABILITY.md`):** Rule-based sports recommendations UI (stretch), Vertical Jump, Sit-ups, Short Run, Cloud Neon DB/sync, Leaderboards, Trainer review workflow, `vite-plugin-pwa` offline precache worker (optional next step once live squat validation is confirmed).
- **Known limitations:**
  - FSM thresholds (`src/exercises/squat/squatProtocol.ts`) are verified on **synthetic landmarks only** — tune against real consented webcam/video clips in Phase 1B before claiming real-world accuracy.
  - **No accuracy, FPS, or latency figures are claimed yet** — measure directly from the live browser telemetry drawer during Phase 1B.
  - Windows 10 laptop lacks native `ta-IN` OS TTS voice; Tamil spoken voice requires running `npm run generate:audio` locally with `SARVAM_API_KEY` (otherwise app cleanly uses Web Audio earcons + bilingual captions without garbled English-voice Tamil).

---

## 2. Automated Verification Log (Latest Run)

- `npm run lint` (`oxlint`): **0 warnings and 0 errors** (36 files, 116 rules).
- `npx tsc -b --noEmit` (via `npm run build`): **exit 0**.
- `npm test` (`vitest run`): **5 test files, 50/50 passed** (`tests/uploadedVideoAnalysis.test.ts` has 19 synthetic & unit tests including walk-in + 6 reps, clean/settled 4s lead-in + 6 reps, post-start quarter squat, mid-squat opening across 650 ms/1500 ms holds, inter-rep pauses, mixed workout separation, and calibration-mode + `UNVERIFIED_UPLOAD` verification; all 31 prior non-upload tests untouched and passing).
- `npm run build` (`tsc -b && vite build`): **built in 683 ms**; `dist/` secret scan (`SARVAM_API_KEY|VITE_SARVAM|api-subscription-key`): **CLEAN**.

### 2A. Restart Count Root Cause & Reset Semantics Policy

- **Root Cause (4 compounding defects fixed):**
  1. `handleResetCounts()` cleared `elapsedRef`/`elapsedMs` but never cleared React `snapshot` state (nor did `handleRecalibrate()`), leaving pre-reset `validReps`, `invalidReps`, `unscoredCount`, `romPct`, and `isCalibrated` rendered on screen.
  2. When `manualPaused` was `true`, `PoseStageCanvas.processFrame()` returned early without calling `onSnapshot` (freezing old counts indefinitely); when unpaused, closure-local caches (`lastPhase`, `lastCalibBucket`, `lastBlockingGate`, `lastVideoTime`) suppressed immediate re-sync on subsequent restarts while `isCalibrated` stayed falsely `true`.
  3. Pre-reset timestamps (`startedWallRef`, `startedPerfRef`, `tabHiddenCountRef`) leaked into `finishAndSave()` duration (`Math.max(elapsed, nowPerf - startedPerf)`), and unguarded async `saveDraft()` writes raced with `clearDraft()`.
  4. Draft recovery synthesized `draft-${Date.now()}` instead of reusing a stable `sessionId`, risking duplicate recovered sessions under StrictMode, and timed auto-finish lacked a single-fire lock against manual Finish.
- **Restart Count Reset Policy (`WorkoutSessionController.restartCount`):**
  - Resets accepted (`validReps`), rejected (`invalidReps`), and paused/unscored (`unscoredCount`) counters to `0`.
  - Resets active elapsed clock, timed countdown (`30s`/`60s` back to full duration), per-rep timeline, live averages/consistency, coaching arbiter cooldowns, and `SquatStateMachine` + standing calibration baseline (athlete must pass readiness & ~1s calibration again; zero mid-squat carry-over).
  - Unpauses an active session so the stage and counters refresh immediately without freezing, while keeping the live webcam stream open without flicker.
  - Increments `attemptGeneration` and `frameEpoch`, invalidating stale camera callbacks and draft writes, and mints a fresh `sessionId`.
  - Clears **only** the active draft (`active_draft`); **completed historical sessions and user settings are never erased**.
- **Recalibrate Policy:** Resets standing calibration baseline only, keeping current counts, timeline, elapsed active time, and `sessionId`.

---

## 3. Useful Local Commands

```powershell
# Re-copy MediaPipe WASM & download lite model (if public/mediapipe/ is absent)
npm run setup:mediapipe

# Pre-generate Sarvam Bulbul v4 Flash TA/EN audio clips locally (never commit key)
$env:SARVAM_API_KEY="YOUR_LOCAL_KEY"; npm run generate:audio

# Run automated tests, lint, and production demo server (recommended for i3-10110U)
npm test; npm run lint; npm run build; npm run preview
```

---

## 4. New-Conversation Startup Checklist

1. Read `AGENTS.md`.
2. Read `docs/PRODUCT_BRIEF.md`.
3. Read `docs/PHASE_0_ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/REQUIREMENTS_TRACEABILITY.md`, `docs/RISK_REGISTER.md`, and this `docs/HANDOFF.md`.
4. Run `git status` and `git log -n 5 --oneline`.
5. Confirm Phase 1B validation results / active priority before modifying thresholds or adding stretch features.
