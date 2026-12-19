# ஒளிர் (OLIR) — Conversation & Phase Handoff Record

**Last Updated:** 2026-12-20 (Phase 8 — Dedicated Athlete Profile, Assessment Results & Performance Analytics)  
**Current Phase:** `Phase 8 Complete (Athlete Profile, PRs, Analytics & IDB v2 — 11 Test Suites, 127/127 Tests; Push-up Reserved Last)`  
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
  - Milestone 7 (Preparation & Calibration Boundary Fix): Fixed real uploaded-video false rejected Attempt #1 (`INSUFFICIENT_DEPTH_QUARTER`) and `4s` lead-in misclassification as `RECOVERED_UPRIGHT_HOLD` (`407b022`).
  - Milestone 8 (Phase B — VFR Sampling, 16:9 Geometry, FSM Stability & Clickable Rep Evidence): committed at `acd4f53`.
  - Milestone 9 (Phase C — Real-World Validation, Fair Depth Judging, Evidence Accuracy & Timeline Preview):
    - Re-tested real Case A (`WIN_20261219_13_12_04_Pro.mp4`, `1280×720`, `14.991 FPS` VFR): `6/6` `ACCEPTED_REP` (`VALID_BELOW_PARALLEL`, `CLEAR_PASS`), `0` rejected, `0` unscored, `STANDING_LEAD_IN`, `FRONTAL`.
    - Audited real Case B (`VID-20261219-WA0006.mp4`, `576×1024` portrait `9:16`, WhatsApp VFR `20↔60 FPS`, 7 attempts): fixed scale-mismatched `spanFilter` (`OneEuroFilter(1.4, 24.0)` + `worldSpanFilter(1.4, 6.0)` + `shinFilter(0.9, 0.5)`), added capped `<= 0.035` gravity-aligned 3D `worldLandmarks` perspective compensation (keeping official `squatProtocol.ts` thresholds untouched), fixed premature mid-descent `BOTH→L` shallow reversal dwell, made ankle drift cycle-relative (`startAnkleY`), tightened `isBelowParallel` (`&&`) and `isHalf`, added 3-zone `DepthQuality` (`CLEAR_PASS` / `BORDERLINE_PARALLEL` / `BORDERLINE_SHALLOW` / `CLEAR_SHALLOW`), unlagged physical `maxDepthTimestampMs` (including quarter-squat knee-angle tolerance), distinct fault timestamps (`ASCENT_REVERSAL_PEAK`, `DEPTH_ABOVE_PARALLEL_BOUNDARY`, `POSTURE_OR_FOOT_DRIFT_ONSET`, `TRACKING_LOSS_ONSET`), and compact anonymous pose joint overlay coordinates (`zero pixels persisted`).
    - Upgraded `RepEvidencePreview.tsx` with toggleable skeleton + calibrated depth reference line overlay (keeping all 4 seek buttons), and upgraded `RepTimelineSvg.tsx` with separated `pinnedSeq` vs laptop mouse hover, `>= 48 px` touch hit targets, and viewport-clamped floating compact preview card (mobile `360 px` safe + dismiss `×` + `Escape`).
    - Added anonymised Case B fixture `tests/fixtures/portraitBorderlineSevenSquatsVfr.json` (`1209` sparse 9-joint numeric frames, zero pixels/MP4) verifying identical 7/7 attempt outcomes across `15`, `30`, and `60 FPS`, and added 45-scenario `tests/phaseCFinalValidation.test.ts`.
  - Milestone 10 (Next-Phase Architecture Audit & Phase 1 Baseline Checkpoint):
    - Verified immutable squat baseline commit `e9c1b18e74ee7815c6bfc308e67556b062886178` (`e9c1b18`) and annotated tag `squat-stable-e9c1b18` (`4b8c3bc1e2c77d30a1aaf155ca842210c511fb2e`) present both locally and on `origin` (`https://github.com/M-N-SANJAY/OLIR---SPORTS-TALENT-ASSESSMENT`).
    - Synced verified automated test count (`7 test files, 76/76 passed`) and lint/build status (`oxlint` 40 files, 0 warnings/0 errors; `tsc -b && vite build` exit 0).
    - Recorded measured production bundle and asset-size baseline (Raw, Gzip, Brotli), identifying `51,647,769 B` (`51.65 MB`) of unused MediaPipe WASM files (`mask_tracker_wasm_*` and `vision_wasm_module_internal.*`) plus `5,031 B` unused `icons.svg` (`51,652,800 B` / `71.4%` of `dist/` total on disk) vs `20,708,354 B` (`20.71 MB` raw / `9.25 MB` Gzip / `7.67 MB` Brotli) actually loaded at runtime.
    - Recorded the approved 12-phase sequential next-phase plan (Shared Exercise Contract → Minimal Android PWA → Sit-ups → Vertical Jump → Short-Run Feasibility Gate → Bundle Optimisation → Full UI/UX → Sarvam Audio → Rehearsal) with strictly non-destructive Git rollback rules (no `git reset --hard` for routine rollbacks).
  - Milestone 11 (Phase 2 — Shared Exercise Architecture Contract & Thin Squat Adapter):
    - Introduced pure domain contract `src/exercises/contract.ts` (`ExerciseModule`, `LiveExerciseEngine`, `ExerciseEngineStep`, `ExerciseAttemptBase`, `ExerciseUploadedAnalysis`, `isExerciseModule`) with zero presentation/UI/colour/SVG/i18n/squat coupling and covariant readonly generics.
    - Added thin squat adapter `src/exercises/squat/squatExerciseModule.ts` (`squatExerciseModule`, `createSquatExerciseModule`, `SquatMeasurements`, `isSquatMeasurements`, `toSquatStepResult`) wrapping unmodified `SquatStateMachine`, `DEFAULT_SQUAT_PROTOCOL`, and `analyzeUploadedPoseSequence`.
    - Added lazy dynamic registry `src/exercises/registry.ts` (`defaultExerciseRegistry`, `createExerciseRegistry`, `ExerciseNotAvailableError`) with zero static imports of concrete exercise modules, single-flight Promise caching, and retry-on-failure cleanup.
    - Applied minimal backward-compatible widening to `sessionMetrics.ts`, `sessionStore.ts` (optional `exerciseId`/`protocolVersion` on drafts; legacy records default to `'squat'`), `uploadedVideoAnalyzer.ts` (`buildUploadedVideoSession`), `workoutSessionController.ts` (owns `ExerciseModule`/`LiveExerciseEngine` + idle-only `setExerciseModule`), `UploadedVideoStage.tsx`, and `App.tsx`. Kept `squatProtocol.ts`, `squatStateMachine.ts`, `featureExtractor.ts`, `cameraReadiness.ts`, `oneEuroFilter.ts`, `poseProvider.ts`, `types.ts`, `PoseStageCanvas.tsx`, `package.json`, and all 7 original test files (`76/76`) untouched.
    - Intentionally deferred `MediaPipePoseProvider` singleton sharing and camera/uploaded-video ownership restructuring out of Phase 2 (separate audit/implementation scoped to Phase 3 Android PWA & Phase 9 bundle optimisation) so Phase 2 stays strictly minimal.
    - Added `tests/exerciseContract.test.ts` (6 tests proving pure domain contract, exact Case A & Case B equivalence including native VFR / 30 / 15 FPS & live lockstep replay, lifecycle/recalibrate/pause-abort/reset equivalence, non-squat mock engine via `WorkoutSessionController`, legacy squat storage compatibility, and lazy dynamic registry behavior).
  - Milestone 12 (Phase 3 — Minimal Android PWA Foundation):
    - Pruned unused MediaPipe WASM binaries in `scripts/setup-mediapipe.mjs` (`mask_tracker_wasm_*` and `vision_wasm_module_internal.*`, `51.65 MB`) after confirming `FilesetResolver.forVisionTasks('/mediapipe/wasm')` resolves strictly `vision_wasm_internal.js` and `vision_wasm_internal.wasm`; deleted unreferenced `public/icons.svg` (`5,031 B`). Preserved exact `pose_landmarker_lite.task` (`5,777,746` B), inference config, and squat logic untouched.
    - Added pure-Node icon generator `scripts/generate-pwa-icons.mjs` producing branded Charcoal `#0d1014` / Electric-Lime `#c8ff2e` `public/favicon.svg`, `pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png` (central 80% safe zone), and `apple-touch-icon-180x180.png`; updated `index.html` with `viewport-fit=cover`, `apple-touch-icon`, and `mobile-web-app-capable`.
    - Installed exact `vite-plugin-pwa@2.0.0` (verified Vite `^8.0.0` peer compatibility); created `src/pwa/pwaConfig.ts` (`name: 'ஒளிர் (OLIR)'`, `short_name: 'OLIR'`, `display: 'standalone'`, `orientation: 'any'`, `#0d1014`) and `src/pwa/registerPwa.ts` (prod-only SW registration, `registerType: 'prompt'` safe idle-only update banner, stale runtime cache eviction, online/non-saveData idle MediaPipe cache warming). Configured two-tier Workbox caching (`olir-mediapipe-v1.5.0` & `olir-audio-v1` `CacheFirst`, `globIgnores: ['**/mediapipe/**']`, `navigateFallbackDenylist: [/^\/mediapipe\//, /^\/audio\//]`, `dontCacheBustURLsMatching` for hashed assets, `devOptions.enabled: false`).
    - Added `src/pwa/wakeLock.ts` (`ScreenWakeLockManager` with race-guarded `acquire()`, explicit release on Pause/Finish/Reset/`visibilitychange`/`pagehide`/`dispose()`, and graceful unsupported/denied handling).
    - Added `src/cv/cameraLifecycle.ts` (`CameraLifecycleController`, `mapMediaError`, `shouldMirrorPreview`) handling front/rear camera switching, mirroring (`user` mirrored, `environment` & `local_video` unmirrored), `OverconstrainedError` fallback, intentional background track release (zero false `CAMERA_DISCONNECTED`), and user-initiated resume reacquisition. Extended `WorkoutSessionController` backward-compatibly with `cameraStreamReleased`, `suspendForBackground()`, and `notifyCameraReacquiredAndResume()`, preserving active counts and elapsed time across background pauses.
    - Applied minimal Android responsive CSS in `src/index.css` (safe-area insets, `overflow-x: clip`, portrait `3:4` & landscape `16:9` camera stage rules, unclipped mobile empty stage, `>= 48 px` `@media (pointer: coarse)` targets, compact `<= 380 px` workout buttons) and added EN/TA strings preserving 100% key parity.
    - Added `tests/phase3AndroidPwa.test.ts` (14 tests). Offline functionality, Android installability, wake lock behaviour, and live camera/webcam regressions **must** be verified on physical devices before claiming live Android/offline validation.
    - Physical Android Chrome verification on Samsung Galaxy M15 (USB `adb reverse`, live camera & uploaded-video analysis) was subsequently confirmed by the user; Phase 3 is accepted.
  - Milestone 13 (Phase 4 — Dedicated Sit-up Exercise Engine):
    - Built an independent, domain-pure Sit-up assessment engine under `src/exercises/situp/` conforming to `ExerciseModule` / `LiveExerciseEngine` in `src/exercises/contract.ts`, zero edits to protected Squat files (`src/exercises/squat/*`, `src/cv/*`, `src/coaching/*`, `src/workout/uploadedVideoAnalyzer.ts`, `src/storage/sessionStore.ts`, `src/pwa/*`, `scripts/*`, `package.json`, `vite.config.ts`, or the 8 untouched test suites).
    - **Pure Types & Protocol (`situpTypes.ts`, `situpProtocol.ts`):** 8-state `SitupPhase` (`WAITING_READINESS` → `SUPINE_CALIBRATING` → `READY_SUPINE` → `RISING` → `TOP_VALIDATED` → `RETURNING` → `COMPLETION_CHECK` / `PAUSED_UNCERTAIN`), 10 explicit `SitupReasonCode` outcomes (`VALID_SITUP`, `VALID_FULL_SITUP`, `MICRO_CRUNCH`, `PARTIAL_SITUP`, `GLUTE_BRIDGE`, `EXCESSIVE_FOOT_LIFT`, `KIPPING_MOMENTUM`, `INCOMPLETE_RETURN`, `AMBIGUOUS_CYCLE`, `TRACKING_LOSS_ABORT`), `SitupRomTier`, `SupineBaseline`, `SitupAttemptEvidence`, `SitupAttemptRecord`, and declarative starting hypotheses `DEFAULT_SITUP_PROTOCOL` (`situp-v1.0-hypothesis`, gender/disability-neutral).
    - **Viewpoint Rejection & Readiness (`situpReadiness.ts`):** Fold-invariant articulated limb-chain distance check (`0.34..1.20`), `SINGLE_ATHLETE_FOREGROUND` multi-person conflict check, `FULL_BODY_FRAMED`, `CONFIDENCE_AND_LIGHTING_OK`, and strict `VIEWPOINT_SUITABLE` gate blocking frontal head-on views (`R_frontal > 1.02` → `ViewpointKind.FRONTAL`).
    - **Feature Extraction (`situpFeatureExtractor.ts`):** Reuses OLIR's `OneEuroFilter` with unit-domain-matched ratio filters (`beta = 12.0`), bilateral side selection with `0.15` switch hysteresis, camera-tilt-invariant ground/normal basis $(\hat{g}_{\text{base}}, \hat{n}_{\text{base}})$ derived from calibrated supine hip→ankle axis (`head_left` & `head_right` symmetric), yaw foreshortening compensation ($\hat{s} \in [0.55, 1.0]$), de-foreshortened trunk elevation, hip flexion closure, knee angle, shoulder-to-knee ratio, shoulder/hip/foot vertical lift ratios, and VFR-safe rolling angular velocity (`45..260 ms` lookback window).
    - **Dedicated State Machine (`situpStateMachine.ts`):** Independent supine bent-knee calibration (`>= 750 ms` stillness, blocks `FRONTAL_VIEW_UNSUITABLE`, `NOT_SUPINE`, `KNEES_NOT_BENT`, `FEET_NOT_GROUNDED`, `MOVING_INTO_POSITION`), duplicate/non-monotonic frame suppression, `<= 450 ms` tracking-loss bridge / `> 450 ms` `UNSCORED_TRACKING_LOSS` separation with supine re-arm recovery, multi-signal top validation conjunction, glute bridge / excessive foot lift / kipping / micro-crunch / partial / incomplete return (early re-rise & propped-up stall) classification, and `<= 240 ms` glitch filtering + `250 ms` inter-rep cooldown.
    - **Live/Uploaded Consistency & Lazy Registry (`situpUploadedAnalyzer.ts`, `situpExerciseModule.ts`, `registry.ts`):** Reuses the exact same `SitupFeatureExtractor` and `SitupStateMachine` across live camera and uploaded clips, adding 3-tier supine baseline discovery (`SUPINE_LEAD_IN`, `RECOVERED_SUPINE_HOLD`, `INTER_REP_SUPINE_PLATEAUS`), initial positioning exclusion, frontal-clip rejection (`CALIBRATION_FAILED` + `FRONTAL_VIEW_UNSUITABLE`), and lazy dynamic registration (`defaultExerciseRegistry.load('situp')`) emitting a standalone `57.71 kB` raw / `13.44 kB` gzip chunk.
    - **Minimal Additive UI, Analytics & Bilingual EN/TA Wiring:** Widened `WorkoutViewState` with `measurements` (keeping `kneeAngleDeg`/`descentRatio` `null` for non-squat modules), widened `sessionMetrics.ts` with sit-up calibration/failure enums & generic `reasonBreakdown`, added `Exercise` selector (`Squat` | `Sit-up`), original Sit-up floor-view SVG in `SetupGuideSvg.tsx`, sit-up readiness/calibration block reason display in `ReadinessChecklist.tsx`, structural `StageOverlayStep` & torso edge highlights in `PoseStageCanvas.tsx`, `AnyExerciseModule` in `UploadedVideoStage.tsx`, sit-up metric/evidence display in `RepTimelineSvg.tsx` & `RepEvidencePreview.tsx` (without squat horizontal knee-crease lines), exercise badges in `SessionResultsView.tsx`, and 100% parity EN/TA strings preserving exact **OLIR** / **ஒளிர்** branding (zero Sarvam/audio changes).
    - **Tests (`tests/synthetic/situpGenerator.ts`, `tests/situpEngine.test.ts`):** Added 3D rigid-link yaw-projected synthetic sit-up generator and 18 deterministic tests covering all 18 required scenarios; updated only test #6 in `tests/exerciseContract.test.ts` to assert `situp:true` lazy loading and `vertical_jump` unavailable. Total suite: **10 test files, 114/114 passed** (96 baseline + 18 new sit-up tests).
    - **Physical-device status note:** User subsequently confirmed live webcam and uploaded-video squat & sit-up flows operated as expected on Windows laptop (`i3-10110U`) and Samsung Galaxy M15; formal 16-clip FAR/FRR benchmark remains unmeasured.
  - Milestone 14 (Phase 5 — Vertical Jump Assessment Engine):
    - Built an independent, scientifically responsible Vertical Jump engine under `src/exercises/verticalJump/` conforming to `ExerciseModule` / `LiveExerciseEngine` (`src/exercises/contract.ts`) and lazily registered in `src/exercises/registry.ts` (`verticalJumpExerciseModule-DIP9dXCY.js`, `58,706 B` raw / `15,074 B` Gzip-9 / `13,033 B` Brotli-11; zero static imports of the engine in main chunk). Protected Squat & Sit-up engines, shared CV, coaching/audio, `workoutSessionController.ts`, `uploadedVideoAnalyzer.ts`, `sessionStore.ts`, PWA, scripts, `package.json`, `vite.config.ts`, and all 9 non-registry test suites remained untouched.
    - **Pure Types, Physics & Protocol (`verticalJumpTypes.ts`, `jumpPhysics.ts`, `verticalJumpProtocol.ts`):** Local `BLAZEPOSE_FOOT` (`29..32`), 9-state `VerticalJumpPhase`, 14 `VerticalJumpReasonCode` outcomes, `JumpHeightConfidence` (`HIGH` / `MODERATE` / `LOW` / `UNSCORED` — no arbitrary percentage), `JumpLimitingFactor`, `BilateralTakeoffQuality`, exact flight-time equation `h = g × t² / 8` (`g = 9.80665 m/s²`), bounded sub-frame linear threshold interpolation, equal-CoM-height assumption checks, transparent RSS timing + posture asymmetry uncertainty (`± cm`), and gender/disability-neutral `vjump-v1.0-hypothesis` protocol.
    - **Viewpoint, Headroom & Readiness (`verticalJumpReadiness.ts`):** Side/diagonal view classification rejecting frontal views (`stanceWidthRatio > 0.39` or wide shoulders with narrow sagittal foot profile), single-athlete foreground lock, both-feet visibility (`max >= 0.56`, `min >= 0.42`), floor reference (`maxFootY <= 0.97`), pre-calibration headroom (`nose.y >= 0.18`), and post-calibration allowance down to `nose.y >= 0.01` so jumps into headroom do not trigger false `OUT_OF_FRAME`.
    - **Feature Extraction (`verticalJumpFeatureExtractor.ts`):** Reuses `OneEuroFilter` (`1.4/0.05` angles, `1.6/18.0` trajectories) alongside raw unlagged values for sub-frame interpolation, aspect-corrected gravity-aligned orthonormal basis `(groundUnit, upUnit)`, CoM proxy (`0.55*hip + 0.30*shoulder + 0.15*knee`), minimum ankle/heel/toe per-foot clearance (catching calf raises where toes stay planted), and VFR-safe rolling velocity (`35..180 ms` window).
    - **State Machine & Uploaded Consistency (`verticalJumpStateMachine.ts`, `verticalJumpUploadedAnalyzer.ts`, `verticalJumpExerciseModule.ts`):** Sliding standing calibration (`>= 750 ms`, `20` frames or `8` low-FPS), time-based countermovement exit hold (`>= 180 ms`) so natural upright extension into takeoff never triggers premature rejection, frame-1 bilateral takeoff snapshot symmetry (ensuring clean jumps preserve `equalHeightAssumed: true`), phase-scoped `PAUSED_UNCERTAIN` tracking bridges (`260 / 75 / 140 ms`), explicit rejection of knee bends, calf raises, single-foot hops, walking/stepping, uneven takeoff (`> 95 ms`), tuck jumps (`< 105°`), excessive horizontal drift (`> 0.28`), severe equal-height violations, unstable landings, and incomplete landings (re-hop / stall / clip-end), plus 3-tier uploaded standing baseline discovery (`STANDING_LEAD_IN`, `RECOVERED_UPRIGHT_HOLD`, `INTER_REP_UPRIGHT_PLATEAUS`), walk-in exclusion, and `openingPartialSkipped`.
    - **UI, Countdown, Analytics & EN/TA Wiring:** Added `INSUFFICIENT_HEADROOM` & `BOTH_FEET_NOT_VISIBLE` to `VideoFailureReason`, 100%-parity EN/TA dictionary keys (preserving exact **OLIR** / **ஒளிர்**), `Vertical Jump` selector enforcing `WorkoutMode.UNLIMITED`, centered `3 → 2 → 1 → GO` pre-workout countdown overlay gating attempt scoring until `0`, floor/headroom SVG guide, heel/toe overlay edges, `cm` Y-axis timeline with `± uncertaintyCm` whiskers (never plotting `0 cm` as a fake valid jump), honest summary stats (`'—'` when zero scored jumps exist), and live height/confidence/flight/tilt readouts.
    - **Tests (`tests/synthetic/verticalJumpGenerator.ts`, `tests/verticalJumpEngine.test.ts`):** Added Newtonian ballistic 33-landmark synthetic generator and 29 deterministic tests (1 independent physics check + all 28 required scenarios); updated only test #6 in `tests/exerciseContract.test.ts` (`vertical_jump:true`, `short_run` unavailable). Total suite: **11 test files, 143/143 passed**.
  - Milestone 15 (Phase 5.1 Reliability Patch + Phase 6A Safe Retirement of Vertical Jump):
    - Phase 5.1 (`d9e316e`) stabilized active-cycle viewpoint scaling, elevated-jump top-edge headroom handling, and pause-onset `faultPose` capture (`149/149` synthetic tests passing). Real-world re-testing of three uploaded videos repeatedly produced the same failures, so Vertical Jump was discontinued for the hackathon release to protect schedule and reliability.
    - **Phase 6A removal (without reverting `380d2f9` / `d9e316e` wholesale):** Removed `'vertical_jump'` from `EXERCISE_IDS` (`contract.ts`), `defaultExerciseRegistry` (`registry.ts`), `VideoFailureReason` (`INSUFFICIENT_HEADROOM`, `BOTH_FEET_NOT_VISIBLE`), EN/TA dictionaries & types (preserving 100% parity and exact **OLIR** / **ஒளிர்**), `.vjump-countdown-*` CSS, and Vertical Jump branches from `App.tsx`, `PoseStageCanvas.tsx`, `ReadinessChecklist.tsx`, `SetupGuideSvg.tsx`, `RepEvidencePreview.tsx`, `RepTimelineSvg.tsx`, and `SessionResultsView.tsx`. Deleted all 11 Vertical-Jump-only files (`src/exercises/verticalJump/*`, `tests/verticalJumpEngine.test.ts`, `tests/synthetic/verticalJumpGenerator.ts`).
    - **Generic architecture preserved:** Kept `ExerciseModule`, lazy `createExerciseRegistry` / `defaultExerciseRegistry`, dynamic exercise loading with `loadingTargetId: ExerciseId | null`, `getExerciseLabel`, registry-driven exercise selector (exposing strictly **Squat** and **Sit-up**), and `supportedModes` gating ready for a future third tracker (**Push-up**, planned last — not implemented now). Protected Squat, Sit-up, MediaPipe, uploaded-video analyzer, `WorkoutSessionController`, camera/PWA, IndexedDB, and local Anek fonts remain intact.
    - Updated `tests/exerciseContract.test.ts` test #6 to assert `['squat:true', 'situp:true', 'short_run:false']`, strictly `['squat', 'situp']` available, and zero `verticalJump` / `vertical_jump` references in `registry.ts`.
  - Milestone 16 (Phase 8 — Dedicated Athlete Profile, Assessment Results & Performance Analytics; Phase 7 deliberately skipped by user decision):
    - Added pure profile domain `src/profile/athleteProfile.ts` (required `displayName`; optional `avatarAccent`, `ageRange`, `genderOption` incl. `self_described` & `prefer_not_to_say`, `location`, `sportInterests` capped at 10×32, `athleticGoals`; grapheme-safe Tamil/Latin initials via `Intl.Segmenter`). Never named "Portfolio" (`en`: `"Athlete Profile"`, `ta`: `"வீரர் சுயவிவரம்"`).
    - Upgraded IndexedDB schema in `src/storage/sessionStore.ts` (`OLIR_DB_VERSION = 2`, exported `upgradeOlirDatabase`) adding `profile` object store (`keyPath: 'id'`), preserving `sessions`/`drafts`/`settings`, hydrating legacy `settings.athleteName`, syncing `displayName`↔`settings.athleteName`, clearing `profile` in `clearAllLocalData`, and removing the default 30-session cap in `listSessions()`.
    - Added pure deterministic analytics engine `src/analytics/athleteProfileAnalytics.ts`: strict separation of `REJECTED_REP` form faults vs `UNSCORED_TRACKING_LOSS` pauses, reliable valid-only durations (excluding missing/zero durations), `(exerciseId, mode)`-bucketed Personal Records (`unlimited`, `timed_30`, `timed_60` never mixed; deterministic tie-breaking + `tiedCount`; excludes `EARLY_STOP_TIMED`, `RECOVERED_INTERRUPTED`, `FAILED_ANALYSIS`; `>= 3` valid reps for secondary PRs), rep-by-rep Monkeytype-inspired timeline graph model (`elapsed_time` vs `sequence` fallback), and comparable session trend series with `vsPrevious`/`vsPersonalBest` deltas.
    - Built dedicated light-theme, square-corner (`border-radius: 0`) `src/ui/AthleteProfileView.tsx` + scoped `.ap-*` / `.is-profile-view` styles in `src/index.css` (existing dark workout/results screens preserved untouched until Phase 9). Wired top-level `Athlete Profile` tab in `src/App.tsx` (keeping active webcam/upload `<main className="workout-grid">` mounted via `display: 'none'` so profile browsing/editing never interrupts workouts) and optional `onOpenProfile` quick link in `src/ui/SessionResultsView.tsx`. Added 100%-parity EN/TA dictionary entries (incl. `saveFailedError`).
    - Added `tests/athleteProfileAndAnalytics.test.ts` (13 tests covering profile validation, Tamil/Latin initials, IDB `v0→v2` / `v1→v2` migration, legacy hydration, uncapped `listSessions`, honest analytics, PR bucketing/ties/exclusions, timeline & trend edge cases, and mid-workout coexistence with `WorkoutSessionController`).
- **Current blocker:** None. Clean **Squat** + **Sit-up** assessment platform with dedicated **Athlete Profile** is ready for physical laptop/mobile QA and Phase 9 / Push-up.
- **Next highest-value task:**
  1. Perform physical visual/interaction QA of the **Athlete Profile** page on Windows laptop Chrome (`1280×720` / `1366×768`) and Samsung Galaxy M15 (`360–412 px`), both EN and TA, including reload persistence and mid-workout tab switching.
  2. Proceed to Phase 9 (app-wide UI polish) and final exercise phase (**Push-up**).
  3. Optionally run `$env:SARVAM_API_KEY="..."; npm run generate:audio` locally (never paste the key into Antigravity).
- **Deferred / Retired features (preserved in `docs/REQUIREMENTS_TRACEABILITY.md`):** Vertical Jump (`REQ-015` — retired in Phase 6A after repeated real-video failures), Short Run (`REQ-017`), Push-up (planned final third tracker), Rule-based sports recommendations UI (`REQ-029`), Cloud Neon DB/sync, Leaderboards, Trainer review workflow, Sarvam audio generation.
- **Known limitations:**
  - **Vertical Jump retired (Phase 6A):** Removed from active release after repeated failures on three real uploaded videos despite Phase 5.1 fixes. Historical commits remain in Git (`380d2f9`, `d9e316e`).
  - Sit-up formal 16-clip FAR/FRR benchmark and live FPS/latency telemetry remain unmeasured beyond user spot verification on laptop & Samsung M15.
  - Single real frontal 15-FPS clip (`frontalSixSquats15fps.json`) and portrait VFR clip (`portraitBorderlineSevenSquatsVfr.json`) are validated for **squats**, not yet benchmarked across diverse athletes, clothing, lighting, or diagonal/side real videos — do not claim general real-world accuracy from synthetic tests plus two clips.
  - **No general accuracy, FPS, or latency figures are claimed yet** — measure directly from the live browser telemetry drawer on target hardware.
  - Windows 10 laptop lacks native `ta-IN` OS TTS voice; Tamil spoken voice requires running `npm run generate:audio` locally with `SARVAM_API_KEY` (otherwise app cleanly uses Web Audio earcons + bilingual captions without garbled English-voice Tamil).

---

## 2. Automated Verification Log (Latest Run)

- `npm run lint` (`oxlint`): **0 warnings and 0 errors** (63 files, 116 rules).
- `npx tsc -b --noEmit` (via `npm run build`): **exit 0**.
- `npm test` (`vitest run`): **11 test files, 127/127 passed** (Squat suites `57/57`, Sit-up suite `18/18`, Athlete Profile & Analytics `13/13`, Contract/Lifecycle/PWA/Readiness/i18n `39/39`):
  - `tests/uploadedVideoAnalysis.test.ts` (`19` tests — untouched)
  - `tests/situpEngine.test.ts` (`18` tests — untouched)
  - `tests/phaseBJudgingAndEvidence.test.ts` (`15` tests — untouched)
  - `tests/phase3AndroidPwa.test.ts` (`14` tests — untouched)
  - `tests/athleteProfileAndAnalytics.test.ts` (`13` tests — new)
  - `tests/squatStateMachine.test.ts` (`12` tests — untouched)
  - `tests/phaseCFinalValidation.test.ts` (`11` tests — untouched)
  - `tests/workoutLifecycleRegression.test.ts` (`9` tests — untouched)
  - `tests/readinessAndCoaching.test.ts` (`6` tests — untouched)
  - `tests/exerciseContract.test.ts` (`6` tests — untouched from Phase 6A)
  - `tests/analyticsAndI18n.test.ts` (`4` tests — untouched, 100% EN/TA parity verified)
- `npm run build` (`tsc -b && vite build`): **exit 0** (`vite v8.4.4`, 66 modules transformed, `605ms`, `PWA v2.0.0`, `mode generateSW`, `precache 18 entries (999.14 KiB)`, `dist/manifest.webmanifest`, `dist/sw.js`, `dist/workbox-835c8c05.js`).
  - `dist/assets/index-Ck29iNKM.js`: **`688.39 kB` raw | `195.31 kB` gzip**.
  - `dist/assets/situpExerciseModule-UJFJiaPe.js`: **`57.71 kB` raw | `13.44 kB` gzip**.
  - `dist/assets/index-Ck-vMW2u.css`: **`37.30 kB` raw | `10.00 kB` gzip**.
  - **Zero** `verticalJumpExerciseModule-*.js` chunk emitted.
- `squat-stable-e9c1b18` tag verified unchanged at `e9c1b18e74ee7815c6bfc308e67556b062886178`.
- **Phase 8 visual/device note:** Physical laptop Chrome & Samsung Galaxy M15 visual/touch QA of the Athlete Profile page has **NOT** yet been performed.

#### Phase 5 Build & Asset Delta (vs Phase 4 at `d1466c0`)
- **Total `dist/` on disk:** `20,885,840 B` -> **`20,984,952 B` (`20.98 MB`) raw | `9,355,239 B` Gzip-9 | `7,761,341 B` Brotli-11** (**`+99,112 B` / `+0.47%`**).
- **App shell (excl. unchanged `mediapipe/` runtime `19,916,905 B` raw):** `968,935 B` -> **`1,068,047 B` raw | `463,805 B` Gzip-9 | `425,701 B` Brotli-11** (`+99,112 B` raw incl. lazy vertical jump chunk; precached `19` entries / `1019.04 KiB`).
- **Lazy vertical jump chunk `dist/assets/verticalJumpExerciseModule-DIP9dXCY.js`:** **`58,706 B` (`58.70 kB`) raw | `15,074 B` Gzip-9 (Vite lvl-6: `15.20 kB`) | `13,033 B` Brotli-11** (code-split cleanly out of initial bundle).
- **Lazy sit-up chunk `dist/assets/situpExerciseModule-BBoanFMa.js`:** **`57,715 B` raw | `13,399 B` Gzip-9 (Vite lvl-6: `13.49 kB`) | `11,497 B` Brotli-11**.
- **Initial JS `dist/assets/index-D-9Fhupg.js`:** `622,158 B` -> **`661,979 B` raw | `186,060 B` Gzip-9 (Vite lvl-6: `187.88 kB`) | `154,442 B` Brotli-11** (**`+39,821 B` raw / `+8,838 B` Gzip-9 / `+6,024 B` Brotli-11** for EN/TA copy, selector, `cm` timeline & countdown UI).
- **CSS `dist/assets/index-C5lxHMIk.css`:** `24,873 B` -> **`25,390 B` raw | `7,904 B` Gzip-9 (Vite lvl-6: `7.94 kB`) | `7,021 B` Brotli-11** (**`+517 B` raw** for countdown overlay).
- **Real-device vertical-jump status:** Live laptop webcam & Samsung M15 jump-height MAE, wall-reach comparison, FAR/FRR, FPS, and inference latency remain **NOT MEASURED / PENDING REAL-DEVICE VALIDATION**.

#### Phase 4 Build & Asset Delta (vs Phase 3 at `2214156`)
- **Total `dist/` on disk:** `20,798,654 B` (`20.80 MB`) -> **`20,885,840 B` (`20.89 MB`) raw** | **`9,331,135 B` Gzip-9** | **`7,742,100 B` Brotli-11** (**`+87,186 B` / `+0.42%`**).
- **App shell (excl. unchanged `mediapipe/` runtime `19,916,905 B` raw):** `881,749 B` -> **`968,935 B` raw | `439,701 B` Gzip-9 | `406,460 B` Brotli-11** (**`+87,186 B` raw** incl. lazy sit-up chunk; precached `18` entries / `922.32 KiB`).
- **Lazy sit-up chunk `dist/assets/situpExerciseModule-BMIGxher.js`:** **`57,715 B` (`57.71 kB`) raw | `13,338 B` Gzip-9 (Vite lvl-6: `13.44 kB`) | `11,449 B` Brotli-11** (code-split cleanly out of initial bundle).
- **Initial JS `dist/assets/index-BuP5vT4V.js`:** `592,775 B` -> **`622,158 B` raw | `177,222 B` Gzip-9 (Vite lvl-6: `178.99 kB`) | `148,418 B` Brotli-11** (**`+29,383 B` raw / `+6,271 B` Gzip-9 / `+4,505 B` Brotli-11** for EN/TA sit-up copy + minimal UI wiring).
- **CSS `dist/assets/index-BtOjMxpk.css`:** **`24,873 B` raw | `7,794 B` Gzip-9 | `6,900 B` Brotli-11** (**`0 B` delta**).
- **Real-device sit-up status:** Live laptop webcam & Samsung M15 sit-up accuracy, FAR/FRR, FPS, and inference latency remain **NOT MEASURED / PENDING PHASE 5 REAL-VIDEO VALIDATION**.

#### Phase 3 Build & Asset Delta (vs Pre-Phase-3 at `ad2c501`)
- **Total `dist/` on disk:** `72,364,529 B` (`72.36 MB`) -> **`20,798,654 B` (`20.80 MB`) raw** (**`-51,565,875 B` / `-71.3%`**).
- **App shell (excl. `mediapipe/`, incl. SW + Workbox + icons + manifest + 5 WOFF2 fonts):** **`881,749 B` raw | `420,055 B` Gzip-9 | `390,470 B` Brotli-11** (initial JS `index-8oB4sMnt.js`: `592,775 B` raw | `170,951 B` Gzip-9 / Vite lvl-6: `172.71 kB` | `143,913 B` Brotli-11; CSS `index-BtOjMxpk.css`: `24,873 B` raw | `7,794 B` Gzip-9 | `6,900 B` Brotli-11; lazy PWA chunks: `virtual_pwa-register` `897 B`, `workbox-window` `5,653 B`).
- **Active MediaPipe runtime (`olir-mediapipe-v1.5.0`, unchanged bytes):** `19,916,905 B` raw | `8,891,434 B` Gzip-9 | `7,335,640 B` Brotli-11.
- **Physical-device status:** Offline cold reload, offline squat assessment, Wake Lock, front/rear camera switching, portrait/landscape layout, and live Android Chrome performance remain **NOT MEASURED / PENDING PHYSICAL-DEVICE TEST**.

#### Phase 2 Build Chunk Delta (vs Phase 1 Baseline at `e9c1b18`)
- `index-CjL1Lbme.js` (initial JS): `575,112 B` (`575.11 kB`) raw | `166,267 B` Gzip-9 (Vite lvl-6: `167.97 kB`) | `140,187 B` Brotli-11 — **`+3,375 B` (`+0.59%`) raw**, **`+607 B` (`+0.37%`) Gzip-9**, **`+892 B` (`+0.64%`) Brotli-11** vs `index-BkbcauhP.js`.
- `index-8sx29Qyg.css` (`23,192 B` raw) and all `5 × .woff2` fonts (`186,236 B` raw): **`0 B` delta (byte-identical)**.
- Lazy chunks emitted: `0` (in Phase 2, `squatExerciseModule` remains synchronously available for `new WorkoutSessionController(store)` compatibility; `registry.ts` contains zero static module imports so future Sit-up / Vertical-Jump modules and Phase 9 async boot split cleanly).

### 2B. Verified Git Baseline & Remote Tag Status

- **Verified squat baseline commit:** `e9c1b18e74ee7815c6bfc308e67556b062886178` (`e9c1b18` — `fix(squat): finalise fair depth judging, unlagged rep evidence and timeline preview`).
- **Remote (`origin`):** `https://github.com/M-N-SANJAY/OLIR---SPORTS-TALENT-ASSESSMENT` (fetch & push).
  - `origin/main` verified at `e9c1b18e74ee7815c6bfc308e67556b062886178` prior to Phase 1 local documentation commit.
- **Annotated tag `squat-stable-e9c1b18`:**
  - Tag object SHA: `4b8c3bc1e2c77d30a1aaf155ca842210c511fb2e` (`"OLIR verified squat assessment baseline"`).
  - Dereferenced commit (`^{}`): `e9c1b18e74ee7815c6bfc308e67556b062886178`.
  - Verified present **both locally and on `origin`** (`git ls-remote origin`). Never move, overwrite, force-push, or delete `squat-stable-e9c1b18`.
- **Non-destructive Git rollback policy:** Do **not** use `git reset --hard` for routine rollbacks. Prefer:
  - **Before merge (on topic branch):** `git switch main` (preserves unmerged branch for inspection).
  - **After merge (on `main`):** `git revert <commit-sha>` (adds an explicit, traceable revert commit preserving history).
  - **Clean baseline recovery:** `git switch -c <recovery-branch> squat-stable-e9c1b18` (creates a fresh branch from the verified immutable squat tag).

### 2C. Measured Production Bundle & Asset-Size Baseline (at `e9c1b18`)

Measured directly from `dist/` after `npm run build` (`vite v8.4.4`) using Node `zlib` (`gzip` level 9 and `brotli` quality 11; Vite console `gzip` level 6 noted for JS):

| Asset / Category | Runtime Status | Raw Bytes | Gzip (lvl 9) | Brotli (q11) |
|---|---|---:|---:|---:|
| `index.html` | Active | `762 B` | `461 B` | `305 B` |
| `assets/index-BkbcauhP.js` (initial JS bundle) | Active (`> 500 kB` notice) | `571,737 B` (`571.74 kB`) | `165,660 B` (`165.66 kB`; Vite lvl-6: `167.29 kB`) | `139,295 B` (`139.30 kB`) |
| Lazy-loaded JS chunks | None yet (`0` chunks) | `0 B` | `0 B` | `0 B` |
| `assets/index-8sx29Qyg.css` | Active | `23,192 B` (`23.19 kB`) | `7,413 B` (`7.41 kB`) | `6,565 B` (`6.57 kB`) |
| Fonts (`5 × .woff2` Anek Latin & Anek Tamil subsets) | Active (glyph-range demand) | `186,236 B` (`186.24 kB`) | `186,248 B` | `186,255 B` |
| `favicon.svg` (starter Vite icon) | Active | `9,522 B` | `1,485 B` | `1,237 B` |
| `mediapipe/wasm/vision_wasm_internal.js` | Active (on camera/video init) | `345,233 B` (`345.23 kB`) | `83,543 B` (`83.54 kB`) | `68,911 B` (`68.91 kB`) |
| `mediapipe/wasm/vision_wasm_internal.wasm` | Active (on camera/video init) | `13,793,926 B` (`13.79 MB`) | `3,836,855 B` (`3.84 MB`) | `2,673,155 B` (`2.67 MB`) |
| `mediapipe/pose_landmarker_lite.task` | Active pose model (preserve untouched) | `5,777,746 B` (`5.78 MB`) | `4,971,036 B` (`4.97 MB`) | `4,593,574 B` (`4.59 MB`) |
| `mediapipe/wasm/vision_wasm_module_internal.{js,wasm}` | **Unused** (`useModule=false`) | `14,139,208 B` (`14.14 MB`) | `3,920,340 B` (`3.92 MB`) | `2,742,117 B` (`2.74 MB`) |
| `mediapipe/wasm/mask_tracker_wasm_*.{js,wasm}` | **Unused** (`forMaskTracker` unused) | `37,508,561 B` (`37.51 MB`) | `10,690,717 B` (`10.69 MB`) | `7,522,342 B` (`7.52 MB`) |
| `icons.svg` (starter Vite sprite) | **Unused** | `5,031 B` | `2,104 B` | `1,886 B` |
| **Active App Shell Subtotal (before camera start, incl. all 5 WOFF2)** | **Active** | **`791,449 B` (`791.45 kB`)** | **`361,267 B` (`361.27 kB`)** | **`333,657 B` (`333.66 kB`)** |
| **Active Full Session Runtime Subtotal (Shell + Active WASM + Pose Model)** | **Active** | **`20,708,354 B` (`20.71 MB`)** | **`9,252,701 B` (`9.25 MB`)** | **`7,669,397 B` (`7.67 MB`)** |
| **Total `dist/` on Disk (Unpruned)** | `51,652,800 B` (`71.4%`) unused | **`72,361,154 B` (`72.36 MB`)** | **`23,865,862 B` (`23.87 MB`)** | **`17,935,642 B` (`17.94 MB`)** |

- **Items explicitly `NOT MEASURED` at Phase 1 checkpoint:**
  - Live browser FPS, `meanInferenceMs`, and `p95InferenceMs` on `i3-10110U` laptop Chrome and physical Android Chrome: **`NOT MEASURED`**.
  - Physical Android Chrome peak WebGL / WASM / `<video>` RAM footprint and thermal throttling: **`NOT MEASURED`**.
  - Real-video False Acceptance Rate (FAR) and False Rejection Rate (FRR) for Sit-ups, Vertical Jumps, and Short Runs: **`NOT MEASURED`**.
  - Pre-generated Sarvam audio pack byte size (`public/audio/{en,ta}/*.mp3` not yet generated): **`NOT MEASURED`**.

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
