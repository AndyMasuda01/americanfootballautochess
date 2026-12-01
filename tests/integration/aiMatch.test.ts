import { describe, expect, it } from 'vitest'
import { runHeadlessMatch, validateEconomyInvariants } from '../../src/ai/headlessMatch.ts'

describe('headless 8-AI match', () => {
  it('completes with a single winner', () => {
    const result = runHeadlessMatch({ seed: 9001, coachCount: 8, maxRounds: 120 })
    expect(result.winnerId).toBeTruthy()
    expect(result.rounds).toBeGreaterThan(0)
    expect(result.coaches.filter((c) => !c.eliminated).length).toBe(1)
  })

  it('maintains economy invariants', () => {
    const result = runHeadlessMatch({ seed: 9002, coachCount: 8, maxRounds: 80 })
    const match = { round: result.rounds, coaches: result.coaches, pool: result.pool, matchSeed: 1, winnerId: result.winnerId }
    expect(validateEconomyInvariants(match)).toBe(true)
  })
})