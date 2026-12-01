import { createCoach, pickWinner, resolveAllMatchups, startRound } from '../sim/match.ts'
import { assertPoolNonNegative, createInitialPool } from '../sim/pool.ts'
import { initShop } from '../sim/shop.ts'
import type { AiPersonality, CoachState, MatchState, SchemeTag } from '../sim/types.ts'
import { runPrepPhase } from './standardAi.ts'

export type HeadlessMatchOptions = {
  seed?: number
  coachCount?: number
  maxRounds?: number
}

export type HeadlessMatchResult = {
  winnerId: string
  rounds: number
  coaches: CoachState[]
  pool: MatchState['pool']
}

const FOCUSES: SchemeTag[][] = [
  ['air_raid', 'cover2'],
  ['power_run', 'pressure'],
  ['play_action', 'man_press'],
  ['short_game', 'zone_soft'],
  ['air_raid', 'pressure'],
  ['power_run', 'cover2'],
  ['play_action', 'zone_soft'],
  ['short_game', 'man_press'],
]

const PERSONALITIES: AiPersonality[] = ['balanced', 'economy', 'aggressive']

export const AI_NAMES = ['Coach Blitz', 'Coach Ace', 'Coach Moose', 'Coach Pixie', 'Coach Tank', 'Coach Rocket', 'Coach Biscuit', 'Coach Nova']

export function initMatch(seed = 42, coachCount = 8): MatchState {
  const coaches = Array.from({ length: coachCount }, (_, i) => ({
    ...createCoach(`ai_${i}`, AI_NAMES[i % AI_NAMES.length]!, PERSONALITIES[(i + seed) % PERSONALITIES.length]!),
    focusSchemeTags: FOCUSES[(i + seed) % FOCUSES.length]!,
  }))
  return { round: 1, coaches, pool: createInitialPool(), matchSeed: seed, winnerId: null, pairings: [] }
}

/** Every living AI coach shops, levels, places and calls plays for the round. */
export function runAiPrep(match: MatchState, skipId?: string): MatchState {
  let next = match
  for (let i = 0; i < next.coaches.length; i++) {
    const coach = next.coaches[i]!
    if (coach.eliminated || coach.id === skipId) continue
    const pairing = next.pairings.find((p) => p.aId === coach.id || p.bId === coach.id)
    const oppId = pairing ? (pairing.aId === coach.id ? pairing.bId : pairing.aId) : undefined
    const opponent = next.coaches.find((c) => c.id === oppId || c.id === pairing?.ghostOfId)
    const prep = runPrepPhase({
      coach,
      pool: next.pool,
      shop: initShop(next.pool, coach.level, next.matchSeed + next.round * 50 + i),
      prepSeed: next.matchSeed + next.round * 200 + i,
      round: next.round,
      opponent,
    })
    next = { ...next, pool: prep.pool, coaches: next.coaches.map((c, idx) => (idx === i ? prep.coach : c)) }
  }
  return next
}

export function runHeadlessMatch(options: HeadlessMatchOptions = {}): HeadlessMatchResult {
  const seed = options.seed ?? 4242
  const maxRounds = options.maxRounds ?? 60
  let match = initMatch(seed, options.coachCount ?? 8)
  let rounds = 0

  while (rounds < maxRounds) {
    rounds++
    match = startRound(match)
    match = runAiPrep(match)
    assertPoolNonNegative(match.pool)
    match = resolveAllMatchups(match).match
    const winner = pickWinner(match.coaches)
    if (winner) return { winnerId: winner, rounds, coaches: match.coaches, pool: match.pool }
    if (match.coaches.every((c) => c.eliminated)) break
    match = { ...match, round: match.round + 1 }
  }

  const alive = match.coaches.filter((c) => !c.eliminated).sort((a, b) => b.hp - a.hp)
  const winnerId = alive[0]?.id ?? match.coaches[0]!.id
  return { winnerId, rounds, coaches: match.coaches, pool: match.pool }
}

export function validateEconomyInvariants(match: MatchState): boolean {
  if (match.coaches.some((c) => c.gold < 0)) return false
  try {
    assertPoolNonNegative(match.pool)
  } catch {
    return false
  }
  return true
}
