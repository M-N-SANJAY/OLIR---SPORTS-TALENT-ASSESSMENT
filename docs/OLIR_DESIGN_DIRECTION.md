# ஒளிர் (OLIR) — Visual Design Direction & System Specification

**Date:** 20 December 2026  
**Status:** Proposed Visual System (Awaiting Approval — Not Yet Implemented)  
**Grounded In:** [PRODUCT_BRIEF.md](file:///c:/dev/olir/docs/PRODUCT_BRIEF.md) · [UI_AUDIT.md](file:///c:/dev/olir/docs/UI_AUDIT.md) · Current baseline `726ba1e` · Creative Art Direction Addendum · Firefly Fitness Coaching Clarity

---

## 1. Evaluation of the Three Candidate Visual Directions

| Criterion | A. Elite Performance Lab | B. Modern Athletic Editorial | C. Futuristic Sports Intelligence |
|---|---|---|---|
| Aesthetic essence | Precision camera instrumentation, dark mineral depth, stark numeric hierarchy, unambiguous semantic telemetry (inspired by Firefly Fitness + pro sports biomechanics labs). | Magazine-grade typography, warm alabaster/ivory & stone contrast artifacts, numbered editorial guides, refined negative space, human athletic dignity. | Neon cyan/purple glows, holographic rings, animated grid backgrounds, dense sci-fi HUD overlays, floating glass panels. |
| Credibility with CODE-AI 7 judges | **Very High** — reads like an engineered real product, never fake AI. | **Very High** — memorable warmth, distinctive Tamil Nadu dignity without yellow cliché. | **Low / Risky** — reads like a generic AI-generated template; hurts trust in honest science. |
| Suitability for live webcam HUD | **Excellent** — dark stage recedes so the athlete and pose skeleton dominate. | **Fair** — light surfaces glare against indoor webcams and fight skin/clothing tones. | **Poor** — glowing overlays obscure athlete body and degrade outdoor/bright-room legibility. |
| Tamil (`Anek Tamil`) readability | **Excellent** — high contrast, generous leading, crisp tabular pairings. | **Excellent** — editorial scale & calm spacing let Tamil phrases breathe naturally. | **Poor** — cramped glowing labels and ALL-CAPS/tight tracking break Tamil legibility. |
| Low-end Android GPU / battery | **Excellent** — zero expensive blur/filter storms. | **Excellent** — flat tonal depth and clean hairlines. | **Poor** — `backdrop-filter`, box-shadow glows, and constant CSS animations drop FPS alongside MediaPipe. |
| Match to OLIR brand & privacy ethos | Strong fit for honest measurement. | Strong fit for grassroots athlete dignity & Warm-Ivory scorecards. | Conflicts directly with non-flashy, trustworthy, anti-cliché rules. |

### Recommended Visual Direction: **Performance Editorial Lab (A × B Hybrid)**
**Reject Direction C entirely.** Adopt **Elite Performance Lab (A)** as the structural foundation — especially for `#/live/:id`, `#/setup/:id`, and `#/analytics` — **paired deliberately with Modern Athletic Editorial (B)** for `#/`, `#/results/:id` (Warm-Ivory / Midnight-Slate contrast scorecard artifact), `#/profile`, and `#/settings`.

This keeps everything that already works beautifully in `726ba1e` (Midnight Ink, Mineral Slate, Warm Ivory, Coral-Amber focal highlights, Muted Bronze heritage, subtle Gopuram Gold spark dot in `BrandMarkSvg`) **while fixing every concrete visual defect caught in Phase 0**:
- Resolving the **Squat vs Rejected hue collision** (`p-1366x768-dark-en.png`, `p-390x844-dark-ta.png`).
- Replacing heavy stacked chrome with calm, breathable whitespace and single-row / bottom-nav rhythm.
- Adding **purposeful page-level variation** (not 6 copies of the same card grid!).

---

## 2. Color System & Semantic Corrections

### 2.1 Surfaces & Neutrals (Dual-Theme, Dark-First)
| Role | Dark Mode (Primary) | Light Mode (Cool-Stone / Warm-Ivory) | Usage Rule |
|---|---|---|---|
| Canvas background | `#0D1017` (Midnight Ink) | `#F1EFEA` (Warm Ivory) | Atmospheric subtle radial tint only on Home/Hero; flat behind data tables. |
| Elevated surface | `#151923` (Mineral Slate) | `#FAF9F6` (Alabaster) | Primary panels, bottom nav bar, sheets. |
| Interactive surface | `#1C2230` → `#252B37` | `#FFFFFF` / `#E7E4DC` | Buttons, pill toggles, inputs, hovered ledger rows. |
| Hairline borders | `#29303D` / `#39434D` | `#D6D2C8` / `#9AA0A9` | Crisp `1 px` dividers; favor **open hairline grids** over nested boxes. |
| Primary / Secondary ink | `#F1EFEA` / `#B4BAC4` | `#1E2430` / `#4A5361` | Maintain WCAG AA `>= 4.5:1` for body and `>= 3:1` for large numerals/icons. |
| Muted ink | `#8B93A0` *(bumped slightly from `#7F8794` for safer AA on `#151923`!)* | `#5B6472` | Timestamps, secondary metadata, inactive axis ticks. |
| Editorial Contrast Artifact | Warm Ivory `#F3F1EC` → `#E4E0D7` (dark ink `#151923`) | Deep Midnight Slate `#1B212D` → `#131720` (ivory ink `#F1EFEA`) | Reserved **exclusively** for the signature **Athlete Scorecard** artifact & Home hero highlight — creates instant visual memorability. |

### 2.2 Accent & Semantic Palette (Strict Colorblind-Safe Separation)
> **Critical Phase 0 Fix (`P-02`):** In `726ba1e`, Squat (`#F07859`) and Rejected (`#E75B5B`) sit ~20° apart in hue — dangerous in donut charts and status badges. The updated system **separates valid exercise metrics from error/fault red decisively**:

| Semantic Token | Dark Value | Light Value | Strict Meaning & Never-Mix Rule |
|---|---|---|---|
| **Brand / Focus Coral-Amber** | `#F07859` → `#E9A36F` | `#D95C3E` → `#C97A42` | Primary CTAs, active nav indicator, **measured volume / Squat valid series**, focal horseshoe arc. |
| **Heritage Muted Bronze** | `#B8A58B` | `#7A674E` | Eyebrows, step numerals (`01`, `02`, `03`), protocol badges. |
| **Brand Spark Gold** | `#FFCC00` | `#E0A800` | **Strictly tiny `1.8 px` spark dot** inside `BrandMarkSvg` (never card/bg/border tint!). |
| **Valid / Pass (Emerald Sage)** | `#35B779` / text `#66CFA0` | `#1F8254` / text `#176B44` | **Accepted reps, passed readiness gates, Sit-up valid series (distinct cool hue!), calibrated ready.** |
| **Rejected / Fault (True Crimson)** | `#E5485B` / text `#FF8594` | `#C2273B` / text `#A91E30` | **Shifted cooler crimson-rose** + **always paired with diamond/× shape or text**! Never placed adjacent to Coral in the same donut without a white/bg gap and never used to represent valid volume. |
| **Tracking Pause / Neutral Info (Slate Blue)** | `#7EA8D1` / text `#9EC1E3` | `#3A6998` | Unscored tracking loss, low-confidence pauses, background camera release — **never looks like cheating or fault red**. |
| **Caution / Calibration (Warm Amber)** | `#E9A36F` | `#A66224` | Setup required, calibration in progress, final-5s countdown. |

*(Additional **Profile Volume Ring** rule: show **valid reps strictly** — Coral `#F07859` Squat + Slate-Blue `#7EA8D1` or Sage `#35B779` Sit-up — separated by `2 px` stroke gap. Show Rejected count as a distinct Crimson figure beside the ring with a diamond icon.)*

---

## 3. Typography & Bilingual Script Craft

- **Mandatory bundled fonts (offline-safe, zero CDN):**
  - Latin script: **`Anek Latin Variable`** (`font-variant-numeric: tabular-nums` on every counter, clock, degree, percentage, and chart axis!).
  - Tamil script: **`Anek Tamil Variable`** (`html[lang='ta']`).
- **Tamil-specific permanent rules:**
  - `line-height: 1.62–1.68` for body prose and `1.32–1.40` for headings (`display` Tamil glyphs need vertical headroom for vowel signs `ி ீ ு ூ` and pulli `்`).
  - **Zero `text-transform: uppercase`** and **zero negative `letter-spacing`** on Tamil text.
  - **Never** embed long Tamil phrases inside narrow SVG donut holes or fixed-width narrow pills; place captions cleanly beneath SVGs.
  - All SVG diagrams (`SetupGuideSvg`) receive localized `dict` strings with generous bounding boxes and `Anek Tamil Variable` fallback font family.
  - All dates/times use explicit `lang === 'ta' ? 'ta-IN' : 'en-IN'` locale formatting.

### Type Scale (Fluid, Compact-Mobile Aware)
| Role | Desktop (`1024–1440`) | Mobile (`360–767`) | Weight | Line Height (EN / TA) |
|---|---|---|---|---|
| Live Hero Rep Counter | `clamp(44px, 5vw, 64px)` | `48px` | `800` tabular | `1.0` |
| Page Display Title (`h1`) | `clamp(24px, 2.2vw, 32px)` | `22px` | `800` | `1.15 / 1.34` |
| Section Heading (`h2`) | `18px` | `17px` | `700` | `1.25 / 1.40` |
| Card / Block Heading (`h3`) | `14px` | `14px` | `700` | `1.35 / 1.50` |
| Body Copy | `14.5px` | `14.5px` | `450` | `1.55 / 1.65` |
| Metadata / Labels | `12px` | `12px` | `600` | `1.4 / 1.55` |
| Minimum micro-label floor | `11px` (never `< 11px`!) | `11px` | `600` | `1.35 / 1.5` |

---

## 4. Page-Level Expressive Variations (One System, Distinct Compositions)

Each page shares the exact same tokens, typography, and radii, **without** repeating identical card grids:

1. **Home (`#/`) — Editorial Launchpad:** Asymmetric 2-zone layout (left: calm athlete welcome + primary `Start Squat` / `Start Sit-up` launch tiles with compact line-art silhouettes; right: compact Warm-Ivory/Slate **Last Session Snapshot** + offline/privacy readiness strip). Fits comfortably inside `1366×768` with minimal scrolling.
2. **Exercise Discovery (`#/exercises`) — Clean Protocol Index:** Horizontal hairline-divided protocol rows/tiles with clear status stamps (`Active · Camera Ready`, `Planned`, `Requires Outdoor Protocol`). Zero fake rankings or placeholder sliders.
3. **Camera Setup (`#/setup/:id`) — Calm Pre-Flight Sheet:** Step-aligned centered max-width (`920 px`) layout placing the **localized SVG framing blueprint**, concise 3-item check, mode/camera pills, and **one sticky-bottom primary CTA on mobile** so `Start Webcam` is ALWAYS visible at `360×800`.
4. **Live Assessment Studio (`#/live/:id`) — Zero-Noise Camera Theater:** Full-viewport edge-to-edge camera container (`bg-stage` `#090B10`), slim `48 px` translucent bar, crisp dark-halo white skeleton + semantic active-limb highlight, **single** bottom-left rep ring + right-edge rounded vertical ROM capsule, **single** high-contrast cue banner, and compact `ReadinessChecklist` pinned until calibrated. Controls sit in a single thumb-zone bottom bar on mobile / lean right rail on desktop.
5. **Assessment Results (`#/results/:id`) — Athletic Performance Report:** Hero 240° glowing Coral-Amber horseshoe arc + open 2×3 hairline stats (zero card-inside-card clutter!), full-width interactive `RepTimelineSvg` + Firefly-inspired numbered `.rep-tick-strip` + optional `RepEvidencePreview`, paired alongside the **Warm-Ivory / Midnight-Slate Scorecard** artifact.
6. **Performance Analytics (`#/analytics`) & History (`#/history`) — Precision Data Ledger:** Single-axis pill filter bar (`Exercise × Mode`), horizontal open PR strips (`2px` Coral top rule on active records), rounded vertical PB column bars vs muted prior bars, concise earned milestones, and clean full-width borderless hairline ledger rows for `#/history`.
7. **Athlete Profile (`#/profile`) — Personal Dossier:** Compact identity header + valid-only cumulative volume ring (no duplicate KPI strip!), sport interest chips, goals quote block, earned milestone pills, quick links to Analytics/History. Clean focused onboarding card (Name-first!) when empty.
8. **Settings & Accessibility (`#/settings`) — Calm Grouped List:** Single-column `max-width: 720 px` inset grouped rows (`Language & Voice`, `Appearance & Accessibility`, `Offline & Sync Honesty`, `Privacy & Data Control`, `Non-Medical Notice`). Zero unnecessary dashboards.

---

## 5. Component, Motion & Accessibility Principles

### 5.1 Core Components
- **Radii:** Architectural restraint — `18px` live camera stage, `14px` primary sheets/scorecard, `10px` buttons/inputs, `999px` strictly for compact segmented toggles and status dots (never bloat large cards into bubbles).
- **Elevation:** Depth via subtle surface luminance shifts (`#0D1017 → #151923 → #1C2230`) and `1px` hairlines — **shadows reserved solely for floating popovers, modals, and the signature Scorecard artifact**.
- **Touch targets:** Universal **`min-height: 48px; min-width: 48px`** inside `@media (pointer: coarse)` covering *every* button, nav tab, segmented pill, input, `<select>`, `<summary>`, and ledger row (`REQ-035`).
- **One primary CTA per view:** Coral-Amber gradient button used at most **once** per screen viewport (all secondary/export/cancel actions use subtle tonal fill or outline).
- **Iconography:** Keep single consistent `1.8 px` stroke geometric SVG system ([Icons.tsx](file:///c:/dev/olir/src/ui/Icons.tsx)) — **zero emoji as UI icons**.
- **Modals & confirmations:** Reusable accessible `<ConfirmDialog>` (`role="alertdialog"`, focus trap, `Escape` dismiss) for `Discard Active Workout` and `Delete All Local Data`.

### 5.2 Purposeful Motion Principles
- **GPU-only transitions:** `transform` and `opacity` only (`140–220 ms`, crisp `cubic-bezier(0.22, 1, 0.36, 1)` ease-out). Zero `filter: blur` animations, zero floating/pulsing decorative orbs, zero background gradient shifts (protects `i3-10110U` and budget Android CPU/battery during MediaPipe inference!).
- **Meaningful athletic feedback only:** Subtle ring progress sweep driven by real `romProgress`, discreet rep-count tick pop (`scale 1.0 → 1.08 → 1.0`, `160 ms`) strictly on accepted rep events, smooth bottom-sheet/modal entrance.
- **Reduced motion:** Honor `@media (prefers-reduced-motion: reduce)` **and** an explicit in-app `Reduced Motion` toggle in `#/settings` (zero animations when enabled).

### 5.3 Explicit Anti-Pattern Ban List
- No purple-blue or rainbow gradients anywhere.
- No excessive glassmorphism (`backdrop-filter` used sparingly on sticky HUD bars only — **disable or keep opaque on low-end fallback** so sticky scroll bleed-through never occurs!).
- No nested identical rounded boxes (`card inside card inside card`).
- No decorative neon glows or pulsing borders.
- No fabricated accuracy %, composite talent ratings, streaks, or fake leaderboard entries.
- No unrelated stock fitness photography or copied Firefly branding/assets.
