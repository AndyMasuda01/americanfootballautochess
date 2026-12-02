/**
 * Star balance harness: fixed rosters, placed by the AI, at different star levels, played head to head. A 2★ team of
 * commons and a 1★ team of tier-3s cost the same gold (3g per slot), so they should be close to even.
 *
 *   node --experimental-strip-types --no-warnings scripts/star-balance.ts [matchups=300] [level=6]
 */
import { arrangeBoards, pickPlayCalls } from '../src/ai/standardAi.ts'
import { RULES } from '../src/data/rules.fixture.ts'
import { createCoach, resolveMatchup } from '../src/sim/match.ts'
import type { AthleteInstance, CoachState, Stars } from '../src/sim/types.ts'

const N = Number(process.argv[2] ?? 300)
const LEVEL = Number(process.argv[3] ?? 6)

const ROSTERS: Record<string, string[]> = {
  t1: ['qb_tad', 'rb_june', 'wr_lane', 'ol_gus', 'dl_moss', 'lb_ash', 'cb_finn', 'wr_lane', 'ol_gus', 'dl_moss'],
  t3: ['qb_eli', 'rb_otis', 'wr_rex', 'ol_titan', 'dl_hawk', 'lb_cruz', 's_dash', 'te_brock', 'ol_titan', 'dl_hawk'],
}

function coach(id: string, roster: string, stars: Stars): CoachState {
  const insts: AthleteInstance[] = ROSTERS[roster]!.map((d, i) => ({ instanceId: `${id}_${d}_${i}`, definitionId: d, stars }))
  const c = arrangeBoards({ ...createCoach(id, id), level: LEVEL, focusSchemeTags: ['short_game', 'zone_soft'], board: { roster: insts, offense: {}, defense: {} } })
  const calls = pickPlayCalls(c)
  return { ...c, offensePlayCallId: calls.offense, defensePlayCallId: calls.defense, offensePlayCallIds: calls.offenseCalls, defensePlayCallIds: calls.defenseCalls }
}

function duel(label: string, a: CoachState, b: CoachState): void {
  let score = 0
  let margin = 0
  for (let s = 0; s < N; s++) {
    const r = resolveMatchup(a, b, 9000 + s * 13, 10).result
    const diff = r.aOffensePoints + r.aDefensePoints - (r.bOffensePoints + r.bDefensePoints)
    score += diff > 0 ? 1 : diff === 0 ? 0.5 : 0
    margin += diff
  }
  console.log(`${label.padEnd(30)} A wins ${((100 * score) / N).toFixed(1).padStart(5)}%   avg margin ${(margin / N).toFixed(1).padStart(5)}`)
}

console.log(`starMultiplier ${JSON.stringify(RULES.starMultiplier)}, level ${LEVEL}, ${N} matchups each\n`)
duel('control: T1 1★ vs T1 1★', coach('a', 't1', 1), coach('b', 't1', 1))
duel('T1 2★ vs T1 1★', coach('a', 't1', 2), coach('b', 't1', 1))
duel('T1 3★ vs T1 2★', coach('a', 't1', 3), coach('b', 't1', 2))
duel('T3 2★ vs T3 1★', coach('a', 't3', 2), coach('b', 't3', 1))
duel('T3 1★ vs T1 1★', coach('a', 't3', 1), coach('b', 't1', 1))
duel('T1 2★ vs T3 1★ (3g a slot)', coach('a', 't1', 2), coach('b', 't3', 1))
duel('T1 3★ vs T3 2★ (6g vs 9g)', coach('a', 't1', 3), coach('b', 't3', 2))
