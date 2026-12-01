---
id: D01
section: "Section 2 — Data content"
depends_on:
  - P00
  - A01
outputs:
  - src/data/athletes.ts
  - tests/unit/data/athletes.test.ts
test_commands:
  - npm test
model_hint: coder — roster data, two-way positions, pool tiers
---

# D01 — Athlete roster data

## GOAL

Author MVP athlete definitions matching art IDs.

## DEPENDS ON

P00, A01 (IDs/names)

## WORK

- 24–30 athletes: id, displayName, primaryPosition, twoWayPositions[], cost, base ratings, scheme tags, star scaling
- Two-way maps (e.g. WR↔CB, TE↔LB, RB↔S); shared-pool copy counts by cost tier in rules/data
- Ensure each scheme has enough enablers
- Balance pass: cost curve 1–5

## TESTING

- Schema tests: every athlete has required fields; unique ids; position enums valid; cost in 1..5
- primary always eligible; twoWayPositions ⊆ allowed set
- Ratings bounded (e.g. 0..100); star scaling positive
- Coverage: each scheme tag appears on ≥N athletes per GAME_DESIGN
- Art ID contract: athlete.artId matches /^[a-z0-9_]+$/ and is unique
- Snapshot or count assert MVP size bounds

## ACCEPTANCE

- npm test data suite green; shop can roll full set from data

## OUTPUTS

src/data/athletes.ts, tests/unit/data/athletes.test.ts