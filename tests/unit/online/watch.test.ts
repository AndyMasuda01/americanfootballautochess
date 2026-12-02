import { describe, expect, it } from 'vitest'
import type { CombatState } from '../../../src/app/matchController.ts'
import { playWallSeconds } from '../../../src/arena/choreo.ts'
import { cursorAt, openingWatch, pairingId, type WatchBout } from '../../../src/online/watch.ts'
import type { MatchupResult, PlayResolution, PlayState, SeriesResult } from '../../../src/sim/types.ts'

const spot: PlayState = { down: 1, yardsToGo: 10, fieldPosition: 25, playNumber: 1 }

function play(duration: number): PlayResolution {
  return {
    yards: 0,
    firstDown: false,
    touchdown: false,
    turnover: false,
    safety: false,
    sack: false,
    incompletion: false,
    interception: false,
    fumble: false,
    fgMade: false,
    fgAttempt: false,
    punt: false,
    climax: 'stuff',
    why: '',
    starIds: [],
    events: [],
    actions: [],
    units: [],
    tracks: {},
    ball: [],
    duration,
    losX: 0,
    firstDownX: 10,
    startState: spot,
    nextPlayState: spot,
  }
}

function series(id: string, duration: number): SeriesResult {
  return { offenseCoachId: id, defenseCoachId: 'x', offensePoints: 0, defensePoints: 0, plays: [play(duration)], finalPlayState: spot }
}

const result: MatchupResult = {
  coachAId: 'p0',
  coachBId: 'p1',
  aOffensePoints: 0,
  aDefensePoints: 0,
  bOffensePoints: 0,
  bDefensePoints: 0,
  aHpDamage: 0,
  bHpDamage: 0,
  ghost: false,
}

function view(humanIsA: boolean, aSeries: SeriesResult, bSeries: SeriesResult): CombatState {
  return {
    pairing: { aId: 'p0', bId: 'p1' },
    opponentId: humanIsA ? 'p1' : 'p0',
    opponentName: humanIsA ? 'Bo' : 'Ann',
    humanIsA,
    humanSeries: humanIsA ? aSeries : bSeries,
    opponentSeries: humanIsA ? bSeries : aSeries,
    result,
    step: 'human-offense',
  }
}

describe('shared online playback', () => {
  it('both coaches open on side A, then side B, at the same snap', () => {
    const aSeries = series('p0', 0.4)
    const bSeries = series('p1', 3)
    const shared = view(true, aSeries, bSeries)
    const bout: WatchBout = {
      id: pairingId('p0', 'p1'),
      aId: 'p0',
      bId: 'p1',
      aName: 'Ann',
      bName: 'Bo',
      durationMs: 1,
      combat: shared,
    }
    const intoB = playWallSeconds(aSeries.plays[0]!, true) + 0.05
    const ann = openingWatch(1, view(true, aSeries, bSeries), [bout], intoB * 1000)
    const bo = openingWatch(1, view(false, aSeries, bSeries), [bout], intoB * 1000)
    const tape = cursorAt(shared, intoB * 1000)
    expect(ann).toMatchObject({ mine: true, step: tape.step, playIndex: tape.playIndex, pt: tape.pt })
    expect(bo).toMatchObject({ mine: true, step: tape.step, playIndex: tape.playIndex, pt: tape.pt })
    expect(tape.step).toBe('opponent-offense')
    expect(cursorAt(view(false, aSeries, bSeries), intoB * 1000).step).toBe('human-offense')
  })
})
