---
id: A07
section: "Section 4 — Art: world & UI"
depends_on:
  - A01
  - P08
outputs:
  - assets/sprites/vfx/**
  - tests/assets/vfx.test.ts
  - docs/checklists/A07.md
test_commands:
  - npm test
model_hint: art — sparse pixel VFX for juice/telegraphs
---

# A07 — VFX & telegraphs

**Art context:** Follow Art Direction; original characters; PokéBonk/PMD-like detail + readability; PNG sheets + JSON meta; nearest-neighbor; transparent BG. Do not mark done until automated asset checks pass and the manual checklist is filled.

## GOAL

Small pixel VFX for juice.

## DEPENDS ON

A01, P08 needs

## WORK

- Impact stars, dust puffs, route ghost dots, incomplete X, TD flash, turnover bang
- Keep sparse; readability first

## TESTING

- Each VFX frameCount ≤16; required set present
- Shape+color note in manifest for CB safety (field present)
- docs/checklists/A07.md: readable at gameplay scale

## ACCEPTANCE

- Asset tests + checklist pass

## OUTPUTS

assets/sprites/vfx/** , tests/assets/vfx.test.ts, docs/checklists/A07.md