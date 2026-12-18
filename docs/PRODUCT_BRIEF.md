# OLIR --- Product Brief

## Authoritative product vision, requirements, constraints and quality standards

**Project:** OLIR\
**Competition:** CODE-AI 7 --- Tamil Nadu State-Level AI Hackathon\
**Selected problem:** Topic 01 --- Sports Talent Assessment (SIH25073)\
**Competition date:** 20 December 2026\
**Canonical repository:** `C:\dev\olir`\
**Document status:** Product source of truth\
**Purpose:** This document defines what OLIR is intended to become and
the requirements that must be preserved across planning, implementation,
testing and handoffs.

------------------------------------------------------------------------

## 1. Product vision

OLIR is an AI-assisted sports talent assessment and athlete development
platform designed to help identify and measure athletic strengths,
provide useful coaching feedback and make sports assessment more
accessible---including for athletes in rural and underserved
communities.

OLIR is **not merely a fitness tracker or repetition counter**. It
should connect five product pillars:

1.  **Measure** --- camera-based fitness and movement assessment.
2.  **Coach** --- clear, timely exercise guidance and corrections.
3.  **Understand** --- useful performance analytics and progress
    history.
4.  **Discover** --- explainable, evidence-based suggestions about
    sports that may suit demonstrated strengths.
5.  **Showcase** --- athlete portfolios, scorecards and fair
    leaderboards.

The ambition is to deliver a competition-quality product with a reliable
live demonstration and a credible path to becoming useful beyond the
hackathon. Engineering quality, honest claims, accessibility, privacy
and user trust take precedence over feature count.

**Product principle:** We want to win through a working, demonstrable
and technically credible product---not exaggerated claims, fabricated
results or unfinished features.

## 2. Competition context and judging priorities

The selected problem describes using short video or camera-based
assessment to measure athlete fitness, particularly where trained
assessors and sports facilities may be difficult to access.

The problem requirements include:

-   Assessing exercises such as squats, sit-ups, vertical jumps and
    short runs.
-   Using body-pose information to count repetitions and assess movement
    form.
-   Demonstrating live squat assessment using a laptop webcam.
-   Counting valid repetitions and rejecting incomplete or half squats.
-   Producing athlete scorecards.
-   Supporting district- or college-level leaderboards.
-   Identifying incomplete or potentially manipulated attempts.
-   Suggesting sports based on measured athletic strengths.

The problem material suggests pose-estimation technology such as
MediaPipe and a Python- or JavaScript-based web application.

### Competition strategy

The live squat assessment is the highest-priority technical and
demonstration requirement. It must take precedence over secondary
features.

The product should be planned around the judging dimensions stated in
the competition material:

-   Live demonstration.
-   Innovation and AI.
-   Real-world impact.
-   User experience.
-   Pitch and team execution.

The team should verify the exact official marking scheme and any
event-day instructions against the supplied competition booklet. Do not
rely on assumptions if the official document is available.

**Demo-first quality rule:** A smaller set of features that works
reliably in front of judges is preferable to a broad set of features
that fails under live conditions.

## 3. Target users and use contexts

Design for:

-   Athletes and aspiring athletes, including beginners.
-   Athletes in rural and underserved communities.
-   Students and college sports participants.
-   Coaches and authorised trainers.
-   Sports assessors and talent-identification programmes.

Important usage contexts include:

-   A laptop browser with a built-in or connected webcam during the
    hackathon demonstration.
-   A physical Android phone using its browser.
-   Locations with weak or intermittent internet.
-   Users who prefer Tamil or English.
-   Users who may not have access to professional coaching or specialist
    equipment.

The initial product should not require an Android emulator. The primary
delivery direction is a responsive web application/PWA that can use a
laptop webcam and a physical phone camera. Native Android development
should only be reconsidered if a demonstrated requirement cannot be met
adequately by the web platform.

## 4. Product scope and priority model

Every requirement belongs in the product plan even if it is deferred.
Deferral must never mean silently deleting a requirement.

Use the following priority definitions:

-   **P0 --- Critical:** Required for a credible core product or live
    demonstration.
-   **P1 --- High:** Important differentiator or essential supporting
    experience; implement after the P0 path is stable.
-   **P2 --- Later:** Valuable long-term capability that must not
    endanger the core demo.

### P0 --- Core assessment and demo

1.  Camera permission and camera readiness.
2.  Athlete visibility and positioning guidance.
3.  Pose estimation and landmark confidence handling.
4.  Squat calibration and complete movement-cycle validation.
5.  Correct valid-repetition counting.
6.  Rejection of half, partial and incomplete squats.
7.  Prevention of double counting and oscillation counting.
8.  Live count, assessment state and understandable feedback.
9.  Graceful handling of tracking loss, poor lighting and out-of-frame
    movement.
10. Stable session completion and result persistence.
11. Responsive laptop and Android browser experience.
12. A rehearsed live demo and a recorded backup demo.

### P1 --- High-value product differentiators

-   Tamil and English interface and coaching.
-   Unlimited and timed workout modes.
-   Spoken final-five-second countdown.
-   Real-time, non-repetitive coaching cues.
-   Athlete analytics and per-repetition timeline.
-   Athlete portfolio and shareable scorecard.
-   Vertical-jump assessment, subject to available time and validation.
-   Explainable sports recommendations based on measured attributes.
-   Exercise demonstrations and camera-placement guidance.
-   Local-first session storage and later synchronisation.

### P2 --- Extended platform capabilities

-   Sit-up and short-run assessment modules.
-   District and college leaderboards.
-   Trainer review workflows.
-   Advanced integrity and replay/manipulation checks.
-   Broader achievement and motivation systems.
-   Expanded offline functionality and multi-device sync.
-   Validated, data-driven recommendation models.
-   Supplementary AI-generated-video detection research.

A feature's priority may be adjusted after Phase 0 experiments, but the
reason and impact must be documented.

## 5. Functional requirements

### 5.1 Exercise assessment --- squat first

The squat assessment engine is the first core implementation milestone.

It must:

-   Detect and track one athlete using the camera.
-   Use relevant pose landmarks and their confidence values.
-   Identify standing/ready, descending, bottom, ascending and
    completion phases.
-   Accept a repetition only after a complete, validated movement cycle.
-   Reject half squats and incomplete movement cycles.
-   Avoid duplicate counts and repeated small-motion/oscillation counts.
-   Distinguish an invalid movement from a camera or tracking failure.
-   Detect when required landmarks or the athlete are outside the frame.
-   Provide understandable reasons when a repetition is rejected.
-   Display live count and current assessment status.
-   Continue to work without sending every camera frame to a cloud
    service.

Do not rely on one simplistic knee-angle threshold. Investigate a
temporal state-machine approach using calibrated movement ranges,
confidence checks, smoothing, hysteresis, minimum/maximum timing
constraints and full-cycle validation.

Do not hard-code universal joint-angle thresholds without evidence.
Account for camera perspective, body proportions, exercise speed,
clothing, lighting and positioning. Where the system cannot confidently
assess a movement, it should pause acceptance and explain what is wrong
rather than guess.

Do not describe the system as medical-grade, diagnose injuries or claim
injury prevention.

### 5.2 Future exercise modules

Keep the architecture extensible for:

1.  Squats --- first implementation priority.
2.  Vertical jump --- high-value talent-assessment measure.
3.  Sit-ups.
4.  Short run.

Each exercise needs its own protocol, setup guidance, movement logic,
validation criteria and acceptance tests. Do not reuse a squat
repetition algorithm for unrelated exercises.

### 5.3 Workout modes

**Unlimited mode** - Athlete performs repetitions until manually
stopping. - Show valid and invalid counts. - Record session
statistics. - Support safe finish and result preservation.

**Timed mode** - Athlete selects a duration. - Show remaining time. -
Speak an audible countdown during the final five seconds. - End cleanly
and preserve the results.

Where appropriate, support start, pause, resume and finish. Prevent
accidental navigation or refresh from silently destroying an active
session.

### 5.4 Camera positioning and exercise guidance

Before assessment, guide the athlete through the camera setup required
for the selected exercise.

Communicate:

-   Whether a person is detected.
-   Whether the required body landmarks are visible.
-   Whether the athlete is too close or too far away.
-   Whether the view/angle is unsuitable.
-   Whether lighting or tracking confidence is insufficient.
-   What the athlete should change before starting.

Do not count repetitions while the camera setup or tracking quality is
insufficient for a responsible assessment.

Provide clear exercise instructions and visual demonstrations. Research
resources with suitable reuse permissions; do not assume arbitrary
online videos can legally be embedded or redistributed. Include Tamil
translations when Tamil is selected.

### 5.5 Real-time coaching

Provide concise, actionable feedback, for example:

-   "Squat depth was insufficient."
-   "Return fully to standing."
-   "Move fully into the camera frame."
-   "Adjust the camera angle."
-   "Tracking is temporarily uncertain."

Avoid repetitive, distracting or contradictory cues. Do not issue a form
correction when confidence is too low to justify it. Prioritise the most
useful correction rather than speaking several instructions at once.

### 5.6 Tamil and English

Tamil is a core product requirement, not a decorative translation.

Support:

-   Tamil and English interface selection.
-   Natural Tamil and English instructions.
-   Spoken exercise instructions.
-   Spoken corrections.
-   Spoken timed-workout countdown.
-   Text equivalents when audio is unavailable.
-   Proper Tamil typography, line wrapping and font fallbacks.

Investigate Sarvam AI, including its current Bulbul text-to-speech
offering, API, pricing, language/voice quality, limits and integration
requirements. Verify current details before implementation.

Cache common spoken phrases where practical. Live rep counting and
movement validation must never depend on a network call to a speech API.
Use a reliable browser/system speech fallback if appropriate. Keep
provider keys on a server and never expose secrets in frontend code.

### 5.7 Analytics and performance insights

Every completed workout should produce useful, correctly calculated
analytics, including:

-   Total valid repetitions.
-   Total invalid repetitions.
-   Average repetition duration.
-   Fastest and slowest repetition.
-   Rep-to-rep consistency.
-   Session history.
-   Historical progress and trends.

#### Per-repetition timeline

Create a clear graph inspired by the analytical interaction and clarity
of Monkeytype's performance graph---not its branding or assets.

The visualisation should show:

-   Repetition sequence.
-   Duration of each repetition.
-   Validation or quality status.
-   Unusually slow or inconsistent repetitions.
-   How performance changes during a workout.

Explain metrics in athlete-friendly language. Clearly define
calculations and units. Handle missing or invalid observations
explicitly; do not silently include invalid reps in valid-rep averages.

### 5.8 Athlete portfolio and scorecard

Create an athlete profile/portfolio containing, as appropriate:

-   Biography and athlete-selected profile details.
-   Profile image or avatar.
-   Personal records.
-   Exercise-specific records.
-   Achievements.
-   Assessment history.
-   Performance statistics.
-   Sports recommendations.
-   Shareable athlete scorecard.

The experience should feel like a polished sports player card or athlete
portfolio. Clearly distinguish measured results, self-reported
information, estimates and recommendations. Do not present sample data
as a real athlete's measured result.

### 5.9 Sports recommendation intelligence

Sports recommendations are a key differentiator.

Use measured attributes to suggest sports that may suit demonstrated
strengths. Examples include:

-   Vertical-jump performance may be relevant to basketball, volleyball
    or jumping events.
-   Sprint performance may be relevant to sprinting and other
    speed-dependent sports.
-   Endurance measures may be relevant to endurance-oriented activities.

The initial version should favour a transparent, rule-based approach
over an unvalidated black-box model.

For every recommendation:

-   Identify the measurements that contributed.
-   Explain why the sport was suggested.
-   Show uncertainty and limitations.
-   Return "insufficient evidence" when measurements are inadequate.
-   Avoid definitive predictions about talent or future success.
-   Avoid gender or disability as shortcuts for athletic suitability.
-   Compare only compatible assessment protocols and categories.

Do not claim scientific validation without a suitable dataset, protocol
and evaluation. A recommendation should be framed as a starting point
for exploration, not a selection decision.

### 5.10 Leaderboards and competition

Plan for:

-   District-level and college-level leaderboards.
-   Comparable performance categories.
-   Clear ranking rules.
-   Athlete scorecards.
-   Prevention of duplicate or misleading submissions.

Do not rank athletes assessed under incompatible protocols, conditions
or categories. Participation should not require public exposure of
sensitive personal information. Provide privacy-aware display names and
participation controls.

### 5.11 Motivation and engagement

Include thoughtful, context-aware engagement such as:

-   Motivational messages and sports-celebrity quotations where
    attribution and usage are verified.
-   Sports facts.
-   Personal progress milestones.
-   Achievement recognition.
-   Comparisons against the athlete's own previous performance.

Avoid repetitive messages, fabricated quotations, misleading comparisons
and excessive gamification. Motivation must support the assessment
experience rather than distract from it.

## 6. Inclusion, accessibility and responsible assessment

OLIR should respectfully consider:

-   Women athletes.
-   Transgender athletes.
-   Persons with disabilities.
-   Different body proportions and movement patterns.
-   Different age groups and sporting backgrounds.
-   Athletes with limited access to facilities.

Do not use gender as a proxy for individual ability or as an automatic
adjustment to movement thresholds. Do not infer athletic potential from
gender or disability.

A single exercise protocol will not be suitable for every person. Where
adapted protocols are introduced, document their movement definitions,
validation, limitations and which comparisons are appropriate. Do not
claim an adapted protocol is validated until it has been tested with
relevant participants and reviewed appropriately.

Accessibility should include readable typography, adequate contrast,
keyboard and touch usability, clear instructions, text alternatives for
audio and layouts that work on small screens. Do not make disability
disclosure mandatory unless a specific, justified assessment workflow
requires it.

## 7. Privacy, local-first operation and assessment integrity

### 7.1 Privacy and video handling

-   Keep workout video private by default.
-   Do not upload or share video without explicit, informed consent.
-   Require explicit athlete permission before trainer access.
-   Collect the minimum personal data necessary.
-   Avoid sensitive information in public profiles and leaderboards.
-   Explain what is stored on the device and what is sent to a server.
-   Provide clear retention and deletion behaviour.
-   Use secure transport and appropriately protected server-side
    storage.

A useful default is to process camera frames locally and store derived
session metrics rather than raw video. If a recording is needed for
trainer review, make it an explicit opt-in with clear access controls
and retention rules. A trainer should only see recordings that the
athlete has authorised them to see.

### 7.2 Offline-first and low-connectivity use

Plan for:

-   Local-first workouts.
-   On-device assessment where technically feasible.
-   Local session storage.
-   Clear "saved on this device / waiting to sync / synced / sync
    failed" states.
-   Later synchronisation when connectivity returns.
-   Retry and conflict handling.
-   No loss of a completed workout because the network disappears.

IndexedDB and service-worker-based PWA capabilities are candidates to
evaluate. Define which data is authoritative locally and remotely, how
duplicate uploads are prevented and how conflicts are resolved. Do not
make cloud connectivity a dependency for live squat assessment.

### 7.3 Assessment integrity

Plan for proportionate integrity controls:

-   Live camera session state.
-   Session continuity signals.
-   Detection of incomplete attempts.
-   Clear verification status.
-   Protection against obvious replay or manipulated submissions.
-   Randomised checks only where they are useful, fair and accessible.

Use explicit states such as:

-   Live verified.
-   Locally recorded, awaiting sync.
-   Trainer reviewed.
-   Unverified upload.
-   Flagged for review.

A camera failure, tracking interruption or network problem is not proof
of cheating. Do not automatically label an athlete fraudulent because of
a technical failure. AI-generated-video detection may be researched as a
supplementary future signal, but it is not definitive proof that a
workout is authentic or fake.

## 8. User experience and visual direction

The experience must be polished, coherent and easy to use---not a
generic AI dashboard or disconnected collection of cards.

Study Firefly Fitness (`https://www.firefly.fitness/`) for relevant
exercise guidance, coaching interactions, visual hierarchy and progress
presentation. Study Monkeytype for useful per-repetition graph
interaction patterns. These are references for learning only; do not
copy their branding, proprietary assets or exact interface.

Explore a professional sports-performance design direction:

-   Charcoal and graphite foundations.
-   Restrained electric-lime accent.
-   Strong, readable typography.
-   Excellent spacing and hierarchy.
-   Proper Tamil font support and fallbacks.
-   Considered light/dark mode strategy.
-   Responsive layouts.
-   Purposeful motion and transitions.
-   Minimal unnecessary gradients and glassmorphism.
-   Accessible contrast and readable data visualisations.

The workout screen must prioritise the live athlete, camera view and
assessment feedback. Avoid clutter. The athlete portfolio and analytics
should feel like a coherent sports product, not a generic admin
dashboard.

The product must work well on: 1. Laptop browsers using a webcam for the
judge-facing demo. 2. Physical Android phones using a mobile browser.

Prefer a responsive web app/PWA for the initial release. Test on real
target devices. An Android emulator and Webcam0 configuration are not
required for the primary plan unless a later technical experiment
establishes a specific need.

## 9. Technical environment and architecture constraints

### 9.1 Development environment

-   Windows 10.
-   Laptop with built-in webcam.
-   Physical Android phone available for testing.
-   Reliable internet during development and competition, but product
    workflows should tolerate intermittent connectivity.
-   Fresh project.
-   One active developer, working sequentially.
-   One canonical project directory: `C:\dev\olir`.

### 9.2 Initial technology direction to evaluate

Frontend: - React. - TypeScript. - Vite. - Mobile-first responsive web
application. - PWA capabilities where useful.

Computer vision: - MediaPipe Pose / Pose Landmarker. - Browser-side
inference. - Web Workers where they demonstrably improve
responsiveness. - Canvas or equivalent rendering for pose overlays. -
Deterministic movement validation. - Performance and memory evaluation
on ordinary laptops and phones.

Persistence and backend: - IndexedDB for local session data. - Service
Workers for offline application support. - Neon PostgreSQL or another
justified cloud database. - Secure server APIs. - Private object storage
only when explicitly justified for consented recordings.

These are candidates, not unquestionable commitments. Compare
alternatives for maintainability, performance, cost, deployment
complexity, security and competition suitability. Do not select
technology merely because it is fashionable.

### 9.3 Computer-vision design principles

-   Keep camera capture, pose inference, movement validation, session
    logic and presentation as separable modules.
-   Do not send every camera frame to a cloud AI API.
-   Prefer pretrained pose estimation plus deterministic validation for
    the first version.
-   Do not train a custom neural network unless experiments demonstrate
    a clear need and a realistic dataset and validation plan exist.
-   Treat landmark confidence and tracking availability as first-class
    signals.
-   Never convert uncertainty into an accepted repetition.
-   Measure real device performance before claiming lightweight or
    real-time operation.

### 9.4 Camera security and device testing

Browser camera access normally requires a secure context (HTTPS or
localhost). A phone opening a development server through an ordinary LAN
HTTP address may not receive camera access. Plan a secure HTTPS testing
route for physical-phone testing rather than assuming a local IP address
will work.

Test at minimum: - Laptop Chrome with the built-in webcam. - Physical
Android Chrome with its actual camera. - Permission denied and
permission restored. - Camera already in use. - Refresh/navigation
during a session. - Poor lighting and constrained camera placement. -
Network loss and recovery.

Do not introduce Android emulator complexity unless the product
direction changes to native Android or a specific emulator-only test is
justified.

## 10. Research resources and evaluation rules

Research the following resources. Determine whether each is suitable for
inspiration, technical learning, reuse or later investigation. Inspect
actual documentation and repositories where accessible.

### Squat and repetition counting

1.  Browser squat counter: `https://hammyasf.github.io/rep-counter.html`
2.  MediaPipe squat counter: `https://github.com/dimsedra/squat-counter`
3.  Squat detection and rep counter:
    `https://github.com/Hamza-Asif-ai/Squat-Detection-Rep-Counter`
4.  Fitness trainer pose estimation:
    `https://github.com/yakupzengin/fitness-trainer-pose-estimation`

### Research paper

5.  Exercise classification and repetition-counting research:
    `https://arxiv.org/html/2411.11548v1`

### Video integrity research

6.  AI-generated-video detection collection:
    `https://github.com/chenhaoxing/Awesome-AI-Generated-Video-Detection`
7.  StreamDet: `https://github.com/KurbanIntelligenceLab/streamdet`

StreamDet must be evaluated against its actual purpose, dependencies,
limitations and licence. Do not assume it is appropriate for live squat
validation.

### UX and voice

8.  Firefly Fitness: `https://www.firefly.fitness/`
9.  Sarvam AI: `https://www.sarvam.ai/`

Research rules: - Prefer official documentation and primary sources. -
Check licences before recommending reuse of code, assets or datasets. -
Distinguish inspiration, technical reference and legally reusable
code/assets. - Do not repeat unverified benchmark or accuracy claims. -
Identify abandoned, outdated or incompatible dependencies. - Cite
research used in technical decision documents. - State explicitly when a
resource cannot be accessed. - Do not spend time integrating every
resource; prioritise those that reduce core risk.

## 11. Squat validation and testing standards

The squat counter is the most technically sensitive component. Research
and test the approach before declaring it reliable.

Consider a temporal state machine with states such as:

1.  Ready / standing.
2.  Descending.
3.  Bottom validation.
4.  Ascending.
5.  Completion validation.
6.  Accepted repetition.

Evaluate: - Landmark confidence. - Temporal smoothing. - Hysteresis. -
Athlete calibration. - Movement depth. - Full return to standing. - Rep
duration. - Tracking loss and reacquisition. - Duplicate detection. -
Camera perspective and view. - Multiple people in frame. - Low light. -
Body proportions and movement variation. - Device performance and
processing latency.

Do not choose universal joint-angle thresholds without evidence and
calibration.

### Required test scenarios

-   Complete valid squats.
-   Half squats.
-   Quarter squats.
-   Partial descent.
-   Incomplete ascent.
-   Repeated oscillation.
-   Tracking interruptions.
-   Athlete moving out of frame.
-   Different exercise speeds.
-   Different clothing and body shapes.
-   Different lighting conditions.
-   Different devices and camera positions.

Use both synthetic landmark tests and real, consented video validation.
Include representative variation and document the limitations of the
test set.

### Evaluation metrics

Measure, rather than assume: - Exact repetition-count accuracy. - False
acceptance rate. - False rejection rate. - Tracking availability. -
Frame-processing performance. - End-to-end feedback latency. - Stability
over a complete workout. - Recovery after tracking interruption.

Do not claim accuracy or performance figures until they have been
measured on a documented test set. Preserve test videos and results only
with appropriate consent and access controls.

## 12. Reliability and competition demonstration

Prioritise: - Stable webcam access. - Fast initial loading. - Smooth
pose tracking. - Responsive feedback. - Graceful tracking-loss
recovery. - Clear permission handling. - No accidental session resets. -
No duplicate rep events. - Reliable session completion and result
storage.

Prepare a short, rehearsed demonstration proving:

1.  The camera detects the athlete.
2.  The app guides camera positioning.
3.  A complete squat is counted.
4.  A half squat is rejected.
5.  The athlete receives understandable feedback.
6.  The workout result is generated.
7.  The athlete's performance is presented clearly.
8.  Sports recommendation is shown using clearly labelled measured or
    sample data.

Never fake live AI results. Label sample data as sample data. Prepare a
recorded backup demonstration in case the venue camera, browser or
network behaves unexpectedly. Rehearse the live demo on the actual
laptop and camera setup intended for competition.

## 13. Recommended delivery roadmap

This is an initial dependency-aware proposal. Phase 0 research may
justify changing the order, but changes must be explained.

### Phase 0 --- Research and architecture

-   Review the official problem statement and judging criteria.
-   Inspect supplied repositories, papers, product references and
    official documentation.
-   Define requirements and priorities.
-   Compare technology choices.
-   Define architecture, data flows and interfaces.
-   Identify technical risks and experiments.
-   Produce a traceability matrix, roadmap and demo plan.
-   Do not begin substantial application implementation.

### Phase 1 --- Core squat assessment engine

-   Camera access.
-   Pose estimation.
-   Camera readiness and calibration.
-   Movement state machine.
-   Valid and invalid rep handling.
-   Live feedback and status.
-   Unit and synthetic-landmark tests.

### Phase 1B --- Accuracy and reliability validation

-   Consented video tests.
-   Edge cases and regression suite.
-   False acceptance/rejection measurement.
-   Device and performance testing.
-   Fix core weaknesses before feature expansion.

### Phase 2 --- Product UI and workout experience

-   Responsive visual system.
-   Workout screen.
-   Camera guidance.
-   Exercise selection.
-   Unlimited and timed modes.
-   Session results and safe persistence.

### Phase 3 --- Tamil and English voice coaching

-   Spoken instructions.
-   Corrections.
-   Timed countdown.
-   Cached phrases and fallback.
-   Language and device testing.

### Phase 4 --- Analytics and athlete portfolio

-   Rep timeline.
-   Performance metrics.
-   Session history.
-   Athlete profile and player card.
-   Personal records and achievements.

### Phase 5 --- Sports recommendation engine

-   Transparent attribute scoring.
-   Explanation and evidence display.
-   Uncertainty and insufficient-data handling.
-   Protocol comparability rules.

### Phase 6 --- Offline, privacy and competition features

-   Local-first storage.
-   Sync and conflict handling.
-   Privacy and consent controls.
-   Trainer review.
-   Fair leaderboards.
-   Proportionate integrity features.

### Phase 7 --- Additional exercise modules

-   Vertical jump.
-   Sit-ups.
-   Short run, if feasible and properly validated.

### Phase 8 --- Competition hardening

-   Full regression testing.
-   Venue and camera testing.
-   Performance checks.
-   Backup demo.
-   Pitch and judging-criteria alignment.

The actual competition deadline governs scope. Do not expand the roadmap
at the expense of a stable live squat demo.

## 14. Development workflow and Antigravity usage

### 14.1 Sequential development only

-   One active developer.
-   One canonical workspace: `C:\dev\olir`.
-   No parallel workstreams.
-   No Swarm, subagents, Teamwork or parallel coding agents.
-   No Git worktrees.
-   No duplicate project directories.
-   No simultaneous development chats.
-   Keep documentation and code in the same repository.
-   Use meaningful Git commits at approved milestones.
-   A new conversation must inspect the same workspace and its
    documentation before continuing.

A later conversation may use a different model configuration, but it is
a sequential handoff---not a second developer.

### 14.2 Model strategy

Model names and availability can change. Re-check the models actually
available in Antigravity before each major phase rather than treating
this recommendation as permanent.

For the currently available choices discussed for this project: - Use a
strong planning model (Carbon or Neon) to reason through architecture,
difficult trade-offs and reviews. - Use Helium as the execution model
where the Antigravity Orchestrator supports the selected
planner/executor pairing. - A reasonable initial configuration is Carbon
as planner with Helium as executor. - A later, separate conversation may
use Neon as planner with Helium as executor after reading the repository
handoff. - Hydrogen can be retained as a fallback for tasks where
testing shows it performs better.

Do not run these as parallel development teams. Use one active
conversation and one canonical workspace. Model selection should be
based on task quality, tool reliability, quota and measured
results---not model branding.

### 14.3 Use Antigravity quota deliberately

Use Antigravity for tasks where repository context and tool execution
matter: - Architecture-aware implementation. - Changes across related
files. - Code review and debugging. - Test generation and repair. - UI
implementation within the established design system. - Repository
documentation and handoffs.

Do outside Antigravity where practical: - Read papers and compare
research. - Inspect repository licences and documentation. - Prepare
consented test datasets. - Create synthetic landmark sequences and
expected test cases. - Run repeatable local performance benchmarks. -
Test on the physical phone and laptop. - Capture and label validation
results. - Prepare demo scripts and pitch material.

Do not ask an agent to make broad, unverified changes. Give each task a
bounded objective, acceptance criteria and explicit constraints. Review
diffs, run tests and commit only after verification.

### 14.4 UI quality workflow

Do not rely on a generic "make it beautiful" instruction. Establish a
design direction, screen hierarchy, interaction rules, typography,
spacing, component patterns and responsive behaviour before broad UI
implementation.

Investigate suitable Antigravity UI skills or tools (including
Impeccable, if currently available and compatible). Verify installation
instructions and actual capabilities before using them. Use them to
critique and refine the interface, not to replace product-specific
design decisions. Avoid unnecessary plugins or tools that add risk or
consume quota without a clear benefit.

## 15. Documentation and repository discipline

The repository is the source of truth---not chat history.

Recommended initial documentation:

``` text
C:\dev\olir\
  AGENTS.md
  docs\
    PRODUCT_BRIEF.md
    PHASE_0_ARCHITECTURE.md
    REQUIREMENTS_TRACEABILITY.md
    RISK_REGISTER.md
    ROADMAP.md
    HANDOFF.md
```

This document is `docs/PRODUCT_BRIEF.md`. Keep `AGENTS.md` concise and
focused on persistent engineering rules; do not duplicate this entire
product brief inside it.

Phase 0 should create or propose the other planning documents after
research. Do not manually create the full application folder structure
before architecture approval.

At the start of a new Antigravity conversation: 1. Read `AGENTS.md`. 2.
Read this product brief. 3. Read the current architecture, roadmap,
traceability and handoff documents. 4. Inspect Git status and recent
commits. 5. Confirm the current phase and outstanding acceptance
criteria before editing.

At the end of a phase or before a handoff: - Update `HANDOFF.md`. -
Record decisions, tests, known issues and next steps. - Keep the
traceability matrix current. - Commit meaningful, verified changes.

## 16. Requirements traceability and change control

Every requirement in this brief must be represented in a requirements
traceability matrix with:

-   Requirement ID.
-   Requirement description.
-   Priority.
-   Product module.
-   Planned phase.
-   Technical dependency.
-   Acceptance criterion.
-   Validation approach.
-   Current status.

If a requirement is postponed, retain it and explain why. If
requirements conflict, document the conflict and seek a decision rather
than silently choosing. If a feature is too ambitious for the hackathon,
define a smaller honest demonstration while preserving the long-term
requirement.

Do not mark a requirement complete merely because a screen exists.
Completion requires working behaviour and the relevant tests.

## 17. Product quality principles and non-negotiable rules

1.  Correctness and reliability outrank feature count.
2.  The live squat assessment is the highest engineering priority.
3.  Never knowingly accept an incomplete repetition to make a demo look
    successful.
4.  Never invent accuracy, latency, model or performance claims.
5.  Never present sample data as real athlete measurements.
6.  Treat low confidence as uncertainty, not as evidence of a valid
    repetition or cheating.
7.  Keep live assessment independent of cloud availability wherever
    feasible.
8.  Preserve working functionality; do not replace it with placeholders
    without approval.
9.  Research and justify significant technology choices.
10. Avoid unnecessary dependencies and premature complexity.
11. Protect privacy and require consent for recording access or sharing.
12. Design inclusively without unsupported assumptions about gender or
    disability.
13. Keep Tamil and English support integral to the experience.
14. Test on the actual laptop webcam and a physical Android device.
15. Do not begin substantial implementation during a
    research-and-architecture-only phase.
16. Do not proceed past an approval gate without the user's approval.
17. Do not use parallel agents, worktrees or duplicate project
    directories.

------------------------------------------------------------------------

# Appendix A --- Phase 0 execution instructions

This appendix is a task guide for the first Antigravity conversation.
The product requirements above remain authoritative.

## Phase 0 objective

Conduct research, product analysis and technical architecture only. Do
not start building the application yet.

## Required process

1.  **Understand:** Read this complete document and the root
    `AGENTS.md`. Identify goals, constraints, priorities and unresolved
    decisions.
2.  **Research:** Inspect the supplied resources, official
    documentation, repositories, papers and design references. Check
    licences and current capabilities.
3.  **Evaluate:** Compare practical approaches and explain trade-offs.
    Separate verified facts, recommendations, assumptions and unknowns.
4.  **Architect:** Propose product and technical architecture, module
    boundaries, data flows, persistence, offline strategy, security and
    deployment.
5.  **Challenge:** Identify unrealistic assumptions, hidden
    dependencies, technical weaknesses and live-demo failure modes.
6.  **Present decisions:** Separate confirmed recommendations, decisions
    requiring approval, unresolved questions, deferred features and
    experiments.
7.  **Prepare handoff:** Prepare documentation so a later sequential
    Antigravity conversation can continue from the same workspace
    without relying on chat history.

## Phase 0 deliverables

### A. Product definition and requirements

-   Product vision and target users.
-   User journeys and core use cases.
-   MVP and hackathon demo scope.
-   Complete requirements register.
-   P0/P1/P2 priorities.
-   Dependencies, acceptance criteria and deferred requirements.

### B. Technical architecture

-   Recommended stack and justified alternatives.
-   Architecture diagram.
-   Frontend and module structure.
-   Computer-vision architecture.
-   Squat state-machine proposal.
-   Data flow and API boundaries.
-   Persistence and sync architecture.
-   Security, privacy and offline design.
-   Deployment and device-testing plan.

### C. AI and assessment research

-   Pose-estimation evaluation.
-   Squat-validation methodology.
-   Sports recommendation methodology.
-   Assessment-integrity strategy.
-   Test and validation plan.
-   Known limitations and evidence gaps.

### D. UX and design strategy

-   Screen inventory and navigation.
-   User journeys.
-   Workout screen and camera setup.
-   Athlete profile and analytics.
-   Tamil/English experience.
-   Responsive design system.
-   Firefly Fitness and Monkeytype reference analysis.

### E. Risk register

For each risk, state severity, likelihood, mitigation and validation
method. Include pose accuracy, camera placement, lighting, device
performance, false acceptance/rejection, offline sync, Tamil voice,
privacy, fairness, recommendation reliability and competition-day
failure.

### F. Roadmap

For each phase, state objective, scope, prerequisites, likely
files/modules, expected output, acceptance criteria, required tests and
definition of done.

### G. Demonstration plan

Define a short, compelling demo that proves the camera detects an
athlete, camera guidance works, a complete squat is accepted, a half
squat is rejected, feedback is understandable, results are generated and
recommendation output is honestly labelled.

### H. Requirements traceability

Map every requirement to its priority, module, phase, dependency,
acceptance criterion, validation method and status.

## Phase 0 boundary

-   Do not generate a large amount of frontend code.
-   Do not create a fake dashboard.
-   Do not implement a placeholder squat counter.
-   Do not install unnecessary dependencies.
-   Do not create the complete application structure before architecture
    approval.
-   Environment inspection and a proposed scaffold are acceptable.
-   Wait for explicit approval before substantial implementation.

At the end of Phase 0, present the architecture and decisions for
review. Do not automatically begin Phase 1.

------------------------------------------------------------------------

# Appendix B --- Initial Antigravity Phase 0 prompt

Use this as the first task prompt after `AGENTS.md` and this
`docs/PRODUCT_BRIEF.md` have been placed in the repository:

> We are beginning OLIR Phase 0.
>
> First read the complete root `AGENTS.md` and `docs/PRODUCT_BRIEF.md`.
> Treat them as the persistent engineering rules and authoritative
> product requirements.
>
> Perform research, product analysis and technical architecture only.
> Follow the Phase 0 execution instructions and deliverables in the
> product brief.
>
> Inspect the official CODE-AI 7 problem statement and marking scheme,
> then research the supplied repositories, papers, UX references and
> current official technical documentation. Check licences and
> distinguish verified facts from recommendations, assumptions and
> unresolved questions.
>
> Prioritise the reliability of the live laptop-webcam squat
> demonstration. Evaluate the pose-estimation and temporal validation
> strategy, camera guidance, device performance, Tamil/English coaching,
> offline operation, privacy, inclusion and the explainable sports
> recommendation approach.
>
> Produce a concrete architecture, requirements register, traceability
> matrix, risk register, test strategy, phased roadmap and live-demo
> plan. Recommend what research, dataset preparation and testing should
> be done outside Antigravity to conserve quota.
>
> Constraints: one active developer; one canonical workspace at
> `C:\dev\olir`; strictly sequential work; no Swarm, subagents, parallel
> coding, Teamwork, Git worktrees, duplicate project directories or
> simultaneous development chats. Do not begin substantial
> implementation, install unnecessary dependencies, create placeholder
> features or discard requirements.
>
> Do not assume the proposed stack or model configuration is
> automatically correct. Verify current availability and justify
> decisions. If using the current Antigravity Orchestrator, a Carbon
> planner with Helium executor is the initial proposed configuration,
> subject to actual availability.
>
> Do not proceed to implementation. Present the Phase 0 findings,
> recommendations, decisions requiring my approval and unresolved
> questions. Wait for my explicit approval before Phase 1.

------------------------------------------------------------------------

**Document maintenance note:** Update this brief only when product scope
or a lasting requirement changes. Record implementation decisions and
current project state in the architecture, roadmap, traceability and
handoff documents rather than turning this brief into a daily progress
log.
