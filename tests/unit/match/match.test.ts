import { describe, expect, it } from 'vitest'
import { RULES } from '../../../src/data/rules.fixture.ts'
import { computeHpDamage, createCoach, pairCoachesForRound, applyMatchupToCoaches } from '../../../src/sim/match.ts'

describe('match loop', () => {
  it('pairing excludes eliminated coaches', () => {
    const coaches = [
      { ...createCoach('a', 'A'), eliminated: false },
      { ...createCoach('b', 'B'), eliminated: true },
      { ...createCoach('c', 'C'), eliminated: false },
      { ...createCoach('d', 'D'), eliminated: false },
    ]
    const pairs = pairCoachesForRound(coaches, 1)
    const paired = new Set(pairs.flat())
    expect(paired.has('b')).toBe(false)
  })

  it('HP damage for shutout win uses base chip', () => {
    const dmg = computeHpDamage({
      myOffensePoints: 7,
      myDefensePoints: 0,
      oppOffensePoints: 0,
      oppDefensePoints: 0,
    })
    expect(dmg).toBe(RULES.baseChip + Math.floor(7 / 3) * RULES.marginBonusPer3)
  })

  it('defense-only win deals damage to opponent', () => {
    const dmg = computeHpDamage({
      myOffensePoints: 0,
      myDefensePoints: 6,
      oppOffensePoints: 0,
      oppDefensePoints: 0,
    })
    expect(dmg).toBeGreaterThan(0)
  })

  it('eliminates coach at 0 hp', () => {
    const coaches = [
      { ...createCoach('a', 'A'), hp: 2 },
      { ...createCoach('b', 'B'), hp: 10 },
    ]
    const next = applyMatchupToCoaches(coaches, {
      coachAId: 'a',
      coachBId: 'b',
      aOffensePoints: 0,
      aDefensePoints: 0,
      bOffensePoints: 7,
      bDefensePoints: 0,
      aHpDamage: 0,
      bHpDamage: 4,
    })
    expect(next.find((c) => c.id === 'a')?.eliminated).toBe(true)
  })
})