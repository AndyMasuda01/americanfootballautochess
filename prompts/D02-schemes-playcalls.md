---
id: D02
section: "Section 2 — Data content"
depends_on:
  - P00
  - P06
outputs:
  - src/data/schemes.ts
  - src/data/playCalls.ts
  - tests/unit/data/schemesPlayCalls.test.ts
test_commands:
  - npm test
model_hint: coder — scheme breakpoints, play-call matrices
---

# D02 — Scheme & play-call data

## GOAL

Finalize numeric modifiers for schemes/calls.

## DEPENDS ON

P00, P06 interfaces

## WORK

- Breakpoint tables; play-call vs coverage/front matrices
- Short player-facing descriptions

## TESTING

- Schema: all schemes have ≥2 breakpoints; ascending thresholds; non-empty descriptions
- Matrix completeness: every play-call has modifier row; no NaN/undefined
- Counter test: documented hard counter pair produces advantage in resolver helper
- Docs parity: names in GAME_DESIGN ⊆ data ids

## ACCEPTANCE

- Data tests + one hard-counter sim assertion pass

## OUTPUTS

src/data/schemes.ts, src/data/playCalls.ts, tests/unit/data/schemesPlayCalls.test.ts