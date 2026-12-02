import { ATHLETE_BY_ID } from '../data/athletes.ts'
import { RULES } from '../data/rules.fixture.ts'
import { selectedCalls } from '../sim/calls.ts'
import { benchOf, createEmptyBoard, placeOnHex } from '../sim/formation.ts'
import { hexKey, roleFit, roleForHex } from '../sim/hex.ts'
import { buyXp, canBuyXp } from '../sim/leveling.ts'
import { boardCap } from '../sim/passives.ts'
import { buildLineup, starMultiplier } from '../sim/lineup.ts'
import { ownedCopies, wouldUpgradeTo } from '../sim/merge.ts'
import { assertPoolNonNegative } from '../sim/pool.ts'
import { createRng, type Rng } from '../sim/rng.ts'
import { buyOffer, initShop, rerollShop, sellInstance, sellValue } from '../sim/shop.ts'
import type { AthleteInstance, CoachState, Hex, PoolState, SchemeTag, ShopOffer, ShopState, Side } from '../sim/types.ts'

export type PrepContext = {
  coach: CoachState
  pool: PoolState
  shop: ShopState
  prepSeed: number
  round?: number
  /** Scouting info: the coach this AI faces this round, if known. */
  opponent?: CoachState
}

const OFFENSE_CALL_IDS = ['call_four_verts', 'call_inside_zone', 'call_mesh', 'call_play_action_shot', 'call_qb_draw'] as const
const DEFENSE_CALL_IDS = ['call_cover3', 'call_blitz_arena', 'call_man_double', 'call_soft_zone', 'call_two_man_press'] as const

/**
 * Mean series net (offense points minus defense points) for each call pair.
 * Measured by `scripts/call-matchups.ts` on the full roster, 36 series a cell.
 * Air-raid and power-run boards kept the same top two calls, so this is the prior.
 */
export const CALL_EDGE: Record<(typeof OFFENSE_CALL_IDS)[number], Record<(typeof DEFENSE_CALL_IDS)[number], number>> = {
  call_four_verts: { call_cover3: 6.61, call_blitz_arena: 3.0, call_man_double: 3.5, call_soft_zone: 6.61, call_two_man_press: 4.28 },
  call_inside_zone: { call_cover3: 7.0, call_blitz_arena: 6.81, call_man_double: 6.5, call_soft_zone: 6.61, call_two_man_press: 6.81 },
  call_mesh: { call_cover3: 7.0, call_blitz_arena: 6.61, call_man_double: 7.0, call_soft_zone: 7.0, call_two_man_press: 7.0 },
  call_play_action_shot: { call_cover3: 0.97, call_blitz_arena: 0.0, call_man_double: 0.03, call_soft_zone: 5.0, call_two_man_press: 1.5 },
  call_qb_draw: { call_cover3: 0.92, call_blitz_arena: 0.25, call_man_double: 1.14, call_soft_zone: 0.25, call_two_man_press: 1.17 },
}

/** A second call is installed only when the table says it gives up less than this many points. */
const MIX_GAP = 0.55

/** Hex fill order per scheme template; earlier = more important. */
const OFFENSE_TEMPLATES: Record<string, Hex[]> = {
  default: [
    { col: 3, row: 1 },
    { col: 0, row: 0 },
    { col: 3, row: 0 },
    { col: 3, row: 2 },
    { col: 6, row: 0 },
    { col: 5, row: 0 },
    { col: 2, row: 0 },
    { col: 4, row: 0 },
    { col: 1, row: 0 },
  ],
  power_run: [
    { col: 3, row: 2 },
    { col: 3, row: 0 },
    { col: 3, row: 1 },
    { col: 2, row: 0 },
    { col: 4, row: 0 },
    { col: 5, row: 0 },
    { col: 0, row: 0 },
    { col: 2, row: 3 },
    { col: 6, row: 0 },
  ],
  air_raid: [
    { col: 3, row: 1 },
    { col: 0, row: 0 },
    { col: 6, row: 0 },
    { col: 1, row: 0 },
    { col: 5, row: 0 },
    { col: 3, row: 0 },
    { col: 3, row: 2 },
    { col: 2, row: 0 },
    { col: 4, row: 0 },
  ],
}

const DEFENSE_TEMPLATES: Record<string, Hex[]> = {
  default: [
    { col: 2, row: 0 },
    { col: 0, row: 2 },
    { col: 3, row: 1 },
    { col: 3, row: 3 },
    { col: 6, row: 2 },
    { col: 4, row: 0 },
    { col: 5, row: 1 },
    { col: 3, row: 0 },
    { col: 1, row: 1 },
  ],
  pressure: [
    { col: 2, row: 0 },
    { col: 4, row: 0 },
    { col: 3, row: 1 },
    { col: 3, row: 0 },
    { col: 0, row: 2 },
    { col: 3, row: 3 },
    { col: 6, row: 2 },
    { col: 5, row: 1 },
    { col: 1, row: 0 },
  ],
  cover2: [
    { col: 0, row: 2 },
    { col: 6, row: 2 },
    { col: 2, row: 3 },
    { col: 4, row: 3 },
    { col: 2, row: 0 },
    { col: 3, row: 1 },
    { col: 4, row: 0 },
    { col: 5, row: 1 },
    { col: 1, row: 1 },
  ],
}

function unitValue(inst: AthleteInstance): number {
  const def = ATHLETE_BY_ID[inst.definitionId]
  if (!def) return 0
  return (0.6 + def.cost * 0.25) * starMultiplier(def, inst.stars)
}

function templateFor(side: Side, focus: SchemeTag[]): Hex[] {
  if (side === 'offense') {
    if (focus.includes('power_run')) return OFFENSE_TEMPLATES.power_run!
    if (focus.includes('air_raid')) return OFFENSE_TEMPLATES.air_raid!
    return OFFENSE_TEMPLATES.default!
  }
  if (focus.includes('pressure')) return DEFENSE_TEMPLATES.pressure!
  if (focus.includes('cover2') || focus.includes('zone_soft')) return DEFENSE_TEMPLATES.cover2!
  return DEFENSE_TEMPLATES.default!
}

/** Re-place both boards from scratch: walk the scheme template and drop the best-fitting athlete on each hex. */
export function arrangeBoards(coach: CoachState): CoachState {
  let next: CoachState = { ...coach, board: { ...createEmptyBoard(), roster: coach.board.roster } }
  const cap = boardCap(coach)
  for (const side of ['offense', 'defense'] as const) {
    const used = new Set<string>()
    const taken = new Set<string>()
    for (const hex of templateFor(side, coach.focusSchemeTags)) {
      if (used.size >= cap) break
      const role = roleForHex(side, hex)
      let best: AthleteInstance | null = null
      let bestScore = 0
      for (const inst of next.board.roster) {
        if (used.has(inst.instanceId)) continue
        const def = ATHLETE_BY_ID[inst.definitionId]
        if (!def) continue
        const fit = roleFit(def, role)
        if (fit < 0.7) continue
        const score = fit * unitValue(inst) + (def.schemeTags.some((t) => coach.focusSchemeTags.includes(t)) ? 0.1 : 0)
        if (score > bestScore) {
          bestScore = score
          best = inst
        }
      }
      if (!best || taken.has(hexKey(hex))) continue
      const placed = placeOnHex(next, side, best.instanceId, hex)
      if ('error' in placed) continue
      next = placed
      used.add(best.instanceId)
      taken.add(hexKey(hex))
    }
  }
  return next
}

function passStrength(coach: CoachState): number {
  const units = buildLineup(coach, 'offense')
  const qb = Math.max(...units.filter((u) => u.role === 'POCKET').map((u) => u.ratings.pass), 40)
  const recv = units.filter((u) => u.role === 'WIDE' || u.role === 'SLOT')
  const r = recv.length ? recv.reduce((s, u) => s + u.ratings.speed + u.ratings.hands, 0) / (2 * recv.length) : 45
  return qb * 0.6 + r * 0.4
}

function runStrength(coach: CoachState): number {
  const units = buildLineup(coach, 'offense')
  const back = Math.max(...units.filter((u) => u.role === 'BACK').map((u) => (u.ratings.speed + u.ratings.power) / 2), 45)
  const line = units.filter((u) => u.role === 'LINE')
  const l = line.length ? line.reduce((s, u) => s + u.ratings.block, 0) / line.length : 50
  return back * 0.55 + l * 0.45
}

function rushStrength(coach: CoachState): number {
  const units = buildLineup(coach, 'defense').filter((u) => u.role === 'FRONT' || u.role === 'BOX')
  return units.length ? units.reduce((s, u) => s + u.ratings.power * 0.6 + u.ratings.speed * 0.4, 0) / units.length : 50
}

function coverStrength(coach: CoachState): number {
  const units = buildLineup(coach, 'defense').filter((u) => u.role === 'CORNER' || u.role === 'DEEP')
  return units.length ? units.reduce((s, u) => s + u.ratings.cover, 0) / units.length : 50
}

type OffCall = (typeof OFFENSE_CALL_IDS)[number]
type DefCall = (typeof DEFENSE_CALL_IDS)[number]

function isOff(id: string): id is OffCall {
  return (OFFENSE_CALL_IDS as readonly string[]).includes(id)
}
function isDef(id: string): id is DefCall {
  return (DEFENSE_CALL_IDS as readonly string[]).includes(id)
}

/** Mean measured net of this offense call against the defenses the opponent left on. */
function offenseEdge(id: OffCall, defenses: DefCall[]): number {
  const vs: readonly DefCall[] = defenses.length ? defenses : DEFENSE_CALL_IDS
  return vs.reduce((sum, def) => sum + CALL_EDGE[id][def], 0) / vs.length
}

/** Mean points this defense allows to the offenses the opponent left on. Lower is better. */
function defenseAllowed(id: DefCall, offenses: OffCall[]): number {
  const vs: readonly OffCall[] = offenses.length ? offenses : OFFENSE_CALL_IDS
  return vs.reduce((sum, off) => sum + CALL_EDGE[off][id], 0) / vs.length
}

export type CallPlan = { offense: string; defense: string; offenseCalls: string[]; defenseCalls: string[] }

/**
 * Calls from the measured matchup table. The best call goes on, plus a second when it is
 * within MIX_GAP points, so the series is not one card the opponent can sit on.
 * Roster lean and scheme are tie-breaks. They are too small to overturn a real gap.
 */
export function pickPlayCalls(coach: CoachState, opponent?: CoachState, rng: Rng = createRng(1)): CallPlan {
  const noise = coach.personality === 'aggressive' ? 0.35 : 0.2
  const lean = (passStrength(coach) - runStrength(coach)) / 40
  const oppDef = opponent ? selectedCalls(opponent, 'defense').filter(isDef) : []
  const oppOff = opponent ? selectedCalls(opponent, 'offense').filter(isOff) : []

  const offScores = OFFENSE_CALL_IDS.map((id) => {
    const passing = id === 'call_four_verts' || id === 'call_mesh' || id === 'call_play_action_shot'
    let s = offenseEdge(id, oppDef) + (passing ? lean : -lean)
    if (coach.focusSchemeTags.includes('air_raid') && id === 'call_four_verts') s += 0.35
    if (coach.focusSchemeTags.includes('short_game') && id === 'call_mesh') s += 0.35
    if (coach.focusSchemeTags.includes('play_action') && id === 'call_play_action_shot') s += 0.35
    if (coach.focusSchemeTags.includes('power_run') && id === 'call_inside_zone') s += 0.35
    return { id, s: s + (rng() - 0.5) * noise }
  }).sort((a, b) => b.s - a.s)

  const rush = rushStrength(coach)
  const cover = coverStrength(coach)
  const defScores = DEFENSE_CALL_IDS.map((id) => {
    let s = -defenseAllowed(id, oppOff)
    if (id === 'call_blitz_arena') s += (rush - cover) / 40
    if (id === 'call_two_man_press' || id === 'call_man_double') s += (cover - 60) / 50
    if (id === 'call_cover3' || id === 'call_soft_zone') s += (cover - rush) / 50
    if (coach.focusSchemeTags.includes('pressure') && id === 'call_blitz_arena') s += 0.35
    if (coach.focusSchemeTags.includes('man_press') && id === 'call_two_man_press') s += 0.35
    if (coach.focusSchemeTags.includes('cover2') && id === 'call_cover3') s += 0.35
    if (coach.focusSchemeTags.includes('zone_soft') && id === 'call_soft_zone') s += 0.35
    return { id, s: s + (rng() - 0.5) * noise }
  }).sort((a, b) => b.s - a.s)

  const keep = <T extends { s: number }>(ranked: T[]) => ranked.filter((row, i) => i === 0 || ranked[0]!.s - row.s <= MIX_GAP).slice(0, 2)
  const offenseCalls = keep(offScores).map((row) => row.id)
  const defenseCalls = keep(defScores).map((row) => row.id)
  return { offense: offenseCalls[0] ?? 'call_mesh', defense: defenseCalls[0] ?? 'call_cover3', offenseCalls, defenseCalls }
}

function offerScore(coach: CoachState, offer: ShopOffer): number {
  const def = ATHLETE_BY_ID[offer.athleteDefinitionId]
  if (!def) return -1
  let s = def.cost * 0.4
  const up = wouldUpgradeTo(coach, def.id)
  if (up) s += 4 + up
  const copies = ownedCopies(coach, def.id)
  if (copies.oneStar === 1) s += 1.5
  if (def.schemeTags.some((t) => coach.focusSchemeTags.includes(t))) s += 1.2
  const hasQb = coach.board.roster.some((r) => ATHLETE_BY_ID[r.definitionId]?.primaryPosition === 'QB')
  if (!hasQb && def.primaryPosition === 'QB') s += 2
  if (def.primaryPosition === 'K' && coach.board.roster.some((r) => ATHLETE_BY_ID[r.definitionId]?.primaryPosition === 'K')) s -= 3
  return s
}

/** Gold the AI keeps in the bank before spending, by personality. */
function economyFloor(coach: CoachState, round: number): number {
  if (coach.personality === 'aggressive') return round < 8 ? 0 : 10
  if (coach.personality === 'economy') return coach.hp < 40 ? 0 : round < 4 ? 0 : 50
  return coach.hp < 48 ? 0 : round < 5 ? 0 : 30
}

function wantsXp(coach: CoachState, round: number): boolean {
  if (!canBuyXp(coach)) return false
  if (coach.personality === 'economy') return coach.gold >= 54 || (round >= 9 && coach.level < 7 && coach.gold >= 50)
  if (coach.personality === 'aggressive') return (coach.level < 5 || (round >= 9 && coach.level < 7)) && coach.gold >= 8
  return coach.gold >= 34 || (round >= 6 && coach.level < 6 && coach.gold >= 14) || (round >= 10 && coach.level < 7 && coach.gold >= 20)
}

function sellWeakest(coach: CoachState, pool: PoolState): { coach: CoachState; pool: PoolState } | null {
  const bench = benchOf(coach.board)
  const victim = [...bench]
    .filter((b) => ownedCopies(coach, b.definitionId).oneStar < 2 || b.stars > 1)
    .sort((a, b) => sellValue(a.definitionId, a.stars) - sellValue(b.definitionId, b.stars))[0]
  if (!victim) return null
  const sold = sellInstance(coach, pool, victim.instanceId)
  if ('error' in sold && sold.error) return null
  return { coach: sold.coach, pool: sold.pool }
}

export function runPrepPhase(ctx: PrepContext): PrepContext {
  const rng = createRng(ctx.prepSeed)
  const round = ctx.round ?? 1
  let coach = ctx.coach
  let pool = { ...ctx.pool }
  let shop = ctx.shop.offers.length ? ctx.shop : initShop(pool, coach.level, ctx.prepSeed)

  for (let actions = 0; actions < 24; actions++) {
    const floor = economyFloor(coach, round)
    if (wantsXp(coach, round)) {
      const leveled = buyXp(coach)
      if (!('error' in leveled)) {
        coach = leveled
        continue
      }
    }
    const offers = shop.offers
      .filter((o): o is ShopOffer => !!o && coach.gold >= o.cost && (pool[o.athleteDefinitionId] ?? 0) > 0)
      .map((o) => ({ o, s: offerScore(coach, o) }))
      .sort((a, b) => b.s - a.s)
    const pick = offers.find((x) => coach.gold - x.o.cost >= floor || wouldUpgradeTo(coach, x.o.athleteDefinitionId) > 0 || x.s >= 4)
    if (pick) {
      let bought = buyOffer(coach, shop, pool, pick.o.offerId)
      if (bought.error === 'bench_full') {
        const sold = sellWeakest(coach, pool)
        if (sold) {
          coach = sold.coach
          pool = sold.pool
          bought = buyOffer(coach, shop, pool, pick.o.offerId)
        }
      }
      if (!bought.error) {
        coach = bought.coach
        shop = bought.shop
        pool = bought.pool
        assertPoolNonNegative(pool)
        continue
      }
    }
    const rerollBudget = coach.personality === 'aggressive' ? 0.55 : coach.personality === 'balanced' ? 0.25 : 0.08
    const free = coach.freeRerolls > 0
    if (free || (coach.gold - RULES.rerollCost >= floor && coach.gold >= RULES.rerollCost && rng() < rerollBudget)) {
      const rolled = rerollShop(coach, shop, pool, ctx.prepSeed + actions * 13)
      if (!('error' in rolled)) {
        coach = rolled.coach
        shop = rolled.shop
        continue
      }
    }
    break
  }

  coach = arrangeBoards(coach)
  const calls = pickPlayCalls(coach, ctx.opponent, rng)
  coach = {
    ...coach,
    offensePlayCallId: calls.offense,
    defensePlayCallId: calls.defense,
    offensePlayCallIds: calls.offenseCalls,
    defensePlayCallIds: calls.defenseCalls,
  }

  if (coach.gold < 0) throw new Error('AI gold negative')
  assertPoolNonNegative(pool)
  return { ...ctx, coach, pool, shop, prepSeed: ctx.prepSeed + 1 }
}
