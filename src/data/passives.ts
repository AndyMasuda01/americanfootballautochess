import type { CostTier, SchemeBreakpointBonus } from '../sim/types.ts'
import { RULES } from './rules.fixture.ts'

export type PassiveCategory = 'economy' | 'growth' | 'clutch' | 'offense' | 'defense' | 'team'

/** Quarter of the match a passive is offered in (1 = Kickoff ... 4 = 4th Quarter). */
export type Quarter = 1 | 2 | 3 | 4

/** Everything a passive can do. Numeric fields stack additively across owned passives. */
export type PassiveEffects = {
  /** One-time, when picked. */
  gold?: number
  xp?: number
  hp?: number
  athletes?: { count: number; tier: CostTier }
  /** Every round from the next one on. */
  roundGold?: number
  roundXp?: number
  /** Interest is earned per this many banked gold instead of the default (lowest owned wins). */
  interestPer?: number
  freeRerolls?: number
  boardSlots?: number
  /** HP damage added to wins / removed from losses (losses still cost at least `RULES.minWinDamage`). */
  damageDealt?: number
  damageReduction?: number
  /** Gold earned for each round won. */
  winGold?: number
  offense?: SchemeBreakpointBonus
  defense?: SchemeBreakpointBonus
  /** Added to the count of every scheme you field at least one athlete for. */
  schemeCount?: number
  /** Fractional rating boost for athletes placed on both boards. */
  twoWayBoost?: number
  /** Fractional rating boost for 2★ and 3★ athletes. */
  starBoost?: number
  extraSnaps?: number
  startYardline?: number
  fgRange?: number
  kickBonus?: number
}

export type PassiveDefinition = {
  id: string
  name: string
  icon: string
  category: PassiveCategory
  /** Quarters this passive can be offered in (default: all). */
  offeredIn?: Quarter[]
  effects: (q: Quarter) => PassiveEffects
  text: (q: Quarter) => string
}

const by = (values: [number, number, number, number]) => (q: Quarter) => values[q - 1]!

const signingGold = by([10, 13, 16, 20])
const boosterNow = by([2, 4, 6, 9])
const trustNow = by([7, 8, 8, 10])
const scoutNow = by([0, 3, 6, 9])
const filmPerRound = by([1, 2, 2, 2])
const filmNow = by([0, 2, 4, 6])
const rookieTier = by([2, 3, 3, 4]) as (q: Quarter) => CostTier
const rookieCount = by([4, 3, 3, 3])
const tagHp = by([16, 16, 12, 8])
const speedBonus = by([3, 4, 4, 5])
const runItUpGold = by([2, 2, 1, 1])

export const PASSIVES: PassiveDefinition[] = [
  // Economy
  {
    id: 'signing_bonus',
    name: 'Signing Bonus',
    icon: '💰',
    category: 'economy',
    effects: (q) => ({ gold: signingGold(q) }),
    text: (q) => `Gain ${signingGold(q)} gold now.`,
  },
  {
    id: 'booster_club',
    name: 'Booster Club',
    icon: '🎟️',
    category: 'economy',
    effects: (q) => ({ roundGold: 2, gold: boosterNow(q) }),
    text: (q) => `+2 gold at the start of every round${boosterNow(q) ? `, and ${boosterNow(q)} gold now` : ''}.`,
  },
  {
    id: 'trust_fund',
    name: 'Trust Fund',
    icon: '🏦',
    category: 'economy',
    effects: (q) => ({ interestPer: 6, gold: trustNow(q) }),
    text: (q) => `Earn 1 interest per 6 banked gold instead of 10 (still max 5). Gain ${trustNow(q)} gold now.`,
  },
  {
    id: 'scouting_dept',
    name: 'Scouting Department',
    icon: '🔭',
    category: 'economy',
    effects: (q) => ({ freeRerolls: 2, gold: scoutNow(q) }),
    text: (q) => `Your first 2 rerolls each round are free${scoutNow(q) ? `. Gain ${scoutNow(q)} gold now` : ''}.`,
  },
  // Growth
  {
    id: 'film_study',
    name: 'Film Study',
    icon: '📼',
    category: 'growth',
    effects: (q) => ({ roundXp: filmPerRound(q), xp: filmNow(q) }),
    text: (q) => `+${filmPerRound(q)} XP at the start of every round${filmNow(q) ? `, and ${filmNow(q)} XP now` : ''}.`,
  },
  {
    id: 'rookie_class',
    name: 'Rookie Class',
    icon: '🎓',
    category: 'growth',
    effects: (q) => ({ athletes: { count: rookieCount(q), tier: rookieTier(q) } }),
    text: (q) => `Gain ${rookieCount(q)} random ${rookieTier(q)}-cost athletes from the pool.`,
  },
  {
    id: 'practice_squad',
    name: 'Practice Squad',
    icon: '🧢',
    category: 'growth',
    offeredIn: [3, 4],
    effects: () => ({ boardSlots: 1 }),
    text: () => '+1 athlete allowed on each board (offense and defense).',
  },
  // Clutch
  {
    id: 'franchise_tag',
    name: 'Franchise Tag',
    icon: '❤️',
    category: 'clutch',
    effects: (q) => ({ hp: tagHp(q) }),
    text: (q) => `Gain ${tagHp(q)} Franchise HP.`,
  },
  {
    id: 'bend_dont_break',
    name: "Bend Don't Break",
    icon: '🛡️',
    category: 'clutch',
    offeredIn: [2, 3, 4],
    effects: () => ({ damageReduction: 4 }),
    text: () => `Take 4 less HP damage from every loss (minimum ${RULES.minWinDamage}).`,
  },
  {
    id: 'run_it_up',
    name: 'Run It Up',
    icon: '📈',
    category: 'clutch',
    effects: (q) => ({ damageDealt: 4, winGold: runItUpGold(q) }),
    text: (q) => `Your wins deal +4 HP damage and earn ${runItUpGold(q)} gold.`,
  },
  // Offense
  {
    id: 'gunslinger',
    name: 'Gunslinger',
    icon: '🎯',
    category: 'offense',
    effects: () => ({ offense: { pass: 9, hands: 7, passBias: 0.05 } }),
    text: () => 'Offense only: +9 Pass, +7 Hands, and you throw a little more.',
  },
  {
    id: 'ground_pound',
    name: 'Ground & Pound',
    icon: '🐂',
    category: 'offense',
    effects: () => ({ offense: { power: 9, block: 8, runBias: 0.08 } }),
    text: () => 'Offense only: +9 Power, +8 Block, and you run a little more.',
  },
  {
    id: 'two_minute_drill',
    name: 'Two-Minute Drill',
    icon: '⏱️',
    category: 'offense',
    effects: () => ({ extraSnaps: 1 }),
    text: () => 'Your offensive series get +1 snap.',
  },
  {
    id: 'great_return',
    name: 'Great Return',
    icon: '↩️',
    category: 'offense',
    effects: () => ({ startYardline: 12 }),
    text: () => 'Your series start at your own 37 instead of the 25.',
  },
  {
    id: 'big_leg',
    name: 'Big Leg',
    icon: '🦵',
    category: 'offense',
    effects: () => ({ fgRange: 20, kickBonus: 30 }),
    text: () => '+20 yards of field goal range and +30 kicking accuracy.',
  },
  // Defense
  {
    id: 'iron_curtain',
    name: 'Iron Curtain',
    icon: '🧱',
    category: 'defense',
    effects: () => ({ defense: { power: 9, block: 7, pressure: 0.06 } }),
    text: () => 'Defense only: +9 Power, +7 Block (shedding), and more pressure.',
  },
  {
    id: 'ball_hawks',
    name: 'Ball Hawks',
    icon: '🦅',
    category: 'defense',
    effects: () => ({ defense: { cover: 10, hands: 9, coverage: 0.14 } }),
    text: () => 'Defense only: +10 Cover, +9 Hands, and much tighter coverage.',
  },
  {
    id: 'blitz_package',
    name: 'Blitz Package',
    icon: '⚡',
    category: 'defense',
    effects: () => ({ defense: { speed: 6, vision: 5, pressure: 0.12 } }),
    text: () => 'Defense only: +6 Speed, +5 Vision, and much more pressure.',
  },
  // Team
  {
    id: 'speed_kills',
    name: 'Speed Kills',
    icon: '💨',
    category: 'team',
    effects: (q) => ({ offense: { speed: speedBonus(q) }, defense: { speed: speedBonus(q) } }),
    text: (q) => `All your athletes and walk-ons: +${speedBonus(q)} Speed on both sides.`,
  },
  {
    id: 'system_coach',
    name: 'System Coach',
    icon: '📋',
    category: 'team',
    effects: () => ({ schemeCount: 1 }),
    text: () => 'Your biggest scheme on each side counts 1 extra athlete (it picks the one that reaches a new tier).',
  },
  {
    id: 'two_way_stars',
    name: 'Two-Way Stars',
    icon: '🔁',
    category: 'team',
    effects: () => ({ twoWayBoost: 0.05 }),
    text: () => 'Athletes placed on both boards play with +5% ratings.',
  },
  {
    id: 'star_power',
    name: 'Star Power',
    icon: '🌟',
    category: 'team',
    effects: () => ({ starBoost: 0.06 }),
    text: () => '2★ and 3★ athletes play with +6% ratings.',
  },
]

export const PASSIVE_BY_ID: Record<string, PassiveDefinition> = Object.fromEntries(PASSIVES.map((p) => [p.id, p]))

export const CATEGORY_LABELS: Record<PassiveCategory, string> = {
  economy: 'Economy',
  growth: 'Growth',
  clutch: 'Clutch',
  offense: 'Offense',
  defense: 'Defense',
  team: 'Team',
}

export const CATEGORY_COLORS: Record<PassiveCategory, string> = {
  economy: '#ffb830',
  growth: '#3fbf5f',
  clutch: '#ff5a6e',
  offense: '#3d8bff',
  defense: '#b45cff',
  team: '#35c8c0',
}

/** Rounds that open each quarter's offering, and their labels. */
export const QUARTERS: { quarter: Quarter; round: number; label: string; short: string }[] = [
  { quarter: 1, round: 1, label: 'Kickoff', short: 'Q1' },
  { quarter: 2, round: 5, label: '2nd Quarter', short: 'Q2' },
  { quarter: 3, round: 9, label: 'Halftime', short: 'Q3' },
  { quarter: 4, round: 13, label: '4th Quarter', short: 'Q4' },
]

/** Rounds after regulation play as overtime (matches the +20 stage-damage bump). */
export const OVERTIME_ROUND = 17
