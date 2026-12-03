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

  it('each consecutive juke raises the crowd a little, and stays under a score', () => {
    const beats = beatsFor({ actions: [ev('juke', 1), ev('juke', 2), ev('juke', 3), ev('juke', 4), ev('td', 5)] })
    const jukes = beats.filter((b) => b.kind === 'juke').map((b) => b.crowd)
    expect(jukes[0]).toBe(0.65)
    expect(jukes[1]! - jukes[0]!).toBeCloseTo(0.04)
    expect(jukes[2]! - jukes[1]!).toBeCloseTo(0.04)
    expect(Math.max(...jukes)).toBeLessThan(beats.find((b) => b.kind === 'td')!.crowd)
    const capped = beatsFor({ actions: Array.from({ length: 12 }, (_, i) => ev('juke', i)) })
    expect(Math.max(...capped.map((b) => b.crowd))).toBeLessThan(0.95)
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

  it('a long run replays only when several jukes set it up, and a score gets its own replay after', () => {
    const opts = { firstPlay: false, replays: true, reducedMotion: false } as const
    const scripted = (actions: ActionEvent[], yards: number, touchdown = false): PlayResolution =>
      ({ yards, touchdown, interception: false, fumble: false, sack: false, fgMade: false, duration: 8, actions }) as PlayResolution
    const far = scripted([ev('handoff', 0.4), ev('juke', 2), ev('tackle', 6)], 30)
    expect(buildTimeline(far, opts).replays).toEqual([])
    const moves = scripted([ev('handoff', 0.4), ev('juke', 2), ev('juke', 3.4), ev('tackle', 6.5)], 30)
    const jukeOnly = buildTimeline(moves, opts)
    expect(jukeOnly.replays).toHaveLength(1)
    expect(jukeOnly.replays[0]!.from).toBeLessThanOrEqual(2)
    expect(jukeOnly.replays[0]!.to).toBeGreaterThanOrEqual(3.4)
    expect(jukeOnly.replays[0]!.to).toBeLessThan(5)
    const score = scripted([ev('handoff', 0.4), ev('juke', 2), ev('juke', 3.4), ev('td', 4.6)], 40, true)
    const once = buildTimeline(score, opts)
    expect(once.replays).toHaveLength(1)
    expect(once.replays[0]!.from).toBeLessThanOrEqual(2)
    expect(once.replays[0]!.to).toBeGreaterThan(4.6)
    const farScore = scripted([ev('handoff', 0.3), ev('juke', 1.2), ev('juke', 2), ev('td', 7.8)], 50, true)
    const both = buildTimeline(farScore, opts)
    expect(both.replays).toHaveLength(2)
    expect(both.replays[1]!.from - both.replays[0]!.to).toBeGreaterThanOrEqual(2)
    expect(both.replays[0]!.to).toBeLessThan(3)
    expect(both.replays[1]!.from).toBeLessThan(7.8)
    expect(both.replays[1]!.to).toBeGreaterThan(7.8)
    expect(both.segments.filter((s) => s.name === 'replay').map((s) => s.replay)).toEqual([0, 1])
    const plainScore = scripted([ev('catch', 2), ev('td', 4)], 15, true)
    expect(buildTimeline(plainScore, opts).replays).toHaveLength(1)
  })

  it('scores, turnovers and sacks still replay; a plain gain does not', () => {
    const wants = (p: PlayResolution) => {
      const jukes = p.actions.filter((a) => a.kind === 'juke').length
      return p.touchdown || p.interception || p.fumble || p.sack || p.fgMade || (jukes >= 2 && (p.touchdown || p.yards >= 20))
    }
    const shown = plays.filter(wants)
    const hidden = plays.filter((p) => !wants(p))
    expect(shown.length).toBeGreaterThan(0)
    expect(hidden.length).toBeGreaterThan(0)
    for (const p of shown) {
      const tl = buildTimeline(p, { firstPlay: false, replays: true, reducedMotion: false })
      expect(tl.replays.length).toBeGreaterThan(0)
      for (const clip of tl.replays) {
        expect(clip.from).toBeGreaterThanOrEqual(0)
        expect(clip.to).toBeLessThanOrEqual(p.duration + 1e-6)
      }
      expect(tl.segments.at(-1)!.name).toBe('replay')
    }
    for (const p of hidden) expect(buildTimeline(p, { firstPlay: false, replays: true, reducedMotion: false }).replays).toEqual([])
  })

  it('replays can be turned off; faster rate shortens the live segment', () => {
    const p = plays.find((x) => isHighlight(x))!
    expect(buildTimeline(p, { firstPlay: false, replays: false, reducedMotion: false }).replays).toEqual([])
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
