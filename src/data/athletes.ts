import type { AthleteDefinition, CostTier, Position, Ratings, SchemeTag } from '../sim/types.ts'

function athlete(
  id: string,
  displayName: string,
  primaryPosition: Position,
  twoWayPositions: Position[],
  cost: CostTier,
  starScaling: number,
  ratings: Ratings,
  schemeTags: SchemeTag[],
): AthleteDefinition {
  return { id, displayName, artId: id, primaryPosition, twoWayPositions, cost, starScaling, ratings, schemeTags }
}

function r(speed: number, power: number, hands: number, cover: number, block: number, pass: number, vision: number): Ratings {
  return { speed, power, hands, cover, block, pass, vision }
}

export const ATHLETES: AthleteDefinition[] = [
  // Tier 1 (gray)
  athlete('qb_tad', 'Tad Pruitt', 'QB', [], 1, 1.0, r(60, 52, 55, 18, 20, 70, 66), ['short_game', 'play_action']),
  athlete('rb_june', 'June Harris', 'RB', ['S'], 1, 1.0, r(80, 68, 55, 46, 34, 28, 60), ['power_run', 'short_game']),
  athlete('wr_lane', 'Lane Cooper', 'WR', ['CB'], 1, 0.95, r(84, 46, 68, 58, 24, 30, 60), ['short_game', 'air_raid']),
  athlete('ol_gus', 'Gus Pike', 'OL', ['DL'], 1, 0.9, r(42, 78, 38, 28, 82, 18, 40), ['power_run']),
  athlete('dl_moss', 'Moss Burke', 'DL', ['OL'], 1, 0.95, r(56, 80, 30, 34, 68, 18, 42), ['pressure', 'zone_soft']),
  athlete('lb_ash', 'Ash Donovan', 'LB', ['TE'], 1, 0.9, r(70, 72, 40, 64, 48, 36, 58), ['zone_soft', 'cover2']),
  athlete('cb_finn', 'Finn Avery', 'CB', ['WR'], 1, 0.95, r(85, 44, 54, 76, 24, 24, 60), ['man_press', 'zone_soft']),
  athlete('k_banks', 'Banks Locke', 'K', [], 1, 0.85, r(50, 70, 75, 20, 25, 60, 55), ['short_game']),

  // Tier 2 (green)
  athlete('wr_sky', 'Sky Loft', 'WR', ['CB'], 2, 1.15, r(86, 48, 72, 62, 25, 32, 65), ['air_raid', 'short_game']),
  athlete('te_ivy', 'Ivy Stone', 'TE', ['LB'], 2, 1.1, r(62, 75, 68, 52, 70, 34, 55), ['power_run', 'short_game']),
  athlete('ol_ria', 'Ria Holt', 'OL', ['DL'], 2, 1.05, r(44, 82, 39, 29, 86, 19, 41), ['play_action']),
  athlete('dl_nova', 'Nova Crane', 'DL', ['OL'], 2, 1.1, r(62, 85, 34, 36, 72, 20, 43), ['pressure', 'cover2']),
  athlete('lb_zoe', 'Zoe Merritt', 'LB', ['TE'], 2, 1.15, r(74, 76, 42, 68, 52, 38, 64), ['man_press', 'zone_soft']),
  athlete('cb_pax', 'Pax Ellis', 'CB', ['WR'], 2, 1.1, r(88, 48, 52, 82, 28, 26, 66), ['zone_soft', 'cover2']),
  athlete('s_ember', 'Ember Frost', 'S', ['RB'], 2, 1.05, r(82, 58, 50, 78, 40, 30, 68), ['man_press', 'pressure']),

  // Tier 3 (blue)
  athlete('qb_eli', 'Eli Brooks', 'QB', [], 3, 1.4, r(65, 55, 60, 18, 20, 80, 77), ['short_game', 'power_run']),
  athlete('rb_otis', 'Otis Reyes', 'RB', ['S'], 3, 1.3, r(84, 78, 64, 50, 42, 32, 70), ['power_run', 'play_action']),
  athlete('wr_rex', 'Rex Dalton', 'WR', ['CB'], 3, 1.3, r(90, 52, 78, 66, 26, 36, 68), ['play_action', 'air_raid']),
  athlete('te_brock', 'Brock Finley', 'TE', ['LB'], 3, 1.35, r(68, 78, 74, 58, 72, 38, 60), ['play_action', 'short_game']),
  athlete('ol_titan', 'Titan Marsh', 'OL', ['DL'], 3, 1.25, r(45, 88, 40, 30, 90, 20, 42), ['power_run']),
  athlete('dl_hawk', 'Hawk Silva', 'DL', ['OL'], 3, 1.2, r(60, 88, 33, 37, 74, 21, 44), ['pressure', 'zone_soft']),
  athlete('lb_cruz', 'Cruz Nolan', 'LB', ['TE'], 3, 1.3, r(78, 80, 45, 72, 55, 40, 68), ['cover2', 'pressure']),
  athlete('s_dash', 'Dash Reed', 'S', ['RB'], 3, 1.25, r(86, 62, 55, 84, 42, 32, 72), ['cover2', 'zone_soft']),

  // Tier 4 (purple)
  athlete('rb_kane', 'Kane Ortiz', 'RB', ['S'], 4, 1.6, r(88, 82, 62, 55, 40, 35, 74), ['power_run', 'play_action']),
  athlete('wr_ace', 'Ace Monroe', 'WR', ['CB'], 4, 1.55, r(92, 55, 85, 70, 28, 40, 72), ['air_raid', 'play_action']),
  athlete('dl_brutus', 'Brutus Cole', 'DL', ['OL'], 4, 1.5, r(58, 92, 35, 38, 75, 22, 45), ['pressure', 'man_press']),
  athlete('cb_jett', 'Jett Rowan', 'CB', ['WR'], 4, 1.45, r(94, 50, 58, 90, 30, 28, 70), ['man_press', 'cover2']),
  athlete('lb_rook', 'Rook Vance', 'LB', ['TE'], 4, 1.5, r(82, 86, 50, 76, 58, 40, 78), ['pressure', 'man_press']),

  // Tier 5 (gold)
  athlete('qb_mason', 'Mason Vega', 'QB', [], 5, 1.8, r(72, 58, 68, 20, 22, 94, 92), ['air_raid', 'play_action', 'short_game']),
  athlete('wr_zeke', 'Zeke Starr', 'WR', ['CB'], 5, 1.8, r(97, 58, 92, 72, 30, 44, 80), ['air_raid', 'play_action']),
  athlete('dl_atlas', 'Atlas Grim', 'DL', ['OL'], 5, 1.8, r(70, 98, 38, 44, 80, 22, 55), ['pressure', 'man_press', 'cover2']),
]

export const ATHLETE_BY_ID = Object.fromEntries(ATHLETES.map((a) => [a.id, a])) as Record<string, AthleteDefinition>

export const ATHLETES_BY_COST: Record<CostTier, AthleteDefinition[]> = {
  1: ATHLETES.filter((a) => a.cost === 1),
  2: ATHLETES.filter((a) => a.cost === 2),
  3: ATHLETES.filter((a) => a.cost === 3),
  4: ATHLETES.filter((a) => a.cost === 4),
  5: ATHLETES.filter((a) => a.cost === 5),
}

/** TFT rarity colors by cost tier. */
export const TIER_COLORS: Record<CostTier, string> = {
  1: '#9aa3ad',
  2: '#3fbf5f',
  3: '#3d8bff',
  4: '#b45cff',
  5: '#ffb830',
}

export const TIER_NAMES: Record<CostTier, string> = {
  1: 'Common',
  2: 'Uncommon',
  3: 'Rare',
  4: 'Epic',
  5: 'Legendary',
}

export const SCHEME_TAG_ENABLERS = {
  offense: ['air_raid', 'power_run', 'play_action', 'short_game'],
  defense: ['cover2', 'man_press', 'pressure', 'zone_soft'],
} as const
