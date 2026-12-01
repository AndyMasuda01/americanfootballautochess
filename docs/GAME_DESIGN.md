# Gridiron Autochess — Game Design

A browser American-football auto-battler in the style of TFT. You draft athletes from a shared pool, place them on hex boards for offense and defense, pick one play call per side, and watch condensed football series play out in a 3D stadium. Football points become Franchise HP damage. Last coach standing wins.

All numbers live in `src/data/rules.fixture.ts`; `tests/unit/gameDesignContract.test.ts` pins the key ones.

## Lobby and pairing

- 8 coaches: you plus 7 Standard AI coaches (economy / aggressive / balanced personalities).
- Each round every living coach is paired at random. Pairings avoid back-to-back rematches when possible. With an odd number alive, the odd coach out faces a **ghost** copy of another coach's board. The real coach takes damage as normal, and the copied coach takes none.
- A matchup is two series: your offense vs their defense, then theirs vs yours. Combined points decide the result.

## Round loop

1. **Income**: `base 5` gold, plus interest of 1 per 10 banked (cap 5), plus a win/loss streak bonus (2+ → 1, 4+ → 2, 5+ → 3).
2. **XP**: +2 passive XP from round 2; **Buy XP** costs 4 gold for 4 XP.
3. **Shop**: 5 offers rolled by your level's odds from the shared pool. Buy, sell (full refund by star value), reroll (2 gold), or **lock** the shop for next round.
4. **Place**: drag athletes from the 9-slot bench onto the **offense** and **defense** 7×4 hex boards. One athlete may play both sides (two-way).
5. **Call**: choose one offensive and one defensive play call. Each drawer entry shows an adaptive diagram of the call drawn over your actual board.
6. **Ready**: press Ready (Space), or the 45 s soft timer auto-readies. Pausing freezes the timer.
7. **Combat**: series play out, ending in a round summary (outcome, every lobby line, merges).

## Leveling and shop odds (TFT style)

Level = athletes allowed **per board** (offense and defense separately), 1 to 9.

| Level | XP to next | Tier 1 | Tier 2 | Tier 3 | Tier 4 | Tier 5 |
|------:|-----------:|------:|------:|------:|------:|------:|
| 1 | 2 | 100 | 0 | 0 | 0 | 0 |
| 2 | 2 | 100 | 0 | 0 | 0 | 0 |
| 3 | 6 | 75 | 25 | 0 | 0 | 0 |
| 4 | 10 | 55 | 30 | 15 | 0 | 0 |
| 5 | 20 | 45 | 33 | 20 | 2 | 0 |
| 6 | 36 | 30 | 40 | 25 | 5 | 0 |
| 7 | 48 | 19 | 35 | 35 | 10 | 1 |
| 8 | 72 | 18 | 25 | 32 | 22 | 3 |
| 9 | — | 10 | 20 | 25 | 35 | 10 |

Tier colors: 1 gray, 2 green, 3 blue, 4 purple, 5 gold. The shop bar shows the current odds strip; hover it for the full table.

Shared pool copies per athlete: tier 1 → 29, 2 → 22, 3 → 18, 4 → 12, 5 → 10.

## Stars

Three copies of the same athlete at the same star merge automatically, on the bench or on a board: 1★ → 2★ → 3★. Rating multipliers are ×1, ×1.18, and ×1.4, scaled by each athlete's `starScaling`. Shop cards glow when buying would upgrade, and pips show copies owned toward the next star.

## Hex boards and roles

Each side has a 7-column × 4-row hex board. Row 0 is the line of scrimmage. The hex decides the **role**:

| Offense | Hexes |
|---|---|
| WIDE | row 0, outer columns |
| SLOT | row 0, second-from-outside columns |
| LINE | row 0, middle three columns |
| POCKET | row 1 |
| BACK | rows 2–3 |

| Defense | Hexes |
|---|---|
| FRONT | row 0 |
| BOX | row 1, middle columns |
| NICKEL | row 1, outer columns |
| CORNER | row 2 |
| DEEP | row 3 |

Every position has a **role-fit** multiplier per role (`ROLE_FIT` in `src/sim/hex.ts`). A WR is natural at WIDE and poor at LINE. The tooltip shows the fit (Great / Good / Okay / Poor) for the hovered hex. Empty football slots (QB, OL, etc.) are filled by **walk-ons**, low-rated generic players, up to 11 on the field.

## Schemes (4 offense / 4 defense)

Air Raid, Power Run, Play Action, and Short Game on offense; Cover 2, Man Press, Pressure, and Soft Zone on defense. Each unique athlete on a board counts once toward its tags. Breakpoints at 2 and 3–4 add rating bonuses and tendencies (pass/run bias, pressure, coverage, deep threat). The left panel shows counts and the next breakpoint.

## Play calls

Calls such as Mesh, Four Verts, Inside Zone, Cover 3, Soft Zone, and Arena Blitz assign routes, runs, blocks, rushes, man coverage, and zones by role. They also add modifiers. The AI picks calls from its own strengths and counters what its opponent called last round.

## Series rules

- Start at the offense's own **25**.
- Up to **6 snaps** per series.
- On 4th-and-long in range (≤ 42 yards from the goal) the offense kicks. Otherwise it goes for it.
- If the snaps run out while in range, the series ends with a field goal try.
- Points: TD 7, FG 3, **defensive score 6** (every interception is returned as a pick six), safety 2.

## Franchise HP damage

- **Win**: `baseChip` 2 + 1 per 3-point margin + a stage bonus (+1 from round 5, +2 from 9, +3 from 13, +5 from 17).
- **Tie**: 1 to each coach.
- Start at 24 HP and are eliminated at 0.

## The spatial sim

`src/sim/playResolver.ts` is pure TypeScript (no React, three, or DOM) and seeded. Per snap it:

1. Builds both lineups from hex boards (role, fit, star and scheme modifiers).
2. Assigns every unit a job from the play calls.
3. Steps a 2D simulation: routes and separation, pass rush vs blocks, QB read and throw, catch or break-up or pick, run lanes, pursuit, and tackles.
4. Emits **tracks** (per-athlete keyframes), the **ball** path, **actions** (snap, throw, catch, tackle, sack, td, int...), presentation events, and a matchup-based **why** caption ("Rex beat Walk-on CB on a Post, 4.2 yards of separation...").

The same seed always yields the same play (`tests/unit/sim/determinism.test.ts`).

## Watchable football (presentation)

- **3D arena** (three.js via react-three-fiber): striped field, end zones, stadium bowl with a crowd that reacts to the action, light towers, scoreboard.
- **Chibi athletes**: code-built rigs with per-position builds, team colors, AI face decals, and a toon/outline look. Animation states: idle, stance, run, backpedal, throw, catch, block, tackle, celebrate.
- **Combat director** (`src/arena/CombatDirector.tsx`):
  - Each play runs huddle → jog to the line → set and cadence → live → whistle → celebration.
  - On big plays: hit-stop, camera shake, particles, a TD/INT/SACK stinger, and an instant replay with letterbox at half speed.
  - Camera modes: broadcast, follow, QB, punch-in, orbit.
- Playback at 1×/2×/4× and skip. Opponent series run at 1.5×. Reduced-motion and replay toggles live in settings.
- Quality presets low/medium/high/auto. Auto steps down when frame rate drops.

## UX

- Hover any athlete (shop, bench, board, scouted board, live combat) for the full card: ratings, tags with active highlights, role fit, and sell value.
- Click a coach in the lobby list to scout their boards read-only.
- Hotkeys: **D** reroll, **F** buy XP, **E** sell hovered, **Space** ready, **Tab** switch side, **Esc** pause.
- The match autosaves at the start of each prep phase. **Continue** on the main menu resumes it.

## Content bounds

28–32 athletes (currently 31), 8 schemes, 8–12 play calls.
