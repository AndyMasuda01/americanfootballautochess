import { describe, expect, it } from 'vitest'
import { RULES } from '../../../src/data/rules.fixture.ts'
import { createInitialPool } from '../../../src/sim/pool.ts'
import { buyOffer, createShopOffers, initShop, interestGold, rerollShop } from '../../../src/sim/shop.ts'
import { createCoach } from '../../../src/sim/match.ts'
import { createEmptyBoard } from '../../../src/sim/formation.ts'

describe('shop economy', () => {
  it('interest matches fixture cap', () => {
    expect(interestGold(0)).toBe(0)
    expect(interestGold(50)).toBe(RULES.interestCap)
    expect(interestGold(100)).toBe(RULES.interestCap)
  })

  it('cannot buy without gold or pool', () => {
    const pool = createInitialPool()
    const coach = { ...createCoach('c1', 'Test'), gold: 0, board: createEmptyBoard(1) }
    const shop = initShop(pool, 1)
    const offer = shop.offers[0]
    expect(offer).toBeDefined()
    const res = buyOffer(coach, shop, pool, offer!.offerId)
    expect(res.error).toBe('insufficient_gold')
  })

  it('buy decrements pool and reroll costs gold', () => {
    const pool = createInitialPool()
    let coach = { ...createCoach('c1', 'Test'), gold: 20, board: createEmptyBoard(1) }
    const shop = initShop(pool, 42)
    const offer = shop.offers.find((o) => o.cost <= coach.gold)
    expect(offer).toBeDefined()
    const before = pool[offer!.athleteDefinitionId]
    const bought = buyOffer(coach, shop, pool, offer!.offerId)
    expect(bought.error).toBeUndefined()
    expect(bought.pool![offer!.athleteDefinitionId]).toBe(before - 1)

    coach = bought.coach!
    const rolled = rerollShop(coach, bought.shop!, bought.pool!, 99)
    expect('error' in rolled).toBe(false)
    if (!('error' in rolled)) {
      expect(rolled.coach.gold).toBe(coach.gold - RULES.rerollCost)
    }
  })

  it('shop rolls are deterministic', () => {
    const pool = createInitialPool()
    const a = createShopOffers(pool, 7).map((o) => o.athleteDefinitionId)
    const b = createShopOffers(pool, 7).map((o) => o.athleteDefinitionId)
    expect(a).toEqual(b)
  })
})