import { describe, expect, it } from 'vitest'
import { arrangeBoards, pickPlayCalls, runPrepPhase } from '../../../src/ai/standardAi.ts'
import { ATHLETE_BY_ID, ATHLETES } from '../../../src/data/athletes.ts'
import { RULES } from '../../../src/data/rules.fixture.ts'
import { benchLayout, benchOf, dedupeRoster, dropOnBench, placeOnHex, removeFromSide, uniqueInstanceId, validateBoard } from '../../../src/sim/formation.ts'
import { allHexes, BOARD_COLS, BOARD_ROWS, DEFENSE_ROLES, fitLabel, fitScale, hexNeighbors, roleFit, roleForHex } from '../../../src/sim/hex.ts'
import { buyXp, gainXp, shopOddsForLevel } from '../../../src/sim/leveling.ts'
import { buildLineup } from '../../../src/sim/lineup.ts'
import { createCoach, pairCoachesForRound } from '../../../src/sim/match.ts'
import { copiesTowardNextStar, mergeAll, wouldUpgradeTo } from '../../../src/sim/merge.ts'
import { createInitialPool } from '../../../src/sim/pool.ts'
import { createRng } from '../../../src/sim/rng.ts'
import { teamModsFor } from '../../../src/sim/schemes.ts'
import { baseIncome, buyOffer, createShopOffers, initShop, interestGold, nextStreak, refreshShopForRound, rerollShop, roundIncome, sellInstance, sellValue, streakBonus, toggleOfferLock, toggleShopLock } from '../../../src/sim/shop.ts'
import type { AthleteInstance, CoachState } from '../../../src/sim/types.ts'

function coachWith(defs: string[], level = 9, gold = 0): CoachState {
  const roster: AthleteInstance[] = defs.map((d, i) => ({ instanceId: `c_${d}_${i}`, definitionId: d, stars: 1 }))
  return { ...createCoach('c', 'C'), level, gold, board: { roster, offense: {}, defense: {} } }
}

function ok(c: CoachState | { error: string }): CoachState {
  if ('error' in c) throw new Error(c.error)
  return c
}

describe('hex board', () => {
  it('is 7x4 with sane neighbours', () => {
    expect(allHexes()).toHaveLength(BOARD_COLS * BOARD_ROWS)
    expect(hexNeighbors({ col: 3, row: 1 })).toHaveLength(6)
    expect(hexNeighbors({ col: 0, row: 0 }).length).toBeLessThan(6)
  })

  it('derives roles from zones', () => {
    expect(roleForHex('offense', { col: 0, row: 0 })).toBe('WIDE')
    expect(roleForHex('offense', { col: 1, row: 0 })).toBe('SLOT')
    expect(roleForHex('offense', { col: 3, row: 0 })).toBe('LINE')
    expect(roleForHex('offense', { col: 3, row: 1 })).toBe('POCKET')
    expect(roleForHex('offense', { col: 3, row: 3 })).toBe('BACK')
    expect(roleForHex('defense', { col: 3, row: 0 })).toBe('FRONT')
    expect(roleForHex('defense', { col: 3, row: 1 })).toBe('BOX')
    expect(roleForHex('defense', { col: 0, row: 1 })).toBe('NICKEL')
    expect(roleForHex('defense', { col: 0, row: 2 })).toBe('CORNER')
    expect(roleForHex('defense', { col: 3, row: 3 })).toBe('DEEP')
  })

  it('role fit rewards natural positions and scales ratings', () => {
    const wr = ATHLETE_BY_ID['wr_lane']!
    expect(roleFit(wr, 'WIDE')).toBe(1)
    expect(roleFit(wr, 'LINE')).toBeLessThan(0.5)
    expect(fitScale(1)).toBe(1)
    expect(fitScale(0)).toBeCloseTo(0.4)
  })

  it('a nickelback is Great only in the nickel, and that is where they get placed', () => {
    for (const id of ['nb_penny', 'nb_dax']) {
      const def = ATHLETE_BY_ID[id]!
      const great = DEFENSE_ROLES.filter((role) => fitLabel(roleFit(def, role)) === 'Great')
      expect(great).toEqual(['NICKEL'])
    }
    const c = arrangeBoards(coachWith(['nb_penny', 'cb_finn', 'lb_ash', 's_ember', 'dl_moss'], 8))
    const penny = c.board.roster.find((r) => r.definitionId === 'nb_penny')!
    const hex = c.board.defense[penny.instanceId]
    expect(hex).toBeTruthy()
    expect(roleForHex('defense', hex!)).toBe('NICKEL')
  })

  it('board cap follows coach level, per side', () => {
    let c = coachWith(['wr_lane', 'rb_june', 'ol_gus'], 2)
    c = ok(placeOnHex(c, 'offense', 'c_wr_lane_0', { col: 0, row: 0 }))
    c = ok(placeOnHex(c, 'offense', 'c_rb_june_1', { col: 3, row: 3 }))
    expect(placeOnHex(c, 'offense', 'c_ol_gus_2', { col: 3, row: 0 })).toEqual({ error: 'board_full' })
    // The defensive board has its own cap.
    c = ok(placeOnHex(c, 'defense', 'c_ol_gus_2', { col: 3, row: 0 }))
    expect(validateBoard(c)).toBe(true)
  })

  it('two-way: one athlete can play both boards; removing one side keeps him off the bench', () => {
    let c = coachWith(['cb_finn'], 9)
    c = ok(placeOnHex(c, 'offense', 'c_cb_finn_0', { col: 0, row: 0 }))
    c = ok(placeOnHex(c, 'defense', 'c_cb_finn_0', { col: 0, row: 2 }))
    expect(benchOf(c.board)).toHaveLength(0)
    c = ok(removeFromSide(c, 'offense', 'c_cb_finn_0'))
    expect(benchOf(c.board)).toHaveLength(0)
    c = ok(removeFromSide(c, 'defense', 'c_cb_finn_0'))
    expect(benchOf(c.board)).toHaveLength(1)
  })

  it('rearranges bench pads and keeps the empty one', () => {
    let c = coachWith(['qb_eli', 'rb_june', 'wr_ace'])
    c = ok(dropOnBench(c, 'offense', 'c_qb_eli_0', 4))
    expect(c.board.benchSlots?.[0]).toBeNull()
    expect(c.board.benchSlots?.[4]).toBe('c_qb_eli_0')
    expect(benchOf(c.board).map((b) => b.instanceId)).toEqual(['c_rb_june_1', 'c_wr_ace_2', 'c_qb_eli_0'])
    c = ok(dropOnBench(c, 'offense', 'c_wr_ace_2', 1))
    expect(benchOf(c.board).map((b) => b.instanceId)).toEqual(['c_wr_ace_2', 'c_rb_june_1', 'c_qb_eli_0'])
    c = {
      ...c,
      board: { ...c.board, roster: [...c.board.roster, { instanceId: 'new', definitionId: 'te_ivy', stars: 1 }] },
    }
    expect(benchLayout(c.board)[0]).toBe('new')
  })

  it('swaps a fielded athlete with the bench pad they are dropped on', () => {
    let c = coachWith(['qb_eli', 'rb_june'])
    c = ok(placeOnHex(c, 'offense', 'c_qb_eli_0', { col: 3, row: 1 }))
    c = ok(dropOnBench(c, 'offense', 'c_qb_eli_0', 1))
    expect(c.board.offense['c_rb_june_1']).toEqual({ col: 3, row: 1 })
    expect(c.board.offense['c_qb_eli_0']).toBeUndefined()
    expect(benchOf(c.board).map((b) => b.instanceId)).toEqual(['c_qb_eli_0'])
    expect(dropOnBench(c, 'offense', 'c_qb_eli_0', 99)).toEqual({ error: 'invalid_slot' })
  })

  it('moving onto an occupied hex swaps', () => {
    let c = coachWith(['wr_lane', 'wr_sky'], 9)
    c = ok(placeOnHex(c, 'offense', 'c_wr_lane_0', { col: 0, row: 0 }))
    c = ok(placeOnHex(c, 'offense', 'c_wr_sky_1', { col: 6, row: 0 }))
    c = ok(placeOnHex(c, 'offense', 'c_wr_lane_0', { col: 6, row: 0 }))
    expect(c.board.offense['c_wr_lane_0']).toEqual({ col: 6, row: 0 })
    expect(c.board.offense['c_wr_sky_1']).toEqual({ col: 0, row: 0 })
  })

  it('walk-ons fill the minimum lineup and the field never exceeds 11', () => {
    const c = coachWith([], 1)
    const off = buildLineup(c, 'offense', teamModsFor(c.board, 'offense', {}))
    const def = buildLineup(c, 'defense', teamModsFor(c.board, 'defense', {}))
    expect(off.some((u) => u.position === 'QB')).toBe(true)
    expect(off.length).toBeLessThanOrEqual(RULES.maxOnField)
    expect(def.length).toBeGreaterThanOrEqual(6)
  })
})

describe('star merge', () => {
  it('three 1-stars become a 2-star that keeps the placed hex', () => {
    let c = coachWith(['wr_lane', 'wr_lane'], 9)
    c = ok(placeOnHex(c, 'offense', 'c_wr_lane_1', { col: 0, row: 0 }))
    expect(wouldUpgradeTo(c, 'wr_lane')).toBe(2)
    c = { ...c, board: { ...c.board, roster: [...c.board.roster, { instanceId: 'new', definitionId: 'wr_lane', stars: 1 }] } }
    const { coach, merges } = mergeAll(c)
    expect(merges).toHaveLength(1)
    expect(coach.board.roster).toHaveLength(1)
    expect(coach.board.roster[0]!.stars).toBe(2)
    expect(Object.values(coach.board.offense)).toEqual([{ col: 0, row: 0 }])
  })

  it('a copy on the other side is consumed instead of promoted', () => {
    const roster: AthleteInstance[] = [
      { instanceId: 'off', definitionId: 'wr_lane', stars: 1 },
      { instanceId: 'def', definitionId: 'wr_lane', stars: 1 },
      { instanceId: 'bench', definitionId: 'wr_lane', stars: 1 },
    ]
    const { coach } = mergeAll({
      ...createCoach('x', 'X'),
      board: {
        roster,
        offense: { off: { col: 0, row: 0 } },
        defense: { def: { col: 0, row: 2 } },
      },
    })
    expect(coach.board.roster).toEqual([{ instanceId: 'off', definitionId: 'wr_lane', stars: 2 }])
    expect(coach.board.offense).toEqual({ off: { col: 0, row: 0 } })
    expect(coach.board.defense).toEqual({})
  })

  it('combines onto the board being viewed, and two 2-stars still become a 3-star', () => {
    const ones: AthleteInstance[] = [
      { instanceId: 'off', definitionId: 'wr_lane', stars: 1 },
      { instanceId: 'def', definitionId: 'wr_lane', stars: 1 },
      { instanceId: 'bench', definitionId: 'wr_lane', stars: 1 },
    ]
    const viewed = mergeAll(
      {
        ...createCoach('x', 'X'),
        board: { roster: ones, offense: { off: { col: 0, row: 0 } }, defense: { def: { col: 0, row: 2 } } },
      },
      'defense',
    )
    expect(viewed.coach.board.roster).toHaveLength(1)
    expect(viewed.coach.board.roster[0]!.stars).toBe(2)
    expect(viewed.coach.board.offense).toEqual({})
    expect(viewed.coach.board.defense).toEqual({ [viewed.coach.board.roster[0]!.instanceId]: { col: 0, row: 2 } })

    const twos: AthleteInstance[] = [
      { instanceId: 'off', definitionId: 'wr_lane', stars: 2 },
      { instanceId: 'def', definitionId: 'wr_lane', stars: 2 },
    ]
    const combined = mergeAll(
      {
        ...createCoach('x', 'X'),
        board: { roster: twos, offense: { off: { col: 6, row: 0 } }, defense: { def: { col: 1, row: 2 } } },
      },
      'defense',
    )
    expect(combined.coach.board.roster).toEqual([{ instanceId: 'off', definitionId: 'wr_lane', stars: 3 }])
    expect(combined.coach.board.offense).toEqual({})
    expect(combined.coach.board.defense).toEqual({ off: { col: 1, row: 2 } })
  })

  it('upgrading a two-way athlete leaves the new star on one side', () => {
    const roster: AthleteInstance[] = [
      { instanceId: 'both', definitionId: 'cb_finn', stars: 1 },
      { instanceId: 'b', definitionId: 'cb_finn', stars: 1 },
      { instanceId: 'c', definitionId: 'cb_finn', stars: 1 },
    ]
    const { coach } = mergeAll({
      ...createCoach('x', 'X'),
      board: {
        roster,
        offense: { both: { col: 0, row: 0 } },
        defense: { both: { col: 0, row: 2 } },
      },
    })
    expect(coach.board.roster.map((r) => r.stars)).toEqual([2])
    expect(Object.keys(coach.board.offense)).toEqual(['both'])
    expect(coach.board.defense).toEqual({})
  })

  it('six copies become one 3-star, even when they covered both sides', () => {
    const roster: AthleteInstance[] = Array.from({ length: 6 }, (_, i) => ({
      instanceId: `c${i}`,
      definitionId: 'wr_lane',
      stars: 1 as const,
    }))
    const { coach } = mergeAll({
      ...createCoach('x', 'X'),
      board: {
        roster,
        offense: { c0: { col: 0, row: 0 } },
        defense: { c1: { col: 0, row: 2 } },
      },
    })
    expect(coach.board.roster).toHaveLength(1)
    expect(coach.board.roster[0]!.stars).toBe(3)
    const sides = [coach.board.offense, coach.board.defense].filter((side) => Object.keys(side).length > 0)
    expect(sides).toHaveLength(1)
  })

  it('two 2-stars become a 3-star', () => {
    const roster: AthleteInstance[] = [
      { instanceId: 'a', definitionId: 'wr_lane', stars: 2 },
      { instanceId: 'b', definitionId: 'wr_lane', stars: 2 },
    ]
    const { coach, merges } = mergeAll({ ...createCoach('x', 'X'), board: { roster, offense: {}, defense: {} } })
    expect(merges.map((m) => m.stars)).toEqual([3])
    expect(coach.board.roster.map((r) => r.stars)).toEqual([3])
  })

  it('one 2-star plus three 1-stars cascades to a 3-star', () => {
    const roster: AthleteInstance[] = [
      { instanceId: 'a', definitionId: 'wr_lane', stars: 2 },
      { instanceId: 'c1', definitionId: 'wr_lane', stars: 1 },
      { instanceId: 'c2', definitionId: 'wr_lane', stars: 1 },
      { instanceId: 'c3', definitionId: 'wr_lane', stars: 1 },
    ]
    const { coach } = mergeAll({ ...createCoach('x', 'X'), board: { roster, offense: {}, defense: {} } })
    expect(coach.board.roster.map((r) => r.stars)).toEqual([3])
  })

  it('buying the copy that finishes a second pair previews a 3-star', () => {
    const roster: AthleteInstance[] = [
      { instanceId: 'a', definitionId: 'wr_lane', stars: 2 },
      { instanceId: 'b', definitionId: 'wr_lane', stars: 1 },
      { instanceId: 'c', definitionId: 'wr_lane', stars: 1 },
    ]
    const c = { ...createCoach('x', 'X'), board: { roster, offense: {}, defense: {} } }
    expect(wouldUpgradeTo(c, 'wr_lane')).toBe(3)
    expect(copiesTowardNextStar(c, 'wr_lane')).toEqual({ have: 2, need: 3 })
    const held = { ...createCoach('x', 'X'), board: { roster: roster.slice(0, 1), offense: {}, defense: {} } }
    expect(copiesTowardNextStar(held, 'wr_lane')).toEqual({ have: 1, need: 2 })
  })

  it('a buy that completes a merge is allowed with a full bench', () => {
    const defs = ['wr_lane', 'wr_lane', ...Array.from({ length: RULES.benchSize - 2 }, () => 'ol_gus')]
    const c = { ...coachWith(defs, 1, 10) }
    const pool = createInitialPool()
    const shop = { offers: [{ offerId: 'o1', athleteDefinitionId: 'wr_lane', cost: 1 }], rerollCount: 0, locked: false }
    const res = buyOffer(c, shop, pool, 'o1')
    expect(res.error).toBeUndefined()
    if (!res.error) expect(res.merges[0]?.stars).toBe(2)
    const shop2 = { offers: [{ offerId: 'o2', athleteDefinitionId: 'rb_june', cost: 1 }], rerollCount: 0, locked: false }
    expect(buyOffer(c, shop2, pool, 'o2').error).toBe('bench_full')
  })

  it('sell value scales with stars', () => {
    expect(sellValue('wr_lane', 1)).toBe(1)
    expect(sellValue('wr_lane', 2)).toBe(3)
    expect(sellValue('wr_lane', 3)).toBe(6)
    expect(sellValue('qb_eli', 2)).toBe(3 * 3 - 1)
    expect(sellValue('qb_eli', 3)).toBe(3 * 6 - 1)
  })

  it('selling a 3-star returns six copies to the pool', () => {
    const c = {
      ...createCoach('x', 'X'),
      board: { roster: [{ instanceId: 'a', definitionId: 'wr_lane', stars: 3 as const }], offense: {}, defense: {} },
    }
    const pool = createInitialPool()
    const before = pool['wr_lane'] ?? 0
    const res = sellInstance(c, pool, 'a')
    expect(res).not.toHaveProperty('error')
    if (!('error' in res)) {
      expect(res.refund).toBe(6)
      expect(res.pool['wr_lane']).toBe(before + 6)
    }
  })
})

describe('economy and leveling', () => {
  it('income: base + interest (capped) + streak', () => {
    expect(interestGold(9)).toBe(0)
    expect(interestGold(37)).toBe(3)
    expect(interestGold(500)).toBe(RULES.income.interestCap)
    expect(streakBonus(3)).toBe(1)
    expect(streakBonus(-5)).toBe(3)
    const c = { ...createCoach('a', 'A'), gold: 20, streak: 2 }
    expect(roundIncome(c, 2)).toEqual({ base: 5, interest: 2, streak: 1, passive: 0, total: 8 })
    expect(roundIncome(c, 9)).toEqual({ base: 7, interest: 2, streak: 1, passive: 0, total: 10 })
  })

  it('base income steps up every quarter so two boards stay affordable', () => {
    expect([1, 4, 5, 8, 9, 12, 13, 20].map(baseIncome)).toEqual([5, 5, 6, 6, 7, 7, 8, 8])
    expect(RULES.startingGold).toBe(6)
    expect(nextStreak(2, 'win')).toBe(3)
    expect(nextStreak(2, 'loss')).toBe(-1)
    expect(nextStreak(-2, 'tie')).toBe(0)
  })

  it('XP thresholds, overflow and max level', () => {
    const c = createCoach('a', 'A')
    expect(gainXp(c, 2).level).toBe(2)
    expect(gainXp(c, 5)).toMatchObject({ level: 3, xp: 1 })
    expect(gainXp({ ...c, level: 9 }, 50)).toMatchObject({ level: 9, xp: 0 })
    expect(buyXp({ ...c, gold: 3 })).toEqual({ error: 'insufficient_gold' })
    expect(buyXp({ ...c, level: 9, gold: 99 })).toEqual({ error: 'max_level' })
  })

  it('shop odds sum to 100 and match the rolled tiers within tolerance', () => {
    for (let lvl = 1; lvl <= 9; lvl++) expect(shopOddsForLevel(lvl).reduce((a, b) => a + b, 0)).toBe(100)
    const pool = createInitialPool()
    const counts = [0, 0, 0, 0, 0]
    for (let s = 0; s < 400; s++) {
      for (const o of createShopOffers(pool, 7, s * 31 + 1)) counts[o.cost - 1]!++
    }
    const total = counts.reduce((a, b) => a + b, 0)
    const odds = shopOddsForLevel(7)
    counts.forEach((c, i) => expect(Math.abs((100 * c) / total - odds[i]!)).toBeLessThan(4))
    expect(createShopOffers(pool, 1, 5).every((o) => o.cost === 1)).toBe(true)
  })

  it('lock keeps the offers for one round, then releases', () => {
    const pool = createInitialPool()
    const shop = toggleShopLock(initShop(pool, 3, 9))
    const kept = refreshShopForRound(shop, pool, 3, 10)
    expect(kept.offers).toEqual(shop.offers)
    expect(kept.locked).toBe(false)
    expect(refreshShopForRound(kept, pool, 3, 11).offers).not.toEqual(shop.offers)
  })

  it('a locked offer stays in its slot through rerolls and new rounds until bought or unlocked', () => {
    const pool = createInitialPool()
    const start = initShop(pool, 3, 9)
    const target = start.offers[2]!
    let shop = toggleOfferLock(start, target.offerId)
    expect(shop.offers[2]!.locked).toBe(true)

    const coach = { ...coachWith([]), gold: 50 }
    const rolled = rerollShop(coach, shop, pool, 77)
    if ('error' in rolled) throw new Error(rolled.error)
    expect(rolled.shop.offers[2]).toEqual(shop.offers[2])
    expect(rolled.shop.offers.filter((o, i) => i !== 2 && o?.offerId === start.offers[i]?.offerId)).toHaveLength(0)

    shop = refreshShopForRound(rolled.shop, pool, 3, 10)
    expect(shop.offers[2]).toEqual(rolled.shop.offers[2])
    shop = refreshShopForRound(shop, pool, 3, 11)
    expect(shop.offers[2]!.offerId).toBe(target.offerId)

    const bought = buyOffer(coach, shop, pool, target.offerId)
    if (bought.error) throw new Error(bought.error)
    expect(refreshShopForRound(bought.shop, bought.pool, 3, 12).offers[2]?.offerId).not.toBe(target.offerId)
    const unlocked = toggleOfferLock(shop, target.offerId)
    expect(refreshShopForRound(unlocked, pool, 3, 12).offers[2]?.offerId).not.toBe(target.offerId)
  })

  it('a second copy bought from a repeated offer id is its own athlete on the bench', () => {
    const pool = createInitialPool()
    const shop = initShop(pool, 3, 9)
    const offer = shop.offers[0]!
    const first = buyOffer({ ...coachWith([]), gold: 50 }, shop, pool, offer.offerId)
    if (first.error) throw new Error(first.error)
    const placed = ok(placeOnHex(first.coach, 'offense', first.instance.instanceId, { col: 3, row: 1 }))
    // The next round's shop can show the same offer id in the same slot (the bug: both copies shared one id).
    const again = buyOffer(placed, shop, first.pool, offer.offerId)
    if (again.error) throw new Error(again.error)
    const ids = again.coach.board.roster.map((r) => r.instanceId)
    expect(new Set(ids).size).toBe(2)
    expect(again.instance.instanceId).not.toBe(first.instance.instanceId)
    expect(benchOf(again.coach.board).map((r) => r.instanceId)).toEqual([again.instance.instanceId])
    expect(Object.keys(again.coach.board.offense)).toEqual([first.instance.instanceId])
  })

  it('offer ids never repeat across rounds and rerolls', () => {
    const pool = createInitialPool()
    const coach = { ...coachWith([]), gold: 999 }
    const seen = new Set<string>()
    for (let round = 1; round <= 30; round++) {
      let shop = initShop(pool, 5, (7 * 7 + round * 7919 + 13) >>> 0)
      for (let k = 0; k <= 6; k++) {
        for (const o of shop.offers) {
          expect(seen.has(o!.offerId), `round ${round} reroll ${k}`).toBe(false)
          seen.add(o!.offerId)
        }
        const rolled = rerollShop(coach, shop, pool, (7 * 7 + round * 7919 + 13) >>> 0)
        if ('error' in rolled) throw new Error(rolled.error)
        shop = rolled.shop
      }
    }
  })

  it('dedupeRoster splits athletes that share an id, keeping the first on the board', () => {
    const inst = { instanceId: 'c_wr_lane_offer_1_0', definitionId: 'wr_lane', stars: 1 as const }
    const board = dedupeRoster({ roster: [inst, { ...inst }], offense: { [inst.instanceId]: { col: 3, row: 1 } }, defense: {} })
    expect(board.roster.map((r) => r.instanceId)).toEqual(['c_wr_lane_offer_1_0', 'c_wr_lane_offer_1_0_2'])
    expect(benchOf(board).map((r) => r.instanceId)).toEqual(['c_wr_lane_offer_1_0_2'])
    expect(uniqueInstanceId(board.roster, 'c_wr_lane_offer_1_0')).toBe('c_wr_lane_offer_1_0_3')
  })

  it('a locked offer is dropped once the shared pool runs out of that athlete', () => {
    const pool = createInitialPool()
    const shop = initShop(pool, 3, 9)
    const target = shop.offers[0]!
    const locked = toggleOfferLock(shop, target.offerId)
    const drained = { ...pool, [target.athleteDefinitionId]: 0 }
    expect(refreshShopForRound(locked, drained, 3, 10).offers[0]?.offerId).not.toBe(target.offerId)
  })
})

describe('pairing', () => {
  it('avoids immediate rematches and gives the odd coach a ghost', () => {
    const coaches = Array.from({ length: 7 }, (_, i) => ({ ...createCoach(`c${i}`, `C${i}`), board: { roster: [{ instanceId: `i${i}`, definitionId: 'wr_lane', stars: 1 as const }], offense: {}, defense: {} } }))
    const r1 = pairCoachesForRound(coaches, 1, 3)
    expect(r1).toHaveLength(4)
    const ghost = r1.find((p) => p.ghostOfId)!
    expect(ghost).toBeDefined()
    expect(ghost.ghostOfId).not.toBe(ghost.aId)
    const withLast = coaches.map((c) => {
      const p = r1.find((x) => !x.ghostOfId && (x.aId === c.id || x.bId === c.id))
      return { ...c, lastOpponentId: p ? (p.aId === c.id ? p.bId : p.aId) : null }
    })
    const r2 = pairCoachesForRound(withLast, 2, 3)
    for (const p of r2) {
      if (p.ghostOfId) continue
      const a = withLast.find((c) => c.id === p.aId)!
      expect(a.lastOpponentId).not.toBe(p.bId)
    }
  })
})

describe('AI on hexes', () => {
  it('arranges a legal board with natural fits and a QB in the pocket', () => {
    const ids = ATHLETES.map((a) => a.id).slice(0, 16)
    const c = arrangeBoards(coachWith(ids, 7))
    expect(validateBoard(c)).toBe(true)
    expect(Object.keys(c.board.offense).length).toBeLessThanOrEqual(7)
    const pocket = Object.entries(c.board.offense).find(([, h]) => roleForHex('offense', h) === 'POCKET')
    expect(pocket && ATHLETE_BY_ID[c.board.roster.find((r) => r.instanceId === pocket[0])!.definitionId]!.primaryPosition).toBe('QB')
  })

  it('counter-picks against the opponent and preps within the economy', () => {
    const me = arrangeBoards(coachWith(['qb_tad', 'wr_lane', 'dl_moss', 'cb_finn'], 4, 10))
    const opp = { ...me, id: 'o', offensePlayCallId: 'call_four_verts', defensePlayCallId: 'call_blitz_arena' }
    const calls = pickPlayCalls(me, opp, createRng(1))
    expect(['call_cover3', 'call_soft_zone', 'call_blitz_arena', 'call_man_double', 'call_two_man_press']).toContain(calls.defense)
    expect(calls.offenseCalls.length).toBeGreaterThan(0)
    expect(calls.defenseCalls[0]).toBe(calls.defense)
    const pool = createInitialPool()
    const prep = runPrepPhase({ coach: { ...me, gold: 30 }, pool, shop: initShop(pool, 4, 3), prepSeed: 5, round: 3, opponent: opp })
    expect(prep.coach.gold).toBeGreaterThanOrEqual(0)
    expect(validateBoard(prep.coach)).toBe(true)
  })

  it('plays the calls the series sim showed actually score', () => {
    const me = arrangeBoards(coachWith(ATHLETES.map((a) => a.id), 8))
    const opp = {
      ...me,
      id: 'opp',
      offensePlayCallId: 'call_four_verts',
      offensePlayCallIds: ['call_four_verts'],
      defensePlayCallId: 'call_blitz_arena',
      defensePlayCallIds: ['call_blitz_arena'],
    }
    for (let s = 1; s <= 24; s++) {
      const calls = pickPlayCalls(me, opp, createRng(s))
      expect(['call_mesh', 'call_inside_zone']).toContain(calls.offense)
      expect(calls.offenseCalls.every((id) => id === 'call_mesh' || id === 'call_inside_zone')).toBe(true)
      expect(calls.defense).toBe('call_blitz_arena')
    }
  })
})
