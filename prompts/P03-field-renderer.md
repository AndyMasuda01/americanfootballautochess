---
id: P03
section: "Section 1 — Engineering foundation"
depends_on:
  - P02
outputs:
  - src/render/**
  - tests/unit/render/**
  - tests/e2e/playback.spec.ts
  - docs/checklists/P03-watch.md
test_commands:
  - npm test
  - npm run test:e2e
model_hint: coder — PixiJS playback, presentation log, Playwright
---

# P03 — Field renderer + play playback

## Engineering context

American football auto-chess in-browser; **hybrid 8-player lobby**; **solo vs 7 AI**; **Vite+TypeScript**; **Pixi** field; **React** HUD; pure `src/sim`; top-down; **no backend**. **Watchability > NFL fidelity** — plays must read as condensed football highlights at **≈3–5s** normal / **≈6–8s** explosive; opponent series **2x** default. **Do not mark done until TESTING passes** (see `prompts/README.md`).

## GOAL

Turn presentation logs into condensed football that is fun to watch on a top-down pixel field.

## DEPENDS ON

P02; art can use colored placeholder capsules until A03 lands

## WORK

- Pixi pitch: yard lines, hashes, end zone, LOS, first-down marker
- Interpolate athletes/ball from PresentationEvents; highlight ball carrier; readable ball in flight
- Camera: follow ball; punch-in on climax/TD/turnover; ease back
- Timing respects design constants (≈3–5s normal / ≈6–8s explosive); seeded micro-variance
- Your series at 1x default; opponent series default 2x (user can override)
- Speed control 1x/2x/skip-to-result; React caption: down & distance, play call name, post-play why

## TESTING

- Unit: playback clock maps timestamps → positions monotonically; skip → terminal DriveState
- Unit: opponent-series playback rate defaults to 2x config constant
- Integration: fixed PlayLog skip-to-result == 100x run for yards/score
- Integration: climax events trigger camera punch-in flag/state in renderer harness
- E2E: fixture drive shows Down/Distance, then why/result banner; ball/carrier highlight present (test id)
- Regression: skip mid-play does not leave HUD “in progress”

## ACCEPTANCE

- Fixture series feels like readable football beats (checklist docs/checklists/P03-watch.md)
- Skip/desync tests pass; npm test + e2e green

## OUTPUTS

src/render/** , tests/unit/render/** , tests/e2e/playback.spec.ts, docs/checklists/P03-watch.md