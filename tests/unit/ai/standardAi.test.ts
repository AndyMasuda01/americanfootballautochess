import { describe, expect, it } from 'vitest'
import { createInitialPool } from '../../../src/sim/pool.ts'
import { initShop } from '../../../src/sim/shop.ts'
import { createCoach } from '../../../src/sim/match.ts'
import { createEmptyBoard, validateBoard } from '../../../src/sim/formation.ts'
import { runPrepPhase } from '../../../src/ai/standardAi.ts'

describe('standard AI', () => {
  it('never ends prep with negative gold or invalid board', () => {
    const pool = createInitialPool()
    const coach = {
      ...createCoach('ai_test', 'AI'),
      gold: 15,
      board: createEmptyBoard(1),
      focusSchemeTags: ['air_raid', 'cover2'] as const,
    }
    const out = runPrepPhase({
      coach,
      pool,
      shop: initShop(pool, 1),
      prepSeed: 2024,
    })
    expect(out.coach.gold).toBeGreaterThanOrEqual(0)
    expect(validateBoard(out.coach)).toBe(true)
    for (const [, count] of Object.entries(out.pool)) {
      expect(count).toBeGreaterThanOrEqual(0)
    }
  })
})