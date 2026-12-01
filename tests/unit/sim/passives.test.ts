import { describe, expect, it } from 'vitest'
import { ATHLETES } from '../../../src/data/athletes.ts'
import { PASSIVE_BY_ID, PASSIVES, QUARTERS } from '../../../src/data/passives.ts'
import { RULES } from '../../../src/data/rules.fixture.ts'
import { initialPlayState, inFieldGoalRange, runSeries } from '../../../src/sim/drive.ts'
import { benchOf, placeOnHex } from '../../../src/sim/formation.ts'
import { boardSizeForLevel } from '../../../src/sim/leveling.ts'
import { buildLineup, kickerRating } from '../../../src/sim/lineup.ts'
import { createCoach, resolveMatchup, startRound } from '../../../src/sim/match.ts'
import {
  adjustDamage,
  boardCap,
  offeringForRound,
  passiveTotals,
  pickPassive,
  quarterLabel,
  rollOffer,
} from '../../../src/sim/passives.ts'
import { createInitialPool } from '../../../src/sim/pool.ts'
import { countSchemeTags, teamModsFor } from '../../../src/sim/schemes.ts'
import { rerollShop, initShop, roundIncome } from '../../../src/sim/shop.ts'
import type { CoachState, OwnedPassive } from '../../../src/sim/types.ts'

const withPassives = (c: CoachState, ...ids: string[]): CoachState => ({ ...c, passives: ids.map((id): OwnedPassive => ({ id, quarter: 1 })) })

describe('passive data', () => {
  it('every passive has a unique id and text for every quarter', () => {
    expect(new Set(PASSIVES.map((p) => p.id)).size).toBe(PASSIVES.length)
    for (const p of PASSIVES) for (const q of [1, 2, 3, 4] as const) expect(p.text(q).length).toBeGreaterThan(10)
  })

  it('quarters open at rounds 1/5/9/13 and round 9 is labeled Halftime', () => {
    expect(QUARTERS.map((q) => q.round)).toEqual([1, 5, 9, 13])
    expect(offeringForRound(9)?.label).toBe('Halftime')
    expect(offeringForRound(1)?.label).toBe('Kickoff')
    expect(offeringForRound(2)).toBeNull()
    expect([1, 4, 5, 8, 9, 12, 13, 16, 17].map(quarterLabel)).toEqual(['Q1', 'Q1', 'Q2', 'Q2', 'Q3', 'Q3', 'Q4', 'Q4', 'OT'])
  })
})

describe('rollOffer', () => {
  it('offers 3 passives from 3 different categories, never one already owned, respecting offeredIn', () => {
    const owned = withPassives(createCoach('a', 'A'), 'gunslinger', 'signing_bonus')
    for (let seed = 0; seed < 300; seed++) {
      const q = ((seed % 4) + 1) as 1 | 2 | 3 | 4
      const opts = rollOffer(owned, seed, q)
      expect(opts).toHaveLength(3)
      expect(new Set(opts.map((id) => PASSIVE_BY_ID[id]!.category)).size).toBe(3)
      expect(opts).not.toContain('gunslinger')
      expect(opts).not.toContain('signing_bonus')
      for (const id of opts) {
        const allowed = PASSIVE_BY_ID[id]!.offeredIn
        if (allowed) expect(allowed).toContain(q)
      }
    }
  })

  it('is deterministic for a seed', () => {
    const c = createCoach('a', 'A')
    expect(rollOffer(c, 99, 2)).toEqual(rollOffer(c, 99, 2))
  })
})

describe('pickPassive one-time effects', () => {
  it('Signing Bonus scales with the quarter', () => {
    const c = createCoach('a', 'A')
    const q1 = pickPassive(c, createInitialPool(), 'signing_bonus', 1, 1).coach
    const q4 = pickPassive(c, createInitialPool(), 'signing_bonus', 4, 1).coach
    expect(q1.gold).toBe(c.gold + 10)
    expect(q4.gold).toBe(c.gold + 20)
    expect(q1.passives).toEqual([{ id: 'signing_bonus', quarter: 1 }])
  })

  it('Rookie Class signs athletes onto the bench from the shared pool', () => {
    const c = createCoach('a', 'A')
    const pool = createInitialPool()
    const res = pickPassive(c, pool, 'rookie_class', 1, 5)
    expect(res.granted.length).toBeGreaterThan(0)
    const total = (p: typeof pool) => Object.values(p).reduce((s, n) => s + n, 0)
    expect(total(pool) - total(res.pool)).toBe(res.granted.length)
    expect(benchOf(res.coach.board).length + res.merges.length * 2).toBeGreaterThanOrEqual(res.granted.length)
  })

  it('cannot take the same passive twice', () => {
    const c = withPassives(createCoach('a', 'A'), 'signing_bonus')
    expect(pickPassive(c, createInitialPool(), 'signing_bonus', 2, 1).coach).toBe(c)
  })

  it('Franchise Tag adds HP', () => {
    const c = createCoach('a', 'A')
    expect(pickPassive(c, createInitialPool(), 'franchise_tag', 1, 1).coach.hp).toBe(RULES.hpStarting + PASSIVE_BY_ID.franchise_tag!.effects(1).hp!)
  })
})

describe('ongoing effects', () => {
  it('Booster Club and Trust Fund change round income', () => {
    const c = { ...createCoach('a', 'A'), gold: 30 }
    expect(roundIncome(withPassives(c, 'booster_club'), 2).passive).toBe(2)
    expect(roundIncome(c, 2).interest).toBe(3)
    expect(roundIncome(withPassives(c, 'trust_fund'), 2).interest).toBe(5)
  })

  it('Film Study adds XP every round', () => {
    const base = { ...createCoach('a', 'A'), level: 5 }
    const film: CoachState = { ...base, id: 'b', passives: [{ id: 'film_study', quarter: 2 }] }
    const match = { round: 2, coaches: [base, film], pool: createInitialPool(), matchSeed: 1, winnerId: null, pairings: [] }
    const [a, b] = startRound(match).coaches
    expect(b!.xp - a!.xp).toBe(PASSIVE_BY_ID.film_study!.effects(2).roundXp)
  })

  it('Scouting Department rerolls are free and refresh each round', () => {
    const c = { ...withPassives(createCoach('a', 'A'), 'scouting_dept'), freeRerolls: 2, gold: 0 }
    const pool = createInitialPool()
    const shop = initShop(pool, 1, 3)
    const r1 = rerollShop(c, shop, pool, 3)
    if ('error' in r1) throw new Error(r1.error)
    expect(r1.coach.gold).toBe(0)
    expect(r1.coach.freeRerolls).toBe(1)
    const r2 = rerollShop(r1.coach, r1.shop, pool, 3)
    if ('error' in r2) throw new Error(r2.error)
    expect('error' in rerollShop(r2.coach, r2.shop, pool, 3)).toBe(true)
    const match = { round: 2, coaches: [r2.coach], pool, matchSeed: 1, winnerId: null, pairings: [] }
    expect(startRound(match).coaches[0]!.freeRerolls).toBe(2)
  })

  it('Practice Squad raises the board cap', () => {
    const c = { ...createCoach('a', 'A'), level: 3 }
    expect(boardCap(withPassives(c, 'practice_squad'))).toBe(boardSizeForLevel(3) + 1)
  })

  it('Run It Up and Bend Don’t Break adjust HP damage; a lost round still costs the minimum', () => {
    const a = withPassives(createCoach('a', 'A'), 'run_it_up')
    const b = withPassives(createCoach('b', 'B'), 'bend_dont_break')
    const plain = createCoach('c', 'C')
    expect(adjustDamage(16, a, plain, true)).toBe(20)
    expect(adjustDamage(16, plain, b, true)).toBe(12)
    expect(adjustDamage(8, plain, withPassives(b, 'bend_dont_break'), true)).toBe(RULES.minWinDamage)
    expect(adjustDamage(4, plain, plain, false)).toBe(4)
    expect(adjustDamage(0, a, plain, false)).toBe(0)
  })

  it('passives stack', () => {
    const t = passiveTotals(withPassives(createCoach('a', 'A'), 'gunslinger', 'speed_kills', 'booster_club'))
    expect(t.offense.pass).toBe(PASSIVE_BY_ID.gunslinger!.effects(1).offense!.pass)
    expect(t.offense.speed).toBe(PASSIVE_BY_ID.speed_kills!.effects(1).offense!.speed)
    expect(t.roundGold).toBe(2)
  })
})

describe('on-field effects', () => {
  const athlete = ATHLETES.find((a) => a.primaryPosition === 'QB')!
  const placed = (passives: string[]) => {
    const c = { ...withPassives(createCoach('a', 'A'), ...passives), level: 9, board: { roster: [{ instanceId: 'x', definitionId: athlete.id, stars: 2 as const }], offense: {}, defense: {} } }
    const res = placeOnHex(c, 'offense', 'x', { col: 3, row: 2 })
    if ('error' in res) throw new Error(res.error)
    return res
  }

  it('Gunslinger raises offensive ratings through team mods', () => {
    const plain = placed([])
    const gun = placed(['gunslinger'])
    const r0 = buildLineup(plain, 'offense', teamModsFor(plain.board, 'offense', {}, passiveTotals(plain))).find((u) => u.uid === 'x')!
    const r1 = buildLineup(gun, 'offense', teamModsFor(gun.board, 'offense', {}, passiveTotals(gun))).find((u) => u.uid === 'x')!
    expect(r1.ratings.pass - r0.ratings.pass).toBe(PASSIVE_BY_ID.gunslinger!.effects(1).offense!.pass)
  })

  it('Star Power boosts 2-star athletes', () => {
    const plain = placed([])
    const star = placed(['star_power'])
    const u0 = buildLineup(plain, 'offense').find((u) => u.uid === 'x')!
    const u1 = buildLineup(star, 'offense').find((u) => u.uid === 'x')!
    expect(u1.ratings.pass).toBeGreaterThan(u0.ratings.pass)
  })

  it('System Coach adds one to the biggest scheme on a side', () => {
    const plain = placed([])
    const sys = placed(['system_coach'])
    const sum = (m: Map<string, number>) => [...m.values()].reduce((s, n) => s + n, 0)
    const extra = passiveTotals(sys).schemeCount
    expect(sum(countSchemeTags(sys.board, 'offense', extra))).toBe(sum(countSchemeTags(plain.board, 'offense')) + 1)
    expect(sum(countSchemeTags(sys.board, 'offense'))).toBe(sum(countSchemeTags(plain.board, 'offense')))
  })

  it('Great Return, Big Leg and Two-Minute Drill change the series', () => {
    expect(initialPlayState(12).fieldPosition).toBe(RULES.seriesStartYardline + 12)
    const far = { ...initialPlayState(), fieldPosition: 40 }
    expect(inFieldGoalRange(far)).toBe(false)
    expect(inFieldGoalRange(far, 20)).toBe(true)
    const plain = createCoach('a', 'A')
    expect(kickerRating(withPassives(plain, 'big_leg')).rating).toBe(kickerRating(plain).rating + PASSIVE_BY_ID.big_leg!.effects(1).kickBonus!)
    const s = runSeries({ seed: 3, offenseCoach: withPassives(plain, 'great_return'), defenseCoach: createCoach('b', 'B') })
    expect(s.plays[0]!.startState.fieldPosition).toBe(RULES.seriesStartYardline + 12)
    const drill = runSeries({ seed: 3, offenseCoach: withPassives(plain, 'two_minute_drill'), defenseCoach: createCoach('b', 'B') })
    expect(drill.plays.length).toBeLessThanOrEqual(RULES.maxPlaysPerSeries + 2)
  })

  it('resolveMatchup applies damage passives', () => {
    const a = withPassives(createCoach('a', 'A'), 'run_it_up')
    const b = createCoach('b', 'B')
    for (let seed = 0; seed < 40; seed++) {
      const out = resolveMatchup(a, b, seed, 3)
      const plain = resolveMatchup(createCoach('a', 'A'), b, seed, 3)
      if (out.result.aHpDamage > 0 && plain.result.aHpDamage > 0) {
        expect(out.result.aHpDamage).toBe(plain.result.aHpDamage + PASSIVE_BY_ID.run_it_up!.effects(1).damageDealt!)
        return
      }
    }
  })
})
