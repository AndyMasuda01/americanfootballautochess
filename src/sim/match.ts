import { RULES } from '../data/rules.fixture.ts'
import { runSeries } from './drive.ts'
import { createEmptyBoard } from './formation.ts'
import { gainXp } from './leveling.ts'
import { adjustDamage, passiveTotals } from './passives.ts'
import { createRng, shuffleInPlace } from './rng.ts'
import { applyRoundIncome, nextStreak } from './shop.ts'
import type { AiPersonality, CoachState, HpDamageInput, MatchState, MatchupResult, Pairing, SchemeTag, SeriesResult } from './types.ts'

export function stageBonus(round: number): number {
  let bonus = 0
  for (const s of RULES.stageDamage) if (round >= s.fromRound) bonus = s.bonus
  return bonus
}

/** Damage I deal to my opponent this round. */
export function computeHpDamage(input: HpDamageInput): number {
  const myTotal = input.myOffensePoints + input.myDefensePoints
  const oppTotal = input.oppOffensePoints + input.oppDefensePoints
  if (myTotal === oppTotal) return RULES.tieChip
  if (myTotal < oppTotal) return 0
  const margin = myTotal - oppTotal
  return RULES.baseChip + Math.floor(margin / 3) * RULES.marginBonusPer3 + stageBonus(input.round ?? 1)
}

export function createCoach(id: string, name: string, personality: AiPersonality = 'balanced'): CoachState {
  return {
    id,
    displayName: name,
    hp: RULES.hpStarting,
    gold: RULES.startingGold,
    level: 1,
    xp: 0,
    streak: 0,
    eliminated: false,
    eliminatedRound: null,
    board: createEmptyBoard(),
    offensePlayCallId: 'call_mesh',
    defensePlayCallId: 'call_cover3',
    focusSchemeTags: ['air_raid', 'cover2'],
    personality,
    lastOpponentId: null,
    passives: [],
    freeRerolls: 0,
  }
}

export function ghostId(ofId: string): string {
  return `ghost_${ofId}`
}

/**
 * Pair living coaches, avoiding back-to-back rematches when possible. An odd coach out plays a ghost copy of another
 * coach's board (living or eliminated), which takes no damage.
 */
export function pairCoachesForRound(coaches: CoachState[], round: number, matchSeed = 0): Pairing[] {
  const active = coaches.filter((c) => !c.eliminated)
  if (active.length < 2) return []
  const rng = createRng((matchSeed * 31 + round * 0x9e37 + active.length) >>> 0)
  const order = active.map((c) => c.id)
  shuffleInPlace(rng, order)
  const byId = new Map(coaches.map((c) => [c.id, c]))
  const pairs: Pairing[] = []
  const remaining = [...order]
  while (remaining.length >= 2) {
    const a = remaining.shift()!
    const aLast = byId.get(a)?.lastOpponentId
    let idx = remaining.findIndex((id) => id !== aLast && byId.get(id)?.lastOpponentId !== a)
    if (idx < 0) idx = 0
    const b = remaining.splice(idx, 1)[0]!
    pairs.push({ aId: a, bId: b })
  }
  if (remaining.length === 1) {
    const odd = remaining[0]!
    const candidates = coaches.filter((c) => c.id !== odd && c.board.roster.length > 0)
    const pool = candidates.length ? candidates : coaches.filter((c) => c.id !== odd)
    const of = pool[Math.floor(rng() * pool.length)]!
    pairs.push({ aId: odd, bId: ghostId(of.id), ghostOfId: of.id })
  }
  return pairs
}

export function coachForPairing(coaches: CoachState[], id: string, pairing: Pairing): CoachState | undefined {
  if (pairing.ghostOfId && id === pairing.bId) {
    const src = coaches.find((c) => c.id === pairing.ghostOfId)
    if (!src) return undefined
    return { ...src, id: pairing.bId, displayName: `Ghost of ${src.displayName}`, eliminated: false }
  }
  return coaches.find((c) => c.id === id)
}

export type MatchupOutcome = { result: MatchupResult; aSeries: SeriesResult; bSeries: SeriesResult }

export function resolveMatchup(coachA: CoachState, coachB: CoachState, seed: number, round: number, ghost = false): MatchupOutcome {
  const aSeries = runSeries({ seed, offenseCoach: coachA, defenseCoach: coachB })
  const bSeries = runSeries({ seed: seed + 1, offenseCoach: coachB, defenseCoach: coachA })
  const aTotal = aSeries.offensePoints + bSeries.defensePoints
  const bTotal = bSeries.offensePoints + aSeries.defensePoints
  const aBase = computeHpDamage({
    myOffensePoints: aSeries.offensePoints,
    myDefensePoints: bSeries.defensePoints,
    oppOffensePoints: bSeries.offensePoints,
    oppDefensePoints: aSeries.defensePoints,
    round,
  })
  const bBase = computeHpDamage({
    myOffensePoints: bSeries.offensePoints,
    myDefensePoints: aSeries.defensePoints,
    oppOffensePoints: aSeries.offensePoints,
    oppDefensePoints: bSeries.defensePoints,
    round,
  })
  const aHpDamage = adjustDamage(aBase, coachA, coachB, aTotal > bTotal)
  const bHpDamage = adjustDamage(bBase, coachB, coachA, bTotal > aTotal)
  return {
    aSeries,
    bSeries,
    result: {
      coachAId: coachA.id,
      coachBId: coachB.id,
      aOffensePoints: aSeries.offensePoints,
      aDefensePoints: bSeries.defensePoints,
      bOffensePoints: bSeries.offensePoints,
      bDefensePoints: aSeries.defensePoints,
      aHpDamage,
      bHpDamage,
      ghost,
    },
  }
}

export function matchupTotals(result: MatchupResult): { a: number; b: number } {
  return { a: result.aOffensePoints + result.aDefensePoints, b: result.bOffensePoints + result.bDefensePoints }
}

export function applyMatchupToCoaches(coaches: CoachState[], result: MatchupResult, round: number): CoachState[] {
  const totals = matchupTotals(result)
  const outcomeFor = (mine: number, theirs: number) => (mine === theirs ? 'tie' : mine > theirs ? 'win' : 'loss')
  const winGold = (c: CoachState, mine: number, theirs: number) => (mine > theirs ? passiveTotals(c).winGold : 0)
  return coaches.map((c) => {
    if (c.id === result.coachAId) {
      const hp = Math.max(0, c.hp - result.bHpDamage)
      const eliminated = hp <= 0
      return {
        ...c,
        gold: c.gold + winGold(c, totals.a, totals.b),
        hp,
        eliminated,
        eliminatedRound: eliminated ? round : c.eliminatedRound,
        streak: nextStreak(c.streak, outcomeFor(totals.a, totals.b)),
        lastOpponentId: result.ghost ? c.lastOpponentId : result.coachBId,
      }
    }
    if (c.id === result.coachBId && !result.ghost) {
      const hp = Math.max(0, c.hp - result.aHpDamage)
      const eliminated = hp <= 0
      return {
        ...c,
        gold: c.gold + winGold(c, totals.b, totals.a),
        hp,
        eliminated,
        eliminatedRound: eliminated ? round : c.eliminatedRound,
        streak: nextStreak(c.streak, outcomeFor(totals.b, totals.a)),
        lastOpponentId: result.coachAId,
      }
    }
    return c
  })
}

export function matchupSeed(match: MatchState, pairing: Pairing): number {
  let h = (match.matchSeed * 1_000_003 + match.round * 7919) >>> 0
  for (const ch of pairing.aId + pairing.bId) h = (Math.imul(h ^ ch.charCodeAt(0), 16_777_619) >>> 0) as number
  return h
}

/** Start-of-round bookkeeping: income and passive XP (from round 2), free rerolls, then pairings. */
export function startRound(match: MatchState): MatchState {
  const coaches = match.coaches.map((c) => {
    if (c.eliminated || match.round <= 1) return c
    const totals = passiveTotals(c)
    return { ...gainXp(applyRoundIncome(c, match.round), RULES.xp.passivePerRound + totals.roundXp), freeRerolls: totals.freeRerolls }
  })
  return { ...match, coaches, pairings: pairCoachesForRound(coaches, match.round, match.matchSeed) }
}

/** Resolve every pairing headlessly (no presentation needed). */
export function resolveAllMatchups(match: MatchState, skip?: (p: Pairing) => boolean): { match: MatchState; outcomes: Map<Pairing, MatchupOutcome> } {
  let coaches = [...match.coaches]
  const outcomes = new Map<Pairing, MatchupOutcome>()
  for (const p of match.pairings) {
    if (skip?.(p)) continue
    const a = coachForPairing(match.coaches, p.aId, p)
    const b = coachForPairing(match.coaches, p.bId, p)
    if (!a || !b) continue
    const out = resolveMatchup(a, b, matchupSeed(match, p), match.round, !!p.ghostOfId)
    outcomes.set(p, out)
    coaches = applyMatchupToCoaches(coaches, out.result, match.round)
  }
  return { match: { ...match, coaches }, outcomes }
}

export function pickWinner(coaches: CoachState[]): string | null {
  const alive = coaches.filter((c) => !c.eliminated)
  if (alive.length === 1) return alive[0]!.id
  return null
}

/** Final standings: survivors by HP, then eliminated coaches by how late they went out. */
export function standings(coaches: CoachState[]): CoachState[] {
  return [...coaches].sort((a, b) => {
    if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1
    if (!a.eliminated) return b.hp - a.hp
    return (b.eliminatedRound ?? 0) - (a.eliminatedRound ?? 0)
  })
}

export function defaultFocusTags(): SchemeTag[] {
  return ['air_raid', 'cover2']
}
