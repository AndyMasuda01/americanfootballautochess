export const RULES = {
  hpStarting: 100,
  baseChip: 8,
  tieChip: 4,
  marginBonusPer3: 4,
  /** Floor for a won round's damage after the loser's damage reduction. */
  minWinDamage: 4,
  /** Extra damage on a win once the round reaches `fromRound`. Highest matching entry applies. */
  stageDamage: [
    { fromRound: 1, bonus: 0 },
    { fromRound: 5, bonus: 4 },
    { fromRound: 9, bonus: 8 },
    { fromRound: 13, bonus: 12 },
    { fromRound: 17, bonus: 20 },
  ],
  shopSize: 5,
  rerollCost: 2,
  benchSize: 9,
  /** Real football cap: placed players + walk-ons per side. */
  maxOnField: 11,
  income: {
    /** [from round, base gold]; highest matching entry applies. */
    baseByRound: [
      [1, 5],
      [5, 6],
      [9, 7],
      [13, 8],
    ] as [number, number][],
    interestPer: 10,
    interestCap: 5,
    /** [minimum streak length, bonus gold]; highest matching entry applies. */
    streakBonus: [
      [2, 1],
      [4, 2],
      [5, 3],
    ] as [number, number][],
  },
  interestCap: 5,
  startingGold: 8,
  sellRefundRatio: 1,
  xp: {
    passivePerRound: 2,
    buyCost: 4,
    buyAmount: 4,
    /** XP needed to go from level N to N+1. */
    toNext: { 1: 2, 2: 2, 3: 6, 4: 10, 5: 16, 6: 28, 7: 40, 8: 56 } as Record<number, number>,
    maxLevel: 9,
  },
  /** Players allowed on each hex board (offense and defense separately) by coach level. */
  coachLevelBoardSize: { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9 } as Record<number, number>,
  /** Percent chance per shop slot to roll each cost tier (1..5), by coach level. */
  shopOdds: {
    1: [100, 0, 0, 0, 0],
    2: [100, 0, 0, 0, 0],
    3: [75, 25, 0, 0, 0],
    4: [55, 30, 15, 0, 0],
    5: [45, 33, 20, 2, 0],
    6: [30, 40, 25, 5, 0],
    7: [19, 35, 35, 10, 1],
    8: [18, 25, 32, 22, 3],
    9: [10, 20, 25, 35, 10],
  } as Record<number, [number, number, number, number, number]>,
  /** Shared-pool copies of each athlete by cost tier. */
  poolCopiesByCost: { 1: 29, 2: 22, 3: 18, 4: 12, 5: 10 } as Record<number, number>,
  /** Rating multiplier per star level. */
  starMultiplier: { 1: 1, 2: 1.18, 3: 1.4 } as Record<number, number>,
  seriesStartYardline: 25,
  maxPlaysPerSeries: 6,
  fgRangeYards: 42,
  points: { td: 7, fg: 3, defTd: 6, safety: 2 },
  presentation: {
    /** Pre-snap: break the huddle, jog to spots, set, cadence. */
    presnapMs: 1800,
    /** Shortened pre-snap used for repeat low-impact plays. */
    presnapTrimMs: 800,
    whistleMs: 1100,
    celebrationMs: 2600,
    /** Live seconds re-shown by the instant replay (played at half speed). */
    replayWindowS: 2,
    replayRate: 0.5,
    opponentSeriesRate: 1.5,
    normalPlayMs: 4000,
    explosivePlayMs: 7000,
  },
  athleteCountBounds: { min: 28, max: 34 },
  schemeCount: 8,
  playCallCountBounds: { min: 8, max: 12 },
  /** Long enough to set and scout both an offense and a defense board. */
  prepTimerMs: 75_000,
} as const

export type Rules = typeof RULES
