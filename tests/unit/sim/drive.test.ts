import { describe, expect, it } from 'vitest'
import { RULES } from '../../../src/data/rules.fixture.ts'
import { runSeries } from '../../../src/sim/drive.ts'
import { IDS, team } from './fixtures.ts'

const A = team('A', IDS.slice(0, 16))
const B = team('B', IDS.slice(12, 28))

describe('drive', () => {
  it('starts at own 25, respects the snap cap, and chains downs', () => {
    for (let s = 0; s < 30; s++) {
      const series = runSeries({ seed: 500 + s, offenseCoach: A, defenseCoach: B })
      expect(series.plays[0]!.startState.fieldPosition).toBe(RULES.seriesStartYardline)
      expect(series.plays.length).toBeLessThanOrEqual(RULES.maxPlaysPerSeries + 1)
      for (let i = 1; i < series.plays.length; i++) {
        const prev = series.plays[i - 1]!
        if (!series.plays[i]!.fgAttempt) expect(series.plays[i]!.startState).toEqual(prev.nextPlayState)
      }
    }
  })

  it('awards points only through the scoring rules', () => {
    for (let s = 0; s < 30; s++) {
      const r = runSeries({ seed: s, offenseCoach: A, defenseCoach: B })
      const last = r.plays.at(-1)!
      if (r.offensePoints === RULES.points.td) expect(last.touchdown).toBe(true)
      if (r.offensePoints === RULES.points.fg) expect(last.fgMade).toBe(true)
      if (r.defensePoints === RULES.points.defTd) {
        expect(last.interception).toBe(true)
        expect(last.touchdown).toBe(true)
      }
      if (last.interception && !last.touchdown) expect(r.defensePoints).toBe(0)
      if (r.defensePoints === RULES.points.safety) expect(last.safety).toBe(true)
    }
  })

  it('a picked pass can be tackled, and only a returned score is a pick six', () => {
    let tackled = 0
    let scored = 0
    for (let s = 0; s < 60; s++) {
      const series = runSeries({ seed: 8000 + s, offenseCoach: A, defenseCoach: B })
      for (const p of series.plays) {
        if (!p.interception) continue
        expect(p.turnover).toBe(true)
        expect(p.yards).toBe(0)
        if (p.touchdown) {
          scored++
          expect(p.actions.some((a) => a.kind === 'td')).toBe(true)
          expect(p.why).toContain('pick six')
        } else {
          tackled++
          expect(p.actions.some((a) => a.kind === 'tackle')).toBe(true)
          expect(p.why).not.toContain('pick six')
        }
      }
    }
    expect(tackled).toBeGreaterThan(0)
    expect(scored).toBeGreaterThan(0)
  })
})
