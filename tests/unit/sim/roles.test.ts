import { describe, expect, it } from 'vitest'
import { PLAY_CALL_BY_ID } from '../../../src/data/playCalls.ts'
import { resolvePlay } from '../../../src/sim/playResolver.ts'
import { teamModsFor } from '../../../src/sim/schemes.ts'
import type { FieldUnit, PlayResolution, Position, Ratings, Role, Side } from '../../../src/sim/types.ts'
import { WALK_ON_RATINGS } from '../../../src/sim/walkons.ts'

const EMPTY = { roster: [], offense: {}, defense: {} }

function unit(team: Side, uid: string, role: Role, position: Position, col: number, row: number, ratings: Partial<Ratings> = {}): FieldUnit {
  return { uid, team, coachId: team, definitionId: null, displayName: uid, position, stars: 1, role, hex: { col, row }, fit: 1, ratings: { ...WALK_ON_RATINGS[position], ...ratings } }
}

function offense(receiverBlock: number, backPickup: number): FieldUnit[] {
  return [
    unit('offense', 'lt', 'LINE', 'OL', 2, 0),
    unit('offense', 'c', 'LINE', 'OL', 3, 0),
    unit('offense', 'rt', 'LINE', 'OL', 4, 0),
    unit('offense', 'wl', 'WIDE', 'WR', 0, 0, { block: receiverBlock }),
    unit('offense', 'wr', 'WIDE', 'WR', 6, 0, { block: receiverBlock }),
    unit('offense', 'sl', 'SLOT', 'WR', 1, 0, { block: receiverBlock }),
    unit('offense', 'qb', 'POCKET', 'QB', 3, 1),
    unit('offense', 'rb', 'BACK', 'RB', 3, 2, { block: backPickup, vision: backPickup }),
  ]
}

const DEFENSE: FieldUnit[] = [
  unit('defense', 'de1', 'FRONT', 'DL', 2, 0),
  unit('defense', 'dt', 'FRONT', 'DL', 3, 0),
  unit('defense', 'de2', 'FRONT', 'DL', 4, 0),
  unit('defense', 'lb1', 'BOX', 'LB', 2, 1),
  unit('defense', 'lb2', 'BOX', 'LB', 4, 1),
  unit('defense', 'cb1', 'CORNER', 'CB', 0, 2),
  unit('defense', 'cb2', 'CORNER', 'CB', 6, 2),
  unit('defense', 'fs', 'DEEP', 'S', 3, 3),
]

function plays(off: FieldUnit[], offCall: string, defCall: string, n = 300): PlayResolution[] {
  const o = PLAY_CALL_BY_ID[offCall]!
  const d = PLAY_CALL_BY_ID[defCall]!
  const offenseMods = teamModsFor(EMPTY, 'offense', o.modifiers)
  const defenseMods = teamModsFor(EMPTY, 'defense', d.modifiers)
  return Array.from({ length: n }, (_, s) =>
    resolvePlay({ seed: 500 + s, playIndex: 0, offense: off, defense: DEFENSE, offenseMods, defenseMods, offenseCall: o, defenseCall: d, playState: { down: 1, yardsToGo: 10, fieldPosition: 25, playNumber: 0 }, mode: 'normal' }),
  )
}

const avgYards = (ps: PlayResolution[]) => ps.reduce((s, p) => s + p.yards, 0) / ps.length

describe('non-carrier roles', () => {
  it('receivers who can block spring the run game: their block rating moves Inside Zone', () => {
    const weak = avgYards(plays(offense(10, 30), 'call_inside_zone', 'call_cover3'))
    const strong = avgYards(plays(offense(80, 30), 'call_inside_zone', 'call_cover3'))
    expect(strong).toBeGreaterThan(weak + 2)
  })

  it('downfield blocks show up as engage events and get credit in the caption', () => {
    const ps = plays(offense(80, 30), 'call_inside_zone', 'call_cover3')
    expect(ps.some((p) => p.actions.some((a) => a.kind === 'engage'))).toBe(true)
    expect(ps.some((p) => /walled off .* downfield/.test(p.why))).toBe(true)
  })

  it('a back who reads the blitz gives up fewer sacks against it', () => {
    const sacks = (ps: PlayResolution[]) => ps.filter((p) => p.sack).length
    const weak = sacks(plays(offense(20, 10), 'call_play_action_shot', 'call_blitz_arena'))
    const strong = sacks(plays(offense(20, 90), 'call_play_action_shot', 'call_blitz_arena'))
    expect(strong).toBeLessThan(weak)
  })
})
