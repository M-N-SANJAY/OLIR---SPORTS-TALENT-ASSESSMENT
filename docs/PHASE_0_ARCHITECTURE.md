# ஒளிர் (OLIR) — Phase 0 Technical Architecture & Product Analysis

**Project:** ஒளிர் (OLIR) (CODE-AI 7 — Topic 01: Sports Talent Assessment / `SIH25073`)  
**Canonical Repository:** `C:\dev\olir`  
**Competition Date:** Sunday, 20 December 2026 (One-day build sprint; Sunday afternoon demo-testing & rehearsal slot)  
**Document Status:** `Phase 0 Approved — Moving Into Phase 1 One-Day Sprint Implementation`  
**Phase Boundary:** Research, product analysis, and architecture only. No application code, dependency installs, or folder scaffolding have been executed.

---

## 1. Epistemic Classification & Verified Baseline

Every claim in OLIR Phase 0 documentation is explicitly classified to prevent mixing verified evidence with unvalidated assumptions (`AGENTS.md` Rule 3).

| Category | Item | Details / Source |
|---|---|---|
| **Verified Fact** | Host Hardware (`C:\dev\olir`) | Windows 10 Pro (`10.0.19045`), `Intel(R) Core(TM) i3-10110U @ 2.10GHz` (**2 physical cores, 4 logical processors**), `Intel(R) UHD Graphics` (driver `31.0.101.2127`, 1 GB shared adapter RAM reported), **8 GB RAM** (`8,198,876 KB` visible). |
| **Verified Fact** | Host Runtime & Scaffold | Node `v26.15.1`, npm `11.21.3`. Git `main` at `78c9471` (`AGENTS.md` and `docs/` untracked). `package.json`: `react@^19.3.1`, `react-dom@^19.3.1`, `vite@^8.4.3`, `typescript@~7.0.2`, `@vitejs/plugin-react@^6.3.1`, `@vitejs/devtools@^0.9.2` (`apply: 'serve'`), `oxlint@^1.97.0`. Baseline `npm run lint` (0 errors, 0 warnings in 174 ms) and `npx tsc -b --noEmit` (exit 0) pass. |
| **Verified Fact** | Host OS TTS Voices | Windows SAPI installed voices: **only `Microsoft David Desktop (en-US)` and `Microsoft Zira Desktop (en-US)`**. **Zero native Tamil (`ta-IN`) OS voice is installed** on this machine. |
| **Verified Fact** | npm Compatibility (`2026-12-19`) | `@mediapipe/tasks-vision@1.5.0` (`Apache-2.0`, modified `2026-12-18`); `vitest@5.1.2` (`MIT`, Vite `^6.4.0 \|\| ^7.0.0 \|\| ^8.0.0`); `vite-plugin-pwa@2.0.0` (`MIT`, Vite `^3.1.0 \|\| ... \|\| ^8.0.0`); `idb@8.0.4` (`ISC`). `@tensorflow-models/pose-detection@2.1.3` (`Apache-2.0`) last modified `2023-10-17` (>3 years stale). |
| **Verified Fact** | Antigravity Model & Skill Check | Orchestrator supports a read-only Planner (`Gemini Carbon` or `Gemini Neon`) paired with a faster Executor (`Gemini Helium` or `Gemini Hydrogen`) inside one sequential session. `Impeccable` (`npx impeccable`) is an external third-party CLI, **not** in the official Antigravity Marketplace (`search_marketplace` returned 0 matching skills). |
| **Verified Fact** | Sarvam AI Bulbul Pricing & Specs | Primary docs (`sarvam.ai`): `bulbul:v4-flash` (latest, 200+ persona voices, published `< 250 ms` latency, `ta-IN` & `en-IN`, code-switching) at **₹2.00 per 1,000 characters** on Pay-As-You-Go Base Plan (`bulbul:v3`: ₹3.00 / 1,000 chars). Limits: 2,500 chars REST/WS, 3,500 chars HTTP stream. |
| **Verified Fact** | Supplied Repos & Licences | Inspected directly (see Section 5): `dimsedra/squat-counter` (`MIT`), `yakupzengin/fitness-trainer-pose-estimation` (`MIT`), `KurbanIntelligenceLab/streamdet` (`MIT`); `hammyasf.github.io/rep-counter.html`, `Hamza-Asif-ai/Squat-Detection-Rep-Counter`, `chenhaoxing/Awesome-AI-Generated-Video-Detection`, and Riccio's arXiv companion repo have **`NO_LICENSE`**. |
| **Recommendation** | Primary Architecture | Local-first React/TS/Vite PWA with `@mediapipe/tasks-vision@1.5.0` self-hosted in `public/mediapipe/`, multi-signal calibrated Squat FSM, zero raw-video storage default, pre-generated Sarvam Bulbul static audio pack, `idb` IndexedDB persistence, and `vitest` unit/regression testing. |
| **Verified Fact** | Official Identity & Typography | Product name is **ஒளிர் (OLIR)** (**ஒளிர்** in Tamil, **OLIR** in English/Latin). Mandatory typography: **Anek Tamil Variable** (`@fontsource-variable/anek-tamil@5.3.1`, `OFL-1.1`) for Tamil-script text and **Anek Latin Variable** (`@fontsource-variable/anek-latin@5.3.1`, `OFL-1.1`) for Latin-script text, bundled locally for offline reliability. |
| **Verified Fact** | Official CODE-AI 7 Rubric | Booklet weights: **Working live demo 30%**, **Innovation & AI 20%**, **Real-world impact 20%**, **User experience 15%**, **Pitch & teamwork 15%**; **3-minute pitch**; **mandatory recorded backup demo**; Sunday afternoon (20 Dec 2026) demo-testing & rehearsal slot. |
| **Recommendation** | Competition Cut-Line (One-Day Sprint) | Approximately **one day** remains before Sunday afternoon demo testing (replacing the earlier 30–36h budget). Prioritize: (1) Absolute Priority live squat vertical slice, (2) High Priority polished bilingual UI, voice fallback/Sarvam CLI hook, rep timeline, scorecard & IndexedDB persistence, (3) Stretch features (sports recommendations, extra exercises, leaderboards, Neon sync) strictly after repeated live validation. |
| **Assumption** | Squat FSM Thresholds | Initial numeric thresholds (e.g., `D_vert <= 0.22`, `theta_knee <= min(102°, theta_stand - 58°)`, `1€ Filter` params) are **starting engineering hypotheses** to be validated and tuned on consented real video in Phase 1B. No accuracy, FPS, or latency claims are made for OLIR yet. |
| **Assumption** | Judging Weighting | *(Superseded — verified official CODE-AI 7 rubric recorded above: 30/20/20/15/15.)* |
| **Resolved** | Sarvam Key & Demo Laptop | User has obtained a `SARVAM_API_KEY` (configured locally via env var, never pasted into Antigravity); audio generation will not delay core squat work. Primary target laptop confirmed as Windows 10 Pro `i3-10110U` / Intel UHD / 8 GB RAM. |

---

## 2. Competition Context: CODE-AI 7 & SIH25073

- **Verified Competition Identity (`docs/PRODUCT_BRIEF.md`):** CODE-AI 7 — Tamil Nadu State-Level AI Hackathon (20 December 2026), Topic 01 — Sports Talent Assessment (`SIH25073`).
- **Verified `SIH25073` Scope:** *AI-Powered Mobile Platform for Democratizing Sports Talent Assessment* (Ministry of Youth Affairs & Sports / Sports Authority of India). Aims to democratize grassroots assessment (squats, vertical jump, sit-ups, shuttle/short runs) using ordinary cameras, offline/low-bandwidth operation, objective scorecards, anti-manipulation verification, leaderboards, and sports suitability screening.
- **5 Official Judging Dimensions (Verified CODE-AI 7 Booklet):**
  1. **Working live demo — 30%** (highest priority: webcam squat assessment accepting valid reps and rejecting half squats; mandatory recorded backup demo).
  2. **Innovation & AI — 20%**.
  3. **Real-world impact — 20%** (rural/underserved Tamil Nadu, bilingual, offline-first).
  4. **User experience — 15%**.
  5. **Pitch & teamwork — 15%** (**3-minute pitch**).
- **Schedule Constraint:** Sunday afternoon (20 December 2026) demo-testing slot is reserved for testing the actual competition setup and rehearsing — NOT first-time debugging.

---

## 3. Product Definition, Target Users & Core Journeys (Deliverable A)

### 3.1 Five Product Pillars
1. **Measure** — On-device camera-based fitness and movement assessment (squat first; extensible to vertical jump, sit-ups, short run).
2. **Coach** — Clear, non-repetitive, priority-arbitrated Tamil & English visual + spoken feedback suppressed when tracking confidence is low.
3. **Understand** — Accurate session analytics excluding invalid reps from valid-rep averages, plus an interactive per-repetition timeline.
4. **Discover** — Transparent, rule-based sports suitability suggestions with explicit contributing evidence, uncertainty, and `"Insufficient Evidence"` guards.
5. **Showcase** — Polished athlete portfolios, player-card scorecards, and fair, protocol-matched leaderboards with strict privacy controls.

### 3.2 Target Personas & Usage Contexts
| Persona | Primary Context | Core Needs |
|---|---|---|
| **Rural / Underserved Athlete** | Budget Android Chrome, weak/intermittent 3G or offline, Tamil or English UI | Zero-cloud live assessment, spoken Tamil cues, local-first saving with clear sync states, no coaching jargon, inclusive thresholds. |
| **Student / College Athlete** | Laptop or Android browser, campus sports trials | Objective rep counting, repeatable session history, shareable scorecard clearly distinguishing measured vs self-reported data. |
| **Hackathon Judge / Evaluator** | Live demo on laptop webcam in variable hall lighting (`2.0 m` clearance, bystander traffic) | Fast startup, visible camera positioning guidance, unmistakable acceptance of full squats & rejection of half squats, honest labelling of sample data. |
| **Authorized Coach / Assessor** | P2 opt-in review flow on web browser | Review only explicitly consented sessions/recordings, transparent verification badges distinguishing technical dropouts from suspicious attempts. |

### 3.3 Five Core User Journeys
1. **Live Laptop-Webcam Squat Assessment (P0 Judge Demo Path):** Select language (`தமிழ் / English`) → Select Squat (Unlimited or Timed) → Camera permission request & graceful error handling if denied/busy → 6-gate Camera Readiness & positioning guidance → 1.0 s standing calibration → Live repetition assessment (valid count, rejected count with reason, low-confidence pause without penalty) → Finish → Immediate IndexedDB persistence (`LIVE_VERIFIED · Saved on device`).
2. **Tamil-First Offline Smartphone Workout & Later Sync (P1 Rural Path):** Open cached PWA offline on Android Chrome → Hear pre-cached Tamil instructions & coaching cues (with synchronized captions + earcon chimes) → Complete timed workout with spoken 5-second countdown → Session safely stored in IndexedDB with `SAVED_LOCAL` / `WAITING_TO_SYNC` state → Survives refresh or network drop; ready for P2 idempotent sync.
3. **Post-Workout Per-Repetition Analytics & Player-Card Portfolio (P1):** Review completed session metrics (valid reps, invalid reps, valid-only average duration, fastest/slowest rep, CV% consistency) → Inspect interactive Monkeytype-inspired Per-Repetition Timeline SVG → View/share Athlete Player Card clearly tagging measured results vs self-reported info vs sample data.
4. **Explainable Sports Discovery with Evidence Guardrails (P1):** Open Sports Discovery → If `< 5` valid reps (or only 1 exercise measured), see explicit `Insufficient Evidence` / `Preliminary Single-Dimension Exploration (1 of 5 attributes measured)` status → Optional toggle to view a clearly badged `SAMPLE MULTI-TEST PROFILE (Demo Illustration — Not Your Measured Data)` demonstrating multi-attribute rule reasoning across Squat + Vertical Jump + Short Run.
5. **Opt-In Consented Trainer Review & Protocol-Matched Leaderboard (P2):** Athlete explicitly consents to share metrics or an opt-in recording with an authorized coach → Coach reviews session status (`LIVE_VERIFIED` / `FLAGGED_FOR_REVIEW` / `TRAINER_REVIEWED`) → District/College leaderboard compares only matching protocol definitions and modes using privacy-safe display names.

### 3.4 Scope Tiers (Zero Deleted Requirements)
- **P0 — Critical Competition Core:** Camera permission/readiness, 6-gate positioning, MediaPipe PoseLandmarker, standing calibration, multi-signal Squat FSM, valid acceptance, half/quarter/incomplete-ascent rejection, anti-double-count/oscillation hysteresis, invalid-vs-tracking-failure separation, out-of-frame recovery, live HUD, Unlimited mode, Pause/Resume/Finish + `beforeunload` protection, zero-video local processing, gender/disability-neutral rules, Charcoal/Electric-Lime UX, Laptop + Android Chrome HTTPS readiness, 12-scenario synthetic tests, real-video FAR/FRR/FPS harness, rehearsed live + backup demo.
- **P1 — High-Value Differentiators (Post-P0 Stability):** Tamil & English UI + proper Tamil font stack, pre-generated Sarvam Bulbul static audio pack + safe fallback, Timed mode + spoken final-5s countdown, non-repetitive coaching arbiter, original SVG exercise demos, valid-only analytics + Monkeytype-inspired Rep Timeline, Athlete Portfolio & shareable Scorecard, transparent rule-based Sports Recommendations (with `Insufficient Evidence` + badged sample toggle), IndexedDB + Service Worker PWA offline caching, local sync/verification status badges. **Time-gated P1:** Vertical Jump assessment (attempt only after Phases 1–6A + Phase 8 freeze margin are safe).
- **P2 — Extended Platform (Retained in Traceability, Deferred Beyond Core Hackathon Cut-Line):** Sit-ups & Short Run modules, remote Neon PostgreSQL + Hono/Serverless sync & outbox retries, District/College leaderboards, trainer review workflow & opt-in consented recording storage (R2/S3), advanced replay checks & supplementary StreamDet research, dataset-validated ML sports recommendation research, adapted protocols (marked unvalidated until tested), broader achievement/motivation library.

---

## 4. Hardware-Driven Technology Stack Evaluation (Deliverable B)

### 4.1 Verified Host Constraints (`Intel i3-10110U` 2C/4T + `Intel UHD` + `8 GB RAM`)
The laptop environment has only **2 physical CPU cores** and **integrated UHD graphics** sharing 8 GB RAM:
1. **Capture Resolution Cap (`640×480 @ 30 fps`):** MediaPipe PoseLandmarker internally resizes input tensors to `256×256`. Capturing `1080p` (`1920×1080`) transfers ~9× more pixels per frame across integrated memory with zero pose-model benefit. Request `ideal: 640, height: 480, frameRate: { ideal: 30, max: 30 }`.
2. **Production Preview for Live Demo:** Always run `npm run build && npm run preview` (`http://localhost:4173`) with Antigravity IDE, background Electron apps, and extra Chrome tabs closed to eliminate `@vitejs/devtools`, HMR websocket, and React dev-mode overhead.
3. **Decouple Frame Loop from React Re-Renders:** Run `detectForVideo()` and `<canvas>` skeleton overlay drawing imperatively inside `requestVideoFrameCallback` (fallback: `requestAnimationFrame`), gated strictly by `video.currentTime !== lastVideoTime` (prevents duplicate inference when a 30 fps webcam runs on a 60 Hz display). Dispatch React state updates **only** on discrete FSM transitions, rep events, coaching cue changes, or throttled ~4 Hz readiness/meter updates.

### 4.2 Stack Selection & Alternatives Matrix
| Layer | Recommended Choice | Alternatives Evaluated & Reason Rejected | Justification |
|---|---|---|---|
| **UI Framework & Build** | Keep existing **React 19.3 + TypeScript 7.0 + Vite 8.4 + Vanilla CSS Custom Properties (OKLCH)** | Tailwind/MUI/Chakra (unnecessary dependency & bundle bloat); Next.js/SSR (unneeded for offline-first local CV PWA). | Zero new UI packages required; existing scaffold passes `oxlint` + `tsc -b`; full control over Tamil typography and crisp dark telemetry tokens. |
| **Pose Estimation** | **`@mediapipe/tasks-vision@1.5.0`** (`Apache-2.0`), self-hosted WASM + `pose_landmarker_lite.task` (~5.8 MB; `full` ~9.4 MB optional Phase 1B benchmark; `heavy` ~30 MB rejected for i3-10110U) | `@tensorflow-models/pose-detection@2.1.3` / MoveNet (stale since Oct 2023, 5 `@tensorflow/tfjs-*` peers, 17 2D keypoints only, no heels/toes or 3D metric `worldLandmarks`); Cloud Vision API (violates offline, latency, and privacy rules). | Actively maintained (`2026-12-18`), 33 landmarks incl. hips/knees/ankles/heels/toes + metric `worldLandmarks`, GPU/CPU delegates, runs 100% locally in browser. |
| **Inference Threading** | Modular **`PoseProvider` interface**; Phase 1 baseline: **direct main-thread `<video>` WebGL texture upload**; Phase 1B optional benchmark: `OffscreenCanvas`/`ImageBitmap` **Web Worker** (strict `inFlight` backpressure + mandatory `imageBitmap.close()`). | Mandatory Web Worker day-1 (adds `ImageBitmap` copy cost, Android WebGL worker driver quirks, and Emscripten `document is not defined` bundling friction on Vite 8). | Benchmark-driven decision: adopt Worker only if real measurements on i3-10110U and Android prove better UI responsiveness/frame times. |
| **Charts / Rep Timeline** | **Custom lightweight SVG + accessible HTML tooltip** (`0 KB` external dependency) | Recharts / Chart.js (`~150 KB+` bundle, heavier React reconciliation, less tailored to dual valid/rejected rep glyphs). | Full control over Monkeytype-style clarity, keyboard/touch accessibility, Electric-Lime/Amber encoding, and zero bundle bloat. |
| **Local Storage & Offline PWA** | **`idb@8.0.4`** (`ISC`, ~1.2 KB) + **`vite-plugin-pwa@2.0.0`** (`MIT`, Workbox) | `localStorage` (5 MB sync cap, blocks main thread, poor relational queries); hand-rolled Service Worker (error-prone precache hashing); uncached CDN assets (fails offline). | Both verified compatible with Vite `8.4.3`. Precaches app shell, `.wasm`, `pose_landmarker_lite.task`, fonts, and audio clips for true Airplane-Mode execution. |
| **Testing** | **`vitest@5.1.2`** (`MIT`, Vite 8 peer-compatible) + headless batch evaluation harness | Jest (poor ESM/Vite 8 ergonomics); manual webcam-only testing (non-reproducible). | Deterministic CI-fast unit testing for synthetic landmarks, FSM transitions, analytics math, and recommendation rules. |
| **Tamil & English Voice** | **Pre-generated static Sarvam AI `bulbul:v4-flash` (`ta-IN` & `en-IN`) audio pack** (~40 phrases via offline CLI script) + Web Audio earcons + guarded `speechSynthesis` fallback (`voice.lang.startsWith('ta')`) + captions | Live client-side Sarvam API call (exposes `SARVAM_API_KEY`, adds network dependency); unguarded Web Speech API (fails silently/garbles on this Windows 10 laptop, which has zero Tamil voices). | `< 600 KB` total local Opus/MP3 pack (estimated ~₹5 one-time generation cost for ~40 short phrases at ₹2/1,000 chars); instant offline playback, zero secrets in client code. |
| **UI Design Tooling** | Manual OKLCH anti-"AI-slop" token system in CSS | Installing third-party `npx impeccable` CLI (not in official Antigravity Marketplace; adds external dependency/quota risk). | Preserves clean repo while applying disciplined sports-telemetry art direction. |
| **Cloud Backend (P2 Only)** | Thin serverless TypeScript API (Hono / Cloudflare Workers or Vercel Functions) + **Neon Serverless PostgreSQL** + **Cloudflare R2 / S3** presigned private storage (ONLY for consented P2 recordings) | Flask MJPEG server (violates offline/browser-local CV rule); Firebase lock-in for relational protocol-matched leaderboards. | Zero runtime coupling to P0/P1 live assessment; server-only `DATABASE_URL` and object-storage secrets. |

---

## 5. Audit of Supplied Research Resources & Licences (`PRODUCT_BRIEF.md` Section 10)

All 9 resources were inspected directly from primary sources (`2026-12-19`).

| # | Resource | Verified Licence | Technical Findings | OLIR Classification & Legal Boundary |
|---|---|---|---|---|
| 1 | `https://hammyasf.github.io/rep-counter.html` (`hammyasf/hammyasf.github.io`, Harman Kamboj) | **`NO_LICENSE`** (`© 2026 Harman Kamboj`) | Single-page browser MediaPipe `@mediapipe/tasks-vision@0.10.14`; 2D `(x, y)` joint angle only; hardcoded `top: 160°, bottom: 100°`; no standing calibration; no partial-rep counter; CDN-only WASM/model loading (fails cold offline). | **Contrast & UX learning ONLY. Strictly NO code or asset reuse.** |
| 2 | `https://github.com/dimsedra/squat-counter` (`v0.1.0`, updated Jul 2026) | **`MIT License`** | Browser MediaPipe JS + Python FSM (`STANDING → DESCENDING → BOTTOM → ASCENDING → STANDING`). Uses `worldLandmarks` `(x, y)` ignoring noisy `z`; median standing calibration; hysteresis (`depth=100°, full=90°, standing_margin=10°, entry/bottom_hysteresis=5°`); visibility pause hysteresis (`0.5 / +0.1`); bilateral leg selection (`25°` max disagreement, `0.15` switch margin); batch CSV schema (`ok / uncalibrated / no_pose / error`). Known limitation: pure 2D `(x, y)` interior angle suffers foreshortening singularity in pure frontal (`0°`) views. | **Permissive (`MIT`).** Engineering reference for bilateral leg hysteresis, standing median calibration, visibility-pause hysteresis, and batch audit CSV schema. Clean TypeScript implementation upgraded with frontal-safe `D_vert`. |
| 3 | `https://github.com/Hamza-Asif-ai/Squat-Detection-Rep-Counter` (updated Aug 2026) | **`NO_LICENSE`** (All Rights Reserved) | Offline Google Colab notebook (`Python + OpenCV + MediaPipe + SciPy`). Non-causal Savitzky-Golay filter + hardcoded `110° / 150°` hysteresis; offline upload only; unilateral landmark risk. | **Technical learning ONLY. Strictly NO code reuse.** Illustrates why non-causal Savitzky-Golay (requires future frames / adds lag) and uncalibrated thresholds hurt live coaching. |
| 4 | `https://github.com/yakupzengin/fitness-trainer-pose-estimation` (updated Nov 2026) | **`MIT License`** | Python Flask server streaming MJPEG over HTTP/WS; YAML-driven declarative exercise configs (`BaseExercise` FSM, 18 exercises, 0–100 form grading). | **Permissive (`MIT`) architectural inspiration ONLY.** Reject Flask MJPEG server streaming; adopt typed declarative `ExerciseProtocolConfig` descriptors in TypeScript. |
| 5 | `https://arxiv.org/html/2411.11548v1` (Riccardo Riccio) + companion GitHub repo | Academic paper; repo has **`NO_LICENSE`** | MediaPipe `(x, y, z)` + joint angles over 30-frame windows fed into a **BiLSTM** to auto-classify 4 exercises (squat, push-up, shoulder press, bicep curl), then uses geometric angle thresholds/FSM to count reps. | **Academic reference ONLY (NO code copy).** Confirms neural classifiers still rely on deterministic FSMs for rep counting. Since OLIR users select an exercise protocol beforehand (needing exercise-specific camera guidance), BiLSTM adds latency/weight with zero Phase 1 value. |
| 6 | `https://github.com/chenhaoxing/Awesome-AI-Generated-Video-Detection` (updated Nov 2026) | **`NO_LICENSE`** | Curated bibliography of AI-generated video detection papers. | **Bibliography reference ONLY** for P2 supplementary integrity survey. |
| 7 | `https://github.com/KurbanIntelligenceLab/streamdet` (AAAI 2027, updated Dec 2026) | **`MIT License`** | Anytime detector of **AI-generated synthetic videos** (CogVideo, Pika, SVD, etc.) from H.264 GOP motion vectors (16-frame chunks via `ffmpeg`/`av`, Python 3.12), escalating 16% of uncertain clips to GPU (`torch cu126`, CLIP ViT-B/32, ReStraV, Qwen-VL). Published CPU codec stage alone: **0.68 decision accuracy (0.61 full-clip AUC)**. | **Explicitly REJECTED for live squat validation & P0/P1; P2 async server research ONLY.** Reasons: (1) detects diffusion video, not half-squats/replays; (2) needs H.264 bitstreams, not raw `getUserMedia` frames; (3) needs Python 3.12 + FFmpeg + PyTorch CUDA; (4) 68% CPU accuracy risks falsely flagging real athletes (`AGENTS.md` Rule 5). |
| 8 | `https://www.firefly.fitness/` | Proprietary commercial product | Camera-first AI coaching UI: uncluttered stage, Green/Yellow/Red semantic posture/ROM feedback, strict rep accountability (incomplete reps never increment valid count), 100% on-device frame processing, 3D stick-figure post-workout replay. | **UX & interaction inspiration ONLY. Strictly NO branding, copy, or asset reuse.** |
| 9 | `https://www.sarvam.ai/` (Sarvam AI Bulbul TTS) | Commercial API TOS | `bulbul:v4-flash` (200+ voices, `< 250 ms` published latency, `ta-IN` & `en-IN`, code-switching, ₹2.00 / 1,000 chars PAYG; `bulbul:v3`: ₹3.00 / 1,000 chars). 2,500 char REST/WS limit. | **Approved TTS provider via offline/build-time pre-generated audio pack + optional server-proxied endpoint.** Keep `SARVAM_API_KEY` strictly server/CLI-side. |

---

## 6. System & Module Architecture (Deliverable B)

### 6.1 Component & Data-Flow Architecture
```mermaid
flowchart TD
    subgraph BrowserDevice["Browser Device (100% Local & Offline-Capable)"]
        CAM["CameraCaptureService (getUserMedia 640x480@30fps)"]
        POSE["PoseProvider (@mediapipe/tasks-vision 1.5.0 WASM/WebGL)"]
        FEAT["FeatureExtractor (Bilateral Fusion, 1-Euro Filter, D_vert, Angle)"]
        GATE["ReadinessAndCalibrationGate (6 Checks + 1s Median Baseline)"]
        FSM["ExerciseProtocolEngine (SquatStateMachine; Future Protocols)"]
        COACH["CoachingArbiter (Priority Queue, Cooldowns, Low-Conf Suppress)"]
        AUDIO["AudioEngine (Pre-cached Sarvam ta/en, Earcons, Guarded Web Speech)"]
        HUD["Imperative Canvas Overlay + Decoupled React HUD"]
        CONT["SessionContinuityMonitor (Monotonic Clock, Track ID, Visibility)"]
        SM["SessionManager (Draft Checkpoint + beforeunload Guard)"]
        IDB["IndexedDB Store (idb: Profiles, Sessions, Reps, Outbox)"]
        AN["AnalyticsAndTimelineEngine (Valid-Only Stats + SVG Model)"]
        REC["SportsRecommendationEngine (Transparent Rule Matrix)"]
    end

    subgraph OptionalCloud["Optional Cloud Layer (P2 Only — Never Required Live)"]
        OUTBOX["SyncOutboxService (UUIDv4 Idempotency, Retry)"]
        API["Serverless API (Hono / Workers) + Auth"]
        DB["Neon PostgreSQL (Protocol-Matched Leaderboards)"]
        OBJ["Private Object Storage (R2/S3 Opt-In Consented Video Only)"]
    end

    CAM -->|"video frames (RAM only, discarded post-inference)"| POSE
    POSE -->|"33 landmarks + worldLandmarks + visibility"| FEAT
    FEAT --> GATE
    GATE -->|"ready + baseline"| FSM
    GATE -->|"guidance cue"| COACH
    FSM -->|"discrete state & rep events"| COACH
    FSM -->|"valid/rejected/paused events"| SM
    CONT -->|"continuity signals"| SM
    COACH --> AUDIO
    COACH --> HUD
    POSE -->|"landmarks (30fps imperative)"| HUD
    SM --> IDB
    IDB --> AN
    AN --> REC
    IDB -.->|"P2 async sync"| OUTBOX
    OUTBOX -.->|"HTTPS JSON (no raw video)"| API
    API -.-> DB
    API -.->|"explicit opt-in consent only"| OBJ
```

### 6.2 Proposed Directory Blueprint (NOT Created in Phase 0)
```text
src/
  cv/               # poseProvider.ts, featureExtractor.ts, oneEuroFilter.ts, cameraReadiness.ts
  exercises/        # types.ts, squat/squatProtocol.ts, squat/squatStateMachine.ts
                    # (future: verticalJump/, situp/, shortRun/)
  coaching/         # coachingArbiter.ts, phraseCatalog.ts, audioEngine.ts
  analytics/        # sessionMetrics.ts, repTimelineModel.ts
  recommendations/  # sportRules.ts, recommendationEngine.ts
  storage/          # db.ts, sessionRepository.ts, syncOutbox.ts
  integrity/        # sessionContinuity.ts, verificationStatus.ts
  i18n/             # types.ts, en.ts, ta.ts
  ui/               # design tokens, camera stage HUD, SVG rep timeline, player card, screens
tests/
  synthetic/        # deterministic landmark sequence generators (12 required scenarios)
  fixtures/         # labelled regression JSON schemas (no unconsented raw video in Git)
  squatStateMachine.test.ts
  analytics.test.ts
  recommendationEngine.test.ts
```

### 6.3 API & Protocol Boundaries (P2 Cloud Contract)
- **Live Assessment:** Zero network calls.
- **Audio Generation Script (Build/Dev CLI outside `src/`):** Reads `SARVAM_API_KEY` from local env, writes static compressed audio assets into `public/audio/{ta,en}/<phrase_id>.mp3` (never bundled with keys).
- **Future P2 Serverless API Boundaries (proposed):**
  - `POST /api/v1/sessions/sync` — Idempotent upsert keyed by client UUIDv4 `sessionId`; accepts derived metrics + verification metadata only (never raw video).
  - `GET /api/v1/leaderboards?exercise=squat&mode=timed_60&scope=district&region=...` — Strictly filters by identical `protocolVersion`, `mode`, and compatible category; returns privacy-safe display names only.
  - `POST /api/v1/consent/video-upload-url` — Issued only after explicit, logged athlete consent for a specific trainer review; short-lived presigned private upload URL.

---

## 7. Squat Validation Methodology & Temporal State Machine (Deliverable C — Highest Priority)

### 7.1 Why Naive Single 2D Knee-Angle Thresholds Fail
1. **Frontal (`0°`) Foreshortening Singularity:** In a head-on webcam view, `hip.x ≈ knee.x` and near parallel depth `hip.y ≈ knee.y`, causing 2D `(x, y)` interior knee-angle vectors to collapse noisily.
2. **Side-View (`90°`) Occlusion:** The near leg obscures far-leg hip/knee/ankle landmarks, corrupting blind left+right averaging.
3. **Fixed Low-Pass / Non-Causal Smoothing Lag:** Wide Savitzky-Golay windows require future frames (unsuitable for live feedback) and clip brief bottom turnarounds, causing false rejections of valid fast squats.
4. **Uncalibrated Proportions & Distance Drift:** Hardcoded pixel heights or universal angles penalize varying limb proportions, camera tilt, and body shapes.

### 7.2 Multi-Signal Feature Extraction (Phase 1 Hypotheses — Tune in Phase 1B)
1. **Adaptive Bilateral Leg Selection:**
   - Left leg `(23, 25, 27)` + shoulder `11`; Right leg `(24, 26, 28)` + shoulder `12`.
   - Require per-landmark `visibility >= 0.55` on at least one full leg + ipsilateral shoulder (pause hysteresis: drop to paused at `<= 0.45`, resume at `>= 0.60`).
   - Fuse both legs **only** when both pass visibility and agree within `25°`. Otherwise lock to the higher-visibility leg with a `0.15` visibility switch-hysteresis margin.
2. **Velocity-Adaptive 1€ Filter:**
   - Initial parameters: `minCutoff = 1.2 Hz`, `beta = 0.03`, `dCutoff = 1.0 Hz` (causal, zero lookahead lag). Suppresses micro-jitter while standing/holding bottom, yet opens bandwidth during rapid descents/ascents to preserve peak depth.
3. **Calibrated Vertical Hip-to-Knee Descent Ratio ($D_{\text{vert}}$):**
   $$D_{\text{vert}}(t) = \frac{y_{\text{knee}}(t) - y_{\text{hip}}(t)}{H_{\text{stand}} \cdot \bigl(L_{\text{shin}}(t) / L_{\text{shin,stand}}\bigr)}$$
   - Here $H_{\text{stand}}$ is the calibrated upright `y_knee - y_hip` span and $L_{\text{shin}}$ is the calibrated knee-to-ankle length compensating for mild camera distance drift. Works across frontal (`0°`), diagonal (`30°–60°`, recommended), and side (`90°`) views (`~1.0` standing, `~0.0` hip crease level with knee).
4. **Viewpoint-Aware Knee Flexion Angle ($\theta_{\text{knee}}$):**
   - Diagonal/side views: metric `worldLandmarks` `(x, y)` interior hip–knee–ankle angle (ignoring noisy `z`).
   - Frontal view detected (`|leftHip.x - rightHip.x| / torsoLength > 0.38`): blend with dampened 3D `worldLandmarks` `(x, y, 0.5z)` to avoid 2D vector collapse while containing `z` jitter.
5. **Posture Plausibility & Anti-Collapse Gate:**
   - Require `y_shoulder < y_hip + margin` (rejects bending to tie shoes / pick up objects) and vertical/horizontal ankle anchoring (rejects jumping or walking across frame).

### 7.3 Six-Gate Pre-Session Camera Readiness Check
Counting is strictly **blocked** until all 6 gates pass:
1. `PERSON_DETECTED` — At least 1 foreground pose present.
2. `FULL_BODY_FRAMED` — Required shoulder, hip, knee, and ankle landmarks within `[0.04, 0.96]` normalized frame bounds.
3. `DISTANCE_OK` — Apparent head-to-ankle/shoulder-to-ankle body height ratio within `0.38..0.82` of frame height.
4. `CONFIDENCE_AND_LIGHTING_OK` — Primary side visibility `>= 0.60` + sampled canvas luma floor check (no severe silhouette/darkness).
5. `VIEWPOINT_SUITABLE` — Upright standing posture confirmed; gentle guidance recommends `30°–60°` diagonal stance for optimal tracking.
6. `SINGLE_ATHLETE_FOREGROUND` — Locks onto the dominant foreground athlete ROI; pauses with clear guidance only if a second comparable-scale person (`> 50%` athlete height) overlaps the active ROI, ignoring distant hackathon-hall bystanders (`< 40%` height scale).

### 7.4 Temporal Squat State Machine
```mermaid
stateDiagram-v2
    [*] --> UNREADY
    UNREADY --> CALIBRATING: All 6 readiness gates pass
    CALIBRATING --> UNREADY: Gate fails before 1.0s
    CALIBRATING --> READY_STANDING: 25-30 upright frames (median baseline locked)

    READY_STANDING --> DESCENDING: theta drop >= 18 deg AND D_vert <= 0.82
    DESCENDING --> BOTTOM_VALIDATED: D_vert <= 0.22 AND theta <= min(102, stand-58) for >= 2 frames
    DESCENDING --> ASCENDING: Reversal (+8 deg or +0.10 D_vert) without bottom
    BOTTOM_VALIDATED --> ASCENDING: Reversal (+8 deg or +0.10 D_vert) above min
    ASCENDING --> COMPLETION_VALIDATION: theta >= stand-12 AND D_vert >= 0.88 for >= 2 frames
    ASCENDING --> DESCENDING: Re-descends before standing (log INCOMPLETE_ASCENT)

    COMPLETION_VALIDATION --> ACCEPTED_REP: Bottom validated + 0.80s <= T <= 12.0s + cooldown >= 250ms
    COMPLETION_VALIDATION --> REJECTED_REP: Shallow depth OR T < 0.80s
    ACCEPTED_REP --> READY_STANDING: Increment validReps
    REJECTED_REP --> READY_STANDING: Increment invalidReps + emit specific reason

    READY_STANDING --> PAUSED_UNCERTAIN: visibility <= 0.45
    DESCENDING --> PAUSED_UNCERTAIN: visibility <= 0.45
    BOTTOM_VALIDATED --> PAUSED_UNCERTAIN: visibility <= 0.45
    ASCENDING --> PAUSED_UNCERTAIN: visibility <= 0.45
    PAUSED_UNCERTAIN --> READY_STANDING: Dropout > 400ms (abort cycle UNSCORED)
    PAUSED_UNCERTAIN --> DESCENDING: Resume <= 400ms & visibility >= 0.60
```

- **Depth Labels:** `parallel` (`D_vert <= 0.22`, $\theta_{\text{knee}} \le 102^\circ$); `below_parallel` (`D_vert <= 0.05`, $\theta_{\text{knee}} < 90^\circ$).
- **Explicit Outcome Taxonomy:**
  - `ACCEPTED_REP` → increments `validReps`; records duration, min angle, min $D_{\text{vert}}$, depth tier, timestamp.
  - `REJECTED_REP` → increments `invalidReps` **only** (never included in valid-rep averages); tagged `INSUFFICIENT_DEPTH_QUARTER`, `INSUFFICIENT_DEPTH_HALF`, `INCOMPLETE_ASCENT` (also catches bottom-bounce double-counts), or `TOO_FAST_OSCILLATION`.
  - `UNSCORED_TRACKING_LOSS` (dropout `> 400 ms`) → aborts in-flight cycle cleanly; **never** increments `validReps` or penalizes `invalidReps`.
- **Modularity Rule:** All numeric thresholds reside in a declarative `SquatProtocolConfig` descriptor (`src/exercises/squat/squatProtocol.ts`) for easy evidence-based tuning and clean separation from future exercises (Vertical Jump, Sit-ups, Short Run).

---

## 8. Explainable Sports Recommendation Methodology (Deliverable C)

Initial OLIR versions strictly use a **transparent, deterministic rule-based scoring engine** (no unvalidated black-box ML talent predictions):
- **5 Physical Attribute Dimensions:**
  1. Lower-Body Muscular Endurance (timed squat valid volume & sustained pace).
  2. Movement Control & Tempo Consistency (valid-rep duration CV% & depth repeatability).
  3. Explosive Lower-Body Power (Vertical Jump — when measured).
  4. Core Muscular Endurance (Sit-ups — when measured).
  5. Short-Distance Acceleration / Agility (Short Run — when measured).
- **Mandatory Guardrails:**
  - Zero gender or disability modifiers in thresholds, attribute scores, or sport mappings.
  - Compare only identical protocols, durations, and modes.
  - **Evidence Sufficiency Gate:** Return `INSUFFICIENT_EVIDENCE` when `< 5` valid reps exist in an untimed session; label single-exercise outputs `"Preliminary Single-Dimension Exploration (1 of 5 attributes measured)"`.
  - Show **contributing measurements**, **plain-language rationale (TA/EN)**, and **uncertainty/limitations** on every sport card.
  - Include an explicit, unmistakably badged **`SAMPLE MULTI-TEST PROFILE (Demo Illustration — Not Your Measured Data)`** toggle so judges can inspect multi-exercise rule logic honestly without fabricating measured athlete results.
- **Non-Medical Framing:** Never diagnose injuries, claim medical-grade accuracy, or predict future competitive selection.

---

## 9. Privacy, Local-First Persistence, Sync & Assessment Integrity

### 9.1 IndexedDB Schema (`idb@8.0.4`, Version 1)
- `athleteProfiles` — minimal user-chosen profile (`profileId`, `displayName`, `language`, optional athlete-entered bio/district/college; disability disclosure never mandatory).
- `workoutSessions` — `sessionId` (UUIDv4), `profileId`, `exerciseId`, `protocolVersion`, `mode`, `durationSec`, `startedAt`, `endedAt`, `validReps`, `invalidReps`, `unscoredInterruptions`, `verificationStatus`, `syncState`, `dataProvenance` (`MEASURED` | `SAMPLE_DEMO`), `summaryMetrics`.
- `repEvents` — indexed by `sessionId`: `seq`, `outcome`, `reasonCode`, `depthTier`, `durationMs`, `minAngleDeg`, `minDescentRatio`, `timestampMs`.
- `syncOutbox` — `outboxId`, `sessionId`, `payloadVersion`, `attempts`, `lastError`, `nextRetryAt`.
- `appSettings` — language preference, audio enabled/muted, reduced motion, theme.

### 9.2 Zero-Video Privacy Default & Sync States
- **Raw Video:** Processed strictly in transient RAM; **zero video recording, storage, or upload** in P0/P1 (`< 50 KB` derived session metrics per workout). Explicit opt-in consent & short-lived access controls required before any P2 trainer video upload.
- **Data Deletion:** Clear `"Delete All Local Data"` control purging IndexedDB records immediately.
- **Sync States:** `SAVED_LOCAL` → `WAITING_TO_SYNC` → `SYNCING` → `SYNCED` / `SYNC_FAILED` (exponential backoff retry; client-authoritative immutable completed workouts keyed by UUIDv4 idempotency).
- **Mid-Session Safety:** `beforeunload` confirmation + periodic IndexedDB draft checkpoint prevents accidental `F5`/navigation loss.

### 9.3 5-State Verification Taxonomy (Non-Accusatory)
1. `LIVE_VERIFIED` — Captured live in-session with continuous camera stream ID and monotonic clock consistency (`performance.now()` vs `Date.now()`).
2. `LOCAL_RECORDED_AWAITING_SYNC` — Completed offline locally; awaiting P2 server sync.
3. `TRAINER_REVIEWED` — Explicitly reviewed by an authorized coach (P2).
4. `UNVERIFIED_UPLOAD` — Future file-upload path without live camera provenance (P2).
5. `FLAGGED_FOR_REVIEW` — Continuity anomaly detected (e.g., abnormal tab-switch frequency or severe clock mismatch) requiring human review — **never** labelled "cheat/fraud". Hardware failures, low light, tracking loss, and network drops are **never** treated as fraud.

---

## 10. UX, Visual Direction, Bilingual & Reference Analysis (Deliverable D)

### 10.1 Reference Analysis (Learning Only — Zero Copied Branding/Assets)
- **Firefly Fitness (`firefly.fitness`):** Adopted concepts — camera-dominant viewport with minimal chrome; immediate Green/Amber/Red semantic state cues; strict accountability (incomplete reps never increment valid total); explicit local-privacy assurance badge.
- **Monkeytype (performance graph interaction):** Adopted concepts — uncluttered dark high-contrast chart canvas; repetition sequence (X-axis) vs duration in seconds (Y-axis) curve; visually distinct scatter markers for rejected reps and tempo outliers; interactive hover/tap tooltips detailing exact rep reason, duration, and depth tier.

### 10.2 Sports-Performance Design System Tokens (OKLCH Direction)
- **Surfaces (Dark-first telemetry foundation):** Charcoal Canvas `#0E1013` (`oklch(0.17 0.01 260)`), Graphite Card `#181C22`, Subtle Hairline `#262C36`. Light mode considered as an optional post-P1 accessibility enhancement.
- **Accents & Semantics:** Electric Lime `#C8FF2E` (primary CTA & valid rep confirmation — restrained use), Text Primary `#F3F5F7`, Text Muted `#9BA4B0`, Caution Amber `#FFB020` (half/partial rep & framing guidance), Error Coral `#FF4D4D` (blocked readiness / camera error), Neutral Cyan/Slate `#5CC8FF` (paused tracking — visually distinct from athlete error).
- **Anti-"AI-Slop" Rules:** No purple/blue gradients, no glassmorphism overlays blocking the athlete, no equal-weight card clutter, tabular numerals (`font-variant-numeric: tabular-nums`) on rep counters and timers.
- **Tamil & English Typography (Mandatory):** `'Anek Latin Variable', 'Anek Tamil Variable', system-ui, sans-serif` when English is active and `'Anek Tamil Variable', 'Anek Latin Variable', 'Nirmala UI', system-ui, sans-serif` (`line-height: 1.62`) when Tamil is active — locally bundled via `@fontsource-variable/anek-latin@5.3.1` and `@fontsource-variable/anek-tamil@5.3.1` for 100% offline rendering; strict `>= 48 px` minimum touch targets on mobile.

### 10.3 Screen Inventory & Navigation (6 Core Views)
1. **Home / Protocol Hub** — Language switcher (`தமிழ் / English`), privacy badge, primary Squat Assessment launcher, protocol status cards (Vertical Jump/Sit-ups/Short Run clearly marked coming/beta where unimplemented), quick links to History/Portfolio/Sports Discovery.
2. **Camera Setup & Readiness Stage** — Live mirrored preview, original bilingual SVG side/diagonal stance guide, 6-gate checklist chips (Green/Amber/Coral), live calibration countdown ring.
3. **Live Workout Stage** — Full-bleed uncluttered video + imperative skeleton canvas, large tabular valid count, subtle rejected pill, real-time ROM gauge, concise bilingual coaching banner + audio mute toggle, Pause/Resume/Finish controls, remaining timer (Timed mode).
4. **Session Summary & Per-Repetition Timeline** — Valid-only stats strip, interactive Monkeytype-inspired SVG rep timeline with hover/tap detail drawer, verification + sync badges, direct links to Scorecard & Sports Discovery.
5. **Athlete Portfolio & Shareable Scorecard** — Player-card visual layout, athlete-selected profile info, personal records, session history, provenance tags (`MEASURED` vs `SELF-REPORTED` vs `SAMPLE DEMO`), local data export/delete.
6. **Sports Discovery & Leaderboards** — Explainable rule cards, `Insufficient Evidence` state, clearly badged `Sample Multi-Test Profile` toggle, P2 Leaderboard preview slot (explicitly labelled deferred/local-only until protocol-matched backend ships).

---

## 11. Test Strategy, Evaluation Metrics & Physical Device Plan

### 11.1 12-Scenario Synthetic Landmark Matrix (`vitest` — Phase 1)
1. Complete valid parallel squats (diagonal & frontal views).
2. Half squats (`D_vert ≈ 0.45`, `theta ≈ 125°` → rejected `INSUFFICIENT_DEPTH_HALF`).
3. Quarter squats (`D_vert ≈ 0.70`, `theta ≈ 145°` → rejected `INSUFFICIENT_DEPTH_QUARTER`).
4. Partial descent returned upright (never counted).
5. Incomplete ascent / bottom-bounce double-dip (logs `INCOMPLETE_ASCENT`, zero double-count).
6. Rapid oscillation jitter around thresholds (hysteresis + `0.80 s` min duration reject).
7. Short tracking blackout (`<= 400 ms` bridges) & long blackout (`> 400 ms` aborts as `UNSCORED_TRACKING_LOSS`).
8. Athlete moving out of frame (pauses cleanly, recovers on re-entry without false count).
9. Slow (`6.0 s`) and fast (`0.95 s`) valid reps (accepted via 1€ Filter).
10. Simulated varying limb proportions & camera heights (calibration adapts).
11. Simulated single-leg occlusion / `90°` side view (switches to visible leg with `0.15` hysteresis).
12. Foreground ROI with distant background bystander (`< 40%` height ignored) vs overlapping second athlete (`> 50%` height pauses).

### 11.2 Real-Video Validation Metrics (Phase 1B — Measure Before Claiming)
- **Exact Rep-Count Accuracy** = `1 - |valid_pred - valid_gt| / max(1, valid_gt)` (and per-clip exact-match rate).
- **False Acceptance Rate (FAR)** = `incorrectly_accepted_invalid_attempts / total_invalid_attempts`.
- **False Rejection Rate (FRR)** = `incorrectly_rejected_valid_reps / total_valid_reps`.
- **Tracking Availability (%)** = `usable_pose_frames / total_evaluated_frames * 100`.
- **Inference Frame Time (ms)** — Mean & P95 per frame on `i3-10110U` Chrome and physical Android Chrome.
- **End-to-End Feedback Latency (ms)** — Frame arrival to visual cue/audio trigger.
- **Recovery Time (ms)** — Re-entering frame to returning `READY_STANDING`.

### 11.3 Physical Android HTTPS Testing Strategy
Browser `navigator.mediaDevices.getUserMedia` requires a W3C **Secure Context** (`https://` or `localhost`); plain LAN `http://192.168.x.x` blocks camera access.
1. **Primary Route (Offline + Instant):** USB debugging + `adb reverse tcp:4173 tcp:4173` → open `http://localhost:4173` in Android Chrome (true Secure Context, zero TLS warnings, works offline).
2. **Wireless 2 m Stand-Back Route:** Pre-cached HTTPS static preview deployment (Cloudflare Pages / Vercel / GitHub Pages) OR local `mkcert` trusted LAN HTTPS cert.
3. **Minimum Test Checklist:** Laptop Chrome built-in webcam; Physical Android Chrome real camera; Permission denied → restored; Camera already in use by another app; Mid-session refresh/navigation; Poor lighting & tight angle; Airplane Mode / network drop & recovery.
