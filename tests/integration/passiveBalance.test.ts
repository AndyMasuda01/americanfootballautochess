import { describe, expect, it } from 'vitest'
import { measurePassiveBalance } from '../../src/ai/passiveBalance.ts'

// A small, deterministic sample: catches a passive that is wildly over- or under-tuned. The full report
// (`npm run balance:passives`) uses 600+ matches and the passives sit within about ±0.25 placements.
describe('passive balance', () => {
  it('no passive swings average placement by more than ~0.8 against its offer group', { timeout: 120_000 }, () => {
    const report = measurePassiveBalance(80)
    for (const row of report.rows) {
      expect(row.picks, row.name).toBeGreaterThan(20)
      expect(Math.abs(row.delta), `${row.name} delta ${row.delta}`).toBeLessThan(0.8)
    }
  })
})
