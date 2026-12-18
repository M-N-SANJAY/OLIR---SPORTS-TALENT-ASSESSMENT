# OLIR — Permanent Project Rules

## 1. Project identity
The product's official name is **ஒளிர் (OLIR)** — use **ஒளிர்** as the exact Tamil brand name and **OLIR** as the English/Latin brand name everywhere according to the selected language. Never rename the product or invent alternative Tamil spellings.
ஒளிர் (OLIR) is an AI-assisted sports talent assessment and athlete development platform for CODE-AI 7. The complete product requirements and vision are maintained in `docs/PRODUCT_BRIEF.md`. Read and respect that document before making product or architecture decisions.

## 2. Development workflow
- One active developer. Work sequentially, never in parallel.
- One canonical project directory: `C:\dev\olir`.
- Never create Git worktrees, duplicate project copies, swarms, subagents or parallel coding workflows.
- Work in small, reviewable phases.
- Do not proceed to the next phase without approval when a phase explicitly requires approval.
- Preserve existing working functionality. Never replace working code with placeholders or mock implementations without approval.
- Explain significant decisions and trade-offs before making architectural changes.

## 3. Quality and reliability
- The live squat assessment is the highest engineering priority.
- Correct repetitions must be accepted; incomplete repetitions must be rejected.
- Avoid double counting, false positives and unstable tracking.
- Never invent accuracy, latency or performance claims.
- Every important algorithm must have testable acceptance criteria.
- Write and run relevant tests before declaring a feature complete.
- Do not weaken validation just to make a demo look successful.
- Handle camera permission failures, tracking loss, low confidence and network interruptions gracefully.

## 4. Architecture discipline
- Research and justify technology choices before committing to them.
- Keep live pose inference and repetition validation independent of cloud availability wherever feasible.
- Prefer lightweight, maintainable and mobile-friendly implementations.
- Keep frontend secrets out of client code.
- Avoid unnecessary dependencies and premature complexity.
- Document architecture decisions and important dependencies.

## 5. Inclusion, privacy and integrity
- Design respectfully for women, transgender athletes and persons with disabilities.
- Never use gender or disability as a shortcut for determining athletic ability.
- Do not claim adapted assessment protocols are validated until tested.
- Videos remain private by default. Require explicit consent for sharing or trainer access.
- Do not automatically label athletes fraudulent because of technical failures.
- Clearly distinguish verified, unverified and review-required assessments.

## 6. User experience
- Build a polished, professional sports product, not a generic AI dashboard.
- Support Tamil and English throughout the user experience.
- Use **Anek Tamil** for Tamil-script text and **Anek Latin** for Latin-script text (mandatory design-system typography, bundled locally for offline reliability).
- Prioritise accessibility, responsive layouts, clarity and usability.
- Do not copy proprietary branding, assets or interfaces from reference products.

## 7. Phase discipline
- Follow the approved project roadmap.
- Do not implement deferred features prematurely.
- Do not begin substantial implementation during a research-and-architecture-only phase.
- Keep requirements traceability updated.
- Maintain meaningful Git commits at approved milestones.

## 8. Conversation continuity
- Treat repository documentation as the source of truth, not chat history.
- At the beginning of a new conversation, inspect the relevant project documentation and Git state.
- Update `docs/HANDOFF.md` at the end of a phase or before a conversation handoff.
- Never assume that a new conversation remembers undocumented decisions.