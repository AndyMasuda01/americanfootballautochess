import { ATHLETE_BY_ID, ATHLETES_BY_COST } from '../data/athletes.ts'
import { RULES } from '../data/rules.fixture.ts'
import { benchOf, uniqueInstanceId } from './formation.ts'
import { shopOddsForLevel } from './leveling.ts'
import { copiesInStar, mergeAll, wouldUpgradeTo, type MergeEvent } from './merge.ts'
import { passiveTotals } from './passives.ts'
import { buyFromPool, poolAvailable } from './pool.ts'
import { createRng, type Rng } from './rng.ts'
import type { AthleteInstance, CoachState, CostTier, PoolState, ShopOffer, ShopState, Side } from './types.ts'

// ---------------------------------------------------------------------------
// Income

export function interestGold(gold: number, per: number = RULES.income.interestPer): number {
  return Math.min(Math.floor(Math.max(0, gold) / per), RULES.income.interestCap)
}

export function streakBonus(streak: number): number {
  const len = Math.abs(streak)
  let bonus = 0
  for (const [min, b] of RULES.income.streakBonus) if (len >= min) bonus = b
  return bonus
}

/** Base gold for a round. It grows by quarter because both boards need more athletes as they grow. */
export function baseIncome(round: number): number {
  let base = 0
  for (const [from, gold] of RULES.income.baseByRound) if (round >= from) base = gold
  return base
}

export type IncomeBreakdown = { base: number; interest: number; streak: number; passive: number; total: number }

export function roundIncome(coach: CoachState, round: number): IncomeBreakdown {
  const totals = passiveTotals(coach)
  const base = baseIncome(round)
  const interest = interestGold(coach.gold, totals.interestPer)
  const streak = streakBonus(coach.streak)
  const passive = totals.roundGold
  return { base, interest, streak, passive, total: base + interest + streak + passive }
}

export function applyRoundIncome(coach: CoachState, round: number): CoachState {
  return { ...coach, gold: coach.gold + roundIncome(coach, round).total }
}

/** Update a coach's streak after a round: positive for wins, negative for losses, ties reset. */
export function nextStreak(streak: number, outcome: 'win' | 'loss' | 'tie'): number {
  if (outcome === 'tie') return 0
  if (outcome === 'win') return streak > 0 ? streak + 1 : 1
  return streak < 0 ? streak - 1 : -1
}

// ---------------------------------------------------------------------------
// Shop rolls

export function rollTier(rng: Rng, level: number): CostTier {
  const odds = shopOddsForLevel(level)
  const roll = rng() * 100
  let acc = 0
  for (let i = 0; i < 5; i++) {
    acc += odds[i]!
    if (roll < acc) return (i + 1) as CostTier
  }
  return 1
}

function tierHasStock(pool: PoolState, tier: CostTier): boolean {
  return ATHLETES_BY_COST[tier].some((a) => poolAvailable(pool, a.id) > 0)
}

/** Pick an athlete from a tier, weighted by copies remaining in the shared pool. */
function pickFromTier(rng: Rng, pool: PoolState, tier: CostTier): string | null {
  const candidates = ATHLETES_BY_COST[tier].filter((a) => poolAvailable(pool, a.id) > 0)
  const total = candidates.reduce((s, a) => s + poolAvailable(pool, a.id), 0)
  if (total <= 0) return null
  let roll = rng() * total
  for (const a of candidates) {
    roll -= poolAvailable(pool, a.id)
    if (roll < 0) return a.id
  }
  return candidates.at(-1)?.id ?? null
}

export function createShopOffers(pool: PoolState, level: number, seed: number): ShopOffer[] {
  const rng = createRng(seed)
  const offers: ShopOffer[] = []
  for (let i = 0; i < RULES.shopSize; i++) {
    let tier = rollTier(rng, level)
    for (let attempt = 0; attempt < 8 && !tierHasStock(pool, tier); attempt++) tier = rollTier(rng, level)
    if (!tierHasStock(pool, tier)) {
      const fallback = ([1, 2, 3, 4, 5] as CostTier[]).find((t) => tierHasStock(pool, t))
      if (!fallback) break
      tier = fallback
    }
    const id = pickFromTier(rng, pool, tier)
    if (!id) continue
    offers.push({ offerId: `offer_${seed}_${i}`, athleteDefinitionId: id, cost: ATHLETE_BY_ID[id]!.cost })
  }
  return offers
}

export function initShop(pool: PoolState, level: number, seed: number): ShopState {
  return { offers: createShopOffers(pool, level, seed), rerollCount: 0, locked: false }
}

/** Locked offers stay in their slots (while the pool still has a copy); every other slot takes the fresh roll. */
function keepLockedOffers(prev: ShopState['offers'], fresh: ShopOffer[], pool: PoolState): ShopState['offers'] {
  return Array.from({ length: RULES.shopSize }, (_, i) => {
    const p = prev[i]
    if (p?.locked && poolAvailable(pool, p.athleteDefinitionId) > 0) return p
    return fresh[i] ?? null
  })
}

/**
 * New shop for a round. Locking the whole shop keeps every offer once, then releases; individually locked offers are
 * kept until bought or unlocked.
 */
export function refreshShopForRound(shop: ShopState, pool: PoolState, level: number, seed: number): ShopState {
  if (shop.locked) return { ...shop, locked: false, rerollCount: 0 }
  return { offers: keepLockedOffers(shop.offers, createShopOffers(pool, level, seed), pool), rerollCount: 0, locked: false }
}

export function toggleShopLock(shop: ShopState): ShopState {
  return { ...shop, locked: !shop.locked }
}

export function toggleOfferLock(shop: ShopState, offerId: string): ShopState {
  return { ...shop, offers: shop.offers.map((o) => (o?.offerId === offerId ? { ...o, locked: !o.locked } : o)) }
}

/** Seed for the n-th reroll of a round's shop. Mixed rather than stepped, so it never equals another round's seed. */
function rerollSeed(seed: number, n: number): number {
  return (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(n, 0xc2b2ae35)) >>> 0
}

export function rerollShop(
  coach: CoachState,
  shop: ShopState,
  pool: PoolState,
  seed: number,
): { coach: CoachState; shop: ShopState } | { error: 'insufficient_gold' } {
  const free = coach.freeRerolls > 0
  if (!free && coach.gold < RULES.rerollCost) return { error: 'insufficient_gold' }
  return {
    coach: free ? { ...coach, freeRerolls: coach.freeRerolls - 1 } : { ...coach, gold: coach.gold - RULES.rerollCost },
    shop: {
      offers: keepLockedOffers(shop.offers, createShopOffers(pool, coach.level, rerollSeed(seed, shop.rerollCount + 1)), pool),
      rerollCount: shop.rerollCount + 1,
      locked: shop.locked,
    },
  }
}

export type BuyError = 'offer_not_found' | 'insufficient_gold' | 'pool_empty' | 'bench_full'

export type BuyResult =
  | { coach: CoachState; shop: ShopState; pool: PoolState; instance: AthleteInstance; merges: MergeEvent[]; error?: undefined }
  | { error: BuyError }

export function buyOffer(coach: CoachState, shop: ShopState, pool: PoolState, offerId: string, side?: Side): BuyResult {
  const index = shop.offers.findIndex((o) => o?.offerId === offerId)
  const offer = index >= 0 ? shop.offers[index] : null
  if (!offer) return { error: 'offer_not_found' }
  if (coach.gold < offer.cost) return { error: 'insufficient_gold' }
  if (poolAvailable(pool, offer.athleteDefinitionId) <= 0) return { error: 'pool_empty' }
  const completesMerge = wouldUpgradeTo(coach, offer.athleteDefinitionId) > 0
  if (!completesMerge && benchOf(coach.board).length >= RULES.benchSize) return { error: 'bench_full' }

  const instance: AthleteInstance = {
    instanceId: uniqueInstanceId(coach.board.roster, `${coach.id}_${offer.athleteDefinitionId}_${offer.offerId}`),
    definitionId: offer.athleteDefinitionId,
    stars: 1,
  }
  const bought: CoachState = {
    ...coach,
    gold: coach.gold - offer.cost,
    board: { ...coach.board, roster: [...coach.board.roster, instance] },
  }
  const merged = mergeAll(bought, side)
  const offers = [...shop.offers]
  offers[index] = null
  return {
    coach: merged.coach,
    shop: { ...shop, offers },
    pool: buyFromPool(pool, offer.athleteDefinitionId),
    instance,
    merges: merged.merges,
  }
}

export function sellValue(definitionId: string, stars: number): number {
  const def = ATHLETE_BY_ID[definitionId]
  if (!def) return 0
  const copies = copiesInStar(stars)
  const raw = def.cost * copies * RULES.sellRefundRatio
  return stars > 1 && def.cost > 1 ? raw - 1 : raw
}

export function sellInstance(
  coach: CoachState,
  pool: PoolState,
  instanceId: string,
): { coach: CoachState; pool: PoolState; refund: number; error?: undefined } | { error: 'not_owned' | 'unknown_athlete' } {
  const inst = coach.board.roster.find((r) => r.instanceId === instanceId)
  if (!inst) return { error: 'not_owned' }
  const def = ATHLETE_BY_ID[inst.definitionId]
  if (!def) return { error: 'unknown_athlete' }
  const refund = sellValue(inst.definitionId, inst.stars)
  const offense = { ...coach.board.offense }
  const defense = { ...coach.board.defense }
  delete offense[instanceId]
  delete defense[instanceId]
  const roster = coach.board.roster.filter((r) => r.instanceId !== instanceId)
  const benchSlots = coach.board.benchSlots?.map((id) => (id === instanceId ? null : id))
  const copies = copiesInStar(inst.stars)
  return {
    coach: { ...coach, gold: coach.gold + refund, board: { roster, offense, defense, ...(benchSlots ? { benchSlots } : {}) } },
    pool: { ...pool, [inst.definitionId]: (pool[inst.definitionId] ?? 0) + copies },
    refund,
  }
}
