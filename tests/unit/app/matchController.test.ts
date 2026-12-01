import { describe, expect, it } from 'vitest'
import { humanCoach, initHumanMatch, type MatchControllerState } from '../../../src/app/matchController.ts'
import { matchReducer, type MatchAction } from '../../../src/app/matchReducer.ts'
import { clearSave, loadMatch, saveMatch, type SaveStore } from '../../../src/app/save.ts'
import { RULES } from '../../../src/data/rules.fixture.ts'
import { benchOf } from '../../../src/sim/formation.ts'

const NOW = 1_000_000

function fresh(gold = 20): MatchControllerState {
  return initHumanMatch(7, { startGold: gold }, NOW)
}

function run(state: MatchControllerState, ...actions: MatchAction[]): MatchControllerState {
  return actions.reduce(matchReducer, state)
}

function firstOffer(state: MatchControllerState) {
  const offer = state.shop.offers.find((o) => o !== null)
  if (!offer) throw new Error('no offer')
  return offer
}

describe('buy / sell regression', () => {
  it('buying adds the athlete to the bench and deducts gold', () => {
    const s0 = fresh()
    const offer = firstOffer(s0)
    const poolBefore = s0.match.pool[offer.athleteDefinitionId]!
    const s1 = run(s0, { type: 'buy', offerId: offer.offerId })
    const human = humanCoach(s1)
    expect(human.gold).toBe(20 - offer.cost)
    expect(benchOf(human.board).map((b) => b.definitionId)).toContain(offer.athleteDefinitionId)
    expect(s1.match.pool[offer.athleteDefinitionId]).toBe(poolBefore - 1)
    expect(s1.shop.offers.find((o) => o?.offerId === offer.offerId)).toBeUndefined()
  })

  it('a later action does not overwrite the purchase (state stays together)', () => {
    const s0 = fresh()
    const offer = firstOffer(s0)
    const s1 = run(s0, { type: 'buy', offerId: offer.offerId }, { type: 'reroll' }, { type: 'setCall', side: 'offense', playCallId: 'call_four_verts' })
    const human = humanCoach(s1)
    expect(human.board.roster).toHaveLength(1)
    expect(human.gold).toBe(20 - offer.cost - RULES.rerollCost)
    expect(human.offensePlayCallId).toBe('call_four_verts')
  })

  it('selling refunds gold and returns the copy to the pool', () => {
    const s0 = fresh()
    const offer = firstOffer(s0)
    const s1 = run(s0, { type: 'buy', offerId: offer.offerId })
    const inst = humanCoach(s1).board.roster[0]!
    const s2 = run(s1, { type: 'sell', instanceId: inst.instanceId })
    expect(humanCoach(s2).gold).toBe(20)
    expect(humanCoach(s2).board.roster).toHaveLength(0)
    expect(s2.match.pool[offer.athleteDefinitionId]).toBe(s0.match.pool[offer.athleteDefinitionId])
  })

  it('placing a bought athlete puts him on the hex and off the bench', () => {
    const s0 = fresh()
    const s1 = run(s0, { type: 'buy', offerId: firstOffer(s0).offerId })
    const id = humanCoach(s1).board.roster[0]!.instanceId
    const s2 = run(s1, { type: 'place', side: 'offense', instanceId: id, hex: { col: 3, row: 1 } })
    expect(humanCoach(s2).board.offense[id]).toEqual({ col: 3, row: 1 })
    expect(benchOf(humanCoach(s2).board)).toHaveLength(0)
  })

  it('buy XP spends 4 gold and levels up (overflow carries through 1->2->3)', () => {
    const s = run(fresh(), { type: 'buyXp' })
    expect(humanCoach(s).gold).toBe(20 - RULES.xp.buyCost)
    expect(humanCoach(s).level).toBe(3)
    expect(humanCoach(s).xp).toBe(0)
  })
})

describe('round flow', () => {
  it('ready -> combat -> summary -> next round with income and passive xp', () => {
    let s = fresh(0)
    s = run(s, { type: 'ready' })
    expect(['combat', 'roundSummary']).toContain(s.phase)
    if (s.phase === 'combat') {
      expect(s.combat!.humanSeries.plays.length).toBeGreaterThan(0)
      // HP is held back until the combat has played.
      expect(s.match.coaches.every((c) => c.hp === RULES.hpStarting)).toBe(true)
      s = run(s, { type: 'seriesDone' }, { type: 'seriesDone' })
    }
    expect(s.phase).toBe('roundSummary')
    expect(s.summary).not.toBeNull()
    const goldBefore = humanCoach(s).gold
    s = run(s, { type: 'continue', now: NOW })
    expect(s.phase).toBe('prep')
    expect(s.match.round).toBe(2)
    expect(humanCoach(s).gold).toBeGreaterThanOrEqual(goldBefore + RULES.income.base)
    expect(humanCoach(s).xp + (humanCoach(s).level - 1) * 100).toBeGreaterThan(0)
  })

  it('auto-readies when the soft timer runs out', () => {
    const s = fresh()
    expect(run(s, { type: 'tick', now: NOW + 1000 }).phase).toBe('prep')
    expect(run(s, { type: 'tick', now: NOW + RULES.prepTimerMs + 1 }).phase).not.toBe('prep')
  })

  it('the AI fields boards during the human prep (scouting shows real boards)', () => {
    const s = fresh()
    const ai = s.match.coaches.filter((c) => c.id !== s.humanId)
    expect(ai.some((c) => Object.keys(c.board.offense).length > 0)).toBe(true)
  })
})

describe('save / resume', () => {
  it('round-trips a prep state through storage', () => {
    const mem = new Map<string, string>()
    const store: SaveStore = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) }
    const s = run(fresh(), { type: 'buy', offerId: firstOffer(fresh()).offerId })
    saveMatch(s, store, NOW)
    const loaded = loadMatch(store, NOW + 5000)
    expect(loaded).not.toBeNull()
    expect(humanCoach(loaded!).board.roster).toHaveLength(1)
    expect(loaded!.prepEndsAt).toBe(NOW + 5000 + (s.prepEndsAt! - NOW))
    clearSave(store)
    expect(loadMatch(store)).toBeNull()
  })
})
