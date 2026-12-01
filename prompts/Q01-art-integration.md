---
id: Q01
section: "Section 5 — Integration & QA"
depends_on:
  - A03
  - A04
  - A05
  - A06
  - A07
  - P03
  - P05
  - P08
outputs:
  - src/render/assets.ts
  - tests proving full resolution
  - cleaned placeholders
test_commands:
  - npm test
  - npm run test:e2e
model_hint: coder — asset loaders, kill placeholders, integration
---

# Q01 — Art–engine integration

## Engineering context

American football auto-chess in-browser; **Vite+TypeScript**; **Pixi** field; **React** HUD. Wire production art so matches show **readable condensed football** (watchability). **Do not mark done until TESTING passes** (see `prompts/README.md`).

## GOAL

Wire all manifests; kill placeholders.

## DEPENDS ON

A03–A07, P03, P05, P08

## WORK

- Loader for sheets; fallback warnings
- Portrait in shop/tooltips; anim binding table event→anim
- Replace capsules

## TESTING

- Unit: loader resolves every D01 artId; missing asset throws in dev mode
- Integration: match boot with production asset list has zero placeholder IDs in scene graph dump/helper
- E2E: shop portrait img/canvas for first offer is non-placeholder; field sprites textured
- tests/assets/noPlaceholders.test.ts scans for forbidden placeholder path tokens

## ACCEPTANCE

- Integration/e2e/asset tests green; no placeholder rectangles in normal match

## OUTPUTS

src/render/assets.ts, tests proving full resolution, cleaned placeholders