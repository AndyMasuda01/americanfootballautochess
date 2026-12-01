---
id: P07
section: "Section 1 — Engineering foundation"
depends_on:
  - P04
  - P05
  - P06
outputs:
  - src/ai/**
  - tests/unit/ai/**
  - tests/integration/aiMatch.test.ts
test_commands:
  - npm test
model_hint: coder — client AI, shared pool fairness, headless matches
---

# P07 — AI lobby

## Engineering context

American football auto-chess in-browser; **hybrid 8-player lobby**; **solo vs 7 AI**; **Vite+TypeScript**; **Pixi** field; **React** HUD; pure `src/sim`; top-down; **no backend**. AI must obey **shared TFT pool** scarcity (no phantom copies) and **two-way** formation rules. **Watchability > NFL fidelity**. **Do not mark done until TESTING passes** (see `prompts/README.md`).

## GOAL

Replace stubs with competent Standard AI.

## DEPENDS ON

P05, P06, P04

## WORK

- AI shop policy (interest, level thresholds, scheme focus) under **shared pool** scarcity
- Two-way formation templates (O+D); play-call vs opponent tags
- Tunable aggression; no cheating — same pool/shop rules as human; may only use public info + own board

## TESTING

- Unit: AI never spends below 0 gold; never exceeds board cap; never takes pool below 0; only legal two-way actions
- Unit: with a shop full of scheme-tagged units + enough gold, AI increases count of focus-scheme units after prep
- Integration: headless 8-AI match completes within action-budget / timeout; produces single winner; pool ends non-negative
- Invariant: after each AI prep, O and D boards validate
- Optional soak: 5 consecutive headless matches without exception

## ACCEPTANCE

- Headless match tests pass; mid-game boards show scheme concentration in assertion helpers
- Full zero-input match completable in client

## OUTPUTS

src/ai/** , tests/unit/ai/** , tests/integration/aiMatch.test.ts