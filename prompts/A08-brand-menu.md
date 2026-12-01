---
id: A08
section: "Section 4 — Art: world & UI"
depends_on:
  - A01
  - A02
  - A06
outputs:
  - assets/ui/menu/**
  - tests/e2e/mainMenu.spec.ts
  - docs/checklists/A08-brand.md
test_commands:
  - npm test
  - npm run test:e2e
model_hint: art — menu hero, logo, brand polish
---

# A08 — Brand & menu illustration

**Art context:** Follow Art Direction; original characters; PokéBonk/PMD-like detail + readability; PNG sheets + JSON meta; nearest-neighbor; transparent BG. Do not mark done until automated asset checks pass and the manual checklist is filled.

## GOAL

Main menu hero + logo lockup.

## DEPENDS ON

A01, A02

## WORK

- Logo wordmark (placeholder title "Gridiron Autochess" unless renamed)
- Menu background: stylized aerial field + 2–3 hero athletes posing
- Buttons using A06 kit

## TESTING

- Assets exist and dimensions within agreed menu canvas
- E2E: main menu shows logo alt/text + single primary CTA; CTA navigates to match
- docs/checklists/A08-brand.md: brand-first viewport, not dashboardy, pixel-consistent

## ACCEPTANCE

- E2E + checklist pass

## OUTPUTS

assets/ui/menu/** , tests/e2e/mainMenu.spec.ts, docs/checklists/A08-brand.md