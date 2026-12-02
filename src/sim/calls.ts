import { NEUTRAL_DEFENSE_CALL, NEUTRAL_OFFENSE_CALL, PLAY_CALL_BY_ID } from '../data/playCalls.ts'
import { createRng, pickOne } from './rng.ts'
import type { CoachState, PlayCallDefinition, Side } from './types.ts'

/** Calls this coach left on. Always at least one, and always for the given side. */
export function selectedCalls(coach: CoachState, side: Side): string[] {
  const ids = side === 'offense' ? coach.offensePlayCallIds : coach.defensePlayCallIds
  const fallback = side === 'offense' ? coach.offensePlayCallId : coach.defensePlayCallId
  const raw = ids?.length ? ids : [fallback]
  const filtered = raw.filter((id) => PLAY_CALL_BY_ID[id]?.side === side)
  if (filtered.length) return filtered
  return [side === 'offense' ? NEUTRAL_OFFENSE_CALL.id : NEUTRAL_DEFENSE_CALL.id]
}

/** Which installed call this snap uses. Stable for a series seed and play index. */
export function pickSeriesCall(coach: CoachState, side: Side, seed: number, playIndex: number): PlayCallDefinition {
  const ids = selectedCalls(coach, side)
  const salt = side === 'offense' ? 0x85ebca6b : 0xc2b2ae35
  const rng = createRng((Math.imul(seed, 0x9e3779b9) ^ Math.imul(playIndex + 1, salt)) >>> 0)
  const id = pickOne(rng, ids)
  return PLAY_CALL_BY_ID[id] ?? (side === 'offense' ? NEUTRAL_OFFENSE_CALL : NEUTRAL_DEFENSE_CALL)
}
