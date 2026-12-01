---
id: P02
section: "Section 1 — Engineering foundation"
depends_on:
  - P00
  - P01
outputs:
  - src/sim/**
  - tests/unit/sim/**
test_commands:
  - npm test
model_hint: coder — pure TypeScript sim, presentation log, Vitest
---

# P02 — Deterministic play simulator (no render)

## Engineering context

American football auto-chess in-browser; **hybrid 8-player lobby**; **solo vs 7 AI**; **Vite+TypeScript**; **Pixi** field; **React** HUD; pure `src/sim`; top-down; **no backend**. **Two-way roster**; **shared TFT pool**; football points → **Franchise HP**; **condensed 5–7** per side. **Watchability > NFL fidelity** — sim must emit **presentation logs** with football drama beats, not just final yards. **Do not mark done until TESTING passes** (see `prompts/README.md`).

## GOAL

Implement pure TS play + drive resolution that emits a watchable presentation log (football drama beats, not just final yards).

## DEPENDS ON

P00, P01

## WORK

- Types: Athlete, Ratings, FormationSlot, PlayCall, PlayState, DriveState, PresentationEvent
- Seeded RNG
- One-play resolver phases matching drama template: preSnap → snap → develop → climax → result
- Matchup math using ratings + formation leverage + play-call modifiers
- Presentation events: spotlight athlete ids, ball path, block win/lose, route separate, throw/catch/incompletion, tackle, turnover, score
- Drive loop: downs, distance, field position 0–100, TD/FG/punt/turnover; max plays per series per design doc
- “Why” string generator tied to decisive matchup
- Condensed package sizes (≈5–7), not 11v11

## TESTING

- Determinism: same seed + same inputs → identical presentation log hash (repeat 2–3 times)
- Scripted fixtures: stuff, chunk gain, explosive TD, sack, incompletion, INT, punt on 4th — each emits expected climax event type
- Every completed play log includes preSnap, snap, climax, result events with non-decreasing timestamps
- Invariants: down in 1..4; fieldPosition in 0..100; yardsToGo > 0 until first down; scores non-negative
- Boundary: 0 ratings vs max ratings diverge in expected direction over N seeded trials
- Lint test: src/sim imports neither pixi nor react
- Coverage target: statements ≥80% on src/sim play/drive modules

## ACCEPTANCE

- All above tests pass; play-by-play helper prints yards + why + event types
- No Pixi/React imports under src/sim

## OUTPUTS

src/sim/** , tests/unit/sim/**