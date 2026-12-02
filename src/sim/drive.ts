import { RULES } from '../data/rules.fixture.ts'
import { pickSeriesCall } from './calls.ts'
import { GOAL_X } from './field.ts'
import { buildLineup, kickerRating } from './lineup.ts'
import { passiveTotals } from './passives.ts'
import { resolvePlay } from './playResolver.ts'
import { teamModsFor } from './schemes.ts'
import type { CoachState, PlayResolution, PlayState, SeriesResult } from './types.ts'

export type SeriesInput = {
  seed: number
  offenseCoach: CoachState
  defenseCoach: CoachState
}

export function initialPlayState(startBonus = 0): PlayState {
  return { down: 1, yardsToGo: 10, fieldPosition: RULES.seriesStartYardline + startBonus, playNumber: 0 }
}

export function inFieldGoalRange(ps: PlayState, rangeBonus = 0): boolean {
  return GOAL_X - ps.fieldPosition <= RULES.fgRangeYards + rangeBonus
}

/**
 * One offensive series from the offense's own 25 (further with Great Return). Up to `maxPlaysPerSeries` snaps
 * (plus Two-Minute Drill); 4th down kicks if in range and long, otherwise goes for it. If the snaps run out in
 * range, the series ends with a closing field goal try.
 */
export function runSeries(input: SeriesInput): SeriesResult {
  const offPassives = passiveTotals(input.offenseCoach)
  const defPassives = passiveTotals(input.defenseCoach)
  const kicker = kickerRating(input.offenseCoach)
  const maxPlays = RULES.maxPlaysPerSeries + offPassives.extraSnaps
  const inRange = (ps: PlayState) => inFieldGoalRange(ps, offPassives.fgRange)

  let playState = initialPlayState(offPassives.startYardline)
  const plays: PlayResolution[] = []
  let offensePoints = 0
  let defensePoints = 0
  let ended = false

  const run = (mode: 'normal' | 'fg') => {
    const offCall = pickSeriesCall(input.offenseCoach, 'offense', input.seed, plays.length)
    const defCall = pickSeriesCall(input.defenseCoach, 'defense', input.seed, plays.length)
    const offenseMods = teamModsFor(input.offenseCoach.board, 'offense', offCall.modifiers, offPassives)
    const defenseMods = teamModsFor(input.defenseCoach.board, 'defense', defCall.modifiers, defPassives)
    const res = resolvePlay({
      seed: input.seed,
      playIndex: plays.length,
      offense: buildLineup(input.offenseCoach, 'offense', offenseMods),
      defense: buildLineup(input.defenseCoach, 'defense', defenseMods),
      offenseMods,
      defenseMods,
      offenseCall: offCall,
      defenseCall: defCall,
      playState,
      mode,
      kicker,
    })
    plays.push(res)
    return res
  }

  while (plays.length < maxPlays && !ended) {
    if (playState.down === 4 && inRange(playState) && playState.yardsToGo > 3) {
      const fg = run('fg')
      if (fg.fgMade) offensePoints += RULES.points.fg
      ended = true
      break
    }
    const res = run('normal')
    if (res.interception) {
      if (res.touchdown) defensePoints += RULES.points.defTd
      ended = true
    } else if (res.touchdown) {
      offensePoints += RULES.points.td
      ended = true
    } else if (res.turnover) {
      ended = true
    } else if (res.safety) {
      defensePoints += RULES.points.safety
      ended = true
    } else {
      playState = res.nextPlayState
      if (playState.down > 4) ended = true
    }
  }

  if (!ended && inRange(playState)) {
    const fg = run('fg')
    if (fg.fgMade) offensePoints += RULES.points.fg
  }

  return {
    offenseCoachId: input.offenseCoach.id,
    defenseCoachId: input.defenseCoach.id,
    offensePoints,
    defensePoints,
    plays,
    finalPlayState: playState,
  }
}
