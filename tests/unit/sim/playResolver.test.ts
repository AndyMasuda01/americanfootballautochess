import { describe, expect, it } from 'vitest'
import { buildTimeline } from '../../../src/arena/choreo.ts'
import { sampleBall } from '../../../src/arena/trackSample.ts'
import { runSeries } from '../../../src/sim/drive.ts'
import { FIELD_CENTER_Y, GOAL_POST, runSpeed } from '../../../src/sim/field.ts'
import { ATHLETE_BY_ID } from '../../../src/data/athletes.ts'
import { effectiveRatings } from '../../../src/sim/lineup.ts'
import { breakTackleChance, meshPace, pickQb, resolvePlay, RETRY_COOLDOWN } from '../../../src/sim/playResolver.ts'
import { IDS, playInput, team } from './fixtures.ts'

const A = team('A', IDS.slice(0, 16))
const B = team('B', IDS.slice(12, 28))
const STARS = team('S', ['qb_mason', 'wr_zeke', 'wr_ace', 'wr_rex', 'te_brock', 'ol_titan', 'ol_ria', 'ol_gus', 'rb_kane'])
const EMPTY = team('E', [], 1)

describe('play resolver', () => {
  it('emits presentation phases in time order with a caption', () => {
    const res = resolvePlay(playInput(A, B, 'call_mesh', 'call_cover3', 99))
    const phases = res.events.filter((e) => e.phase).map((e) => e.phase)
    for (const p of ['preSnap', 'snap', 'climax', 'result']) expect(phases).toContain(p)
    for (let i = 1; i < res.events.length; i++) expect(res.events[i]!.t).toBeGreaterThanOrEqual(res.events[i - 1]!.t)
    expect(res.why.length).toBeGreaterThan(0)
    expect(res.startState.fieldPosition).toBe(25)
  })

  it('a star passing attack out-gains an all walk-on offense against the same zone', () => {
    const mean = (off: typeof A) => {
      let y = 0
      for (let s = 0; s < 60; s++) y += resolvePlay(playInput(off, B, 'call_four_verts', 'call_soft_zone', 77_001 + s)).yards
      return y / 60
    }
    expect(mean(STARS)).toBeGreaterThan(mean(EMPTY))
  })

  it('a missed tackle starts the chase at once, and the same defender cannot tackle again until the cooldown', () => {
    const nearest = (track: { t: number; x: number; y: number }[], t: number) =>
      track.reduce((best, p) => (Math.abs(p.t - t) < Math.abs(best.t - t) ? p : best))
    let again = 0
    for (let s = 0; s < 80; s++) {
      const res = resolvePlay(playInput(A, B, 'call_inside_zone', 'call_blitz_arena', 4_000 + s))
      const byDefender = new Map<string, number[]>()
      for (const a of res.actions) {
        if (a.kind !== 'juke' && a.kind !== 'dive' && a.kind !== 'tackle') continue
        const defender = a.kind === 'juke' ? a.actors[1] : a.actors[0]
        if (!defender) continue
        const times = byDefender.get(defender) ?? []
        times.push(a.t)
        byDefender.set(defender, times)
      }
      for (const [uid, times] of byDefender) {
        if (times.length < 2 || times[1]! <= times[0]! + 0.2) continue
        expect(times[1]!).toBeGreaterThanOrEqual(times[0]! + RETRY_COOLDOWN - 0.02)
        const track = res.tracks[uid] ?? []
        const atMiss = nearest(track, times[0]!)
        const soon = nearest(track, times[0]! + 0.2)
        expect(Math.hypot(soon.x - atMiss.x, soon.y - atMiss.y)).toBeGreaterThan(0.2)
        const carrier = res.actions.find((a) => a.kind === 'juke' && a.t === times[0] && a.actors[1] === uid)?.actors[0]
        const ball = carrier ? nearest(res.tracks[carrier] ?? [], times[1]!) : null
        const atTackle = nearest(track, times[1]!)
        if (ball) expect(Math.hypot(atTackle.x - ball.x, atTackle.y - ball.y)).toBeLessThan(2.2)
        again++
      }
    }
    expect(again).toBeGreaterThan(0)
  })

  it('a missed dive stays down where he landed', () => {
    let missed = 0
    for (let s = 0; s < 80 && missed < 1; s++) {
      const roster = [...IDS].sort((x, y) => ((x.charCodeAt(1) * 31 + y.length * s) % 7) - ((y.charCodeAt(1) * 31 + x.length * s) % 7))
      const off = team('O', roster.slice(0, 15), 4 + (s % 4))
      const def = team('D', roster.slice(15, 30), 4 + ((s >> 2) % 4))
      for (const res of runSeries({ seed: 9_000 + s, offenseCoach: off, defenseCoach: def }).plays) {
        for (const a of res.actions) {
          if (a.kind !== 'dive') continue
          const made = res.actions.some((x) => x.kind === 'tackle' && x.t === a.t && x.actors[0] === a.actors[0])
          if (made) continue
          const after = (res.tracks[a.actors[0]!] ?? []).filter((p) => p.t >= a.t + 0.45)
          if (after.length < 2) continue
          missed++
          const landed = after[0]!
          for (const p of after) expect(Math.hypot(p.x - landed.x, p.y - landed.y)).toBeLessThan(0.4)
        }
      }
    }
    expect(missed).toBeGreaterThan(0)
  })

  it('a handoff waits until the quarterback and the back meet, and a wider split takes longer', () => {
    const setup = (qbCol: number) => {
      const input = playInput(A, B, 'call_inside_zone', 'call_cover3', 12)
      const qb = pickQb(input.offense)
      const back = input.offense.find((u) => u.role === 'BACK' && u.uid !== qb.uid)
      expect(back).toBeTruthy()
      qb.hex = { col: qbCol, row: 1 }
      back!.hex = { col: 6, row: 2 }
      return { input, qb, back: back! }
    }
    const nearest = (track: { t: number; x: number; y: number }[], t: number) =>
      track.reduce((best, p) => (Math.abs(p.t - t) < Math.abs(best.t - t) ? p : best))
    const close = setup(5)
    const far = setup(0)
    const closeRes = resolvePlay(close.input)
    const farRes = resolvePlay(far.input)
    const closeHand = closeRes.actions.find((a) => a.kind === 'handoff')!
    const farHand = farRes.actions.find((a) => a.kind === 'handoff')!
    expect(closeHand).toBeTruthy()
    expect(farHand).toBeTruthy()
    expect(farHand.t).toBeGreaterThan(closeHand.t + 0.5)
    for (const [res, hand, qb, back] of [
      [closeRes, closeHand, close.qb, close.back],
      [farRes, farHand, far.qb, far.back],
    ] as const) {
      const q = nearest(res.tracks[qb.uid] ?? [], hand.t)
      const b = nearest(res.tracks[back.uid] ?? [], hand.t)
      expect(Math.hypot(q.x - b.x, q.y - b.y)).toBeLessThan(2.5)
      expect(Math.hypot(b.x - hand.x, b.y - hand.y)).toBeLessThan(2.5)
    }
    const q0 = (farRes.tracks[far.qb.uid] ?? [])[0]!
    const b0 = (farRes.tracks[far.back.uid] ?? [])[0]!
    const qAt = nearest(farRes.tracks[far.qb.uid] ?? [], farHand.t)
    const bAt = nearest(farRes.tracks[far.back.uid] ?? [], farHand.t)
    const qRun = Math.hypot(qAt.x - q0.x, qAt.y - q0.y)
    const bRun = Math.hypot(bAt.x - b0.x, bAt.y - b0.y)
    const share = meshPace(far.qb.ratings.speed) / meshPace(far.back.ratings.speed)
    expect(qRun).toBeGreaterThan(4)
    expect(qRun).toBeGreaterThan(bRun * share * 0.5)
    const jukeAt = farRes.actions.find((a) => a.kind === 'juke' && a.actors.includes(far.back.uid))?.t ?? Infinity
    const straight = (farRes.tracks[far.back.uid] ?? []).filter((p) => p.t >= farHand.t && p.t < Math.min(farHand.t + 0.6, jukeAt))
    expect(straight.length).toBeGreaterThan(0)
    for (const p of straight) expect(Math.abs(p.y - farHand.y)).toBeLessThan(1.25)
    const fast: string[] = []
    for (const u of farRes.units) {
      const top = runSpeed(u.ratings.speed)
      const tr = farRes.tracks[u.uid] ?? []
      for (let i = 1; i < tr.length; i++) {
        const k0 = tr[i - 1]!
        const k1 = tr[i]!
        if (k1.t - k0.t < 1e-6) continue
        const v = Math.hypot(k1.x - k0.x, k1.y - k0.y) / (k1.t - k0.t)
        if (v > top * 1.4) fast.push(`${u.uid} ${u.role} ${v.toFixed(2)}/${top.toFixed(2)} t ${k0.t}-${k1.t}`)
      }
    }
    expect(fast).toEqual([])
  })

  it('a starred-up Juice breaks fewer tackles than a higher-rarity back', () => {
    const tackleOf = (id: string, stars: 1 | 2 | 3) => {
      const r = effectiveRatings(ATHLETE_BY_ID[id]!, stars, 'BOX').ratings
      return 0.5 * (r.power / 100) + 0.25 * (r.speed / 100) + 0.25 * (r.vision / 100)
    }
    const breakOf = (id: string, stars: 1 | 2 | 3, tackle: number) => {
      const r = effectiveRatings(ATHLETE_BY_ID[id]!, stars, 'BACK').ratings
      const elusive = 0.45 * (r.speed / 100) + 0.3 * (r.power / 100) + 0.25 * (r.vision / 100)
      return breakTackleChance(elusive, tackle, false)
    }
    const lb = tackleOf('lb_ash', 1)
    const juice2 = breakOf('rb_june', 2, lb)
    const juice3 = breakOf('rb_june', 3, lb)
    expect(juice2).toBeLessThan(0.36)
    expect(juice3).toBeGreaterThan(juice2)
    expect(juice3).toBeLessThan(0.46)
    expect(breakOf('rb_otis', 2, lb)).toBeGreaterThan(juice3)
    expect(breakOf('rb_kane', 2, lb)).toBeGreaterThan(juice3 + 0.08)
    expect(breakOf('rb_kane', 1, lb)).toBeGreaterThan(breakOf('rb_june', 1, lb))
  })

  it('a draw takes off straight ahead from where the quarterback secures the ball', () => {
    const input = playInput(A, B, 'call_qb_draw', 'call_cover3', 12)
    const qb = pickQb(input.offense)
    qb.hex = { col: 0, row: 1 }
    const res = resolvePlay(input)
    const fake = res.actions.find((a) => a.kind === 'fake' && a.actors.includes(qb.uid))
    expect(fake).toBeTruthy()
    expect(Math.abs(fake!.y - FIELD_CENTER_Y)).toBeGreaterThan(8)
    const jukeAt = res.actions.find((a) => a.kind === 'juke' && a.actors.includes(qb.uid))?.t ?? Infinity
    const straight = (res.tracks[qb.uid] ?? []).filter((p) => p.t >= fake!.t + 0.35 && p.t < Math.min(fake!.t + 0.9, jukeAt))
    expect(straight.length).toBeGreaterThan(0)
    for (const p of straight) expect(Math.abs(p.y - fake!.y)).toBeLessThan(1.25)
  })

  it('on a draw the back steps up into the man who can reach the quarterback', () => {
    const nearest = (track: { t: number; x: number; y: number }[], t: number) =>
      track.reduce((best, p) => (Math.abs(p.t - t) < Math.abs(best.t - t) ? p : best))
    let engaged = 0
    const plays = 24
    for (let s = 0; s < plays; s++) {
      const input = playInput(A, B, 'call_qb_draw', 'call_blitz_arena', 3_300 + s)
      const res = resolvePlay(input)
      const qb = pickQb(input.offense)
      const back = input.offense.find((u) => u.role === 'BACK' && u.uid !== qb.uid)!
      const threats = input.defense.filter((d) => d.role === 'FRONT' || d.role === 'BOX' || d.role === 'NICKEL')
      const track = res.tracks[back.uid] ?? []
      const start = track[0]!
      let startGap = Infinity
      let closest = Infinity
      let atT = 0
      for (const d of threats) {
        const t0 = (res.tracks[d.uid] ?? [])[0]
        if (t0) startGap = Math.min(startGap, Math.hypot(start.x - t0.x, start.y - t0.y))
      }
      for (const p of track) {
        if (p.t > 2) break
        for (const d of threats) {
          const at = nearest(res.tracks[d.uid] ?? [], p.t)
          const gap = Math.hypot(p.x - at.x, p.y - at.y)
          if (gap < closest) {
            closest = gap
            atT = p.t
          }
        }
      }
      const steppedUp = nearest(track, atT).x > (res.tracks[qb.uid] ?? [])[0]!.x - 0.4
      if (closest < 3 && closest < startGap - 1 && steppedUp) engaged++
    }
    expect(engaged).toBeGreaterThan(plays * 0.6)
  })

  it('a play-action fake waits for the back to reach the quarterback', () => {
    const setup = (backCol: number) => {
      const input = playInput(A, B, 'call_play_action_shot', 'call_cover3', 21)
      const qb = pickQb(input.offense)
      const back = input.offense.find((u) => u.role === 'BACK' && u.uid !== qb.uid)
      expect(back).toBeTruthy()
      qb.hex = { col: 1, row: 1 }
      back!.hex = { col: backCol, row: 2 }
      return { input, qb, back: back! }
    }
    const nearest = (track: { t: number; x: number; y: number }[], t: number) =>
      track.reduce((best, p) => (Math.abs(p.t - t) < Math.abs(best.t - t) ? p : best))
    const close = setup(2)
    const far = setup(6)
    const closeFake = resolvePlay(close.input).actions.find((a) => a.kind === 'fake')!
    const farRes = resolvePlay(far.input)
    const farFake = farRes.actions.find((a) => a.kind === 'fake')!
    expect(farFake.t).toBeGreaterThan(closeFake.t + 0.35)
    const q = nearest(farRes.tracks[far.qb.uid] ?? [], farFake.t)
    const b = nearest(farRes.tracks[far.back.uid] ?? [], farFake.t)
    expect(Math.hypot(q.x - farFake.x, q.y - farFake.y)).toBeLessThan(2.5)
    expect(Math.hypot(b.x - farFake.x, b.y - farFake.y)).toBeLessThan(2.5)
  })

  it('a man defender closes at his own speed, even from across the field', () => {
    const input = playInput(A, B, 'call_four_verts', 'call_man_double', 3)
    const corners = input.defense.filter((u) => u.role === 'CORNER')
    expect(corners.length).toBeGreaterThan(0)
    for (const c of corners) c.hex = { col: 1, row: 0 }
    for (const u of input.offense) {
      if (u.role === 'WIDE' || u.role === 'SLOT' || u.role === 'BACK') u.hex = { col: 4, row: 0 }
    }
    const res = resolvePlay(input)
    const fast: string[] = []
    let crossed = false
    for (const corner of corners) {
      const top = runSpeed(corner.ratings.speed)
      const tr = res.tracks[corner.uid] ?? []
      const start = tr[0]
      const later = tr.find((p) => p.t >= 2)
      if (start && later && Math.hypot(later.x - start.x, later.y - start.y) > 5) crossed = true
      for (let i = 1; i < tr.length; i++) {
        const k0 = tr[i - 1]!
        const k1 = tr[i]!
        if (k1.t > 2.5 || k1.t - k0.t < 1e-6) continue
        const v = Math.hypot(k1.x - k0.x, k1.y - k0.y) / (k1.t - k0.t)
        if (v > top + 0.05) fast.push(`${corner.uid} ${v.toFixed(2)}/${top.toFixed(2)} t ${k0.t}-${k1.t}`)
      }
    }
    expect(crossed).toBe(true)
    expect(fast).toEqual([])
  })

  it('a good kick goes through the uprights and a miss falls outside them', () => {
    const ballR = 0.26
    const paintedOuter = GOAL_POST.halfWidth + GOAL_POST.poleOutset + GOAL_POST.poleRadius
    const problems: string[] = []
    for (const fieldPosition of [58, 75, 92, 100]) {
      for (let s = 0; s < 12; s++) {
        const base = playInput(A, B, 'call_mesh', 'call_cover3', 9_000 + s + fieldPosition * 20)
        const res = resolvePlay({ ...base, mode: 'fg', playState: { ...base.playState, fieldPosition } })
        const kick = res.actions.find((a) => a.kind === 'kick')
        if (!kick) {
          problems.push(`no kick from ${fieldPosition}`)
          continue
        }
        const endT = res.ball.at(-1)!.t
        const times = [kick.t]
        for (let t = kick.t + 0.02; t < endT; t += 0.02) times.push(t)
        times.push(endT)
        let prev = sampleBall(res.ball, kick.t)
        let crossing: { y: number; z: number } | null = null
        for (const t of times) {
          const b = sampleBall(res.ball, t)
          if (prev.x < GOAL_POST.x && b.x >= GOAL_POST.x) {
            const u = (GOAL_POST.x - prev.x) / (b.x - prev.x)
            crossing = { y: prev.y + (b.y - prev.y) * u, z: prev.z + (b.z - prev.z) * u }
            break
          }
          prev = b
        }
        if (!crossing) {
          problems.push(`kick never reaches the posts from ${fieldPosition}`)
          continue
        }
        const offset = Math.abs(crossing.y - FIELD_CENTER_Y)
        if (res.fgMade) {
          if (offset + ballR >= GOAL_POST.halfWidth) problems.push(`make clips an upright (${offset.toFixed(2)} yd) from ${fieldPosition}`)
          if (crossing.z <= GOAL_POST.crossbar + ballR) problems.push(`make is under the crossbar (${crossing.z.toFixed(2)}) from ${fieldPosition}`)
        } else if (offset - 0.42 <= paintedOuter + 1) {
          problems.push(`miss clips the upright (${offset.toFixed(2)} yd) from ${fieldPosition}`)
        }
        const landed = sampleBall(res.ball, endT)
        const landedOff = Math.abs(landed.y - FIELD_CENTER_Y)
        if (res.fgMade && landedOff + ballR >= GOAL_POST.halfWidth) problems.push(`make lands outside from ${fieldPosition}`)
        if (!res.fgMade && landedOff - 0.42 <= paintedOuter) problems.push(`miss lands inside from ${fieldPosition}`)
        if (res.fgMade) {
          const last = res.ball.at(-1)!
          const fg = res.actions.find((a) => a.kind === 'fg')
          if (last.x < GOAL_POST.x + 1) problems.push(`make cuts before the ball is through the posts from ${fieldPosition}`)
          if (!fg || last.t < fg.t + 0.15) problems.push(`make does not show the ball going through from ${fieldPosition}`)
          if (res.duration > last.t + 0.05) problems.push(`make stays live after the ball has gone through from ${fieldPosition}`)
          const tl = buildTimeline(res, { firstPlay: false, replays: true, reducedMotion: false })
          const names = tl.segments.map((s) => s.name)
          if (names.includes('whistle') || names.includes('celebrate')) problems.push(`make lingers before the replay from ${fieldPosition}`)
          if (names.at(-1) !== 'replay') problems.push(`make does not cut to the replay from ${fieldPosition}`)
          const replay = tl.replays[0]
          if (replay && fg && replay.to < fg.t + 0.15) problems.push(`replay cuts before the ball is through from ${fieldPosition}`)
        }
      }
    }
    expect(problems).toEqual([])
  })

  it('field goal mode only produces a kick', () => {
    const input = { ...playInput(A, B, 'call_mesh', 'call_cover3', 5), mode: 'fg' as const, playState: { down: 4, yardsToGo: 8, fieldPosition: 80, playNumber: 3 } }
    const res = resolvePlay(input)
    expect(res.fgAttempt).toBe(true)
    expect(res.touchdown).toBe(false)
    expect(res.actions.some((a) => a.kind === 'fg' || a.kind === 'fg_miss')).toBe(true)
  })
})
