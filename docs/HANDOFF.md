# ஒளிர் (OLIR) — Conversation & Phase Handoff Record

**Last Updated:** 2026-12-19  
**Current Phase:** `Phase 1 Authorized — One-Day Competition Build Sprint`  
**Canonical Workspace:** `C:\dev\olir`  
**Workflow Mode:** One active developer, strictly sequential, zero parallel agents/subagents/swarms/worktrees.  
**Official Brand & Typography:** **ஒளிர்** (Tamil) / **OLIR** (English/Latin) · **Anek Tamil Variable** & **Anek Latin Variable** (bundled locally via Fontsource).  
**Verified CODE-AI 7 Rubric:** Live demo **30%** · Innovation & AI **20%** · Real-world impact **20%** · User experience **15%** · Pitch & teamwork **15%** · **3-minute pitch** · **Mandatory recorded backup demo** · Sunday afternoon (20 Dec 2026) demo-testing & rehearsal slot.  
**Git Baseline:** Branch `main` at initial commit `78c9471` (`AGENTS.md` and `docs/` currently untracked; **no Phase 1 code or dependency changes made**).

I have completed `docs/ROADMAP.md` (Phases 0–8, quota-conservation workflow, and 3-minute live demo plan) and am now finalizing `docs/HANDOFF.md` so any future sequential conversation can resume directly from repository docs.

---

## 1. Verified Environment & Repository State

- **OS:** Microsoft Windows 10 Pro (`10.0.19045`)
- **CPU:** `Intel(R) Core(TM) i3-10110U CPU @ 2.10GHz` (2 physical cores, 4 logical processors)
- **GPU:** `Intel(R) UHD Graphics` (driver `31.0.101.2127`, 1 GB shared adapter RAM reported)
- **RAM:** 8 GB (`8,198,876 KB` visible)
- **Tooling:** Node `v26.15.1`, npm `11.21.3`
- **Windows Installed SAPI Voices:** ONLY `Microsoft David Desktop (en-US)` and `Microsoft Zira Desktop (en-US)` (**zero native `ta-IN` Tamil voice installed on this laptop**)
- **Existing Scaffold (`package.json`):** `react@^19.3.1`, `react-dom@^19.3.1`, `vite@^8.4.3`, `typescript@~7.0.2`, `@vitejs/plugin-react@^6.3.1`, `@vitejs/devtools@^0.9.2` (`apply: 'serve'`), `oxlint@^1.97.0`
- **Verified npm Candidates (NOT yet installed):**
  - `@mediapipe/tasks-vision@1.5.0` (`Apache-2.0`, updated `2026-12-18`) — recommended.
  - `vitest@5.1.2` (`MIT`, Vite `^8.0.0` peer-compatible) — recommended for Phase 1.
  - `idb@8.0.4` (`ISC`) — recommended for Phase 2.
  - `vite-plugin-pwa@2.0.0` (`MIT`, Vite `^8.0.0` peer-compatible) — recommended for Phase 6A.
  - `@tensorflow-models/pose-detection@2.1.3` (`Apache-2.0`, stale since `2023-10-17`) — **rejected**.
- **Antigravity Model Configuration:** Orchestrator (`Gemini Carbon` planner + `Gemini Helium` executor, with `Neon`/`Hydrogen` alternatives subject to plan availability) verified for single sequential workspace use. External `npx impeccable` UI skill is not in the official Antigravity Marketplace; skipped in favor of CSS OKLCH tokens.

---

## 2. Phase 0 Deliverables Created

| Document | Purpose |
|---|---|
| `docs/PHASE_0_ARCHITECTURE.md` | Epistemic baseline, product definition/journeys, hardware-driven stack comparison, all 9 resource & licence audits, Mermaid component & Squat FSM diagrams, multi-signal squat validation, rule-based recommendations, privacy/offline/verification design, UX reference analysis & test plan. |
| `docs/REQUIREMENTS_TRACEABILITY.md` | Complete 49-requirement traceability matrix (`REQ-001`–`REQ-049`) with all 9 mandatory columns + Deferred & Time-Gated Register (0 requirements deleted). |
| `docs/RISK_REGISTER.md` | 16 project-specific risks (`RISK-01`–`RISK-16`) with severity, likelihood, concrete mitigations, validation methods, and escalation rules. |
| `docs/ROADMAP.md` | Phases 0–8 (incl. `6A` & `6B`), ~30h competition cut-line, Antigravity quota-conservation split, pre-demo `i3-10110U` checklist, 3-minute 8-proof live demo script, and backup MP4 protocol. |
| `docs/HANDOFF.md` | This continuity file. |

**Phase 0 Boundary Verification:** Zero edits made to `src/`, `public/`, `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig*.json`, `AGENTS.md`, or `docs/PRODUCT_BRIEF.md`. Zero packages installed.

---

## 3. Decisions Requiring Explicit User Approval Before Phase 1

- **D1 — Competition Core Scope & Time-Box Cut-Line:** Prioritize P0 Squat Engine + Phase 1B validation + P1 Workout UI, Tamil/English pre-cached voice, Monkeytype Rep Timeline, Athlete Scorecard, Rule-Based Sports Recommendations, Local-First IndexedDB/PWA (`Phase 6A`), and Live+Backup Demo (`Phase 8`). Strictly time-gate Vertical Jump (`Phase 7`) and remote Neon DB/Leaderboards (`Phase 6B`) behind ≥ 4h freeze margin.
- **D2 — Core Stack & Minimal Dependencies:** Keep React 19.3 + TS 7.0 + Vite 8.4 + Vanilla CSS OKLCH tokens. Approve installing only `@mediapipe/tasks-vision@1.5.0` and `vitest@5.1.2` in Phase 1 (`idb@8.0.4` in Phase 2; `vite-plugin-pwa@2.0.0` in Phase 6A), self-hosting MediaPipe WASM & `pose_landmarker_lite.task` in `public/mediapipe/`.
- **D3 — Multi-Signal Calibrated Squat FSM & Readiness Gate:** Approve 6-gate readiness check + 1 s standing median calibration + $D_{\text{vert}}$ & viewpoint-aware knee-angle dual depth gate + 1€ Filter + explicit `ACCEPTED_REP` vs `REJECTED_REP` vs `PAUSED_UNCERTAIN` separation.
- **D4 — Tamil/English Voice Strategy:** Approve pre-generating static Sarvam AI `bulbul:v4-flash` (`ta-IN` & `en-IN`) audio clips via standalone offline CLI script using user's `SARVAM_API_KEY` (never in client code), bundled locally with Web Audio earcons + guarded fallback (`voice.lang.startsWith('ta')`) + bilingual captions.
- **D5 — Physical Android Testing Route:** Approve USB `adb reverse tcp:4173 tcp:4173` (`http://localhost:4173` Secure Context) + pre-cached HTTPS preview deploy for wireless 2 m tests.
- **D6 — Git Baseline Milestone Commit:** Confirm whether to commit `AGENTS.md`, `docs/PRODUCT_BRIEF.md`, and the 5 Phase 0 docs once approved (leaving `src/` untouched until Phase 1).

---

## 4. Unresolved Questions & Known Unknowns

- **Q1:** Exact official CODE-AI 7 competition booklet mark weights per criterion, exact pitch + demo duration (e.g., 5 vs 7 min), and any mandatory submission URL / hosting rules?
- **Q2:** Will **this** laptop (`Intel Core i3-10110U`, 8 GB RAM, Windows 10 Pro) be the actual demo laptop on 20 December 2026? What model & Android version is the physical test phone?
- **Q3:** Is a `SARVAM_API_KEY` already available for the one-time local audio-pack generation script in Phase 3?
- **Q4:** Attempt optional remote Neon PostgreSQL sync (`Phase 6B`) if time remains after Phase 5, or keep competition day 100% local-first static/PWA so zero backend failure is possible?

---

## 5. Known Issues / Risks Carried Into Phase 1

- No OLIR accuracy, FPS, or latency metrics exist yet — **do not claim any until Phase 1B measures them on real consented video and hardware**.
- Windows 10 laptop lacks native `ta-IN` SAPI voice (`RISK-08`).
- `i3-10110U` (2C/4T, 8 GB RAM) requires `640×480 @ 30 fps`, `pose_landmarker_lite.task`, frame dedup, imperative canvas drawing, and closed IDE during live demo (`RISK-01`).

---

## 6. Next Steps (Only After User Approves D1–D6)

1. Optional: Commit Phase 0 documentation baseline if D6 is approved.
2. Begin **Phase 1**: install `@mediapipe/tasks-vision@1.5.0` and `vitest@5.1.2`; self-host WASM + `pose_landmarker_lite.task` in `public/mediapipe/`; implement `src/cv/`, `src/exercises/squat/`, `src/coaching/coachingArbiter.ts`, bare diagnostic webcam stage, and all 12 synthetic landmark unit tests.
3. Simultaneously (outside Antigravity, 0 quota): record 12–15 short consented squat validation clips and prepare ground-truth CSV for Phase 1B.

---

## 7. New-Conversation Startup Checklist (`docs/PRODUCT_BRIEF.md` Section 15)

Before editing any file in a new sequential Antigravity conversation:
1. Read `AGENTS.md`.
2. Read `docs/PRODUCT_BRIEF.md`.
3. Read `docs/PHASE_0_ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/REQUIREMENTS_TRACEABILITY.md`, `docs/RISK_REGISTER.md`, and this `docs/HANDOFF.md`.
4. Run `git status` and `git log -n 5 --oneline`.
5. Confirm the active phase, user-approved decisions, and acceptance criteria before editing.
