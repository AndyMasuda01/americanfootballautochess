# Gridiron Autochess — Game Design

A browser American-football auto-battler in the style of TFT. You draft athletes from a shared pool, place them on hex boards for offense and defense, pick one play call per side, and watch condensed football series play out in a 3D stadium. Football points become Franchise HP damage. Last coach standing wins.

All numbers live in `src/data/rules.fixture.ts`; `tests/unit/gameDesignContract.test.ts` pins the key ones.

## Lobby and pairing

- 8 coaches: you plus 7 Standard AI coaches (economy / aggressive / balanced personalities).
- Each round every living coach is paired at random. Pairings avoid back-to-back rematches when possible. With an odd number alive, the odd coach out faces a **ghost** copy of another coach's board. The real coach takes damage as normal, and the copied coach takes none.
- A matchup is two series: your offense vs their defense, then theirs vs yours. Combined points decide the result.

## Round loop

1. **Income**: start with 6 gold. Base income grows by quarter: **5** in Q1 (rounds 1–4), **6** in Q2 (5–8), **7** from Halftime (9–12), and **8** in Q4 and OT (13+). Add interest of 1 per 10 banked (cap 5) and a win/loss streak bonus (2+ → 1, 4+ → 2, 5+ → 3). Every level adds a slot on *both* boards, so the climbing base income and the gentler XP curve below pay for staffing two teams while still letting you bank interest. `npm run balance:economy` prints AI gold, level and board value by round; AI coaches reach about level 7 by round 15, up from 5.9.
2. **XP**: +2 passive XP from round 2; **Buy XP** costs 4 gold for 4 XP.
3. **Shop**: 5 offers rolled by your level's odds from the shared pool. Buy, sell (full refund by star value), reroll (2 gold), or **lock** the shop for next round. You can also lock a single card with its padlock. That athlete stays in his slot through rerolls and new rounds until you buy him or unlock him, unless the shared pool runs out of him.
4. **Place**: drag athletes from the 9-slot bench onto the **offense** and **defense** 7×4 hex boards. One athlete may play both sides (two-way).
5. **Call**: choose one offensive and one defensive play call. Each drawer entry shows an adaptive diagram of the call drawn over your actual board.
6. **Ready**: press Ready (Space), or the 75 s soft timer auto-readies (long enough to set and scout both an offense and a defense board). Pausing freezes the timer. The last 3 seconds tick with a rising shot-clock beep and a pulse on the timer.
7. **Combat**: series play out, ending in a round summary (outcome, every lobby line, merges).

On rounds 1, 5, 9 and 13 a **passive offering** pops up before you can Ready (see below).

## Passives (quarter offerings)

The match is split into quarters, and the top bar shows the current one: **Q1** (rounds 1–4), **Q2** (5–8), **Q3** (9–12), **Q4** (13–16), then **OT** from round 17, when the +20 stage damage starts.

Each quarter opens with an offering popup, TFT augment style:

| Round | Offering |
|---|---|
| 1 | **Kickoff**: your first passive, free |
| 5 | **2nd Quarter** |
| 9 | **Halftime** |
| 13 | **4th Quarter** |

How offerings work:

- **The offer:** 3 cards, each from a different category (Economy, Growth, Clutch, Offense, Defense, Team), never one you already own. Passives last all game and stack.
- **Picking:** click a card or press 1/2/3. Hide the popup (H) to study the board, and show it again with the banner.
- **Timing:** offering rounds add 15 s of prep. Ready waits for a pick, and if the timer runs out the first card is taken.
- **AI coaches** take passives too, leaning toward their personality, plus clutch picks when low on HP. Their passive icons appear in the lobby list for scouting.
- **Quarter scaling:** some values depend on the quarter a passive is taken in, so a late pick is still worth it. Values below are listed for Q1 / Q2 / Q3 / Q4.

| Passive | Category | Effect |
|---|---|---|
| Signing Bonus | Economy | 10 / 13 / 16 / 20 gold now |
| Booster Club | Economy | +2 gold every round; 2 / 4 / 6 / 9 gold now |
| Trust Fund | Economy | interest per 6 gold instead of 10 (cap 5); 7 / 8 / 8 / 10 gold now |
| Scouting Department | Economy | first 2 rerolls each round free; 0 / 3 / 6 / 9 gold now |
| Film Study | Growth | +1 / 2 / 2 / 2 XP every round; 0 / 2 / 4 / 6 XP now |
| Rookie Class | Growth | 4 ×2-cost / 3 ×3-cost / 3 ×3-cost / 3 ×4-cost athletes from the pool |
| Practice Squad | Growth | +1 athlete per board (Q3/Q4 only) |
| Franchise Tag | Clutch | +16 / 16 / 12 / 8 HP |
| Bend Don't Break | Clutch | −4 damage from losses, minimum 4 (Q2+) |
| Run It Up | Clutch | wins deal +4 damage and earn 2 / 2 / 1 / 1 gold |
| Gunslinger | Offense | +9 Pass, +7 Hands, pass bias |
| Ground & Pound | Offense | +9 Power, +8 Block, run bias |
| Two-Minute Drill | Offense | +1 snap per series |
| Great Return | Offense | series start at your own 37 |
| Big Leg | Offense | +20 yd FG range, +30 kicking |
| Iron Curtain | Defense | +9 Power, +7 Block, pressure |
| Ball Hawks | Defense | +10 Cover, +9 Hands, coverage |
| Blitz Package | Defense | +6 Speed, +5 Vision, heavy pressure |
| Speed Kills | Team | +3 / 4 / 4 / 5 Speed on both sides |
| System Coach | Team | your biggest scheme per side counts +1 (prefers one that reaches a breakpoint) |
| Two-Way Stars | Team | +5% ratings for athletes on both boards |
| Star Power | Team | +6% ratings for 2★/3★ athletes |

**Balance method.** `npm run balance:passives -- 800` plays AI lobbies where every coach picks at random, then scores each pick as its final placement minus the average placement of the coaches offered a passive in the same match and round. Raw placement would favor late picks, because only survivors see Q3/Q4. The report goes to `tests/output/passive_balance.json`. With the current values, every passive sits within ±0.25 placements of the field (spread ≈ 0.5, about 0.08 standard error per passive). `tests/integration/passiveBalance.test.ts` guards a smaller deterministic sample.

## Leveling and shop odds (TFT style)

Level = athletes allowed **per board** (offense and defense separately), 1 to 9.

| Level | XP to next | Tier 1 | Tier 2 | Tier 3 | Tier 4 | Tier 5 |
|------:|-----------:|------:|------:|------:|------:|------:|
| 1 | 2 | 100 | 0 | 0 | 0 | 0 |
| 2 | 2 | 100 | 0 | 0 | 0 | 0 |
| 3 | 6 | 75 | 25 | 0 | 0 | 0 |
| 4 | 10 | 55 | 30 | 15 | 0 | 0 |
| 5 | 16 | 45 | 33 | 20 | 2 | 0 |
| 6 | 28 | 30 | 40 | 25 | 5 | 0 |
| 7 | 40 | 19 | 35 | 35 | 10 | 1 |
| 8 | 56 | 18 | 25 | 32 | 22 | 3 |
| 9 | — | 10 | 20 | 25 | 35 | 10 |

Tier colors: 1 gray, 2 green, 3 blue, 4 purple, 5 gold. The shop bar shows the current odds strip; hover it for the full table.

Shared pool copies per athlete: tier 1 → 29, 2 → 22, 3 → 18, 4 → 12, 5 → 10.

## Stars

Three 1★ copies of the same athlete merge automatically, on the bench or on a board, into a 2★. Two 2★ copies merge into a 3★ (six 1★ copies in all, so a 3★ is reachable while staffing both boards). Rating multipliers are ×1, ×1.18, and ×1.4, scaled by each athlete's `starScaling`: commons gain +15–18% at 2★, legendaries +32% (×1.72 at 3★). Shop cards glow when buying would upgrade, and pips show copies owned toward the next star.

Star value is balanced by gold (`npm run balance:stars`, `scripts/star-balance.ts`). A 2★ team of commons is even with a 1★ team of tier-3s (3g a slot). A 3★ team of commons still matches a 2★ team of tier-3s in a duel, and now costs 6g a slot rather than 9g. The same roster at 2★ beats itself at 1★ about 66% of the time with commons and 81% with tier-3s.

Ratings shown on a placed or benched athlete are what he plays with: base × stars × role fit × passives. Fit scales from 100% at a natural spot down to 40% at a total mismatch, so the spot often matters more than the star. The tooltip lists each multiplier ("★★ +17%", "Nickel fit −11%"), colors boosted stats gold and reduced ones red, and shows the base value on hover.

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
- Passives can move the start (Great Return), add a snap (Two-Minute Drill), or extend field goal range (Big Leg).

## Franchise HP damage

- **Win**: `baseChip` 8 + 4 per 3-point margin + a stage bonus (+4 from round 5, +8 from 9, +12 from 13, +20 from 17).
- **Tie**: 4 to each coach.
- A lost round always costs at least `minWinDamage` 4, even after the loser's damage reduction.
- Start at 100 HP, like TFT, and are eliminated at 0. Every HP number is the old 24 HP scale times 4 (passives and AI thresholds too), so pacing is unchanged: about 17 rounds per match, first knockout near round 9 (`npm run balance:economy`).
- During combat the score bug and stadium scoreboard both show the running round score (`liveRoundScore`). The human's series plays first, so its points stay up while the opponent has the ball.

## The spatial sim

`src/sim/playResolver.ts` is pure TypeScript (no React, three, or DOM) and seeded. Per snap it:

1. Builds both lineups from hex boards (role, fit, star and scheme modifiers).
2. Assigns every unit a job from the play calls.
3. Steps a 2D simulation: routes and separation, pass rush vs blocks, QB read and throw, catch or break-up or pick, run lanes, pursuit, and tackles.
4. Emits **tracks** (per-athlete keyframes), the **ball** path, **actions** (snap, throw, catch, tackle, sack, td, int...), presentation events, and a matchup-based **why** caption ("Majestic beat Walk-on CB on a Post, 4.2 yards of separation...").

**Pursuit is physical**: each chaser starts from where he actually is on the field (0.22 s reaction after he is freed from his block or route) and keeps a trail of where he has been through the carry. Every move toward the ball, including a juke whiff, a dive's lunge, and the final tackle, runs from the end of that trail at no more than his top speed. Blockers engage and shed at a running pace too. `tests/unit/sim/spatial.test.ts` checks that divers and tacklers never close faster than they can run.

**Every role has a job, with or without the ball.** Measured by `npm run balance:roles` (`scripts/role-impact.ts`): a 9-man walk-on offense against a 9-man walk-on defense, with one role at a time boosted by +25 or removed, reporting the change in yards per play for every offensive call. Add `-- 300 FRONT,BOX` to face a strong front, where protection matters most.
- **Decoys (pass plays)**: every route runner draws a man defender; two receivers in one zone overload it; crossing routes rub off man coverage. Removing the wide receivers costs Four Verts about 11 yards per play even though they rarely catch the ball. A completion credits the decoy that pulled the nearest defender away ("Velocity's Go pulled Lockdown away").
- **Clear-outs (run plays)**: on a run, a receiver running a route still drags his man, and vertical routes push deep help back, until the defender reads run. Low-vision defenders read it later.
- **Downfield blocks (run plays)**: blockers left over after the line fits (receivers, tight ends in the slot, uncovered linemen) take the secondary defender nearest the running lane. Their block, power and speed against his power, speed and vision decide whether he is walled off and for how long. These show as an `engage` action (both players hold block poses) and are credited on good gains ("Brock walled off Dashington downfield").
- **Line**: a sealed defender stays out of the play longer the more the blocker won by, and every seal in the hole makes the carrier a little harder to tackle. Against a strong front, a +25 line is worth about 9 yards per Inside Zone carry.
- **Backs in protection**: linemen and receivers take the rushers in front of them first; backs pick up whoever is left, usually the blitzer, using block and vision. A back with a chip assignment stays in to block if a rusher would otherwise come free; otherwise he chips the nearest rusher (his block rating helps the lineman) and releases into his route. Credited as "X picked up the blitzing Y".
- **Play-action**: the fake sells as hard as the back is a threat to run (speed, power, vision). Linebackers bite visibly, hook defenders lose up to 2 yards of leverage, and deep zones give up a little on vertical routes. Credited as "X's fake froze Y".
- Credits never name the defender who made the tackle, and blocks that would only begin after the whistle are dropped.

**Dive tackles**: a pursuer who can't quite reach the ball carrier on foot (no more than 1 yard short) may lay out. He launches 0.4 s before contact and lands at the carrier's hip (1.5 yards). The lunge covers only what he could run in that time plus the gap. Dives happen on about 6% of carries, at most two per carry, and about 38% of them make the tackle. The make chance is 20–65%: higher with the diver's power, speed and vision and a smaller gap, lower against an elusive carrier. A made dive is the tackle; a miss leaves the diver on the turf and out of the chase. Captions say "slipped a diving X" or "X dove and tripped him up from behind".

**Possession**: ball keys are sorted with the hand-off key last at equal times, so a catch, pick or hand-off always leaves the new holder carrying the ball (`tests/unit/sim/spatial.test.ts` checks every TD scorer holds it).

The same seed always yields the same play (`tests/unit/sim/determinism.test.ts`).

## Watchable football (presentation)

- **3D arena** (three.js via react-three-fiber): striped field, end zones, stadium bowl with a crowd that reacts to the action, light towers, scoreboard.
- **Branding**: the GFL (Gridiron Football League) shield, a pro-league style crest (`src/brand/gflShield.ts`), is painted at midfield, shown on the main menu (`src/ui/GflShield.tsx`) and used as the favicon (`scripts/write-favicon.ts`). The "GFL" letters are chamfered block-letter paths (`LETTERS_PATH`), centered on the shield and raised into its upper half, so they look the same in every font environment. End zones read "GFL" outside a match.
- **Team colors** (`src/data/teams.ts`): every coach has a franchise palette. In a solo match you are Royal Blue, and AI coach slots map to Gold Rush, Crimson & Gold, Brown & Orange, Purple & Gold, Black & Silver, Orange & Navy, Teal & Black and Navy & Silver. In an online lobby those eight franchises are shuffled from the match seed and dealt to the seats, so every coach, including you, wears the same color on every screen. A ghost wears the colors of the coach it copies. No palette uses a green jersey, which would sink into the turf. You always wear home in a solo match, and a clashing opponent switches to a white away kit, trimmed and numbered in its team color, when the two home jerseys are within 50° of hue or both very dark, so the sides never look alike (this also covers blue vs purple and blue vs teal for color-blind players). Online uses the same clash rule, but the higher seat is the one that wears white, so both clients agree. The colors follow the team everywhere: the score bug, the stadium scoreboard names, the end zones (each in its team's color), lobby avatars, and the crowd (about 55% in your colors, 35% in the opponent's). In prep, both end zones are in your color.
- **Chibi athletes**: code-built rigs with per-position builds, team colors, and a toon/outline look. Animation states: idle, stance, run, backpedal, QB dropback (faces downfield, ball at the chest, stepping backward), throw, catch, block, tackle, dive, celebrate.
  - **Helmet**: a real shell (one merged mesh) with an open face, jaw guards, a crown stripe in the team's contrast color, a star decal on each side, a tube face mask (two horizontal bars and a center bar), and an optional tinted visor.
  - **Face**: a stylized, hand-drawn canvas face (`faceTexture` in `src/arena/athlete/materials.ts`) set inside the shell. It has cartoon eyes with catchlights, eye black, brows and a mouth for each of three expressions (focused, fierce, grin), and optional stubble or beard in the hair color. The AI-generated portraits are used only on 2D cards.
- **Crowd audio** (`src/audio/crowd.ts`): real stadium recordings, all CC0 public domain from Freesound. `npm run audio:crowd` (`scripts/process-crowd-audio.ts`) downloads them, then cuts, fades and loudness-normalizes the clips into `public/audio/crowd`. Studio walla gets stadium slap-back echoes.
  - Two looping beds from the same Big Ten college football roar: one turned down, one at full volume. Excitement crossfades from the quiet copy to the loud one, rising in an instant and settling slowly.
  - Reactions: three cheers cut from a college stadium, and a crowd groan for incompletions, drops and missed field goals. Touchdowns and picks layer two stadium swells. Other stinger moments (big catch, sack, ankle-breaker, big hit) get a smaller cheer.
  - Sources: "College Football Game" by timmyg62, "crowd oh disappointed" by mrrap4food, "Voice_Crowd_Small_Expression_Awww_Stereo" by Nox_Sound, "Excitement Build Up, Let Down" by ShangusBurger.
- **Combat director** (`src/arena/CombatDirector.tsx`):
  - Each play runs huddle → jog to the line → set and cadence → live → whistle → celebration.
  - On big plays: hit-stop, camera shake, particles, a TD/INT/SACK stinger, and an instant replay with letterbox at half speed.
  - Camera modes: broadcast, follow, QB, punch-in, orbit. The TD orbit circles the scorer, not the ball.
  - **Ball**: carriers hold it in the hand, tucked to the chest. Passes spiral along their flight and kicks tumble end over end. Once the sim lets go (incompletions, fumbles, field goals, the TD spike), `src/arena/ballPhysics.ts` takes over: the ball bounces erratically, slides, settles on its side and stops.
- Playback at 1×/2×/4× and skip. Opponent series run at 1.5×. Reduced-motion and replay toggles live in settings.
- Quality presets low/medium/high/auto. Auto steps down when frame rate drops.

## UX

- Hover any athlete (shop, bench, board, scouted board, live combat) for the full card: ratings, tags with active highlights, role fit, and sell value.
- Click a coach in the lobby list to scout their boards read-only. The scouted board is mirrored so their front faces the camera (as they will against you), and the shop and play caller hide until you click them again. Each coach's passives show as badges under their name; hover one to read it, any time, including during combat.
- Hotkeys: **D** reroll, **F** buy XP, **E** sell hovered, **Space** ready, **Tab** switch side, **Esc** pause.
- The match autosaves at the start of each prep phase. **Continue** on the main menu resumes it.

## Content bounds

28–32 athletes (currently 31), 8 schemes, 8–12 play calls.

Athlete names mix ordinary names with parodies of over-the-top football names: vocabulary-word first names (Velocity Jones, Majestic Swiftwater), nicknames on the birth certificate (Lockdown Smith, Pick-Six Pemberton), names that read like a scouting report (Reginald Wallsworth, Mack Truckington), stacked surnames and suffixes (Ace Valentino-Kingsley-Monroe, Bartholomew Footington III), and honorifics (Sir Dashington Reed, Captain Major Vance). They are fictional and avoid real players. Like the NFL it parodies, the league is all men. An optional `callName` sets what captions and field labels use (for example "Footington" or "Cheeseburger"). Without one, the first word is used. Ids and portraits never change with a rename.
