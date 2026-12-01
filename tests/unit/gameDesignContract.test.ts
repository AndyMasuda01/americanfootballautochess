import { describe, expect, it } from 'vitest'
import { RULES } from '../../src/data/rules.fixture.ts'
import { ATHLETES } from '../../src/data/athletes.ts'
import { SCHEMES } from '../../src/data/schemes.ts'
import { PLAY_CALLS } from '../../src/data/playCalls.ts'
import { computeHpDamage } from '../../src/sim/match.ts'

describe('game design contract fixture', () => {
  it('exports required numeric keys', () => {
    expect(RULES.hpStarting).toBe(100)
    expect(RULES.shopSize).toBe(5)
    expect(RULES.rerollCost).toBe(2)
    expect(RULES.interestCap).toBe(5)
    expect(RULES.baseChip).toBe(8)
    expect(RULES.tieChip).toBe(4)
    expect(RULES.marginBonusPer3).toBe(4)
    expect(RULES.coachLevelBoardSize[1]).toBe(1)
    expect(RULES.coachLevelBoardSize[9]).toBe(9)
    expect(RULES.seriesStartYardline).toBe(25)
    expect(RULES.prepTimerMs).toBe(45_000)
  })

  it('content counts within MVP bounds', () => {
    expect(ATHLETES.length).toBeGreaterThanOrEqual(RULES.athleteCountBounds.min)
    expect(ATHLETES.length).toBeLessThanOrEqual(RULES.athleteCountBounds.max)
    expect(SCHEMES.length).toBe(RULES.schemeCount)
    expect(PLAY_CALLS.length).toBeGreaterThanOrEqual(RULES.playCallCountBounds.min)
    expect(PLAY_CALLS.length).toBeLessThanOrEqual(RULES.playCallCountBounds.max)
  })

  it('damage curve is monotonic TD >= FG >= tie', () => {
    const tie = computeHpDamage({
      myOffensePoints: 0,
      myDefensePoints: 0,
      oppOffensePoints: 0,
      oppDefensePoints: 0,
    })
    const fgWin = computeHpDamage({
      myOffensePoints: 3,
      myDefensePoints: 0,
      oppOffensePoints: 0,
      oppDefensePoints: 0,
    })
    const tdWin = computeHpDamage({
      myOffensePoints: 7,
      myDefensePoints: 0,
      oppOffensePoints: 0,
      oppDefensePoints: 0,
    })
    expect(tie).toBe(RULES.tieChip)
    expect(tdWin).toBeGreaterThanOrEqual(fgWin)
    expect(fgWin).toBeGreaterThan(tie)
  })
})