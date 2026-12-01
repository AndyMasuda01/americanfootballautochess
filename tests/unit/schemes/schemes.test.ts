import { describe, expect, it } from 'vitest'
import { activeSchemeBonuses, countSchemeTags, schemeStatuses, teamModsFor } from '../../../src/sim/schemes.ts'
import type { AthleteInstance, BoardState, Hex } from '../../../src/sim/types.ts'

function board(defs: string[], side: 'offense' | 'defense' = 'offense', benchExtra: string[] = []): BoardState {
  const roster: AthleteInstance[] = [...defs, ...benchExtra].map((d, i) => ({ instanceId: `i${i}`, definitionId: d, stars: 1 }))
  const placed: Record<string, Hex> = {}
  defs.forEach((_, i) => (placed[`i${i}`] = { col: i, row: 1 }))
  return { roster, offense: side === 'offense' ? placed : {}, defense: side === 'defense' ? placed : {} }
}

describe('scheme scanning', () => {
  it('activates the breakpoint at the exact threshold only', () => {
    const one = board(['wr_ace'])
    expect(countSchemeTags(one, 'offense').get('air_raid')).toBe(1)
    expect(activeSchemeBonuses(one, 'offense').find((b) => b.pass === 8)).toBeUndefined()

    const two = board(['wr_ace', 'wr_sky'])
    expect(countSchemeTags(two, 'offense').get('air_raid')).toBe(2)
    const air = schemeStatuses(two, 'offense').find((s) => s.scheme.tag === 'air_raid')!
    expect(air.activeBreakpoint).toBe(2)
    expect(air.nextBreakpoint).toBe(4)
    expect(air.bonus?.pass).toBe(8)
  })

  it('counts each unique athlete once and ignores the bench and the other side', () => {
    const dupes = board(['wr_sky', 'wr_sky'], 'offense', ['wr_ace'])
    expect(countSchemeTags(dupes, 'offense').get('air_raid')).toBe(1)
    expect(countSchemeTags(dupes, 'defense').size).toBe(0)
  })

  it('team mods stack scheme bonuses with play-call modifiers', () => {
    const b = board(['wr_ace', 'wr_sky'])
    const base = teamModsFor(b, 'offense')
    expect(base.ratingBonus.pass).toBe(8)
    expect(base.passBias).toBeCloseTo(0.15)
    const withCall = teamModsFor(b, 'offense', { passBias: 0.1, blitz: 0.2 })
    expect(withCall.ratingBonus.pass).toBe(8)
    expect(withCall.passBias).toBeCloseTo(0.25)
    expect(withCall.blitz).toBeCloseTo(0.2)
  })
})
