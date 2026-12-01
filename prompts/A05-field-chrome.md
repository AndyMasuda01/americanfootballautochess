---
id: A05
section: "Section 4 — Art: world & UI"
depends_on:
  - A01
outputs:
  - assets/sprites/field/**
  - tests/assets/field.test.ts
  - docs/checklists/A05.md
test_commands:
  - npm test
model_hint: art — field tiles, yard markers, top-down chrome
---

# A05 — Field & stadium chrome

**Art context:** Follow Art Direction; original characters; PokéBonk/PMD-like detail + readability; PNG sheets + JSON meta; nearest-neighbor; transparent BG. Do not mark done until automated asset checks pass and the manual checklist is filled.

## GOAL

Top-down pixel field tile set and markers.

## DEPENDS ON

A01

## WORK

- Grass variants, yard lines, hash marks, end zone pattern, sideline
- LOS bar, first-down marker, football shadow
- Subtle crowd/sideline strip (not busy)

## TESTING

- Tile sizes match style tokens / grid constants exported from render config
- Required tile keys present in field manifest
- docs/checklists/A05.md: readability under sprites (pass/fail)

## ACCEPTANCE

- Asset tests green; checklist pass

## OUTPUTS

assets/sprites/field/** , tests/assets/field.test.ts, docs/checklists/A05.md