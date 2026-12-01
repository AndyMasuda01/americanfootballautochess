import { arrangeBoards } from '../../../src/ai/standardAi.ts'
import { ATHLETES } from '../../../src/data/athletes.ts'
import { PLAY_CALL_BY_ID } from '../../../src/data/playCalls.ts'
import { initialPlayState } from '../../../src/sim/drive.ts'
import { buildLineup, kickerRating } from '../../../src/sim/lineup.ts'
import { createCoach } from '../../../src/sim/match.ts'
import type { PlayInput } from '../../../src/sim/playResolver.ts'
import { teamModsFor } from '../../../src/sim/schemes.ts'
import type { CoachState } from '../../../src/sim/types.ts'

/** A coach whose boards are auto-arranged by the standard AI from the given athlete ids. */
export function team(id: string, defs: string[], level = 7): CoachState {
  const roster = defs.map((d, i) => ({ instanceId: `${id}_${d}_${i}`, definitionId: d, stars: 1 as const }))
  return arrangeBoards({ ...createCoach(id, id), level, board: { roster, offense: {}, defense: {} } })
}

export const IDS = ATHLETES.map((a) => a.id)

export function playInput(off: CoachState, def: CoachState, offCallId: string, defCallId: string, seed: number): PlayInput {
  const offenseCall = PLAY_CALL_BY_ID[offCallId]!
  const defenseCall = PLAY_CALL_BY_ID[defCallId]!
  const offenseMods = teamModsFor(off.board, 'offense', offenseCall.modifiers)
  const defenseMods = teamModsFor(def.board, 'defense', defenseCall.modifiers)
  return {
    seed,
    playIndex: 0,
    offense: buildLineup(off, 'offense', offenseMods),
    defense: buildLineup(def, 'defense', defenseMods),
    offenseMods,
    defenseMods,
    offenseCall,
    defenseCall,
    playState: initialPlayState(),
    mode: 'normal',
    kicker: kickerRating(off),
  }
}
