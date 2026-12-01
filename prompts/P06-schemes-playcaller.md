---
id: P06
section: "Section 1 — Engineering foundation"
depends_on:
  - P02
  - P05
outputs:
  - src/data/schemes*
  - src/data/plays*
  - UI play-caller
  - sim hooks
  - tests/unit/schemes/**
  - tests/e2e/playcaller.spec.ts
test_commands:
  - npm test
  - npm run test:e2e
model_hint: coder — schemes, synergies, play-caller UI
---

# P06 — Schemes + play-caller

## Engineering context

American football auto-chess in-browser; **hybrid 8-player lobby**; **solo vs 7 AI**; **Vite+TypeScript**; **Pixi** field; **React** HUD; pure `src/sim`; top-down; **no backend**. One **O + one D play call** per round for the whole series. **Watchability > NFL fidelity** — post-play **“why”** must match readable causality on the field. **Do not mark done until TESTING passes** (see `prompts/README.md`).

## GOAL

Synergies and calls matter in sim + UI.

## DEPENDS ON

P05, P02

## WORK

- Implement 8 schemes with breakpoints; board scanning for active bonuses
- O/D play-caller UI; chosen calls feed resolver modifiers
- Post-play “why” string (e.g. leverage win WR vs CB)

## TESTING

- Unit: breakpoint activation at exact thresholds (off-by-one guarded)
- Unit: inactive scheme grants zero bonus
- Statistical: Air Raid board vs soft coverage averages more pass yards than Power Run over ≥50 seeded plays (assert direction, not exact yards)
- Unit: each play-call changes at least one modifier vs neutral baseline
- Unit: “why” string non-empty on completed plays
- E2E: selecting a call updates selected state; scheme icons appear when board qualifies

## ACCEPTANCE

- Counter/comp tests prove schemes matter; UI e2e green

## OUTPUTS

src/data/schemes*, src/data/plays*, UI play-caller, sim hooks, tests/unit/schemes/** , tests/e2e/playcaller.spec.ts