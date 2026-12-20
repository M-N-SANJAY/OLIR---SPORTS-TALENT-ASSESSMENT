# ஒளிர் (OLIR) — Protected Systems & Safe-Redesign Boundary

**Date:** 20 December 2026  
**Audited Baseline:** `726ba1e` (`main`) · Immutable squat baseline tag: `squat-stable-e9c1b18` (`e9c1b18e74ee7815c6bfc308e67556b062886178`) · Phase 9 recovery checkpoint: `c9182ca`  
**Purpose:** Explicitly define every domain engine, pipeline, storage contract, PWA asset, and automated test invariant that **must NOT be rewritten, weakened, or accidentally broken** during the incremental UI rebuild.

---

## 1. Strictly Protected Systems (Do NOT Rewrite or Alter Logic)

### 1.1 Exercise Assessment Engines & Shared Contract
| File / Directory | Protected Responsibility & Reason |
|---|---|
| `src/exercises/squat/squatProtocol.ts` | Official calibrated Squat thresholds (`descentStartRatioMax`, `below_parallel`, `half`, `quarter`, hysteresis, dwell times). **Never weaken thresholds for demo convenience.** |
| `src/exercises/squat/squatStateMachine.ts` | Deterministic pure Squat FSM (`UNREADY → CALIBRATING → READY_STANDING → DESCENDING → BOTTOM_VALIDATED → ASCENDING → COMPLETION_VALIDATION`), 3-zone `DepthQuality`, `abortInFlightCycleOnPause()`, unlagged evidence timestamps. |
| `src/exercises/squat/squatExerciseModule.ts` | Thin adapter wrapping Squat FSM for `WorkoutSessionController` and uploaded-video equivalence (`Case A` & `Case B`). |
| `src/exercises/situp/**` (7 files) | Independent supine-calibrated Sit-up engine (`situp-v1.0-hypothesis`), frontal-view block, `OneEuroFilter` tilt-invariant ground vector, lazy code-split chunk `situpExerciseModule-*.js` (`57.71 kB` raw). |
| `src/exercises/contract.ts`, `src/exercises/types.ts` | Pure domain interfaces (`ExerciseModule`, `LiveExerciseEngine`, `ExerciseId`, `RepOutcome`, `VerificationStatus`, `WorkoutMode`). Zero UI/CSS/i18n imports allowed here. |
| `src/exercises/registry.ts` | Lazy dynamic exercise registry (zero static imports of Sit-up; single-flight Promise caching; retry-on-failure). **Vertical Jump must remain absent; `short_run` stays `available: false`.** |

### 1.2 Computer Vision & Camera Lifecycle
| File / Directory | Protected Responsibility & Reason |
|---|---|
| `src/cv/poseProvider.ts` | Self-hosted MediaPipe `PoseLandmarker` (`runningMode: 'VIDEO'`, `numPoses: 2`, GPU→CPU fallback, `MonotonicStreamClock`, frame-luma sampler). |
| `src/cv/cameraLifecycle.ts` | `CameraLifecycleController`: front/rear switching with pre-release (avoids Android single-ISP `NotReadableError`), `OverconstrainedError` fallback, `shouldMirrorPreview`, intentional background track release (zero false `CAMERA_DISCONNECTED`). |
| `src/cv/cameraReadiness.ts` | 6-gate readiness evaluation (`PERSON_DETECTED`, `FULL_BODY_FRAMED`, `DISTANCE_OK`, `CONFIDENCE_AND_LIGHTING_OK`, `VIEWPOINT_SUITABLE`, `SINGLE_ATHLETE_FOREGROUND`). |
| `src/cv/featureExtractor.ts`, `src/cv/oneEuroFilter.ts` | Adaptive bilateral leg tracking, scale-matched 1€ smoothing (`spanFilter`, `worldSpanFilter`, `shinFilter`), capped gravity-aligned 3D `worldLandmarks` perspective compensation. |

### 1.3 Session Lifecycle, Uploaded-Video Analysis & Continuity
| File / Directory | Protected Responsibility & Reason |
|---|---|
| `src/workout/workoutSessionController.ts` | Authoritative state machine owning `attemptGeneration` + `frameEpoch` fencing, `restartCount()` semantics, pause/resume clock accounting, timed countdown ticks, single-fire auto-finish, `suspendForBackground()`, `notifyCameraReacquiredAndResume()`, `setExerciseModule()`. |
| `src/workout/uploadedVideoAnalyzer.ts` | Sequential frame decoding/extraction, `AbortController` cancellation, 3-tier calibration discovery, file/duration validation, `buildUploadedVideoSession`. |
| `src/integrity/sessionContinuity.ts` | Non-accusatory verification taxonomy (`resolveVerificationStatus`): hardware dropouts never labeled cheating; pause-aware clock-skew check. |

### 1.4 Analytics & Profile Domain Logic
| File / Directory | Protected Responsibility & Reason |
|---|---|
| `src/analytics/sessionMetrics.ts` | Valid-only summary statistics (invalid/unscored strictly excluded from avg/fastest/slowest/CV%); zero `NaN` on empty valid reps. |
| `src/analytics/athleteProfileAnalytics.ts` | `(exerciseId × mode)` PR bucketing, deterministic tie counts, exclusion of `EARLY_STOP_TIMED`/`RECOVERED_INTERRUPTED`/`FAILED_ANALYSIS`, `>= 3` valid reps for secondary PRs, comparable history deltas, rep timeline graph model. |
| `src/analytics/repEvidenceViewModel.ts` | Ephemeral object-URL preview lifecycle, seek token fencing, viewport-clamped compact preview positioning. |
| `src/profile/athleteProfile.ts` | Validation limits, inclusive optional `GENDER_OPTIONS` (incl. `self_described`, `prefer_not_to_say`), Tamil/Latin grapheme-safe initials via `Intl.Segmenter`. |

### 1.5 Persistence, Sync & IndexedDB v2 Schema
| File / Directory | Protected Responsibility & Reason |
|---|---|
| `src/storage/sessionStore.ts` | `OLIR_DB_NAME = 'olir-db'`, `OLIR_DB_VERSION = 2` (`sessions`, `drafts`, `settings`, `profile`), `upgradeOlirDatabase` migration (`v0/v1 → v2`), serialized `writeChain`, `minAcceptedDraftGeneration` fencing (prevents stale `saveDraft` resurrection after `Restart Count`), idempotent `recoverDraftToSession`, legacy `settings.athleteName` hydration, uncapped `listSessions()`. **Do NOT bump DB version or alter store keyPaths unless strictly required and migration-tested.** |

### 1.6 PWA, Offline Runtime, Scripts & Static Contract Assertions
| File / Directory | Exact Protected Contract (Verified in `tests/phase3AndroidPwa.test.ts`) |
|---|---|
| `src/pwa/pwaConfig.ts` | `OLIR_PWA_MANIFEST.name === 'ஒளிர் (OLIR)'`, `short_name === 'OLIR'`, `display: 'standalone'`, `orientation: 'any'`, `MEDIAPIPE_CACHE_NAME = 'olir-mediapipe-v1.5.0'`, `AUDIO_CACHE_NAME = 'olir-audio-v1'`, `NAVIGATE_FALLBACK_DENYLIST`, `PRECACHE_GLOB_IGNORES`, `VITE_HASHED_ASSET_PATTERN`. |
| `src/pwa/registerPwa.ts` | Prod-only SW registration, stale cache pruning, online/non-`saveData` idle MediaPipe cache warming. |
| `src/pwa/wakeLock.ts` | Race-guarded `ScreenWakeLockManager` releasing on pause/finish/reset/`visibilitychange`/`pagehide`/`dispose`. |
| `public/sw-lifecycle.js` | Transitions stale precached shells on SW upgrades without reloading fresh installs. |
| `index.html` | **Exact test assertion:** must contain `theme-color" content="#0d1014"`, `viewport-fit=cover`, and `apple-touch-icon`. (Dynamic theme color continues to update at runtime via `App.tsx`.) |
| `public/favicon.svg` | **Exact test assertion:** must contain `#0d1014`, `#c8ff2e`, `aria-label="OLIR"`, and must NOT contain `#863bff`. |
| `public/mediapipe/**` | Exact self-hosted `vision_wasm_internal.{js,wasm}` + `pose_landmarker_lite.task` (`5,777,746` bytes). Zero unused WASM binaries re-added. |
| `vite.config.ts` | Workbox two-tier `CacheFirst` runtime caching, `globIgnores: ['**/mediapipe/**']`, `navigateFallbackDenylist`, `importScripts: ['sw-lifecycle.js']`, `devOptions.enabled: false`. |
| `scripts/*.mjs` | `setup-mediapipe.mjs`, `generate-pwa-icons.mjs`, `generate-sarvam-audio.mjs` (CLI-only, never imported by `src/`). Zero API keys in frontend bundle (`REQ-048`). |
| `package.json`, `package-lock.json` | Pinned versions (`@mediapipe/tasks-vision@1.5.0`, `@fontsource-variable/anek-{latin,tamil}@5.3.1`, `idb@8.0.4`, `vite-plugin-pwa@2.0.0`, `vitest@5.1.2`). No new dependencies without compelling justification. |

---

## 2. Narrowly Scoped / Careful-Touch Files
These files may receive **additive, backwards-compatible refinements only** (zero behavioral regressions):
- **`src/coaching/audioEngine.ts` & `src/coaching/phraseCatalog.ts`:** Phase 1 may add a manifest check to eliminate missing-clip HTTP 404 HEAD requests (`T-01`), **preserving** exact cue IDs (27 cues), request-ID non-overlapping cancellation, guarded Tamil voice check (`voice.lang.startsWith('ta')`), and Web Audio earcons.
- **`src/i18n/{types,en,ta}.ts`:** Add new keys with **strict 100% EN/TA key parity**; never remove existing keys used by tests; preserve exact **`OLIR`** (English) and **`ஒளிர்`** (Tamil).
- **`src/ui/PoseStageCanvas.tsx` & `src/ui/UploadedVideoStage.tsx`:** Keep all camera acquisition, `frameEpoch` checks, `video.currentTime` dedup, MediaPipe loops, `AbortController`, and callback lifecycles untouched. Only CSS layout wrapper, `drawOverlay` visual styling, or hiding optional technical overlay labels are safe to adjust.
- **`src/ui/RepEvidencePreview.tsx`:** Keep video seeking, ephemeral object-URL cleanup, and all 4 seek buttons intact; styling/overlay colors only.
- **`.oxlintrc.json`:** Safe to add `ignorePatterns` for `.agent/**`, `.gemini/**`, `dist/**`.

---

## 3. Safe-to-Redesign-Independently Layer (UI & Shell)
These files and modules can be freely refactored, split, routed, and restyled while honoring the props/contracts above:
- `src/index.css` (and optional split CSS modules/stylesheets imported from `src/main.tsx`)
- `src/App.tsx` (decompose into shell + hash router + route views — keeping `WorkoutSessionController`, `AudioEngine`, `ScreenWakeLockManager` lifecycle hooks authoritative!)
- New route views: `src/ui/HomeView.tsx`, `src/ui/ExerciseDiscoveryView.tsx`, `src/ui/CameraSetupView.tsx`, `src/ui/HistoryView.tsx`, `src/ui/AnalyticsView.tsx`, `src/ui/ProfileEditorView.tsx`, `src/ui/SettingsView.tsx`, `src/ui/ConfirmDialog.tsx`, `src/ui/router.ts`
- `src/ui/Icons.tsx`
- `src/ui/SetupGuideSvg.tsx` (add `dict` localization!)
- `src/ui/ReadinessChecklist.tsx`
- `src/ui/SessionResultsView.tsx` (add `lang` prop, split out History ledger!)
- `src/ui/RepTimelineSvg.tsx` (reuse cleanly inside Analytics too — eliminate duplicate SVG chart!)
- `src/ui/AthleteProfileView.tsx` (split identity/dossier, editor, and analytics!)
- Unused starter clutter (safe to delete in Phase 1 upon approval): `src/App.css`, `src/assets/{hero.png,react.svg,vite.svg}`

---

## 4. Mandatory Regression Test Baseline (Never Weaken or Delete)
All **12 Vitest suites (`132/132` tests)** must pass after every UI rebuild phase:
- `tests/squatStateMachine.test.ts` (`12`)
- `tests/uploadedVideoAnalysis.test.ts` (`19`)
- `tests/phaseBJudgingAndEvidence.test.ts` (`15`)
- `tests/phaseCFinalValidation.test.ts` (`11` — incl. Case B portrait VFR 15/30/60 FPS fixture)
- `tests/situpEngine.test.ts` (`18`)
- `tests/exerciseContract.test.ts` (`6` — enforces pure contract, lazy Sit-up, `short_run:false`, zero Vertical Jump)
- `tests/workoutLifecycleRegression.test.ts` (`9` — Restart Count, draft fencing, pause clock-skew)
- `tests/readinessAndCoaching.test.ts` (`6`)
- `tests/analyticsAndI18n.test.ts` (`4` — 100% EN/TA parity, exact brand `OLIR`/`ஒளிர்`)
- `tests/phase3AndroidPwa.test.ts` (`15` — icons, manifest, `index.html`, `favicon.svg`, cache pruning, Wake Lock, camera lifecycle, `sw-lifecycle.js`)
- `tests/athleteProfileAndAnalytics.test.ts` (`13` — IDB `v0/v1→v2` migration, PR bucketing, ties, Tamil initials)
- `tests/phase9UiAndVoice.test.ts` (`4` — theme persistence, 27-cue parity, non-overlapping speech cancellation, voice probing)

Plus mandatory checks on every milestone: `npm run lint` (`0` errors, `0` warnings once Phase 1 lands), `npm run build` (exit 0, zero `verticalJump` chunk emitted, `precache` intact), and headless Chrome 8-viewport rendered inspection (`0` overflow, `0` console errors, `0` HTTP 404s).
