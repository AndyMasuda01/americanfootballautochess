/**
 * Series matchup table: every offensive call against every defensive call.
 * Both coaches field the same arranged roster, so the call is the only difference.
 * Prints mean net points (offense score minus defense score) per series.
 *
 *   node --experimental-strip-types --no-warnings scripts/call-matchups.ts [seriesPerCell=40]
 */
import { arrangeBoards } from '../src/ai/standardAi.ts'
import { ATHLETES } from '../src/data/athletes.ts'
import { runSeries } from '../src/sim/drive.ts'
import { createCoach } from '../src/sim/match.ts'
import type { CoachState, SchemeTag } from '../src/sim/types.ts'

const N = Number(process.argv[2] ?? 40)
const OFF = ['call_four_verts', 'call_inside_zone', 'call_mesh', 'call_play_action_shot', 'call_qb_draw'] as const
const DEF = ['call_cover3', 'call_blitz_arena', 'call_man_double', 'call_soft_zone', 'call_two_man_press'] as const

function roster(focus: SchemeTag[]): CoachState {
  const ids = ATHLETES.map((a) => a.id)
  const board = ids.map((d, i) => ({ instanceId: `m_${i}`, definitionId: d, stars: 1 as const }))
  return arrangeBoards({ ...createCoach('m', 'm'), level: 8, focusSchemeTags: focus, board: { roster: board, offense: {}, defense: {} } })
}

const BUILDS: { name: string; focus: SchemeTag[] }[] = [
  { name: 'balanced', focus: [] },
  { name: 'air_raid', focus: ['air_raid', 'cover2'] },
  { name: 'power_run', focus: ['power_run', 'pressure'] },
]

function cell(base: CoachState, offId: string, defId: string, salt: number): number {
  let net = 0
  for (let i = 0; i < N; i++) {
    const offense = { ...base, id: 'off', offensePlayCallId: offId, offensePlayCallIds: [offId] }
    const defense = { ...base, id: 'def', defensePlayCallId: defId, defensePlayCallIds: [defId] }
    const series = runSeries({ seed: salt + i * 17, offenseCoach: offense, defenseCoach: defense })
    net += series.offensePoints - series.defensePoints
  }
  return net / N
}

for (const build of BUILDS) {
  const base = roster(build.focus)
  console.log(`\n${build.name}  (net points, offense minus defense, ${N} series)`)
  console.log(['call'.padEnd(22), ...DEF.map((d) => d.replace('call_', '').padStart(14))].join(''))
  const grid: Record<string, Record<string, number>> = {}
  for (const offId of OFF) {
    grid[offId] = {}
    const row: number[] = []
    for (const defId of DEF) {
      const v = cell(base, offId, defId, offId.length * 1000 + defId.length * 50)
      grid[offId][defId] = v
      row.push(v)
    }
    console.log([offId.replace('call_', '').padEnd(22), ...row.map((v) => v.toFixed(2).padStart(14))].join(''))
  }
  console.log('\nbest offense vs each defense:')
  for (const defId of DEF) {
    const ranked = [...OFF].sort((a, b) => grid[b]![defId]! - grid[a]![defId]!)
    console.log(`  ${defId.replace('call_', '').padEnd(16)} ${ranked.map((id) => `${id.replace('call_', '')} ${grid[id]![defId]!.toFixed(2)}`).join('   ')}`)
  }
  console.log('best defense vs each offense:')
  for (const offId of OFF) {
    const ranked = [...DEF].sort((a, b) => grid[offId]![a]! - grid[offId]![b]!)
    console.log(`  ${offId.replace('call_', '').padEnd(18)} ${ranked.map((id) => `${id.replace('call_', '')} ${grid[offId]![id]!.toFixed(2)}`).join('   ')}`)
  }
}
