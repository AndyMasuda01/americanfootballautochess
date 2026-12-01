import { describe, expect, it } from 'vitest'
import { initMatch, runAiPassives, runAiPrep } from '../../src/ai/headlessMatch.ts'
import { pickWinner, resolveAllMatchups, startRound } from '../../src/sim/match.ts'

/**
 * A 3-star is two 2-stars (six 1-star copies). This plays full 8-coach matches, shop and all,
 * and checks that the AI actually finishes one while staffing both boards.
 */
describe('3-star reachability', () => {
  it('full AI matches produce 3-star athletes', () => {
    const matches = 24
    const holders = new Set<string>()
    let twoStarSightings = 0
    let roundSum = 0

    for (let m = 0; m < matches; m++) {
      let match = initMatch(50_000 + m * 17, 8)
      for (let guard = 0; guard < 40; guard++) {
        match = startRound(match)
        match = runAiPassives(match)
        match = runAiPrep(match)
        for (const coach of match.coaches) {
          for (const inst of coach.board.roster) {
            if (inst.stars === 2) twoStarSightings++
            if (inst.stars >= 3) holders.add(`${m}:${coach.id}:${inst.definitionId}`)
          }
        }
        match = resolveAllMatchups(match).match
        if (pickWinner(match.coaches) || match.coaches.every((c) => c.eliminated)) break
        match = { ...match, round: match.round + 1 }
      }
      roundSum += match.round
    }

    const matchesWithThree = new Set([...holders].map((h) => h.split(':')[0]))
    expect(twoStarSightings, '2-stars should still happen').toBeGreaterThan(0)
    expect(
      matchesWithThree.size,
      `3-stars in ${matchesWithThree.size}/${matches} matches (avg length ${(roundSum / matches).toFixed(1)} rounds, ${holders.size} athletes)`,
    ).toBeGreaterThanOrEqual(matches - 4)
  }, 180_000)
})
