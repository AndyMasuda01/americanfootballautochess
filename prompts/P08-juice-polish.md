---
id: P08
section: "Section 1 — Engineering foundation"
depends_on:
  - P07
  - A03
  - A04
  - A05
  - A06
  - A07
outputs:
  - polish across render/ui
  - FX↔sim isolation tests
  - docs/checklists/P08-watch.md
test_commands:
  - npm test
  - npm run test:e2e
model_hint: coder — juice, watchability, FX without sim drift
---

# P08 — Juice & polish pass

## Engineering context

American football auto-chess in-browser; **hybrid 8-player lobby**; **solo vs 7 AI**; **Vite+TypeScript**; **Pixi** field; **React** HUD; pure `src/sim`; top-down; **no backend**. **Watchability > NFL fidelity** is the north star: **skip is mercy**, not the default path. Juice must not change sim outcomes. **Do not mark done until TESTING passes** (see `prompts/README.md`).

## GOAL

Make auto-battles worth watching: football drama, clarity, juice — without breaking correctness or pacing.

## DEPENDS ON

P07 + available art from A-section

## WORK

- Hit-stop / squash on tackle; TD celebration; turnover flash; 3rd/4th down & red-zone stingers
- Pre-snap telegraph (subtle route ghosts / pressure arrows — readable, not clutter)
- Audio hooks (placeholder beeps OK): snap, hit, crowd swell on explosive)
- Ensure play variety in presentation (don’t reuse identical timing envelopes every snap)
- HUD polish per ART_STYLE; reduce clutter; mobile-friendly layout
- Performance: 60fps with condensed packages on field (≤14 athletes + ball + VFX)

## TESTING

- Unit/integration: juice flags do not alter sim outcomes (FX on/off → same final DriveState)
- E2E: skip → identical result; 2x faster wall clock, same end state
- docs/checklists/P08-watch.md (required):
  - Would watch a full series without skip? (pass/fail)
  - Recognizable as football to a casual fan?
  - Causality readable (why matches picture)?
  - Opponent 2x still understandable?
  - Not too long / not too samey?
- Performance smoke: fixture ≤14 sprites + VFX for 3s under frame budget

## ACCEPTANCE

- Correctness tests green; P08-watch checklist all pass; no sim drift from FX

## OUTPUTS

polish across render/ui, FX↔sim isolation tests, docs/checklists/P08-watch.md