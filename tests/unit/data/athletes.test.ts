import { describe, expect, it } from 'vitest'
import { ATHLETES } from '../../../src/data/athletes.ts'
import { RULES } from '../../../src/data/rules.fixture.ts'

const POSITIONS = new Set(['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'CB', 'S', 'NB', 'K'])

describe('athlete data', () => {
  it('meets MVP size and schema', () => {
    expect(ATHLETES.length).toBeGreaterThanOrEqual(RULES.athleteCountBounds.min)
    expect(ATHLETES.length).toBeLessThanOrEqual(RULES.athleteCountBounds.max)
    const ids = new Set<string>()
    const arts = new Set<string>()
    for (const a of ATHLETES) {
      expect(ids.has(a.id)).toBe(false)
      ids.add(a.id)
      expect(arts.has(a.artId)).toBe(false)
      arts.add(a.artId)
      expect(a.artId).toMatch(/^[a-z0-9_]+$/)
      expect(POSITIONS.has(a.primaryPosition)).toBe(true)
      expect(a.cost).toBeGreaterThanOrEqual(1)
      expect(a.cost).toBeLessThanOrEqual(5)
      expect(a.starScaling).toBeGreaterThan(0)
      for (const key of Object.keys(a.ratings) as (keyof typeof a.ratings)[]) {
        expect(a.ratings[key]).toBeGreaterThanOrEqual(0)
        expect(a.ratings[key]).toBeLessThanOrEqual(100)
      }
    }
  })
})