---
id: A04
section: "Section 3 — Art: characters"
depends_on:
  - A02
  - A03
outputs:
  - assets/sprites/anims/**
  - anim manifest
  - tests/assets/anims.test.ts
  - docs/checklists/A04.md
test_commands:
  - npm test
model_hint: art — gameplay action animations, ball sprite
---

# A04 — Action animation packs

**Art context:** Follow Art Direction; original characters; PokéBonk/PMD-like detail + readability; PNG sheets + JSON meta; nearest-neighbor; transparent BG. Do not mark done until automated asset checks pass and the manual checklist is filled.

## GOAL

Gameplay anims for play playback.

## DEPENDS ON

A03 (or A02 for slice)

## WORK

Per needed archetype: block, throw, catch, handoff, tackle, sack, celebrate, hurt/fall

- 4–8 frames; consistent timing
- Ball 8×8 / 16×16 pixel football with spin frames

## TESTING

- Manifest completeness vs required event→anim keys used by src/render (import key list in test)
- Frame count/timing bounds; ball size assert
- docs/checklists/A04.md: tackle/catch readable at 1x (pass/fail with reviewer initials)

## ACCEPTANCE

- Key-binding tests pass; checklist done

## OUTPUTS

assets/sprites/anims/** , anim manifest, tests/assets/anims.test.ts, docs/checklists/A04.md