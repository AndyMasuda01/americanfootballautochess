---
id: Q02
section: "Section 5 — Integration & QA"
depends_on:
  - P07
  - D01
  - D02
  - Q01
outputs:
  - docs/BALANCE_NOTES.md
  - balance harness
  - data tweaks
  - docs/checklists/Q02-ux.md
test_commands:
  - npm test
  - npm run test:balance
model_hint: coder — balance harness, AI batch playtest
---

# Q02 — Playtest & balance pass

## Engineering context

**Hybrid 8-player** lobby; **shared TFT pool**; **Franchise HP** from football points; **≥2 viable strategies** and **watchability** targets from GAME_DESIGN. **Do not mark done until TESTING passes** (see `prompts/README.md`).

## GOAL

Tune fun/fairness after vertical integration with measurable gates.

## DEPENDS ON

P07, D01, D02, Q01

## WORK

- Headless AI-vs-AI batch (≥20 matches recommended; minimum 10)
- Adjust costs/modifiers; watchability defaults
- Fix top UX friction from checklist

## TESTING

- Automated balance harness writes tests/output/balance_stats.json (win rates by primary scheme)
- Assert ≥2 schemes each have winRate ≥20% in batch (or document exception + retune until true)
- Assert no single scheme ≥60% wins (dominance cap) — retune if violated
- npm test includes harness smoke (1–2 matches) ; full batch via npm run test:balance
- docs/checklists/Q02-ux.md friction list resolved or ticketed

## ACCEPTANCE

- BALANCE_NOTES.md cites stats file; dominance/diversity asserts pass
- UX checklist done

## OUTPUTS

docs/BALANCE_NOTES.md, balance harness, data tweaks, docs/checklists/Q02-ux.md