import { describe, expect, it } from 'vitest'
import { arrangeBoards } from '../../../src/ai/standardAi.ts'
import { buildActionIndex } from '../../../src/arena/athlete/animState.ts'
import { ballHolder } from '../../../src/arena/trackSample.ts'
import { ATHLETES } from '../../../src/data/athletes.ts'
import { PLAY_CALLS } from '../../../src/data/playCalls.ts'
import { buildPlayDiagram } from '../../../src/sim/diagram.ts'
import { runSeries } from '../../../src/sim/drive.ts'
import { FIELD_WIDTH, runSpeed } from '../../../src/sim/field.ts'
import { createCoach } from '../../../src/sim/match.ts'
import type { CoachState, PlayResolution } from '../../../src/sim/types.ts'

function team(id: string, defs: string[], level = 7): CoachState {
  const roster = defs.map((d, i) => ({ instanceId: `${id}_${d}_${i}`, definitionId: d, stars: 1 as const }))
  return arrangeBoards({ ...createCoach(id, id), level, board: { roster, offense: {}, defense: {} } })
}

const ids = ATHLETES.map((a) => a.id)
const A = team('A', ids.slice(0, 16))
const B = team('B', ids.slice(12, 28))
const EMPTY = team('E', [], 1)
const OFF_CALLS = PLAY_CALLS.filter((c) => c.side === 'offense')
const DEF_CALLS = PLAY_CALLS.filter((c) => c.side === 'defense')

function allPlays(): PlayResolution[] {
  const out: PlayResolution[] = []
  for (const oc of OFF_CALLS) {
    for (const dc of DEF_CALLS) {
      for (let s = 0; s < 3; s++) {
        out.push(...runSeries({ seed: s * 101 + 7, offenseCoach: { ...A, offensePlayCallId: oc.id }, defenseCoach: { ...B, defensePlayCallId: dc.id } }).plays)
      }
    }
  }
  return out
}
const PLAYS = allPlays()

const TERMINAL = new Set(['tackle', 'incomplete', 'td', 'int', 'sack', 'fumble', 'fg', 'fg_miss', 'drop'])

describe('spatial resolver', () => {
  it('is deterministic for a seed', () => {
    const a = runSeries({ seed: 99, offenseCoach: A, defenseCoach: B })
    const b = runSeries({ seed: 99, offenseCoach: A, defenseCoach: B })
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })

  it('every unit has a track that stays in bounds and is time-ordered', () => {
    const problems: string[] = []
    for (const p of PLAYS) {
      for (const u of p.units) {
        const track = p.tracks[u.uid]
        if (!track || track.length < 2) {
          problems.push(`${u.uid} has no track`)
          continue
        }
        for (let i = 0; i < track.length; i++) {
          const k = track[i]!
          if (k.y < -0.01 || k.y > FIELD_WIDTH + 0.01 || k.x < -10.01 || k.x > 110.01) problems.push(`${u.uid} out of bounds at ${k.t}`)
          if (i > 0 && k.t < track[i - 1]!.t) problems.push(`${u.uid} time reversal`)
        }
      }
      for (let i = 1; i < p.ball.length; i++) if (p.ball[i]!.t < p.ball[i - 1]!.t - 1e-6) problems.push(`ball time reversal: ${p.why}`)
    }
    expect(problems.slice(0, 5)).toEqual([])
  })

  it('actions are ordered, end with a whistle, include a terminal event, and reference real actors', () => {
    const problems: string[] = []
    for (const p of PLAYS) {
      for (let i = 1; i < p.actions.length; i++) if (p.actions[i]!.t < p.actions[i - 1]!.t) problems.push(`unordered: ${p.why}`)
      if (p.actions.at(-1)?.kind !== 'whistle') problems.push(`no whistle: ${p.why}`)
      if (!p.actions.some((a) => TERMINAL.has(a.kind))) problems.push(`no terminal: ${p.why}`)
      const uids = new Set(p.units.map((u) => u.uid))
      for (const a of p.actions) for (const id of a.actors) if (!uids.has(id)) problems.push(`${a.kind} unknown actor ${id}`)
      if (!(p.duration > 0) || p.why.length < 10) problems.push(`bad duration/why: ${p.why}`)
    }
    expect(problems.slice(0, 5)).toEqual([])
  })

  it('the ball stays with whoever caught, took or recovered it until the play ends', () => {
    const problems: string[] = []
    for (const p of PLAYS) {
      for (const a of p.actions) {
        if (!['catch', 'int', 'handoff'].includes(a.kind)) continue
        const taker = a.kind === 'handoff' ? a.actors[1] : a.actors[0]
        const end = p.actions.find((x) => x.t > a.t && ['tackle', 'td', 'fumble', 'whistle'].includes(x.kind))!.t
        for (let t = a.t + 0.02; t < end; t += 0.1) {
          const h = ballHolder(p.ball, t)
          if (h !== taker) {
            problems.push(`${a.kind} by ${taker} but ball held by ${h} at ${t.toFixed(2)}: ${p.why}`)
            break
          }
        }
      }
      const td = p.actions.find((a) => a.kind === 'td')
      if (td && ballHolder(p.ball, td.t) !== td.actors[0]) problems.push(`scorer not holding the ball: ${p.why}`)
    }
    expect(problems.slice(0, 5)).toEqual([])
  })

  it('dives go at the ball carrier, and a made dive is the tackle', () => {
    let dives = 0
    let made = 0
    for (let s = 0; s < 300; s++) {
      const roster = [...ids].sort((x, y) => ((x.charCodeAt(1) * 31 + y.length * s) % 7) - ((y.charCodeAt(1) * 31 + x.length * s) % 7))
      const off = team(`O${s}`, roster.slice(0, 15), 4 + (s % 4))
      const def = team(`D${s}`, roster.slice(15, 30), 4 + ((s >> 2) % 4))
      for (const p of runSeries({ seed: 9_000 + s, offenseCoach: off, defenseCoach: def }).plays) {
        for (const a of p.actions.filter((x) => x.kind === 'dive')) {
          dives++
          expect(ballHolder(p.ball, a.t - 0.01)).toBe(a.actors[1])
          const tackle = p.actions.find((x) => x.kind === 'tackle' && x.t === a.t && x.actors[0] === a.actors[0])
          if (tackle) {
            made++
            expect(tackle.actors).toEqual(a.actors)
            expect(buildActionIndex(p).get(a.actors[0]!)!.map((w) => w.clip)).toContain('dive')
            expect(buildActionIndex(p).get(a.actors[0]!)!.map((w) => w.clip)).not.toContain('tackle')
          }
        }
      }
    }
    // Rare, and they can miss.
    expect(dives).toBeGreaterThan(5)
    expect(made).toBeGreaterThan(0)
    expect(made).toBeLessThan(dives)
  })

  it('divers and tacklers never close faster than they can run (a dive adds a short lunge)', () => {
    const problems: string[] = []
    for (const p of PLAYS) {
      for (const a of p.actions) {
        if (a.kind !== 'dive' && a.kind !== 'tackle') continue
        const u = p.units.find((x) => x.uid === a.actors[0])!
        const top = runSpeed(u.ratings.speed)
        const tr = p.tracks[u.uid]!
        for (let i = 1; i < tr.length; i++) {
          const k0 = tr[i - 1]!
          const k1 = tr[i]!
          if (k1.t < a.t - 1.2 || k0.t > a.t || k1.t - k0.t < 1e-6) continue
          const v = Math.hypot(k1.x - k0.x, k1.y - k0.y) / (k1.t - k0.t)
          if (v > top * 1.4) problems.push(`${a.kind} by ${u.uid} at ${v.toFixed(1)} yd/s (top ${top.toFixed(1)}): ${p.why}`)
        }
      }
    }
    expect(problems.slice(0, 5)).toEqual([])
  })

  it('touchdowns end in the end zone and sacks lose yards', () => {
    for (const p of PLAYS) {
      if (p.touchdown && !p.interception) expect(p.startState.fieldPosition + p.yards).toBeGreaterThanOrEqual(100)
      if (p.sack && !p.fumble) expect(p.yards).toBeLessThanOrEqual(0)
    }
  })

  it('an offense facing an empty (walk-on) defense gains more than against a full one', () => {
    const mean = (def: CoachState) => {
      let y = 0
      let n = 0
      for (const oc of OFF_CALLS) {
        for (let s = 0; s < 12; s++) {
          for (const p of runSeries({ seed: s * 17 + 3, offenseCoach: { ...A, offensePlayCallId: oc.id }, defenseCoach: def }).plays) {
            if (p.fgAttempt) continue
            y += p.yards
            n++
          }
        }
      }
      return y / n
    }
    expect(mean(EMPTY)).toBeGreaterThan(mean(B) + 1)
  })

  it('adaptive diagram draws the call over the real board, with walk-ons filling gaps', () => {
    const off = buildPlayDiagram(A, 'offense', 'call_four_verts')
    expect(off.players.length).toBeGreaterThanOrEqual(6)
    expect(off.marks.filter((m) => m.kind === 'route' && m.label === 'Go').length).toBeGreaterThanOrEqual(1)
    const empty = buildPlayDiagram(EMPTY, 'offense', 'call_inside_zone')
    expect(empty.players.every((p) => p.walkOn)).toBe(true)
    expect(empty.marks.some((m) => m.kind === 'run')).toBe(true)
    const def = buildPlayDiagram(B, 'defense', 'call_cover3')
    expect(def.marks.some((m) => m.kind === 'zone' && m.zone === 'deep')).toBe(true)
    expect(buildPlayDiagram(B, 'defense', 'call_blitz_arena').marks.some((m) => m.kind === 'rush' && m.blitz)).toBe(true)
  })

  it('series stay within the snap cap and scoring rules', () => {
    for (let s = 0; s < 40; s++) {
      const r = runSeries({ seed: s, offenseCoach: A, defenseCoach: B })
      expect(r.plays.length).toBeLessThanOrEqual(7)
      expect([0, 3, 7]).toContain(r.offensePoints)
      expect([0, 2, 6]).toContain(r.defensePoints)
    }
  })
})
