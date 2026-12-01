import { describe, expect, it } from 'vitest'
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

  it('field goal mode only produces a kick', () => {
    const input = { ...playInput(A, B, 'call_mesh', 'call_cover3', 5), mode: 'fg' as const, playState: { down: 4, yardsToGo: 8, fieldPosition: 80, playNumber: 3 } }
    const res = resolvePlay(input)
    expect(res.fgAttempt).toBe(true)
    expect(res.touchdown).toBe(false)
    expect(res.actions.some((a) => a.kind === 'fg' || a.kind === 'fg_miss')).toBe(true)
  })
})
