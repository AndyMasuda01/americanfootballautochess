/**
 * Role impact harness: how much each offensive role moves the result of every offensive call, averaged over every
 * defensive call. A fixed 9-man walk-on offense faces a 9-man walk-on defense; one role at a time gets +25 to every
 * rating (or is removed) and the change in yards per play is reported. A role that changes nothing on a call is
 * decoration on that call.
 *
 *   node --experimental-strip-types --no-warnings scripts/role-impact.ts [snapsPerPairing=300] [defenseRolesToBoost]
 *
 * Pass e.g. `FRONT,BOX` as the second argument to face a strong front, where protection starts to matter.
 */
import { PLAY_CALLS } from '../src/data/playCalls.ts'
import { resolvePlay } from '../src/sim/playResolver.ts'
import { teamModsFor } from '../src/sim/schemes.ts'
import type { FieldUnit, Position, Role, Side } from '../src/sim/types.ts'
import { WALK_ON_RATINGS } from '../src/sim/walkons.ts'

const N = Number(process.argv[2] ?? 300)
const STRONG_DEFENSE = new Set((process.argv[3] ?? '').split(',').filter(Boolean))
const EMPTY = { roster: [], offense: {}, defense: {} }

const unit = (team: Side, uid: string, role: Role, position: Position, col: number, row: number): FieldUnit => ({
  uid,
  team,
  coachId: team,
  definitionId: null,
  displayName: uid,
  position,
  stars: 1,
  role,
  hex: { col, row },
  fit: 1,
  ratings: { ...WALK_ON_RATINGS[position] },
})

const OFFENSE: FieldUnit[] = [
  unit('offense', 'lt', 'LINE', 'OL', 2, 0),
  unit('offense', 'c', 'LINE', 'OL', 3, 0),
  unit('offense', 'rt', 'LINE', 'OL', 4, 0),
  unit('offense', 'wl', 'WIDE', 'WR', 0, 0),
  unit('offense', 'wr', 'WIDE', 'WR', 6, 0),
  unit('offense', 'sl', 'SLOT', 'WR', 1, 0),
  unit('offense', 'sr', 'SLOT', 'TE', 5, 0),
  unit('offense', 'qb', 'POCKET', 'QB', 3, 1),
  unit('offense', 'rb', 'BACK', 'RB', 3, 2),
]
const boost = (us: FieldUnit[], roles: Set<string>) =>
  us.map((u) => (roles.has(u.role) ? { ...u, ratings: Object.fromEntries(Object.entries(u.ratings).map(([k, v]) => [k, v + 25])) as FieldUnit['ratings'] } : u))
const without = (us: FieldUnit[], role: Role) => us.filter((u) => u.role !== role)

const DEFENSE: FieldUnit[] = boost(
  [
    unit('defense', 'de1', 'FRONT', 'DL', 2, 0),
    unit('defense', 'dt', 'FRONT', 'DL', 3, 0),
    unit('defense', 'de2', 'FRONT', 'DL', 4, 0),
    unit('defense', 'lb1', 'BOX', 'LB', 2, 1),
    unit('defense', 'lb2', 'BOX', 'LB', 4, 1),
    unit('defense', 'nb', 'NICKEL', 'CB', 1, 1),
    unit('defense', 'cb1', 'CORNER', 'CB', 0, 2),
    unit('defense', 'cb2', 'CORNER', 'CB', 6, 2),
    unit('defense', 'fs', 'DEEP', 'S', 3, 3),
  ],
  STRONG_DEFENSE,
)

const offCalls = PLAY_CALLS.filter((c) => c.offenseAssignments)
const defCalls = PLAY_CALLS.filter((c) => c.defenseAssignments)

function yardsPerPlay(off: FieldUnit[]): number[] {
  return offCalls.map((call) => {
    let yards = 0
    let plays = 0
    for (const dcall of defCalls) {
      const offenseMods = teamModsFor(EMPTY, 'offense', call.modifiers)
      const defenseMods = teamModsFor(EMPTY, 'defense', dcall.modifiers)
      for (let s = 0; s < N; s++) {
        const r = resolvePlay({
          seed: 1000 + s,
          playIndex: 0,
          offense: off,
          defense: DEFENSE,
          offenseMods,
          defenseMods,
          offenseCall: call,
          defenseCall: dcall,
          playState: { down: 1, yardsToGo: 10, fieldPosition: 25, playNumber: 0 },
          mode: 'normal',
        })
        // A turnover costs about a series' worth of field position.
        yards += r.turnover ? -15 : r.yards
        plays++
      }
    }
    return yards / plays
  })
}

const base = yardsPerPlay(OFFENSE)
const fmt = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}`.padStart(7)
console.log(`${''.padEnd(14)}${offCalls.map((c) => c.name.padStart(13)).join('')}`)
console.log(`${'base y/play'.padEnd(14)}${base.map((v) => v.toFixed(1).padStart(13)).join('')}`)
const rows: [string, FieldUnit[]][] = [
  ...(['LINE', 'SLOT', 'WIDE', 'BACK', 'POCKET'] as Role[]).map((r): [string, FieldUnit[]] => [`+25 ${r}`, boost(OFFENSE, new Set([r]))]),
  ...(['SLOT', 'WIDE', 'BACK'] as Role[]).map((r): [string, FieldUnit[]] => [`no ${r}`, without(OFFENSE, r)]),
]
for (const [name, off] of rows) {
  const ypp = yardsPerPlay(off)
  console.log(`${name.padEnd(14)}${ypp.map((v, i) => fmt(v - base[i]!).padStart(13)).join('')}`)
}
