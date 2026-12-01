---
id: A06
section: "Section 4 — Art: world & UI"
depends_on:
  - A01
outputs:
  - assets/ui/**
  - gallery route
  - tests/assets/uiKit.test.ts
  - tests/e2e/uiGallery.spec.ts
  - docs/checklists/A06-contrast.md
test_commands:
  - npm test
  - npm run test:e2e
model_hint: art — pixel HUD kit, React gallery route
---

# A06 — HUD / shop UI kit

**Art context:** Follow Art Direction; original characters; PokéBonk/PMD-like detail + readability; PNG sheets + JSON meta; nearest-neighbor; transparent BG. Do not mark done until automated asset checks pass and the manual checklist is filled.

## GOAL

Pixel UI matching PokéBonk-like clarity for React HUD.

## DEPENDS ON

A01

## WORK

- Panels, buttons (up/down/disabled), gold coin, HP heart/bar, stars 1–3
- Scheme icons (8), position icons, play-call cards
- Shop slot frame, bench slot, timer pip
- 9-slice or consistent corner radius in pixels (e.g. 2–4px)
- Optional /ui-gallery route

## TESTING

- Manifest: all required UI icons present (scheme×8, positions, stars, coin, hp)
- E2E: /ui-gallery loads and shows button states without console errors
- docs/checklists/A06-contrast.md: contrast on dark panel + on grass samples

## ACCEPTANCE

- Asset + gallery e2e green; contrast checklist done

## OUTPUTS

assets/ui/** , gallery route, tests/assets/uiKit.test.ts, tests/e2e/uiGallery.spec.ts, docs/checklists/A06-contrast.md