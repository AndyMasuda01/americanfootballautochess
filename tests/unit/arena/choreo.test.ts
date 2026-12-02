import { describe, expect, it } from 'vitest'
import { beatFor, beatsFor, boutWallMs, buildTimeline, climaxBeat, isHighlight, playbackCursor, playWallSeconds, segmentAt } from '../../../src/arena/choreo.ts'
import { ballHolder, sampleBall, sampleTrack, trackVelocity } from '../../../src/arena/trackSample.ts'
import { RULES } from '../../../src/data/rules.fixture.ts'
import { initMatch, runAiPrep } from '../../../src/ai/headlessMatch.ts'
import { resolveMatchup } from '../../../src/sim/match.ts'
import type { ActionEvent, PlayResolution, SeriesResult } from '../../../src/sim/types.ts'

const ev = (kind: ActionEvent['kind'], t = 1, impact = 0.5): ActionEvent => ({ kind, t, actors: ['a', 'b'], x: 30, y: 20, impact })

function samplePlays(): PlayResolution[] {
  let match = initMatch(11, 8)
  match = runAiPrep(match, 'nobody')
  const plays: PlayResolution[] = []
  for (let i = 0; i < 6; i++) {
    const a = match.coaches[i]!
    const b = match.coaches[(i + 1) % 8]!
    const out = resolveMatchup(a, b, 100 + i, 6)
    plays.push(...out.aSeries.plays, ...out.bSeries.plays)
  }
  return plays
}

describe('choreography beats', () => {
  it('big hits get hit-stop, shake, a stinger and a punch-in; small tackles stay subtle', () => {
    const big = beatFor(ev('tackle', 2, 0.9))
    expect(big.hitStopMs).toBeGreaterThan(0)
    expect(big.shake).toBeGreaterThan(0.3)
    expect(big.stinger).toBe('BOOM!')
    expect(big.camera).toBe('punch')
    const small = beatFor(ev('tackle', 2, 0.3))
    expect(small.stinger).toBeNull()
    expect(small.shake).toBeLessThan(big.shake)
  })

  it('touchdowns: horn, confetti and fireworks, orbit camera, max crowd', () => {
    const td = beatFor(ev('td'))
    expect(td.sound).toBe('horn')
    expect(td.vfx).toEqual(expect.arrayContaining(['confetti', 'fireworks']))
    expect(td.camera).toBe('orbit_td')
    expect(td.crowd).toBe(1)
  })

  it('reduced motion removes shake, hit-stop and flashes', () => {
    for (const k of ['sack', 'td', 'int', 'tackle'] as const) {
      const b = beatFor(ev(k, 1, 0.9), true)
      expect(b.shake).toBe(0)
      expect(b.hitStopMs).toBe(0)
      expect(b.vfx).not.toContain('flash')
    }
  })

  it('climax picks the defining moment', () => {
    expect(climaxBeat(beatsFor({ actions: [ev('snap', 0), ev('catch', 1), ev('tackle', 2), ev('whistle', 2.5)] }))?.kind).toBe('tackle')
    expect(climaxBeat(beatsFor({ actions: [ev('snap', 0), ev('catch', 1), ev('td', 3)] }))?.kind).toBe('td')
  })
})

describe('play timeline', () => {
  const plays = samplePlays()

  it('segments are contiguous, ordered and sum to the total', () => {
    for (const p of plays) {
      const tl = buildTimeline(p, { firstPlay: true, replays: true, reducedMotion: false })
      let t = 0
      for (const s of tl.segments) {
        expect(s.start).toBeCloseTo(t)
        expect(s.end).toBeGreaterThan(s.start)
        t = s.end
      }
      expect(tl.total).toBeCloseTo(t)
      expect(tl.segments[0]!.name).toBe('presnap')
      expect(tl.segments[1]!.name).toBe('live')
    }
  })

  it('highlights get a replay window around the climax; routine plays do not', () => {
    const hi = plays.filter((p) => isHighlight(p))
    const lo = plays.filter((p) => !isHighlight(p))
    expect(hi.length).toBeGreaterThan(0)
    expect(lo.length).toBeGreaterThan(0)
    for (const p of hi) {
      const tl = buildTimeline(p, { firstPlay: false, replays: true, reducedMotion: false })
      expect(tl.replay).not.toBeNull()
      expect(tl.replay!.from).toBeGreaterThanOrEqual(0)
      expect(tl.replay!.to).toBeLessThanOrEqual(p.duration + 1e-6)
      expect(tl.segments.at(-1)!.name).toBe('replay')
    }
    for (const p of lo) expect(buildTimeline(p, { firstPlay: false, replays: true, reducedMotion: false }).replay).toBeNull()
  })

  it('replays can be turned off; faster rate shortens the live segment', () => {
    const p = plays.find((x) => isHighlight(x))!
    expect(buildTimeline(p, { firstPlay: false, replays: false, reducedMotion: false }).replay).toBeNull()
    const a = buildTimeline(p, { firstPlay: false, replays: false, reducedMotion: false, rate: 1 })
    const b = buildTimeline(p, { firstPlay: false, replays: false, reducedMotion: false, rate: RULES.presentation.opponentSeriesRate })
    const live = (tl: typeof a) => tl.segments.find((s) => s.name === 'live')!
    expect(live(b).end - live(b).start).toBeLessThan(live(a).end - live(a).start)
  })

  it('segmentAt walks the timeline and clamps at the end', () => {
    const p = plays[0]!
    const tl = buildTimeline(p, { firstPlay: true, replays: false, reducedMotion: false })
    expect(segmentAt(tl, 0).name).toBe('presnap')
    expect(segmentAt(tl, tl.segments[1]!.start + 0.01).name).toBe('live')
    const end = segmentAt(tl, tl.total + 10)
    expect(end.local).toBeCloseTo(end.length)
  })

  it('1x wall time covers both series and can be seeked into the second', () => {
    const a = plays[0]!
    const b = plays[1]!
    const series = (play: PlayResolution): SeriesResult => ({
      offenseCoachId: 'a',
      defenseCoachId: 'b',
      offensePoints: 0,
      defensePoints: 0,
      plays: [play],
      finalPlayState: play.startState,
    })
    const first = playWallSeconds(a, true)
    const second = playWallSeconds(b, true)
    expect(first).toBeGreaterThanOrEqual(buildTimeline(a, { firstPlay: true, replays: true, reducedMotion: false }).total)
    expect(boutWallMs(series(a), series(b))).toBe(Math.ceil((first + second) * 1000))
    const mid = playbackCursor(series(a), series(b), first)
    expect(mid.done).toBe(false)
    expect(mid.step).toBe('opponent-offense')
    expect(mid.playIndex).toBe(0)
    expect(mid.pt).toBe(0)
    expect(playbackCursor(series(a), series(b), first + second + 1).done).toBe(true)
  })

  it('a match of plays stays watchable: typical play presentation under 12s at 1x', () => {
    const totals = plays.map((p) => buildTimeline(p, { firstPlay: false, replays: true, reducedMotion: false }).total)
    totals.sort((a, b) => a - b)
    expect(totals[Math.floor(totals.length / 2)]!).toBeLessThan(12)
  })
})

describe('track and ball sampling', () => {
  const keys = [
    { t: 0, x: 0, y: 0 },
    { t: 1, x: 5, y: 0 },
    { t: 2, x: 10, y: 0 },
  ]

  it('passes through keys, clamps outside the range and reports velocity', () => {
    expect(sampleTrack(keys, 1)).toEqual({ x: 5, y: 0 })
    expect(sampleTrack(keys, -1)).toEqual({ x: 0, y: 0 })
    expect(sampleTrack(keys, 9)).toEqual({ x: 10, y: 0 })
    expect(trackVelocity(keys, 1).speed).toBeCloseTo(5, 0)
  })

  it('ball: holder keys mean possession from then on; null keys are flight', () => {
    const ball = [
      { t: 0, x: 0, y: 0, z: 1, holder: 'qb' },
      { t: 1, x: 0, y: 0, z: 1.8, holder: null },
      { t: 2, x: 20, y: 0, z: 1.8, holder: null },
      { t: 2, x: 20, y: 0, z: 1.4, holder: 'wr' },
    ]
    expect(ballHolder(ball, 0.5)).toBe('qb')
    expect(sampleBall(ball, 1.5).holder).toBeNull()
    expect(sampleBall(ball, 1.5).x).toBeCloseTo(10)
    expect(ballHolder(ball, 2.5)).toBe('wr')
  })

  it('every sim play has a track for every unit and ball keys in time order', () => {
    for (const p of samplePlays().slice(0, 30)) {
      for (const u of p.units) expect(p.tracks[u.uid]?.length ?? 0, u.uid).toBeGreaterThan(0)
      for (let i = 1; i < p.ball.length; i++) expect(p.ball[i]!.t).toBeGreaterThanOrEqual(p.ball[i - 1]!.t)
    }
  })
})
