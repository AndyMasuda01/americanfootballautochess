---
id: A01
section: "Section 0 — Style & contracts"
depends_on: []
outputs:
  - docs/ART_STYLE.md
  - assets/_refs/style_tokens.json
  - tests/assets/styleTokens.test.ts
  - docs/checklists/A01.md
test_commands:
  - npm test
model_hint: general — pixel art bible, style tokens, asset tests
---

# A01 — Pixel art style bible

**Art context:** Follow Art Direction; original characters; PokéBonk/PMD-like detail + readability; PNG sheets + JSON meta; nearest-neighbor; transparent BG. Do not mark done until automated asset checks pass and the manual checklist is filled.

## GOAL

Create the visual source of truth for all sprite/UI generation.

## INCLUDE

- Palette(s): field greens, chalk white, jersey primaries (8 coach colors), skin/gear neutrals
- Sprite sizes: 32×32 gameplay, 48×48 shop portrait, UI icon 16×16 / 24×24
- Outline, shadow blob, and idle bob rules
- Position silhouette sheet (1 example pose each)
- Do/Don’t: no motion blur, no thick AA, no illegible numbers, no purple neon UI
- Naming: athleteId_anim_dir_frame.png / sheet conventions
- Reference feel: PokéBonk/PMD — detailed identifiable pixels, warm, strong outline — football original IP only
- Machine-readable: assets/_refs/style_tokens.json (sizes, maxColorsPerSprite, outlinePx, allowed canvas sizes)

## TESTING

- tests/assets/styleTokens.test.ts validates style_tokens.json schema and allowed sizes
- docs/checklists/A01.md: gold-standard description review (QB/WR) signed off for silhouette clarity

## ACCEPTANCE

- Another artist or image model can produce on-style assets from this doc alone
- Token tests pass; checklist completed

## OUTPUTS

docs/ART_STYLE.md, assets/_refs/style_tokens.json, tests/assets/styleTokens.test.ts, docs/checklists/A01.md