import { RULES } from '../data/rules.fixture.ts'
import type { SoundId } from '../audio/sfx.ts'
import type { ActionEvent, PlayResolution, SeriesResult } from '../sim/types.ts'

export type VfxKind = 'dust' | 'impact' | 'sparkle' | 'confetti' | 'fireworks' | 'turf' | 'speedlines' | 'flash' | 'shockwave'

export type CameraBeat = 'none' | 'punch' | 'follow_ball' | 'carrier' | 'orbit_td' | 'qb'

export type Beat = {
  t: number
  kind: ActionEvent['kind']
  sound: SoundId | null
  vfx: VfxKind[]
  /** Camera shake amplitude in yards. */
  shake: number
  /** Real-time freeze on impact (ms). */
  hitStopMs: number
  stinger: string | null
  camera: CameraBeat
  /** Crowd excitement target 0..1. */
  crowd: number
  x: number
  y: number
  actors: string[]
}

/** Map one sim action to its presentation beat. Pure: depends only on the event (and reduced motion). */
export function beatFor(a: ActionEvent, reducedMotion = false): Beat {
  const base: Beat = { t: a.t, kind: a.kind, sound: null, vfx: [], shake: 0, hitStopMs: 0, stinger: null, camera: 'none', crowd: 0.2, x: a.x, y: a.y, actors: a.actors }
  const big = a.impact >= 0.7
  switch (a.kind) {
    case 'snap':
      Object.assign(base, { sound: 'hike', crowd: 0.3 })
      break
    case 'handoff':
      Object.assign(base, { camera: 'carrier', crowd: 0.35 })
      break
    case 'fake':
      Object.assign(base, { crowd: 0.3 })
      break
    case 'throw':
      Object.assign(base, { sound: 'throw', camera: 'follow_ball', crowd: 0.45 + a.impact * 0.3 })
      break
    case 'catch':
      Object.assign(base, { sound: 'catch', vfx: ['sparkle'], camera: 'carrier', crowd: 0.55 + a.impact * 0.3, stinger: a.impact >= 0.75 ? 'BIG CATCH!' : null, shake: 0.05 })
      break
    case 'drop':
    case 'incomplete':
      Object.assign(base, { sound: 'aww', vfx: ['dust'], crowd: 0.25, stinger: a.kind === 'drop' ? 'DROPPED!' : null })
      break
    case 'juke':
      Object.assign(base, { vfx: ['speedlines', 'turf'], crowd: 0.65, hitStopMs: 60, stinger: a.impact >= 0.6 ? 'ANKLES!' : null })
      break
    case 'dive':
      // A made dive is followed by its tackle beat (sound and shake); a missed one just kicks up turf.
      Object.assign(base, { vfx: ['turf', 'dust'], crowd: big ? 0.7 : 0.6, stinger: big ? 'SHOESTRING!' : null })
      break
    case 'block_win':
      Object.assign(base, { sound: 'hit', vfx: ['dust'], shake: 0.05, crowd: 0.35 })
      break
    case 'block_loss':
      Object.assign(base, { sound: 'hit', vfx: ['dust'], crowd: 0.3 })
      break
    case 'engage':
      Object.assign(base, { vfx: ['dust'], crowd: 0.35 })
      break
    case 'pressure':
      Object.assign(base, { crowd: 0.55, camera: 'qb' })
      break
    case 'sack':
      Object.assign(base, { sound: 'bigHit', vfx: ['impact', 'dust', 'shockwave'], shake: 0.6, hitStopMs: 110, stinger: 'SACK!', camera: 'punch', crowd: 0.9 })
      break
    case 'tackle':
      Object.assign(base, {
        sound: big ? 'bigHit' : 'hit',
        vfx: big ? ['impact', 'dust', 'shockwave'] : ['impact', 'dust'],
        shake: big ? 0.45 : 0.18,
        hitStopMs: big ? 90 : 40,
        stinger: big ? 'BOOM!' : null,
        camera: big ? 'punch' : 'none',
        crowd: big ? 0.85 : 0.5,
      })
      break
    case 'int':
      Object.assign(base, { sound: 'bigHit', vfx: ['flash', 'sparkle', 'shockwave'], shake: 0.35, hitStopMs: 130, stinger: 'PICKED OFF!', camera: 'punch', crowd: 1 })
      break
    case 'fumble':
      Object.assign(base, { sound: 'bigHit', vfx: ['impact', 'flash'], shake: 0.45, hitStopMs: 120, stinger: 'FUMBLE!', camera: 'punch', crowd: 1 })
      break
    case 'td':
      Object.assign(base, { sound: 'horn', vfx: ['confetti', 'fireworks', 'flash'], shake: 0.3, hitStopMs: 80, stinger: 'TOUCHDOWN!', camera: 'orbit_td', crowd: 1 })
      break
    case 'kick':
      Object.assign(base, { sound: 'kick', vfx: ['turf'], camera: 'follow_ball', crowd: 0.6 })
      break
    case 'fg':
      Object.assign(base, { sound: 'cheer', vfx: ['fireworks', 'sparkle'], stinger: "IT'S GOOD!", crowd: 0.95 })
      break
    case 'fg_miss':
      Object.assign(base, { sound: 'aww', stinger: 'NO GOOD!', crowd: 0.3 })
      break
    case 'whistle':
      Object.assign(base, { sound: 'whistle', crowd: 0.25 })
      break
    default:
      break
  }
  if (reducedMotion) {
    base.shake = 0
    base.hitStopMs = 0
    base.vfx = base.vfx.filter((v) => v !== 'flash' && v !== 'shockwave')
  }
  return base
}

export function beatsFor(play: Pick<PlayResolution, 'actions'>, reducedMotion = false): Beat[] {
  return play.actions.map((a) => beatFor(a, reducedMotion))
}

/** The beat that defines the play (for stingers, replays and the camera). */
export function climaxBeat(beats: Beat[]): Beat | null {
  const order: ActionEvent['kind'][] = ['td', 'int', 'fumble', 'sack', 'fg', 'fg_miss', 'tackle', 'catch', 'drop', 'incomplete']
  for (const k of order) {
    const b = beats.find((x) => x.kind === k)
    if (b) return b
  }
  return null
}

// ---------------------------------------------------------------------------
// Presentation timeline for one play.

export type Segment = 'presnap' | 'live' | 'whistle' | 'celebrate' | 'replay'

export type PlayTimeline = {
  /** Segment boundaries in presentation seconds (scaled by playback speed by the director). */
  segments: { name: Segment; start: number; end: number }[]
  total: number
  replay: { from: number; to: number; rate: number } | null
  celebration: boolean
}

export type TimelineOptions = { firstPlay: boolean; replays: boolean; reducedMotion: boolean; rate?: number }

/** Highlight plays: scores, turnovers, sacks and 20+ yard gains earn a celebration and an instant replay. */
export function isHighlight(play: Pick<PlayResolution, 'touchdown' | 'interception' | 'fumble' | 'sack' | 'yards' | 'fgMade'>): boolean {
  return play.touchdown || play.interception || play.fumble || play.sack || play.yards >= 20 || play.fgMade
}

export function buildTimeline(play: PlayResolution, opts: TimelineOptions): PlayTimeline {
  const P = RULES.presentation
  const rate = opts.rate ?? 1
  const presnap = (opts.firstPlay ? P.presnapMs : P.presnapTrimMs) / 1000
  const live = play.duration / rate
  const highlight = isHighlight(play)
  const celebration = highlight && (play.touchdown || play.fumble || play.fgMade)
  const climax = climaxBeat(beatsFor(play))
  const replay =
    opts.replays && highlight && climax && !opts.reducedMotion
      ? { from: Math.max(0, climax.t - P.replayWindowS), to: Math.min(play.duration, climax.t + 0.6), rate: P.replayRate }
      : null
  // A made kick cuts straight to the replay once it is through. The whistle and celebration would keep the ball on screen.
  const cutToReplay = play.fgMade && replay !== null
  const celebrate = cutToReplay ? 0 : celebration ? (opts.reducedMotion ? 1.2 : P.celebrationMs / 1000) : 0
  const whistle = cutToReplay ? 0 : P.whistleMs / 1000
  const segments: PlayTimeline['segments'] = []
  let t = 0
  const push = (name: Segment, len: number) => {
    if (len <= 0) return
    segments.push({ name, start: t, end: t + len })
    t += len
  }
  push('presnap', presnap)
  push('live', live)
  push('whistle', whistle)
  push('celebrate', celebrate)
  if (replay) push('replay', (replay.to - replay.from) / replay.rate)
  return { segments, total: t, replay, celebration }
}

const ONLINE_RATE = 1

/**
 * Wall-clock seconds for one play at 1x with replays and hit-stops.
 * This is the pace online lobbies wait on, so every coach gets the same prep clock.
 */
export function playWallSeconds(play: PlayResolution, firstPlay: boolean): number {
  return walkPlay(play, firstPlay, Number.POSITIVE_INFINITY).wall
}

export type PlaybackCursor = {
  step: 'human-offense' | 'opponent-offense'
  playIndex: number
  /** Director clock (hit-stops do not advance it). */
  pt: number
  done: boolean
}

/** Where 1x playback of two series is after `elapsedSec` wall-clock seconds. */
export function playbackCursor(first: SeriesResult, second: SeriesResult, elapsedSec: number): PlaybackCursor {
  let left = Math.max(0, elapsedSec)
  const halves: { step: PlaybackCursor['step']; series: SeriesResult }[] = [
    { step: 'human-offense', series: first },
    { step: 'opponent-offense', series: second },
  ]
  for (const half of halves) {
    for (let i = 0; i < half.series.plays.length; i++) {
      const play = half.series.plays[i]!
      const walked = walkPlay(play, i === 0, left)
      if (!walked.finished) return { step: half.step, playIndex: i, pt: walked.pt, done: false }
      left -= walked.wall
    }
  }
  const last = halves.filter((h) => h.series.plays.length > 0).at(-1)
  return { step: last?.step ?? 'human-offense', playIndex: Math.max(0, (last?.series.plays.length ?? 1) - 1), pt: 0, done: true }
}

/** Wall time of both series at the online pace, in milliseconds. */
export function boutWallMs(a: SeriesResult, b: SeriesResult): number {
  const wall = (series: SeriesResult) => series.plays.reduce((sum, play, i) => sum + playWallSeconds(play, i === 0), 0)
  return Math.ceil((wall(a) + wall(b)) * 1000)
}

function walkPlay(play: PlayResolution, firstPlay: boolean, budget: number): { pt: number; wall: number; finished: boolean } {
  const tl = buildTimeline(play, { firstPlay, replays: true, reducedMotion: false, rate: ONLINE_RATE })
  const beats = beatsFor(play)
    .filter((b) => b.hitStopMs > 0 && b.t <= play.duration + 1e-9)
    .sort((a, b) => a.t - b.t)
  let bi = 0
  let pt = 0
  let wall = 0
  const spend = (len: number): boolean => {
    if (len <= 0) return false
    if (wall + len > budget) {
      pt += budget - wall
      wall = budget
      return true
    }
    pt += len
    wall += len
    return false
  }
  for (const seg of tl.segments) {
    if (seg.name !== 'live') {
      if (spend(seg.end - seg.start)) return { pt, wall, finished: false }
      continue
    }
    let sim = 0
    while (sim < play.duration - 1e-9) {
      const beat = beats[bi]
      const nextSim = Math.min(play.duration, beat ? beat.t : play.duration)
      if (spend(nextSim - sim)) return { pt, wall, finished: false }
      sim = nextSim
      if (beat && nextSim >= beat.t - 1e-9) {
        const freeze = beat.hitStopMs / 1000
        if (wall + freeze > budget) return { pt, wall: budget, finished: false }
        wall += freeze
        bi++
      }
    }
  }
  return { pt: tl.total, wall, finished: true }
}

/** Where we are inside a timeline at presentation time `pt`. */
export function segmentAt(tl: PlayTimeline, pt: number): { name: Segment; local: number; length: number } {
  for (const s of tl.segments) if (pt < s.end) return { name: s.name, local: pt - s.start, length: s.end - s.start }
  const last = tl.segments.at(-1)!
  return { name: last.name, local: last.end - last.start, length: last.end - last.start }
}
