---
id: P05
section: "Section 1 — Engineering foundation"
depends_on:
  - P00
  - P04
outputs:
  - src/sim/shop*
  - src/sim/pool*
  - src/ui/Shop*
  - data stubs
  - tests/unit/shop/**
  - tests/e2e/shop.spec.ts
test_commands:
  - npm test
  - npm run test:e2e
model_hint: coder — TFT shop, shared pool, two-way formations
---

# P05 — Shop, economy, roster

## Engineering context

American football auto-chess in-browser; **hybrid 8-player lobby**; **solo vs 7 AI**; **Vite+TypeScript**; **Pixi** field; **React** HUD; pure `src/sim`; top-down; **no backend**. **Shared TFT-style pool**; **two-way roster** (O+D formations); **condensed 5–7** board slots by coach level. **Watchability > NFL fidelity**. **Do not mark done until TESTING passes** (see `prompts/README.md`).

## GOAL

TFT-like prep phase.

## DEPENDS ON

P04, P00; athlete data stubs OK

## WORK

- Gold, interest, streak, reroll, buy/sell against **shared pool**
- Shop offers by cost tier; bench; place onto O formation and D formation (two-way)
- Two-way eligibility checks; athlete usable in O+D slots same round; not twice on same side
- Coach XP/level → board size (slots per formation)
- Drag-drop or click-to-place; Ready + soft timer; lock ends prep

## TESTING

- Unit: cannot buy without gold; sell refunds design rule; reroll deducts cost; interest formula matches fixture
- Unit: buying decrements shared pool; cannot buy when pool count is 0; selling returns copy to pool
- Unit: board size capped by coach level; placing beyond cap rejected
- Unit: illegal formation / two-way eligibility rejected; same athlete on O+D allowed when eligible
- Unit: seeded shop rolls are deterministic given pool state
- E2E: buy → bench → place O and D → Ready/lock enabled
- E2E: insufficient gold shows disabled/error and does not mutate gold

## ACCEPTANCE

- Economy/pool/two-way tests + e2e green
- Illegal placements blocked in UI and sim

## OUTPUTS

src/sim/shop*, src/sim/pool*, src/ui/Shop*, data stubs, tests/unit/shop/** , tests/e2e/shop.spec.ts