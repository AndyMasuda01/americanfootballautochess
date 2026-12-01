---
id: A03
section: "Section 3 — Art: characters"
depends_on:
  - A02
  - D01
outputs:
  - assets/sprites/athletes/**
  - manifests
  - tests/assets/rosterCoverage.test.ts
test_commands:
  - npm test
model_hint: art — full roster sprites, D01 ID coverage
---

# A03 — Full MVP athlete sprite batch

**Art context:** Follow Art Direction; original characters; PokéBonk/PMD-like detail + readability; PNG sheets + JSON meta; nearest-neighbor; transparent BG. Do not mark done until automated asset checks pass and the manual checklist is filled.

## GOAL

Produce remaining athletes to reach 24–30 unique bodies/recolors with unique faces/gear details.

## DEPENDS ON

A02, D01 IDs

## WORK

- Prefer unique pixels per athlete; recolors only for minor variants
- Idle + run minimum for all; shared anims allowed for OL cluster if quality holds
- Shop portrait 48×48 each

## TESTING

- Coverage: every D01 athlete id has gameplay sheet + portrait path in manifest
- Naming matches loader contract regex
- No zero-byte / corrupt PNG
- Diff smoke: optional hash file lists assets (detect accidental deletes in CI)

## ACCEPTANCE

- tests/assets/rosterCoverage.test.ts green

## OUTPUTS

assets/sprites/athletes/** , manifests, tests/assets/rosterCoverage.test.ts