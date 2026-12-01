import { describe, expect, it } from 'vitest'
import { SCHEMES } from '../../../src/data/schemes.ts'
import { PLAY_CALLS } from '../../../src/data/playCalls.ts'

describe('schemes and play calls data', () => {
  it('schemes have ascending breakpoints', () => {
    for (const s of SCHEMES) {
      expect(s.breakpoints.length).toBeGreaterThanOrEqual(2)
      expect(s.description.length).toBeGreaterThan(0)
      for (let i = 1; i < s.breakpoints.length; i++) {
        expect(s.breakpoints[i]!.count).toBeGreaterThan(s.breakpoints[i - 1]!.count)
      }
    }
  })

  it('play calls define modifiers without NaN', () => {
    for (const c of PLAY_CALLS) {
      expect(c.description.length).toBeGreaterThan(0)
      for (const val of Object.values(c.modifiers)) {
        expect(Number.isFinite(val)).toBe(true)
      }
    }
  })
})