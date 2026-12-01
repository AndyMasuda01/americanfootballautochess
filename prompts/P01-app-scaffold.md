---
id: P01
section: "Section 1 — Engineering foundation"
depends_on:
  - P00
outputs:
  - package.json
  - vite/vitest/playwright configs
  - src/** skeleton
  - tests/** harness
  - README.md
test_commands:
  - npm test
  - npm run test:e2e
model_hint: coder — Vite, TypeScript, React, PixiJS, Vitest, Playwright
---

# P01 — App scaffold

## Engineering context

American football auto-chess in-browser; **hybrid 8-player lobby**; **solo vs 7 AI**; **Vite+TypeScript**; **Pixi** field; **React** HUD; pure `src/sim`; top-down; **no backend**. **Two-way roster**; **shared TFT pool**; football points → **Franchise HP**; **condensed 5–7** per side. **Watchability > NFL fidelity** — fun to watch condensed football; not a 1:1 NFL sim. **Do not mark done until TESTING passes** (see `prompts/README.md` shared testing rules).

## GOAL

Bootstrap playable empty shell in browser with a green test harness.

## DEPENDS ON

P00 (rules doc may be stubbed if missing; create minimal types)

## WORK

- Vite + TypeScript + React + PixiJS
- Routes/scenes: Main Menu → Match (placeholder field + HUD chrome) → Results stub
- Folder layout: src/sim src/data src/ai src/render src/ui src/app + tests/unit|integration|e2e|assets
- Vitest + Testing Library; Playwright e2e project
- Pixel-perfect CSS: image-rendering: pixelated; base resolution scale strategy
- npm scripts: test, test:unit, test:e2e, test:assets
- README with scripts

## TESTING

- Unit: smoke test that a trivial pure function or app constant exports
- E2E: Playwright — open app, see main menu title/CTA, click Start, assert match HUD landmark visible
- CI-local: npm test runs unit; document test:e2e separately if browsers needed
- Fail build if TS errors

## ACCEPTANCE

- npm install && npm run dev shows menu → match shell
- npm test green; Playwright smoke green
- Strict TS; no backend

## OUTPUTS

package.json, vite/vitest/playwright configs, src/** skeleton, tests/** harness, README.md