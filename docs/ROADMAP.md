# ஒளிர் (OLIR) — Phased Roadmap, Quota Strategy & Live Demonstration Plan

**Project:** ஒளிர் (OLIR) (CODE-AI 7 — Topic 01: Sports Talent Assessment / `SIH25073`)  
**Current Date:** 19 December 2026 | **Competition Date:** Sunday, 20 December 2026 (**~1 day remaining**; Sunday afternoon demo-testing & rehearsal slot)  
**Verified Rubric:** Live demo **30%** · Innovation & AI **20%** · Real-world impact **20%** · UX **15%** · Pitch & teamwork **15%** · **3-minute pitch** · **Mandatory recorded backup demo**  
**Document Status:** `Phase 1 Baseline Checkpoint Complete (@ squat-stable-e9c1b18) — Awaiting Phase 2 Approval`

Sequential delivery roadmap covering the initial squat assessment baseline (Phases 0–8), Antigravity quota-conservation plan, 3-minute live demonstration script, and the audited post-`e9c1b18` 12-phase Shared Exercise Platform & Android PWA roadmap (Section 5).

---

## 1. Timeline Governance & Competition Cut-Line (One-Day Sprint)

*(Re-planned around the actual ~1 day remaining before Sunday afternoon's demo-testing & rehearsal slot, superseding the earlier 30–36h estimate.)*

- **Sequential execution only:** One active developer in `C:\dev\olir`. Never start a downstream phase while P0 Squat Engine defects remain open.
- **Tier 1 — Absolute Priority (Must Work Reliably First):** Camera permission & live pose tracking, readiness checks & camera-placement guidance, standing calibration, multi-signal Squat FSM accepting valid reps and rejecting clearly incomplete squats, tracking-loss/uncertain separation, anti-double-count hysteresis, clear live feedback, Start/Pause/Resume/Finish, accurate session results.
- **Tier 2 — High Priority (Built After Core Works):** Polished **ஒளிர் (OLIR)** UI with **Anek Tamil** & **Anek Latin**, Tamil/English toggle, reliable audio cues/countdown (with standalone Sarvam `bulbul:v4-flash` CLI generator + Web Audio earcon/guarded Web Speech fallback), rep-by-rep timeline, athlete scorecard & analytics, responsive mobile layout, IndexedDB local persistence.
- **Tier 3 — Stretch Features (Only After Repeated Core Validation):** Rule-based sports recommendations, extra exercises (Vertical Jump, Sit-ups, Short Run), leaderboards, remote Neon DB & cloud sync.
- **Hard Feature Freeze:** Stop adding features before the Sunday afternoon demo-testing slot so competition setup testing, repeated live validation, clean restart/camera-failure recovery tests, and recording the mandatory backup MP4 are guaranteed.

---

## 2. Phase-by-Phase Delivery Roadmap (Deliverable F)

### Phase 0 — Research & Architecture *(Current Phase — Complete Upon Review)*
- **Objective:** Inspect competition context, supplied repos/papers/licences, hardware specs, npm compatibility, and design the complete architecture without writing app code.
- **Scope (`Req IDs`):** `REQ-013`, `REQ-042` (evaluation), `REQ-048`, `REQ-049`.
- **Prerequisites & Gate:** Read `AGENTS.md` and `docs/PRODUCT_BRIEF.md`. **Exit gate: Explicit user approval of Decisions D1–D6.**
- **Files / Modules:** `docs/PHASE_0_ARCHITECTURE.md`, `docs/REQUIREMENTS_TRACEABILITY.md`, `docs/RISK_REGISTER.md`, `docs/ROADMAP.md`, `docs/HANDOFF.md`.
- **Expected Output:** Reviewed architecture, 49-requirement matrix, 16-risk register, roadmap, live demo plan, and handoff baseline.
- **Acceptance Criteria:** Zero edits to `src/`, `public/`, or `package.json`; all 9 resources audited with licences; verified facts separated from assumptions and unknowns.
- **Required Tests:** `npm run lint`, `npx tsc -b --noEmit`, `git status --short`.
- **Definition of Done:** All 5 docs saved, checks pass, user approves Phase 1 start.

### Phase 1 — Core Squat Assessment Engine *(P0 — Highest Priority)*
- **Objective:** Build the deterministic, browser-local Squat Assessment Engine, camera capture, self-hosted MediaPipe runtime, 6-gate readiness check, standing calibration, multi-signal temporal FSM, visual coaching arbiter, and bare functional test harness UI.
- **Scope (`Req IDs`):** `REQ-001`–`REQ-012`, `REQ-014`, `REQ-018` (core loop), `REQ-023` (visual), `REQ-033`, `REQ-036` (RAM-only), `REQ-045`.
- **Prerequisites & Gate:** User approval of Phase 0 (D1–D6).
- **Minimal New Dependencies:** `@mediapipe/tasks-vision@1.5.0`, `vitest@5.1.2`; self-host WASM & `pose_landmarker_lite.task` in `public/mediapipe/`.
- **Likely Files / Modules:** `src/cv/{poseProvider,featureExtractor,oneEuroFilter,cameraReadiness}.ts`, `src/exercises/{types,squat/squatProtocol,squat/squatStateMachine}.ts`, `src/coaching/coachingArbiter.ts`, minimal diagnostic stage in `src/App.tsx`, `tests/synthetic/*.ts`, `tests/squatStateMachine.test.ts`.
- **Expected Output:** Working local webcam squat tracker accepting valid full squats, rejecting half/quarter/incomplete-ascent reps with explicit reasons, pausing on low confidence/out-of-frame, and locking foreground athlete ROI.
- **Acceptance Criteria:** Zero cloud calls; `video.currentTime` deduped loop; discrete state updates decoupled from 30 fps canvas rendering; all 12 synthetic scenarios pass deterministically.
- **Required Tests:** `npx vitest run` (all 12 scenarios + arbiter cooldown tests), `npm run lint`, `npx tsc -b --noEmit`, `npm run build`, live laptop webcam quick check.
- **Definition of Done:** Clean build, 100% synthetic pass, verified camera permission error handling + retry, valid accepted & half-squat rejected live.

### Phase 1B — Accuracy, Edge-Case & Device Reliability Validation *(P0 Gate)*
- **Objective:** Validate and tune Squat FSM hypotheses against real consented recordings and physical target devices; measure actual accuracy, FAR/FRR, FPS, latency, and recovery time.
- **Scope (`Req IDs`):** `REQ-002`–`REQ-011`, `REQ-044`, `REQ-046`.
- **Prerequisites & Gate:** Phase 1 complete + user-recorded consented validation clips & ground-truth CSV prepared outside Antigravity. **Hard gate: Do NOT expand to Phase 2 UI polish until core false-accept / double-count flaws are resolved.**
- **Likely Files / Modules:** `src/exercises/squat/squatProtocol.ts` (evidence-backed tuning), optional `src/cv/poseWorker.ts` benchmark (keep only if measurably better than main-thread GPU), `tests/fixtures/` schema/scripts (raw videos gitignored!).
- **Expected Output:** Measured benchmark table (Exact Rep-Count Accuracy, FAR, FRR, Tracking Availability %, Mean/P95 `ms/frame`, feedback latency, recovery time) + optional `lite` vs `full` comparison on `i3-10110U` and physical Android.
- **Acceptance Criteria:** Measured metrics documented honestly (with dataset limitations); zero unresolved double-counts or glaring half-squat false acceptances on the validation set.
- **Required Tests:** Headless regression suite on landmark dumps + live Chrome DevTools trace (`i3-10110U` production preview) + Android Chrome USB `adb reverse` check.
- **Definition of Done:** Results recorded in `docs/HANDOFF.md`, `npx vitest run` updated with regression cases, build green.

### Phase 2 — Product UI, Design System & Workout Experience *(P0 / P1)*
- **Objective:** Deliver the polished Charcoal/Graphite + restrained Electric-Lime responsive sports UI, Camera Setup guidance, original bilingual SVG demos, Unlimited & Timed modes, Pause/Resume/Finish, `beforeunload` guard, and initial IndexedDB session saving.
- **Scope (`Req IDs`):** `REQ-004`, `REQ-012`, `REQ-018`, `REQ-019`, `REQ-021`, `REQ-022`, `REQ-024` (layout/font base), `REQ-035`, `REQ-038` (IDB core), `REQ-040` (initial state), `REQ-043`.
- **Minimal New Dependencies:** `idb@8.0.4`.
- **Prerequisites & Gate:** Phase 1B Squat Engine reliability verified.
- **Likely Files / Modules:** `src/ui/tokens.css`, `src/ui/screens/{HomeHub,CameraSetup,LiveWorkout}.tsx`, `src/ui/components/PoseDiagramSvg.tsx`, `src/i18n/{types,en,ta}.ts`, `src/storage/{db,sessionRepository}.ts`, `src/integrity/sessionContinuity.ts`.
- **Expected Output:** Uncluttered camera-first workout experience across laptop (`1280×720`) and Android (`360–412 px`), surviving refresh safely via draft checkpoints.
- **Acceptance Criteria:** `>= 48 px` touch targets; WCAG AA contrast; zero horizontal overflow at `360 px`; Tamil `line-height: 1.6` renders without clipping; refresh prompts confirmation and recovers draft.
- **Required Tests:** Vitest repository/timer tests + `lint`/`tsc`/`build` + manual laptop & `360 px` Android responsive walkthrough + permission/refresh fault tests.
- **Definition of Done:** Seamless end-to-end workout saves to IndexedDB and reloads cleanly; UI screenshots reviewed.

### Phase 3 — Tamil & English Voice Coaching *(P1)*
- **Objective:** Complete natural TA/EN translations across all screens and integrate zero-network offline spoken coaching cues + final-5-second timed countdown via pre-generated Sarvam Bulbul audio pack.
- **Scope (`Req IDs`):** `REQ-020`, `REQ-023` (audio), `REQ-024`, `REQ-025`, `REQ-048`.
- **Prerequisites & Gate:** Phase 2 UI + user executes standalone local CLI script once (with own `SARVAM_API_KEY`) to populate `public/audio/{ta,en}/`.
- **Likely Files / Modules:** `scripts/generate_audio_pack.mjs` (CLI-only, never imported by `src/`), `src/coaching/{phraseCatalog,audioEngine}.ts`, `public/audio/{ta,en}/*.mp3`.
- **Expected Output:** Crisp Tamil & English spoken setup/correction cues + spoken `5, 4, 3, 2, 1` countdown + Web Audio earcons + guarded `speechSynthesis` fallback (`voice.lang.startsWith('ta')`) + synchronized captions.
- **Acceptance Criteria:** Plays cleanly in Airplane Mode on Windows 10 laptop (no `ta-IN` SAPI voice required) and Android; zero overlapping cues; live counting unaffected if audio is muted/blocked; `dist/` contains zero API keys.
- **Required Tests:** Automated missing-i18n-key check, bundle secret grep, Airplane-Mode laptop & Android audio test.
- **Definition of Done:** Both Tamil and English timed & unlimited workouts complete with crisp, non-repetitive audio + captions.

### Phase 4 — Analytics, Per-Rep Timeline & Athlete Portfolio *(P1)*
- **Objective:** Ship accurate valid-only analytics, interactive custom SVG Monkeytype-inspired Per-Repetition Timeline, session history, personal milestones, and player-card Athlete Scorecard.
- **Scope (`Req IDs`):** `REQ-026`, `REQ-027`, `REQ-028`, `REQ-032` (milestones).
- **Prerequisites & Gate:** Phase 2–3 complete.
- **Likely Files / Modules:** `src/analytics/{sessionMetrics,repTimelineModel}.ts`, `src/ui/components/RepTimelineSvg.tsx`, `src/ui/screens/{SessionSummary,AthletePortfolio}.tsx`.
- **Expected Output:** Post-workout summary with exact valid-only duration/fastest/slowest/CV%, interactive valid/rejected timeline tooltip (mouse/touch/keyboard), shareable/printable player-card scorecard with explicit provenance badges (`MEASURED`, `SELF-REPORTED`, `SAMPLE DEMO`).
- **Acceptance Criteria:** Invalid reps strictly excluded from valid averages; `0` valid reps shows `"—"` (no `NaN`); zero third-party chart bloat.
- **Required Tests:** Vitest analytics edge-case tests (`0`, `1`, mixed reps, outliers) + TA/EN visual check + keyboard navigation test.
- **Definition of Done:** Completed demo workout produces accurate summary, interactive graph, and clean portfolio card.

### Phase 5 — Explainable Sports Recommendation Engine *(P1)*
- **Objective:** Deliver transparent, deterministic rule-based sport matching showing evidence, rationale, uncertainty, `INSUFFICIENT_EVIDENCE` guardrails, and an unmistakably badged `Sample Multi-Test Profile` toggle.
- **Scope (`Req IDs`):** `REQ-029`, `REQ-033`.
- **Prerequisites & Gate:** Phase 4 analytics complete.
- **Likely Files / Modules:** `src/recommendations/{sportRules,recommendationEngine}.ts`, `src/ui/screens/SportsDiscovery.tsx`.
- **Expected Output:** Attribute breakdown cards explaining why sports were suggested, honest preliminary label when only squat data exists, clear `"Insufficient Evidence"` for `< 5` valid reps, and badged sample toggle for multi-exercise judge walkthrough.
- **Acceptance Criteria:** Zero gender/disability parameters in rules; zero black-box talent predictions; compatible protocols only.
- **Required Tests:** Vitest rule-matrix tests (`< 5` reps, squat-only, sample multi-test, zero gender impact check).
- **Definition of Done:** Judges clearly distinguish measured session recommendations from badged sample illustration.

### Phase 6A — Local-First PWA, Privacy Controls & Verification States *(P0/P1 — Competition Path)*
- **Objective:** Complete Service Worker offline precaching (app shell, MediaPipe WASM + model, fonts, audio pack), privacy/deletion controls, and honest local sync & 5-state verification badges.
- **Scope (`Req IDs`):** `REQ-036`, `REQ-038` (PWA), `REQ-039` (local UI states), `REQ-040`, `REQ-048`.
- **Minimal New Dependencies:** `vite-plugin-pwa@2.0.0`.
- **Prerequisites & Gate:** Phases 1–5 complete.
- **Likely Files / Modules:** `vite.config.ts` (Workbox precache config), `src/storage/syncOutbox.ts` (local state machine), `src/integrity/verificationStatus.ts`, privacy/delete UI panel.
- **Expected Output:** Full Airplane-Mode cold reload PWA working offline; `"Delete All Local Data"` control; `SAVED_LOCAL` / `WAITING_TO_SYNC` + `LIVE_VERIFIED` badges; clear notice of zero raw-video storage.
- **Acceptance Criteria:** First warm load → disconnect Wi-Fi / Airplane Mode → hard reload → run full squat session with audio & save cleanly; delete button purges IndexedDB.
- **Required Tests:** Offline Airplane-Mode end-to-end test + outbox state unit tests + `dist/` secret scan + IndexedDB non-blob verification.
- **Definition of Done:** Zero network failures during offline cold-reload demo.

### Phase 6B — Cloud Sync, Protocol-Matched Leaderboards & Trainer Review *(P2 — Post-Core / Deferred)*
- **Objective:** Optional Hono/Serverless API + Neon Serverless PostgreSQL sync, idempotent District/College leaderboards, and opt-in consented trainer review with private R2/S3 storage.
- **Scope (`Req IDs`):** `REQ-031`, `REQ-037`, `REQ-039` (cloud sync), `REQ-041`, `REQ-042` (future research).
- **Prerequisites & Gate:** Only after Phase 8 freeze margin is safely met (otherwise post-competition).
- **Likely Files / Modules:** `api/` serverless functions, database migration SQL, leaderboard UI connected to live API.
- **Expected Output:** Synced immutable sessions, privacy-safe compatible leaderboards, consented review queue.
- **Definition of Done:** Integration tests pass for idempotency, protocol filtering, and consent revocation.

### Phase 7 — Additional Exercise Modules *(P1 Time-Gated: Vertical Jump; P2: Sit-ups, Short Run)*
- **Objective:** Add independent exercise protocols sequentially — **Vertical Jump** first (time-gated), followed post-competition by **Sit-ups** and **Short Run**.
- **Scope (`Req IDs`):** `REQ-015` (Vertical Jump), `REQ-016` (Sit-ups), `REQ-017` (Short Run).
- **Prerequisites & Gate:** Phase 6A & core demo fully frozen with ample time remaining. Never reuse Squat FSM.
- **Definition of Done:** Dedicated setup guide, independent FSM, synthetic tests, and consented real-video validation completed before claiming accuracy.

### Phase 8 — Competition Hardening, Rehearsal & Backup Demo *(P0 — Final ≥ 4 Hours)*
- **Objective:** Full regression pass, target-laptop/Android venue checks, production preview warmup, recorded backup MP4, and pitch/judging alignment.
- **Scope (`Req IDs`):** `REQ-013`, `REQ-035`, `REQ-044`, `REQ-047`, `REQ-049`.
- **Prerequisites & Gate:** Feature Freeze triggered (no new features merged).
- **Expected Output:** Passing full suite (`lint`, `tsc`, `vitest`, `build`), warmed production preview at `http://localhost:4173`, verified offline backup MP4 (Desktop + USB/phone), finalized `docs/HANDOFF.md` & traceability matrix.
- **Definition of Done:** All 8 live-demo proofs executed cleanly twice consecutively on competition laptop; backup MP4 verified offline.

---

## 3. Antigravity Model Configuration & Quota-Conservation Strategy

### 3.1 Verified Model Configuration
- **Single sequential conversation & single workspace (`C:\dev\olir`)** — zero Swarm, subagents, Teamwork, worktrees, or duplicate directories.
- **Initial Recommended Orchestrator Pairing:** **Gemini Carbon** (Planner, read-only architecture/review) + **Gemini Helium** (Executor, fast low-token implementation & test runs). Retain **Gemini Hydrogen** as fallback executor and **Gemini Neon** as an alternative planner for later sequential conversations after reading `docs/HANDOFF.md` (subject to live plan/tier availability).

### 3.2 Deliberate Quota Split (Zero-Waste Workflow)

| Do **OUTSIDE** Antigravity (0 Quota Cost) | Use **Antigravity** Deliberately For (High-Leverage) |
|---|---|
| Record 12–15 short consented validation clips (`15–30 s` each) on laptop webcam & Android covering full squats, half/quarter squats, bottom bounces, fast/slow reps, diagonal vs frontal views, dim light, walk-out-of-frame (keep videos in a gitignored local folder, never commit raw video). | Designing & implementing typed pure TypeScript modules (`SquatStateMachine`, `OneEuroFilter`, `FeatureExtractor`, `CoachingArbiter`, `RecommendationEngine`). |
| Label ground-truth CSV (`clip_id, valid_reps, invalid_attempts, conditions, notes`) manually in a spreadsheet/editor. | Writing & repairing deterministic `vitest` synthetic suites & regression tests. |
| Run the standalone `scripts/generate_audio_pack.mjs` CLI once locally with your `SARVAM_API_KEY` env var to produce the ~40 `ta-IN`/`en-IN` MP3 clips (~₹5 one-time estimate at ₹2/1,000 chars). | Cross-file targeted fixes driven by concise numeric failure summaries / CSV outputs from your local benchmarks. |
| Run repetitive webcam trials, Chrome DevTools FPS/heap profiling on the `i3-10110U`, and physical Android `adb reverse` tests. | Building cohesive Charcoal/Electric-Lime UI components, custom SVG Per-Rep Timeline, bilingual wiring, and Workbox PWA config. |
| Record the unedited backup demo MP4 (OBS / Windows Game Bar / phone) and prepare pitch slides. | Updating `REQUIREMENTS_TRACEABILITY.md`, `HANDOFF.md`, and running final milestone audits. |

---

## 4. Live Competition Demonstration Plan (Deliverable G)

### 4.1 Pre-Demo Preparation Checklist (`i3-10110U` / `8 GB RAM` / Windows 10 Pro)
- [ ] Laptop plugged into **AC power**; Windows Power Mode set to **Best Performance** (prevents `2.10 GHz` battery throttling).
- [ ] **Close Antigravity IDE**, background Electron apps, and extra Chrome tabs to leave `> 4 GB` free RAM.
- [ ] Serve production build: `npm run build && npm run preview` → open **`http://localhost:4173`** (Service Worker warmed for offline reliability even if venue Wi-Fi drops).
- [ ] Camera at waist/chest desk height, athlete mark taped on floor **`~2.0 m` away at `35°–45°` diagonal angle**, **facing** the light source (never backlit against a window or projector).
- [ ] Test laptop speaker volume and mute notifications (Windows *Focus Assist* / Do Not Disturb ON).
- [ ] Confirm offline backup MP4 is accessible on Desktop + USB/phone.

### 4.2 3-Minute Choreographed Judge Script (All 8 Required Proofs)

| Time | Proofs Covered | Action & What Judges See |
|---|---|---|
| **0:00 – 0:30** | **Proof 1** (Detects athlete) & **Proof 2** (Guides camera positioning) | Toggle **`தமிழ் / English`** live. Start Squat Assessment. Stand slightly too close first so judges see the Amber/Coral gate **`"Step back so ankles are visible"`** actively blocking counting. Step onto the `2.0 m` diagonal mark → gates turn Green → `1.0 s` standing calibration locks body proportions. |
| **0:30 – 1:15** | **Proof 3** (Valid accepted), **Proof 4** (Half rejected) & **Proof 5** (Understandable feedback) | Perform **3 full parallel squats** → counter increments **`1 → 2 → 3`** with Electric-Lime pulse and crisp audio cue. Deliberately perform **1 obvious half squat** → valid count **holds at `3`**, rejected pill increments to **`1`**, and bilingual feedback displays/speaks **`"Squat depth was insufficient / இன்னும் சற்று தாழ்வாக உட்காருங்கள்"`**. Step briefly half out of frame → status shows **`"Tracking paused — move into frame"`** (0 valid & 0 invalid added). Return and perform **1 final clean squat** → valid count **`4`**. |
| **1:15 – 2:05** | **Proof 6** (Workout result generated) & **Proof 7** (Performance presented clearly) | Click **Finish** → instant local IndexedDB save (`LIVE_VERIFIED · Saved on device`). Present the **Monkeytype-inspired Per-Repetition Timeline** showing 4 Electric-Lime valid reps (durations + valid-only consistency) and the 1 Amber rejected half-squat marker at attempt #4. Open Athlete Player-Card Scorecard showing provenance badge (`MEASURED`). |
| **2:05 – 2:45** | **Proof 8** (Honest sports recommendation labelling) | Open **Sports Discovery**. Show that a short 4-rep untimed demo honestly reports **`Insufficient Evidence / Preliminary Exploration`** rather than fabricating talent predictions. Toggle the clearly badged **`SAMPLE MULTI-TEST PROFILE (Demo Illustration — Not Your Measured Data)`** switch to showcase transparent rule-based sport matching across Squat + Vertical Jump + Short Run attributes with contributing factors & limitations. |
| **2:45 – 3:00** | Impact, Privacy & Offline Close | Highlight 100% on-device pose processing (zero video uploaded, zero cloud dependency), rural Tamil voice coaching, non-accusatory verification states, and post-hackathon roadmap (Vertical Jump, Sit-ups, Short Run, protocol-matched leaderboards). |

### 4.3 Recorded Backup Demo Protocol
- After Phase 8 freeze on **20 December morning**, record one **unedited 1080p screen + webcam capture** executing the exact 3-minute script above (real live run on `localhost:4173`).
- Label clearly as **`OLIR Recorded Backup Demo (Offline Fallback)`** only if hardware/camera/lighting prevents live execution — never pretend a recorded video is live.
- Copy to: (1) local `Desktop`, (2) USB flash drive, and (3) physical Android phone.

---

## 5. Next-Phase Sequential Platform & Android PWA Plan (Post-`e9c1b18` Baseline, Phases 1–12)

**Immutable Reference Baseline:** Commit `e9c1b18e74ee7815c6bfc308e67556b062886178` (`e9c1b18`), pinned by annotated tag `squat-stable-e9c1b18` (`4b8c3bc1e2c77d30a1aaf155ca842210c511fb2e`, verified locally and on `origin`). Verified test suite baseline: **7 test files, 76/76 passing**.

### 5.1 Sequential Branching & Non-Destructive Rollback Policy

- **Single developer, single workspace (`C:\dev\olir`):** zero Git worktrees, zero parallel branches, zero simultaneous implementations.
- **Topic branches:** create one short-lived topic branch at a time off `main` (e.g., `feat/p2-exercise-contract`, `feat/p3-android-pwa`, `feat/p4-situp-engine`, `feat/p6-vertical-jump`, `perf/p9-bundle-split`). Merge into `main` via `git merge --ff-only <branch>` only after `npm run lint`, `npm test` (all 76+ baseline squat tests passing), `npm run build`, and updated docs pass. Never move, overwrite, force-push, or delete `squat-stable-e9c1b18`.
- **Non-destructive rollback procedures only** (do **not** use `git reset --hard` for routine rollbacks):
  - **Pre-merge rollback (unmerged topic branch):** `git switch main` — preserves the unmerged topic branch intact for inspection or later cleanup.
  - **Post-merge rollback (merged commit on `main`):** `git revert <commit-sha>` — records an explicit, traceable revert commit without rewriting history.
  - **Clean baseline recovery:** `git switch -c <recovery-branch> squat-stable-e9c1b18` — creates a clean working branch directly from the verified immutable squat baseline tag.

### 5.2 Audited 12-Phase Sequence

| Phase | Title | Status | Core Objective | Non-Destructive Rollback Strategy |
|---|---|---|---|---|
| **1** | **Git backup and release checkpoint** | **Complete (Local Docs Baseline Recorded)** | Verify `e9c1b18` & `squat-stable-e9c1b18` locally/on `origin`, sync `76/76` test count, record measured bundle/asset baseline, and establish non-destructive Git hygiene. Zero edits to `src/`, `tests/`, dependencies, or models. | `git revert <phase-1-commit>` or `git switch -c <recovery-branch> squat-stable-e9c1b18`. |
| **2** | **Shared architecture contract** | **Complete (Local Branch Merged)** | Pure domain `ExerciseModule` / `LiveExerciseEngine` contract (`contract.ts`), thin squat adapter (`squatExerciseModule.ts`), lazy dynamic `registry.ts`, backward-compatible `exerciseId`, zero edits to Squat FSM/thresholds/existing tests (`82/82` passing). MediaPipe singleton & camera/upload ownership restructuring intentionally deferred to Phase 3/9. | Post-merge: `git revert <phase-2-commit>`. Clean baseline recovery: `git switch -c <recovery-branch> squat-stable-e9c1b18`. |
| **3** | **Minimal Android PWA foundation** | **Complete (Accepted — Samsung M15 Verified)** | Pruned unused `51.65 MB` dead MediaPipe WASM files in `setup:mediapipe`, deleted `icons.svg`, installed `vite-plugin-pwa@2.0.0`, added branded **ஒளிர் (OLIR)** manifest & icons, two-tier offline caching (`olir-mediapipe-v1.5.0` & `olir-audio-v1` `CacheFirst`), Screen Wake Lock, background camera-track cleanup + user-initiated Resume reacquire, Front/Rear toggle & mirroring, and minimal Android portrait/landscape CSS (`96/96` tests). User verified live camera and uploaded-video flows on physical Samsung Galaxy M15 via USB `adb reverse`. | Pre-merge: `git switch main`. Post-merge: `git revert <phase-3-commit>` and unregister local service worker (`Clear site data`). |
| **4** | **Sit-up engine** | **Complete (User Device Spot-Tested; Formal Benchmark Pending)** | Implemented independent lazy-loaded `situp` module (`src/exercises/situp/*`: camera-tilt-invariant & yaw-deforeshortened supine ground-vector calibration, frontal-view setup block, 8-state FSM, micro-crunch/partial/glute-bridge/foot-lift/kipping/incomplete-return rejection, 3-tier uploaded supine analyzer, `57.71 kB` raw / `13.49 kB` gzip lazy chunk, EN/TA copy, minimal UI selector/SVG/timeline wiring, 18 deterministic synthetic scenarios; `114/114` tests passing; protected squat baseline untouched). User confirmed live/uploaded workflows on laptop & Samsung M15; formal 16-clip FAR/FRR benchmark unmeasured. | Disable `situp` in `registry.ts` or `git revert <phase-4-commit>`. |
| **5** | **Sit-up real-video benchmark** | Pending Formal Dataset | Formal 16-clip consented dataset FAR/FRR/FPS measurement (laptop + Android floor views, anonymised numeric landmark fixtures only). | Mark Sit-up `"Beta / Unvalidated"` or `git revert <phase-5-benchmark-commit>`. |
| **6** | **Vertical-jump engine** | **Complete (Implemented Early in Account-2 Phase 5; Synthetic-Tested Only)** | Implemented independent lazy-loaded `vertical_jump` module (`src/exercises/verticalJump/*`, `58.71 kB` raw / `15.20 kB` gzip lazy chunk): headroom + both-feet + frontal-view gates, gravity-aligned standing basis, `h = g × t² / 8` (`9.80665 m/s²`) with sub-frame linear interpolation, equal-CoM-height assumption checks, transparent RSS timing + posture uncertainty (`HIGH`/`MODERATE`/`LOW`/`UNSCORED`), bilateral takeoff/landing FSM, 3-tier uploaded analyzer, `3 → 2 → 1 → GO` pre-workout countdown, `cm` timeline with `±` whiskers, EN/TA parity, 29 synthetic tests (`143/143` suite passing). | Disable `vertical_jump` in `registry.ts` or `git revert <phase-5-vjump-commit>`. |
| **7** | **Vertical-jump real-device validation** | Pending Explicit Approval | Validate on physical Android Chrome (`30/60 FPS`) and laptop webcam against wall/tape reach reference deltas; record honest MAE, FAR on calf-raises/tuck-jumps, and effective FPS distribution. | Gate height readout to `>= 30 FPS` uploaded clips only or `git revert <phase-7-commit>`. |
| **8** | **Short-run feasibility decision** | Pending Explicit Approval | Time-boxed Go / Defer gate evaluating monocular FOV, landmark scale at distance, and indoor `3 m–5 m` shuttle vs outdoor sprint feasibility before any code commitment. | Keep `REQ-017` honestly deferred as `"Planned Outdoor Protocol"`; no code changes required. |
| **9** | **Bundle optimisation and performance testing** | Pending Explicit Approval | Finalize dynamic `import()` code splitting (zero exercise FSMs or static `@mediapipe/tasks-vision` in initial chunk), consolidate evidence video decoder, and record measured before/after bundle sizes, FPS, `meanInferenceMs`, `p95InferenceMs`, and heap stability on `i3-10110U` and Android Chrome. | `git revert <phase-9-commit>` (or `git switch main` pre-merge). |
| **10** | **Full UI/UX redesign** | Pending Explicit Approval | Deliver cohesive **ஒளிர் / OLIR** multi-exercise Protocol Hub, responsive live stage, cross-exercise Athlete Portfolio/Scorecard, and transparent rule-based Sports Discovery (`REQ-029` + badged sample mode) preserving Anek Latin/Tamil & exact branding. | `git revert <phase-10-commit>` (or `git switch main` pre-merge). |
| **11** | **Sarvam Tamil and English audio integration** | Pending Explicit Approval | Expand phrase catalog across Squat, Sit-up, and Vertical Jump (`bulbul:v4-flash`, `ta-IN` & `en-IN`), generate static offline MP3s via local CLI (`SARVAM_API_KEY` never committed/bundled), cache `/audio/**`, verify Airplane-Mode playback on Windows 10 & Android. | Remove/ignore generated MP3s (`AudioEngine` cleanly falls back to earcons + guarded `speechSynthesis` + captions) or `git revert <phase-11-commit>`. |
| **12** | **Complete regression and competition demo rehearsal** | Pending Explicit Approval | Feature freeze; full automated + physical-device regression across all validated exercises and offline Android PWA; rehearse 3-minute CODE-AI 7 live demo twice consecutively; save mandatory offline backup MP4. | Switch to a clean recovery branch from the last verified milestone tag (ultimately `squat-stable-e9c1b18`). |
