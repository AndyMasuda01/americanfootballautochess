import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { runHeadlessMatch } from '../../src/ai/headlessMatch.ts'
import type { SchemeTag } from '../../src/sim/types.ts'

describe('balance smoke', () => {
  it('completes a short headless match', () => {
    const result = runHeadlessMatch({ seed: 1, coachCount: 4, maxRounds: 30 })
    expect(result.winnerId).toBeTruthy()
    expect(result.rounds).toBeGreaterThan(0)
  })
})

describe('balance batch', () => {
  it('writes win-rate stats with diversity gates (or smoke-scale batch)', () => {
    const matchCount = process.env.BALANCE_FULL === '1' ? 20 : 4
    const wins = new Map<string, number>()
    let completed = 0

    for (let i = 0; i < matchCount; i++) {
      const result = runHeadlessMatch({ seed: 100 + i, coachCount: 8, maxRounds: 80 })
      expect(result.winnerId).toBeTruthy()
      completed++
      const winner = result.coaches?.find((c: { id: string }) => c.id === result.winnerId)
      const tags: SchemeTag[] = winner?.focusSchemeTags ?? ['unknown' as SchemeTag]
      const key = tags[0] ?? 'unknown'
      wins.set(key, (wins.get(key) ?? 0) + 1)
    }

    const byScheme: Record<string, { wins: number; winRate: number }> = {}
    for (const [scheme, w] of wins) {
      byScheme[scheme] = { wins: w, winRate: w / completed }
    }

    const outDir = path.resolve('tests/output')
    fs.mkdirSync(outDir, { recursive: true })
    const stats = {
      matchCount: completed,
      byScheme,
      generatedAt: new Date().toISOString(),
      fullBatch: process.env.BALANCE_FULL === '1',
    }
    fs.writeFileSync(path.join(outDir, 'balance_stats.json'), JSON.stringify(stats, null, 2))

    if (process.env.BALANCE_FULL === '1') {
      const rates = Object.values(byScheme).map((s) => s.winRate)
      const above20 = rates.filter((r) => r >= 0.2).length
      const dominant = rates.some((r) => r >= 0.6)
      expect(above20).toBeGreaterThanOrEqual(2)
      expect(dominant).toBe(false)
    } else {
      expect(completed).toBe(matchCount)
      expect(Object.keys(byScheme).length).toBeGreaterThan(0)
    }
  })
})
