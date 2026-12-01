# American Football Auto-Chess — Prompt Library

Independent agent prompts materialized from the project plan. Run **one prompt per chat**; do not assume prior conversation context.

## Locked design (all prompts)

| Topic | Decision |
| --- | --- |
| Format | Hybrid **8-player** auto-chess lobby; combat = football series (your O vs their D and vice versa) |
| First ship | **Solo vs 7 AI**, fully client-side |
| Stack | **Vite + TypeScript**; pure `src/sim`; **PixiJS** field; **React** HUD |
| Roster | **Two-way** — same athletes can fill offense *and* defense formations (not two slots on the same side) |
| Economy | **Shared TFT-style pool** — finite copies; AI obeys scarcity |
| Meta damage | **Football points → Franchise HP** (yards are intra-series only) |
| Field | **Condensed 5–7** per side, top-down, not 11v11 |
| Bar | **Watchability > NFL fidelity** — football vocabulary and drama, abstracted for auto-battle fun |

Read `docs/GAME_DESIGN.md` and `docs/ART_STYLE.md` when they exist before implementing dependent prompts.

## How to run a prompt independently

1. Open a **new** agent chat (fresh context).
2. Attach or paste the contents of `prompts/<id>-<slug>.md` (or `@prompts/P01-app-scaffold.md` in Cursor).
3. Confirm **dependency prompts** are already merged in the repo (see YAML `depends_on`). Stub only if interfaces match the plan.
4. Implement **WORK** (or **INCLUDE** for design/art bible prompts), add **TESTING**, run commands, fix until green.
5. Do not edit the plan file; change the product repo only.

### Suggested order

```text
P00 → A01 (parallel) → P01 → P02 → P03 → P04 → P05 → P06 → P07
Art: A01 → A02 → A03/A04/A05/A06/A07 → A08
Data: D01 (after P00, A01), D02 (after P06 interfaces)
P08 (after P07 + art), Q01 (after art + P03/P05/P08), Q02 (last)
```

See the mermaid diagram in the plan for full parallelism (engineering vs art after P01+A01).

## Shared testing rules (every prompt)

- Prefer **automated tests**; use `docs/checklists/<id>.md` only for subjective art/UX judgment.
- New code → new or updated tests in the **same** change set.
- Run `npm test` before finishing; also run any prompt-specific scripts listed under **TESTING** in the prompt file (`test_commands` in frontmatter).
- **Never** delete or skip failing tests to “finish”; fix the product or fix a wrong test with rationale.
- **Engineering:** Vitest for logic; Playwright for user-visible flows when UI is touched.
- **Art/data:** `tests/assets/` validators (dimensions, manifests, required keys, ID coverage).
- A prompt is **incomplete** if features land without their tests.

## Engineering prompts — shared context

Append mentally to **P01–P08** (P00 defines the contract):

- In-browser American football auto-chess; hybrid 8-player lobby; solo vs 7 AI; Vite+TS; Pixi field; React HUD; pure `src/sim`; top-down; **no backend**.
- **Watchability > NFL 1:1** — condensed football that is fun to watch; authenticity where it helps, abstraction where the format needs it.
- **Do not mark done until the TESTING section passes.**

## Art prompts — shared context

- Follow art direction; **original** characters only (no Pokémon/NFL IP).
- PokéBonk/PMD-like detail + readability; PNG sheets + JSON meta; nearest-neighbor; transparent background.
- **Do not mark done** until automated asset checks pass and any manual checklist is filled.

## Frontmatter fields

| Field | Meaning |
| --- | --- |
| `id` | Prompt ID (e.g. `P02`) |
| `section` | Plan section name |
| `depends_on` | Prior prompt IDs that must be done (or compatible stubs) |
| `outputs` | Primary deliverables |
| `test_commands` | Commands to run before marking complete |
| `model_hint` | Suggested agent focus (coding vs art/docs) |

## File index

| File | ID |
| --- | --- |
| `P00-game-design.md` | Design contract |
| `A01-art-style-bible.md` | Art bible |
| `P01-app-scaffold.md` … `P08-juice-polish.md` | Engineering |
| `D01-athlete-roster.md`, `D02-schemes-playcalls.md` | Data |
| `A02-position-prototypes.md` … `A08-brand-menu.md` | Art |
| `Q01-art-integration.md`, `Q02-balance-pass.md` | QA |