/**
 * Economy report: how AI coaches grow while staffing two boards. Per round (averaged over living coaches, after their
 * prep): banked gold, level, how full both boards are, how many athletes play both ways, star value on the boards,
 * and total gold earned so far.
 *
 *   npm run balance:economy -- [matches=120]
 */
import { RULES } from '../src/data/rules.fixture.ts'
import type { CoachState } from '../src/sim/types.ts'

// Experiment overrides (applied before the sim modules load): ECON_START=6 ECON_BASE=5,6,7,8 ECON_XP=3 ECON_INTEREST=8
const rules = RULES as unknown as { startingGold: number; income: { baseByRound: [number, number][]; interestPer: number }; xp: { passivePerRound: number } }
const env = process.env
if (env.ECON_START) rules.startingGold = Number(env.ECON_START)
if (env.ECON_BASE) env.ECON_BASE.split(',').forEach((v, i) => (rules.income.baseByRound[i]![1] = Number(v)))
if (env.ECON_XP) rules.xp.passivePerRound = Number(env.ECON_XP)
if (env.ECON_INTEREST) rules.income.interestPer = Number(env.ECON_INTEREST)

const { copiesInStar } = await import('../src/sim/merge.ts')
const { initMatch, runAiPassives, runAiPrep } = await import('../src/ai/headlessMatch.ts')
const { ATHLETE_BY_ID } = await import('../src/data/athletes.ts')
const { placedCount } = await import('../src/sim/formation.ts')
const { pickWinner, resolveAllMatchups, startRound } = await import('../src/sim/match.ts')
const { boardCap } = await import('../src/sim/passives.ts')

const matches = Number(process.argv[2] ?? 120)
const ROUNDS = [2, 3, 5, 7, 9, 11, 13, 15]
type Row = { n: number; gold: number; level: number; fill: number; twoWay: number; boardValue: number; stars2: number }
const rows = new Map<number, Row>()
let lengthSum = 0
let firstOutSum = 0

const boardValue = (c: CoachState) => {
  let v = 0
  const seen = new Set<string>()
  for (const inst of c.board.roster) {
    if (!c.board.offense[inst.instanceId] && !c.board.defense[inst.instanceId]) continue
    if (seen.has(inst.instanceId)) continue
    seen.add(inst.instanceId)
    v += (ATHLETE_BY_ID[inst.definitionId]?.cost ?? 1) * copiesInStar(inst.stars)
  }
  return v
}

for (let m = 0; m < matches; m++) {
  let match = initMatch(20_000 + m * 11, 8)
  let firstOut = 0
  for (let r = 0; r < 40; r++) {
    match = startRound(match)
    match = runAiPassives(match)
    match = runAiPrep(match)
    if (ROUNDS.includes(match.round)) {
      const row = rows.get(match.round) ?? { n: 0, gold: 0, level: 0, fill: 0, twoWay: 0, boardValue: 0, stars2: 0 }
      for (const c of match.coaches.filter((x) => !x.eliminated)) {
        const cap = boardCap(c)
        const placed = new Set([...Object.keys(c.board.offense), ...Object.keys(c.board.defense)])
        const both = Object.keys(c.board.offense).filter((id) => c.board.defense[id]).length
        row.n++
        row.gold += c.gold
        row.level += c.level
        row.fill += (placedCount(c.board, 'offense') + placedCount(c.board, 'defense')) / (2 * cap)
        row.twoWay += placed.size ? both / placed.size : 0
        row.boardValue += boardValue(c)
        row.stars2 += c.board.roster.filter((i) => i.stars >= 2).length
      }
      rows.set(match.round, row)
    }
    match = resolveAllMatchups(match).match
    if (!firstOut && match.coaches.some((c) => c.eliminated)) firstOut = match.round
    if (pickWinner(match.coaches) || match.coaches.every((c) => c.eliminated)) break
    match = { ...match, round: match.round + 1 }
  }
  lengthSum += match.round
  firstOutSum += firstOut
}

console.log(`${matches} matches • avg length ${(lengthSum / matches).toFixed(1)} rounds • first elimination ~round ${(firstOutSum / matches).toFixed(1)}`)
console.log('round  banked  level  fill%  twoWay%  boardValue  2★+')
for (const r of ROUNDS) {
  const x = rows.get(r)
  if (!x) continue
  const f = (v: number, d = 1) => (v / x.n).toFixed(d)
  console.log(
    String(r).padStart(5),
    f(x.gold).padStart(7),
    f(x.level).padStart(6),
    ((x.fill / x.n) * 100).toFixed(0).padStart(6),
    ((x.twoWay / x.n) * 100).toFixed(0).padStart(8),
    f(x.boardValue).padStart(11),
    f(x.stars2).padStart(5),
  )
}
