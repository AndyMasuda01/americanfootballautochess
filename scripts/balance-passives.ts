/**
 * Passive balance report. Each pick is scored as placement minus the average placement of the coaches offered a
 * passive in the same match and round; a balanced passive sits near 0 in every quarter.
 *
 *   npm run balance:passives -- [matches=600]
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { runHeadlessMatch } from '../src/ai/headlessMatch.ts'
import { measurePassiveBalance } from '../src/ai/passiveBalance.ts'

const matches = Number(process.argv[2] ?? 600)
const t0 = Date.now()
const report = measurePassiveBalance(matches)
const seconds = Math.round((Date.now() - t0) / 100) / 10
let baseline = 0
for (let m = 0; m < 40; m++) baseline += runHeadlessMatch({ seed: 10_000 + m * 7, passives: false }).rounds

mkdirSync('tests/output', { recursive: true })
writeFileSync('tests/output/passive_balance.json', JSON.stringify({ ...report, seconds, avgRoundsWithoutPassives: baseline / 40 }, null, 2))
console.log(`${matches} matches in ${seconds}s • avg ${report.avgRounds} rounds (no passives: ${baseline / 40}) • delta spread ${report.spread}`)
console.log('passive'.padEnd(20), 'cat'.padEnd(8), 'picks'.padStart(5), 'delta'.padStart(6), '    Q1    Q2    Q3    Q4')
const fmt = (v: number) => (Number.isNaN(v) ? '    - ' : (v >= 0 ? '+' : '') + v.toFixed(2)).padStart(6)
for (const r of report.rows) {
  console.log(r.name.padEnd(20), r.category.padEnd(8), String(r.picks).padStart(5), fmt(r.delta), '', r.deltaByQuarter.map(fmt).join(''))
}
