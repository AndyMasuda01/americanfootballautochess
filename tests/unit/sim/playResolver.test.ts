import { describe, expect, it } from 'vitest'
import { sampleBall } from '../../../src/arena/trackSample.ts'
import { FIELD_CENTER_Y, GOAL_POST } from '../../../src/sim/field.ts'
import { resolvePlay } from '../../../src/sim/playResolver.ts'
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

  it('a defender who missed gets another tackle once the runner is in front of him', () => {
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
      for (const times of byDefender.values()) {
        if (times.length >= 2 && times[1]! > times[0]! + 0.2) again++
      }
    }
    expect(again).toBeGreaterThan(0)
  })

  it('a good kick goes through the uprights and a miss falls outside them', () => {
    const ballR = 0.26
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
        let prev = sampleBall(res.ball, kick.t)
        let crossing: { y: number; z: number } | null = null
        for (let t = kick.t; t <= endT; t += 0.02) {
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
        } else if (offset - ballR <= GOAL_POST.halfWidth) {
          problems.push(`miss is inside the posts (${offset.toFixed(2)} yd) from ${fieldPosition}`)
        }
        const landed = sampleBall(res.ball, endT)
        const landedOff = Math.abs(landed.y - FIELD_CENTER_Y)
        if (res.fgMade && landedOff + ballR >= GOAL_POST.halfWidth) problems.push(`make lands outside from ${fieldPosition}`)
        if (!res.fgMade && landedOff - ballR <= GOAL_POST.halfWidth) problems.push(`miss lands inside from ${fieldPosition}`)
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
