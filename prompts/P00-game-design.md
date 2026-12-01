---
id: P00
section: "Section 0 — Style & contracts"
depends_on: []
outputs:
  - docs/GAME_DESIGN.md
  - docs/game_design.schema.json OR src/data/rules.fixture.ts
  - tests/unit/gameDesignContract.test.ts
  - docs/checklists/P00.md
test_commands:
  - npm test
model_hint: general — design contract, docs, and fixture tests
---

# P00 — Shared game design contract

## GOAL

Write docs/GAME_DESIGN.md locking MVP rules so all later prompts agree.

## INCLUDE

- Round loop (income → shop → form → call → dual series → HP)
- Franchise HP damage formula (baseChip, tieChip, marginBonus, starPressure) + football point values (TD7/FG3/defTD6)
- Series start field position; max plays; 4th-down FG-or-punt rule
- Explicit: yards are intra-series only; pairings rotate opponents each round
- Two-way placement rules; shared pool copy table by cost tier; Ready + soft timer
- Board limits by coach level; shop size; reroll cost; interest
- Positions list; scheme list (4 O / 4 D) with breakpoints
- Play-call list (O/D) and how they modify matchups (one O + one D call per round)
- Pairing rules for 8 players; elimination; win condition
- **Watchable football manifesto:** keep vs change table; condensed package size; play drama timings; opponent series at 2x/highlight; presentation-log event types
- Animation timing targets (seconds per play, skip behavior) aligned to drama template
- Machine-readable mirror: docs/game_design.schema.json OR src/data/rules.fixture.ts exporting the numeric tables + presentation timing constants

## CONSTRAINTS

- Solo AI first; no networking
- Keep content counts to MVP (~24–30 athletes, ~8 schemes, ~8–10 calls)
- Prefer clarity over NFL completeness

## TESTING

- Add tests/unit/gameDesignContract.test.ts that imports the fixture/schema and asserts:
  - required keys exist (hpStarting, shopSize, rerollCost, interestCaps, damageByScore, coachLevelBoardSize)
  - content counts within MVP bounds
  - damage curve monotonic for TD ≥ FG ≥ 0
- Add docs/checklists/P00.md: “second reader can implement shop without asking rules questions” (pass/fail)

## ACCEPTANCE

- Docs + fixture agree; contract unit tests pass
- All numeric tables present (HP, gold, damage)

## OUTPUTS

docs/GAME_DESIGN.md, rules fixture/schema, tests/unit/gameDesignContract.test.ts, docs/checklists/P00.md