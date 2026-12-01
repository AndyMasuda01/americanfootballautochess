---
id: P04
section: "Section 1 — Engineering foundation"
depends_on:
  - P00
  - P02
  - P03
outputs:
  - src/app/matchLoop*
  - src/ui lobby HP strip
  - tests/unit/match/**
  - tests/e2e/matchShort.spec.ts
test_commands:
  - npm test
  - npm run test:e2e
model_hint: coder — match loop, Franchise HP, 8-player pairing
---

# P04 — Match loop, HP, 8-player pairing

## Engineering context

American football auto-chess in-browser; **hybrid 8-player lobby**; **solo vs 7 AI**; **Vite+TypeScript**; **Pixi** field; **React** HUD; pure `src/sim`; top-down; **no backend**. Football points → **Franchise HP**; yards do **not** persist across rounds; pairings **rotate** each round. **Watchability > NFL fidelity**. **Do not mark done until TESTING passes** (see `prompts/README.md`).

## GOAL

Full round structure with Franchise HP and pairings.

## DEPENDS ON

P02, P03, P00

## WORK

- 8 coaches (1 human + 7 stub AI with random legal boards)
- Pairing each round; both series (O vs D each way)
- Apply score → HP damage; eliminate at 0; free win vs ghost if odd
- Round transitions and match results screen

## TESTING

- Unit: pairing always produces legal pairs; eliminated coaches never paired; odd count gets bye once
- Unit: score→HP matches GAME_DESIGN fixture for win margin, shutout, tieChip 0–0, and defense-only win (e.g. 6–0 via pick-six vs 0–0 offense)
- Unit: yards do not persist into HP calc — only football points + margin formula
- Unit: coach at 1 HP taking fatal damage is eliminated; last coach standing ends match
- Integration: simulate N rounds with stub AI to terminal winner without throw
- E2E smoke: shortened match (test flag: start HP=5, 2 coaches) reaches results screen

## ACCEPTANCE

- All match-loop tests pass; HP strip updates in e2e
- Click-through shortened match works

## OUTPUTS

src/app/matchLoop*, src/ui lobby HP strip, tests/unit/match/** , tests/e2e/matchShort.spec.ts