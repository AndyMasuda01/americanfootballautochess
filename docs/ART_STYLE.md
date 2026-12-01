# Gridiron Autochess — Art Style Guide

Original IP: cute, glossy **3D chibi football players** in a bright toy-stadium arena. No NFL or college marks, logos, or real team names.

## Pillars

1. **Readable at a glance**: from the TFT-style camera you can tell position, team, tier, and star level within half a second.
2. **Cute, not goofy**: oversized glossy helmets, big expressive eyes, chunky pads, short limbs. Expressions read as confident or determined.
3. **Juicy football**: impacts, spirals, and celebrations get extra motion, light, and particles. Quiet plays stay clean.

## In-game 3D athletes (`src/arena/athlete`)

- **Rig**: code-built chibi (`rig.ts`).
  - Pivots: hips, spine, head, arms, forearms, legs, shins.
  - Head about 45% of height; the helmet is the largest shape.
  - No skinned glTF: every part is a primitive, so there are no asset downloads and builds stay consistent.
- **Builds per position** (`BodyBuild` in `src/data/athleteLooks.ts`):

  | Build | Positions | Read |
  |---|---|---|
  | `lineman` | OL, DL | widest mass, low stance, big gloves |
  | `big` | TE, LB | broad shoulders, medium height |
  | `athlete` | RB, S | low center, thick legs |
  | `speedster` | WR, CB | tall, thin, long arms |
  | `passer` | QB | medium, upright |
  | `kicker` | K | slight |

- **Materials** (`materials.ts`):
  - Toon (`MeshToonMaterial`, 3-step gradient) with inverted-hull outlines. Outlines turn off on low quality.
  - Glossy helmet shell with a team-color stripe. Jersey numbers come from a canvas texture.
- **Face**: a circular decal on the helmet front.
  - AI face crops (`public/art/faces/<artId>.webp`) when present.
  - Otherwise a procedural face (skin, eyes, optional eye black).
- **Team colors** (`HOME_TEAM` / `AWAY_TEAM`): home is royal blue with a navy helmet, away is red with a white helmet.
- **Tier** shows on the nameplate. **Stars** show as ★ on the nameplate and as body scale (1.0 / 1.08 / 1.16).
- **Animation**: code-authored clips (`clips.ts`) through an animator state machine.
  - Clips: idle, stance, set, jog, run, sprint, backpedal, block, rush, throw, catch, juke, tackle, fall, celebrate, kick, spike, dejected.
  - Root motion comes from sim tracks, not from the clips.
  - Each actor carries an invisible hit cylinder, so hover and drag never fall through gaps between body parts.

## Portraits and face decals (AI-generated)

- **Source**: `assets/source/athletes/<artId>.jpg`, 1024², one per athlete.
- **Generation prompt template** (keep the same reference image for consistency):

  > Character select portrait for a cute chibi American football video game, same style as the reference. Head-and-shoulders bust of a chibi *position* named *Name*: *build*, oversized round glossy white helmet with a *tier color* stripe and facemask, big *mood* expressive eyes, *skin* skin, *hair* hair peeking out, shoulder pads, white jersey with *tier color* trim and big bold number *N*, *position pose*. Stylized 3D toon render, soft cel shading, rim light, thick clean dark outline. Centered three-quarter view facing left. Solid flat pure magenta (#FF00FF) background, no text, no logos.

- **Tier trim**: 1 silver-gray, 2 emerald green, 3 royal blue, 4 vivid purple, 5 shiny gold with gold facemask and sparkles.
- **Poses**:

  | Position | Pose |
  |---|---|
  | QB | ball at the shoulder |
  | RB | ball tucked, stiff-arm |
  | WR | catching or spinning the ball |
  | TE | ball and a flex |
  | OL | pass-block hands |
  | DL | fists up or claws |
  | LB | chest chevron, pointing or fist-in-palm |
  | CB | gloves up, smirk |
  | S | arms folded or scanning |
  | K | tee and thumbs up |

- **Processing**: `npm run art:process` runs `scripts/process-sprites.mjs`, which:
  - Chroma-keys the magenta backdrop (sampled from the corners, so off-pure magenta like #E8008A works) with a soft edge and spill removal.
  - Trims, then writes a **192² portrait** (`public/art/portraits/<artId>.webp`, shown at 96 CSS px).
  - Writes a **128² circular face crop** (`public/art/faces/<artId>.webp`) for the helmet decal.
  - Writes `src/data/artManifest.json`. `src/data/art.ts` resolves URLs and returns `null` for unknown ids, which falls back to a monogram or procedural face.
- `tests/unit/data/art.test.ts` checks that every athlete has both files and that the keyer works.

## Arena

- **Field**:
  - Bright striped grass with chalk yard numbers and hash marks.
  - Gold midfield "GRIDIRON" emblem.
  - Team-tinted end zones that show the matchup names during combat.
- **Hex boards**: rim-lit hex tiles tinted by role zone (`ROLE_COLORS` in `PrepBoard.tsx`) and labeled at the board edge.
  - Offense: line slate, slot blue, wide green, pocket yellow, back orange.
  - Defense: front red, box amber, nickel violet, corner blue, deep teal.
  - While dragging, valid targets light up with a white rim and occupied-blocked hexes go dark red.
- **Stadium**:
  - Stepped bowl with an instanced crowd that bounces with excitement.
  - Four light towers whose lamps flare on big plays.
  - Scoreboard behind the end zone.
- **Post** (medium/high quality): SMAA, bloom on emissive highlights, light vignette.

## UI

- **Dark navy glass panels** (`--panel`) with gold accents (`--gold`) and a chunky display font for numbers and headers.
- **Tier colors everywhere**: card borders, odds strip, tooltip header, nameplates.

  | Tier | Color |
  |---|---|
  | 1 | gray `#9aa3ad` |
  | 2 | green `#3fbf5f` |
  | 3 | blue `#3d8bff` |
  | 4 | purple `#b45cff` |
  | 5 | gold `#ffb830` |

- **Captions**: broadcast lower-third style. Result in display font; the "why" line in muted body text.
- **Reduced motion**: removes UI animation, camera shake, and hit-stop. Replays stay optional.
