# Gridiron Autochess

Browser American-football auto-battler in the style of TFT. You play an 8-coach lobby (you plus 7 AI) with a shared shop pool, two-way rosters on 7×4 hex boards, and TFT leveling and odds. Offensive series play out as 3D chibi football and chip Franchise HP.

**Play online:** [andymasuda01.github.io/americanfootballautochess](https://andymasuda01.github.io/americanfootballautochess/)

Multiplayer lobbies run on PartyServer, a Cloudflare Worker you deploy to your own free Cloudflare account (PartyKit’s hosted service shut down in October 2026). Locally: `npm run party:dev`, then `npm run dev`, and open Play online. The invite link is `/lobby/CODE`. Sign in once with `npx wrangler login`, deploy with `npm run party:deploy`, and set `VITE_PARTYKIT_HOST` to the `*.workers.dev` host it prints (no scheme). The Pages workflow reads that same variable.

## Quick start

```bash
npm install
npm run dev               # http://localhost:5173
```

Production builds deploy to GitHub Pages on every push to `main` (see `.github/workflows/deploy-pages.yml`).

## Scripts

| Script | Purpose |
|--------|---------|
| `npm run dev` | Vite dev server |
| `npm run party:dev` | Local lobby server (port 8787) |
| `npm run party:deploy` | Deploy the lobby server to your Cloudflare account |
| `npm run build` | Typecheck + production build |
| `npm run check` | Typecheck + lint + all Vitest suites |
| `npm test` | Vitest unit and integration tests |
| `npm run test:e2e` | Playwright flows: buy, drag to hex, tooltip, play caller, scouting, passive offerings (Kickoff/Halftime), combat, save/resume, visual, perf (writes `tests/output/perf.json`) |
| `npm run test:balance` | Balance harness (set `BALANCE_FULL=1` for 20-match gates) plus the passive balance guard |
| `npm run balance:passives -- 800` | Full passive balance report (`tests/output/passive_balance.json`) |
| `npm run art:process` | Re-key and crop AI art in `assets/source/athletes` into portraits, face decals, and the manifest |

## Architecture

- `src/sim`: pure, seeded TypeScript rules. Covers hex boards, roles, the spatial play resolver, series, shop, pool, leveling, merges, and match flow. No React, three, or DOM.
- `src/data`: athletes, schemes, play calls, rules fixture, athlete looks, and the art manifest.
- `src/ai`: the Standard AI (economy, board arrangement, counter-calls) and headless matches.
- `src/app`: match controller and reducer, settings, save/resume.
- `src/arena`: the three.js scene (react-three-fiber).
  - Field, stadium, hex prep boards, and chibi athletes.
  - Combat director, camera rig, and VFX.
- `src/audio`: WebAudio synth sound effects and crowd.
- `src/ui`: React HUD, modals, tooltips, and the main menu.
- `docs/`: game design, art style, balance notes.

## Test flags

URL params: `?seed=7&startGold=60&startHp=5&coaches=2&shortMatch=1`, and `&resume=1` to load the autosave. `window.__gridiron` exposes `getState`/`dispatch`, and `window.__gridironScene` projects hexes and bench slots to screen pixels for e2e drags.

## Design locks

- Coaches trade offensive series, and points become HP damage. The defense can score.
- Two-way roster plus a shared TFT-style pool.
- One offensive and one defensive call per round.
- Series start at the offense's own 25 (the Great Return passive moves it to the 37).
- A free passive at Kickoff, then a new offering each quarter (2nd Quarter, Halftime, 4th Quarter). Passives stack.
- Watchability over NFL 1:1 fidelity.
