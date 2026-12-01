import { ATHLETES_BY_COST } from '../data/athletes.ts'
import { OVERTIME_ROUND, PASSIVE_BY_ID, PASSIVES, QUARTERS, type PassiveDefinition, type PassiveEffects, type Quarter } from '../data/passives.ts'
import { RULES } from '../data/rules.fixture.ts'
import { benchOf, uniqueInstanceId } from './formation.ts'
import { boardSizeForLevel, gainXp } from './leveling.ts'
import { mergeAll, type MergeEvent } from './merge.ts'
import { buyFromPool, poolAvailable } from './pool.ts'
import { createRng, type Rng } from './rng.ts'
import type { AthleteInstance, CoachState, OwnedPassive, PoolState, SchemeBreakpointBonus } from './types.ts'

export const OFFER_SIZE = 3

export type PassiveOffer = { quarter: Quarter; label: string; options: string[] }

/** The offering opened by this round, if any. */
export function offeringForRound(round: number): { quarter: Quarter; label: string } | null {
  const q = QUARTERS.find((x) => x.round === round)
  return q ? { quarter: q.quarter, label: q.label } : null
}

export function quarterOfRound(round: number): Quarter {
  let q: Quarter = 1
  for (const x of QUARTERS) if (round >= x.round) q = x.quarter
  return q
}

/** "Q1".."Q4", or "OT" once regulation is over. */
export function quarterLabel(round: number): string {
  if (round >= OVERTIME_ROUND) return 'OT'
  return QUARTERS[quarterOfRound(round) - 1]!.short
}

/** Three passives from three different categories, none already owned and all available this quarter. */
export function rollOffer(coach: CoachState, seed: number, quarter: Quarter): string[] {
  const rng = createRng(seed)
  const owned = new Set(coach.passives.map((p) => p.id))
  const pool = PASSIVES.filter((p) => !owned.has(p.id) && (!p.offeredIn || p.offeredIn.includes(quarter)))
  const picks: PassiveDefinition[] = []
  const usedCategories = new Set<string>()
  const candidates = [...pool]
  while (picks.length < OFFER_SIZE && candidates.length) {
    const fresh = candidates.filter((p) => !usedCategories.has(p.category))
    const from = fresh.length ? fresh : candidates
    const p = from[Math.floor(rng() * from.length)]!
    picks.push(p)
    usedCategories.add(p.category)
    candidates.splice(candidates.indexOf(p), 1)
  }
  return picks.map((p) => p.id)
}

export function offerSeed(matchSeed: number, round: number, coachId: string): number {
  let h = (matchSeed * 2_654_435_761 + round * 97) >>> 0
  for (const ch of coachId) h = Math.imul(h ^ ch.charCodeAt(0), 16_777_619) >>> 0
  return h
}

export function effectsOf(p: OwnedPassive): PassiveEffects {
  return PASSIVE_BY_ID[p.id]?.effects(p.quarter) ?? {}
}

export type PassiveTotals = {
  roundGold: number
  roundXp: number
  interestPer: number
  freeRerolls: number
  boardSlots: number
  damageDealt: number
  damageReduction: number
  winGold: number
  offense: SchemeBreakpointBonus
  defense: SchemeBreakpointBonus
  schemeCount: number
  twoWayBoost: number
  starBoost: number
  extraSnaps: number
  startYardline: number
  fgRange: number
  kickBonus: number
}

function addBonus(into: SchemeBreakpointBonus, b: SchemeBreakpointBonus | undefined): SchemeBreakpointBonus {
  if (!b) return into
  const out: Record<string, number> = { ...(into as Record<string, number>) }
  for (const [k, v] of Object.entries(b)) out[k] = (out[k] ?? 0) + (v as number)
  return out as SchemeBreakpointBonus
}

const EMPTY: PassiveTotals = {
  roundGold: 0,
  roundXp: 0,
  interestPer: RULES.income.interestPer,
  freeRerolls: 0,
  boardSlots: 0,
  damageDealt: 0,
  damageReduction: 0,
  winGold: 0,
  offense: {},
  defense: {},
  schemeCount: 0,
  twoWayBoost: 0,
  starBoost: 0,
  extraSnaps: 0,
  startYardline: 0,
  fgRange: 0,
  kickBonus: 0,
}

const totalsCache = new WeakMap<readonly OwnedPassive[], PassiveTotals>()

/** Ongoing effects of every passive a coach owns, stacked. */
export function passiveTotals(coach: Pick<CoachState, 'passives'>): PassiveTotals {
  const list = coach.passives ?? []
  if (!list.length) return EMPTY
  const hit = totalsCache.get(list)
  if (hit) return hit
  const t: PassiveTotals = { ...EMPTY }
  for (const p of list) {
    const e = effectsOf(p)
    t.roundGold += e.roundGold ?? 0
    t.roundXp += e.roundXp ?? 0
    if (e.interestPer) t.interestPer = Math.min(t.interestPer, e.interestPer)
    t.freeRerolls += e.freeRerolls ?? 0
    t.boardSlots += e.boardSlots ?? 0
    t.damageDealt += e.damageDealt ?? 0
    t.damageReduction += e.damageReduction ?? 0
    t.winGold += e.winGold ?? 0
    t.offense = addBonus(t.offense, e.offense)
    t.defense = addBonus(t.defense, e.defense)
    t.schemeCount += e.schemeCount ?? 0
    t.twoWayBoost += e.twoWayBoost ?? 0
    t.starBoost += e.starBoost ?? 0
    t.extraSnaps += e.extraSnaps ?? 0
    t.startYardline += e.startYardline ?? 0
    t.fgRange += e.fgRange ?? 0
    t.kickBonus += e.kickBonus ?? 0
  }
  totalsCache.set(list, t)
  return t
}

/** Athletes allowed on each board: the level's size plus passive slots. */
export function boardCap(coach: Pick<CoachState, 'level' | 'passives'>): number {
  return boardSizeForLevel(coach.level) + passiveTotals(coach).boardSlots
}

function drawAthletes(rng: Rng, pool: PoolState, count: number, tier: number): string[] {
  const out: string[] = []
  const next = { ...pool }
  for (let i = 0; i < count; i++) {
    let t = tier
    let candidates = ATHLETES_BY_COST[t as 1].filter((a) => poolAvailable(next, a.id) > 0)
    while (!candidates.length && t > 1) {
      t--
      candidates = ATHLETES_BY_COST[t as 1].filter((a) => poolAvailable(next, a.id) > 0)
    }
    if (!candidates.length) break
    const id = candidates[Math.floor(rng() * candidates.length)]!.id
    next[id] = (next[id] ?? 0) - 1
    out.push(id)
  }
  return out
}

export type PickResult = { coach: CoachState; pool: PoolState; merges: MergeEvent[]; granted: string[] }

/** Take a passive: record it and apply its one-time effects (gold, XP, HP, free athletes). */
export function pickPassive(coach: CoachState, pool: PoolState, id: string, quarter: Quarter, seed: number): PickResult {
  const def = PASSIVE_BY_ID[id]
  if (!def || coach.passives.some((p) => p.id === id)) return { coach, pool, merges: [], granted: [] }
  const e = def.effects(quarter)
  let next: CoachState = { ...coach, passives: [...coach.passives, { id, quarter }] }
  if (e.gold) next = { ...next, gold: next.gold + e.gold }
  if (e.hp) next = { ...next, hp: next.hp + e.hp }
  if (e.xp) next = gainXp(next, e.xp)
  let nextPool = pool
  let merges: MergeEvent[] = []
  const granted: string[] = []
  if (e.athletes) {
    const rng = createRng(seed ^ 0x5bd1e995)
    for (const defId of drawAthletes(rng, pool, e.athletes.count, e.athletes.tier)) {
      if (benchOf(next.board).length >= RULES.benchSize) {
        next = { ...next, gold: next.gold + e.athletes.tier }
        continue
      }
      if (poolAvailable(nextPool, defId) <= 0) continue
      nextPool = buyFromPool(nextPool, defId)
      const inst: AthleteInstance = { instanceId: uniqueInstanceId(next.board.roster, `${coach.id}_${defId}_p${id}_${granted.length}`), definitionId: defId, stars: 1 }
      next = { ...next, board: { ...next.board, roster: [...next.board.roster, inst] } }
      granted.push(defId)
    }
    const merged = mergeAll(next)
    next = merged.coach
    merges = merged.merges
  }
  return { coach: { ...next, freeRerolls: Math.max(next.freeRerolls, passiveTotals(next).freeRerolls) }, pool: nextPool, merges, granted }
}

/** HP damage after passives: winners add their bonus, losers shave theirs off (a loss always costs at least `minWinDamage`). */
export function adjustDamage(base: number, attacker: CoachState, defender: CoachState, won: boolean): number {
  if (base <= 0) return base
  if (!won) return base
  const dealt = base + passiveTotals(attacker).damageDealt
  return Math.max(RULES.minWinDamage, dealt - passiveTotals(defender).damageReduction)
}

/** AI preference: personality and current state lean toward certain categories; noise keeps lobbies varied. */
export function chooseAiPassive(coach: CoachState, options: string[], rng: Rng): string {
  const weight = (id: string) => {
    const def = PASSIVE_BY_ID[id]
    if (!def) return 0
    let w = 1
    if (coach.personality === 'economy' && (def.category === 'economy' || def.category === 'growth')) w += 0.6
    if (coach.personality === 'aggressive' && (def.category === 'offense' || def.category === 'defense' || def.category === 'clutch')) w += 0.6
    if (coach.hp <= 40 && def.category === 'clutch') w += 0.8
    return w + rng() * 1.2
  }
  return [...options].sort((a, b) => weight(b) - weight(a))[0]!
}
