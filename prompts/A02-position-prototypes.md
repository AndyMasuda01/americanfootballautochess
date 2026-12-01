---
id: A02
section: "Section 3 — Art: characters"
depends_on:
  - A01
outputs:
  - assets/sprites/prototypes/**
  - tests/assets/prototypes.test.ts
  - docs/checklists/A02-blind.md
test_commands:
  - npm test
model_hint: art — 32×32 position gold standards, asset validators
---

# A02 — Position prototype set (gold standards)

**Art context:** Follow Art Direction; original characters; PokéBonk/PMD-like detail + readability; PNG sheets + JSON meta; nearest-neighbor; transparent BG. Do not mark done until automated asset checks pass and the manual checklist is filled.

## GOAL

Create 9 gold-standard 32×32 athletes (one per position: QB RB WR TE OL DL LB CB S) + matching 48×48 portraits.

## DEPENDS ON

A01

## WORK

- Idle + run (4–6 frames) for each
- Distinct silhouettes; jersey numbers readable at 2× scale
- Export sheets + frame JSON

## TESTING

- Asset tests: each prototype sheet frame size == 32×32; portraits == 48×48; PNG has alpha
- Manifest lists idle+run with frameCount in 4..8; durationMs present
- Color count ≤ style_tokens maxColorsPerSprite (approx via unique RGBA)
- docs/checklists/A02-blind.md: blind position ID ≥7/9 recorded with answers

## ACCEPTANCE

- Asset validators green; blind checklist ≥7/9
- Matches style bible

## OUTPUTS

assets/sprites/prototypes/** , tests/assets/prototypes.test.ts, docs/checklists/A02-blind.md