import { describe, expect, it } from 'vitest'
import { pickSeriesCall, selectedCalls } from '../../../src/sim/calls.ts'
import { createCoach } from '../../../src/sim/match.ts'

describe('play call mix', () => {
  it('a coach with one call keeps that call on every snap', () => {
    const coach = createCoach('a', 'A')
    expect(selectedCalls(coach, 'offense')).toEqual(['call_mesh'])
    for (let i = 0; i < 8; i++) expect(pickSeriesCall(coach, 'offense', 3, i).id).toBe('call_mesh')
  })

  it('each snap draws from the calls left on, and the same snap repeats', () => {
    const coach = { ...createCoach('a', 'A'), offensePlayCallIds: ['call_mesh', 'call_inside_zone', 'call_four_verts'] }
    const seen = new Set<string>()
    const first: string[] = []
    for (let i = 0; i < 24; i++) {
      const id = pickSeriesCall(coach, 'offense', 11, i).id
      seen.add(id)
      first.push(id)
      expect(pickSeriesCall(coach, 'offense', 11, i).id).toBe(id)
    }
    expect([...seen].sort()).toEqual(['call_four_verts', 'call_inside_zone', 'call_mesh'])
    expect(new Set(first).size).toBeGreaterThan(1)
  })
})
