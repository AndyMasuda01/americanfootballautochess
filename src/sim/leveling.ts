import { RULES } from '../data/rules.fixture.ts'
import type { CoachState } from './types.ts'

export function maxLevel(): number {
  return RULES.xp.maxLevel
}

/** XP needed to go from `level` to `level + 1`, or null at max level. */
export function xpToNext(level: number): number | null {
  if (level >= RULES.xp.maxLevel) return null
  return RULES.xp.toNext[level] ?? null
}

export function boardSizeForLevel(level: number): number {
  return RULES.coachLevelBoardSize[level] ?? RULES.coachLevelBoardSize[1]!
}

/** Adds XP, levelling up as many times as thresholds allow. Overflow carries over; XP is zeroed at max level. */
export function gainXp(coach: CoachState, amount: number): CoachState {
  let level = coach.level
  let xp = coach.xp + Math.max(0, amount)
  for (;;) {
    const need = xpToNext(level)
    if (need === null) {
      xp = 0
      break
    }
    if (xp < need) break
    xp -= need
    level += 1
  }
  return { ...coach, level, xp }
}

export function canBuyXp(coach: CoachState): boolean {
  return coach.level < RULES.xp.maxLevel && coach.gold >= RULES.xp.buyCost
}

export function buyXp(coach: CoachState): CoachState | { error: 'max_level' | 'insufficient_gold' } {
  if (coach.level >= RULES.xp.maxLevel) return { error: 'max_level' }
  if (coach.gold < RULES.xp.buyCost) return { error: 'insufficient_gold' }
  return gainXp({ ...coach, gold: coach.gold - RULES.xp.buyCost }, RULES.xp.buyAmount)
}

/** Odds (percent per tier 1..5) for a level. */
export function shopOddsForLevel(level: number): [number, number, number, number, number] {
  const clamped = Math.max(1, Math.min(RULES.xp.maxLevel, level))
  return RULES.shopOdds[clamped]!
}
