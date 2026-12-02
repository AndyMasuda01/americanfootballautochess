import { describe, expect, it } from 'vitest'
import { humanCoach, initHumanMatch, liveRoundScore, PASSIVE_PICK_MS, seriesPointsThrough, type MatchControllerState } from '../../../src/app/matchController.ts'
import { matchReducer, type MatchAction } from '../../../src/app/matchReducer.ts'
import { clearSave, loadMatch, saveMatch, type SaveStore } from '../../../src/app/save.ts'
import { ATHLETE_BY_ID } from '../../../src/data/athletes.ts'
import { PASSIVE_BY_ID, type PassiveCategory } from '../../../src/data/passives.ts'
import { RULES } from '../../../src/data/rules.fixture.ts'
import { benchOf } from '../../../src/sim/formation.ts'
import { baseIncome } from '../../../src/sim/shop.ts'

const NOW = 1_000_000

const NEUTRAL: PassiveCategory[] = ['offense', 'defense', 'team']

/** A passive that leaves gold, XP, HP and roster untouched, so economy assertions stay exact. */
function neutralPick(state: MatchControllerState): string {
  const options = state.passiveOffer?.options ?? []
  const id = options.find((o) => NEUTRAL.includes(PASSIVE_BY_ID[o]!.category) && o !== 'two_way_stars')
  if (!id) throw new Error(`no neutral passive in ${options.join(',')}`)
  return id
}

function fresh(gold = 20, pick = true): MatchControllerState {
  const s = initHumanMatch(7, { startGold: gold }, NOW)
  return pick ? matchReducer(s, { type: 'pickPassive', id: neutralPick(s) }) : s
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
    expect(s1.message).toBe(`Signed ${ATHLETE_BY_ID[offer.athleteDefinitionId]!.displayName}.`)
  })

  it('a later action does not overwrite the purchase (state stays together)', () => {
    const s0 = fresh()
    const offer = firstOffer(s0)
    const s1 = run(s0, { type: 'buy', offerId: offer.offerId }, { type: 'reroll' }, { type: 'setCall', side: 'offense', playCallId: 'call_four_verts' })
    const human = humanCoach(s1)
    expect(human.board.roster).toHaveLength(1)
    expect(human.gold).toBe(20 - offer.cost - RULES.rerollCost)
    expect(human.offensePlayCallId).toBe('call_four_verts')
    expect(human.offensePlayCallIds).toEqual(['call_mesh', 'call_four_verts'])
  })

  it('leaves at least one call on, and a second click removes the extra one', () => {
    const s0 = fresh()
    const added = run(s0, { type: 'setCall', side: 'defense', playCallId: 'call_blitz_arena' })
    expect(humanCoach(added).defensePlayCallIds).toEqual(['call_cover3', 'call_blitz_arena'])
    const kept = run(added, { type: 'setCall', side: 'defense', playCallId: 'call_cover3' })
    expect(humanCoach(kept).defensePlayCallIds).toEqual(['call_blitz_arena'])
    expect(humanCoach(kept).defensePlayCallId).toBe('call_blitz_arena')
    const stuck = run(kept, { type: 'setCall', side: 'defense', playCallId: 'call_blitz_arena' })
    expect(humanCoach(stuck).defensePlayCallIds).toEqual(['call_blitz_arena'])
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
  it('ready -> combat -> the board, with income and passive xp', () => {
    let s = fresh(0)
    s = run(s, { type: 'ready' })
    expect(s.phase).toBe('combat')
    expect(s.combat!.humanSeries.plays.length).toBeGreaterThan(0)
    // HP is held back until the combat has played.
    expect(s.match.coaches.every((c) => c.hp === RULES.hpStarting)).toBe(true)
    const goldBefore = humanCoach(s).gold
    s = run(s, { type: 'seriesDone', now: NOW }, { type: 'seriesDone', now: NOW })
    expect(s.phase).toBe('prep')
    expect(s.match.round).toBe(2)
    expect(humanCoach(s).gold).toBeGreaterThanOrEqual(goldBefore + baseIncome(2))
    expect(humanCoach(s).xp + (humanCoach(s).level - 1) * 100).toBeGreaterThan(0)
  })

  it('the live round score keeps your series points through the opponent series and ends on the summary totals', () => {
    let scored = 0
    for (let seed = 1; seed <= 40; seed++) {
      const s0 = initHumanMatch(seed, { startGold: 0 }, NOW)
      const s = run(s0, { type: 'pickPassive', id: s0.passiveOffer!.options[0]! }, { type: 'ready' })
      if (s.phase !== 'combat') continue
      const combat = s.combat!
      const mine = combat.humanSeries
      const theirs = combat.opponentSeries
      if (mine.offensePoints > 0) scored++
      expect(liveRoundScore(combat, 'human-offense', seriesPointsThrough(mine, mine.plays.length))).toEqual({ you: mine.offensePoints, opp: mine.defensePoints })
      expect(liveRoundScore(combat, 'opponent-offense', seriesPointsThrough(theirs, 0))).toEqual({ you: mine.offensePoints, opp: mine.defensePoints })
      const end = liveRoundScore(combat, 'opponent-offense', seriesPointsThrough(theirs, theirs.plays.length))
      const mineTotal = combat.humanIsA ? combat.result.aOffensePoints + combat.result.aDefensePoints : combat.result.bOffensePoints + combat.result.bDefensePoints
      const oppTotal = combat.humanIsA ? combat.result.bOffensePoints + combat.result.bDefensePoints : combat.result.aOffensePoints + combat.result.aDefensePoints
      expect(end).toEqual({ you: mineTotal, opp: oppTotal })
      expect(run(s, { type: 'seriesDone', now: NOW }, { type: 'seriesDone', now: NOW }).phase).not.toBe('roundSummary')
    }
    expect(scored).toBeGreaterThan(0)
  })

  it('auto-readies when the soft timer runs out', () => {
    const s = fresh()
    expect(run(s, { type: 'tick', now: NOW + 1000 }).phase).toBe('prep')
    expect(run(s, { type: 'tick', now: s.prepEndsAt! + 1 }).phase).not.toBe('prep')
  })
})

describe('passive offerings', () => {
  it('kickoff opens a 3-option offering with extra prep time, and Ready waits for a pick', () => {
    const s = fresh(20, false)
    expect(s.passiveOffer?.label).toBe('Kickoff')
    expect(s.passiveOffer?.options).toHaveLength(3)
    expect(new Set(s.passiveOffer!.options.map((id) => PASSIVE_BY_ID[id]!.category)).size).toBe(3)
    expect(s.prepEndsAt).toBe(NOW + RULES.prepTimerMs + PASSIVE_PICK_MS)
    const blocked = run(s, { type: 'ready' })
    expect(blocked.phase).toBe('prep')
    expect(blocked.message).toMatch(/passive first/)
  })

  it('picking records the passive and closes the offering; options outside the offer are ignored', () => {
    const s = fresh(20, false)
    expect(run(s, { type: 'pickPassive', id: 'not_offered' })).toBe(s)
    const id = s.passiveOffer!.options[1]!
    const picked = run(s, { type: 'pickPassive', id })
    expect(picked.passiveOffer).toBeNull()
    expect(humanCoach(picked).passives).toEqual([{ id, quarter: 1 }])
    expect(run(picked, { type: 'ready' }).phase).not.toBe('prep')
  })

  it('the timer takes the first option and readies', () => {
    const s = fresh(20, false)
    const t = run(s, { type: 'tick', now: s.prepEndsAt! + 1 })
    expect(humanCoach(t).passives.map((p) => p.id)).toEqual([s.passiveOffer!.options[0]])
    expect(t.phase).not.toBe('prep')
  })

  it('AI coaches take a passive at kickoff too', () => {
    const s = fresh()
    expect(s.match.coaches.every((c) => c.passives.length === 1)).toBe(true)
  })

  it('offers return each quarter (Halftime at round 9) and stack', () => {
    let s = initHumanMatch(7, { startHp: 999 }, NOW)
    s = run(s, { type: 'pickPassive', id: s.passiveOffer!.options[0]! })
    const labels: string[] = []
    while (s.match.round < 13) {
      if (s.passiveOffer) {
        labels.push(s.passiveOffer.label)
        s = run(s, { type: 'pickPassive', id: s.passiveOffer.options[0]! })
      }
      s = run(s, { type: 'ready' })
      if (s.phase === 'combat') s = run(s, { type: 'skipCombat', now: NOW })
    }
    if (s.passiveOffer) labels.push(s.passiveOffer.label)
    expect(labels).toEqual(['2nd Quarter', 'Halftime', '4th Quarter'])
    const owned = humanCoach(s).passives
    expect(owned.map((p) => p.quarter)).toEqual([1, 2, 3])
    expect(new Set(owned.map((p) => p.id)).size).toBe(3)
    expect(s.passiveOffer!.options.some((id) => owned.some((p) => p.id === id))).toBe(false)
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
