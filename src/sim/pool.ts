import { ATHLETES } from '../data/athletes.ts'
import { RULES } from '../data/rules.fixture.ts'
import type { PoolState } from './types.ts'

export function createInitialPool(): PoolState {
  const pool: PoolState = {}
  for (const athlete of ATHLETES) {
    const copies = RULES.poolCopiesByCost[athlete.cost] ?? 10
    const key = athlete.id
    pool[key] = (pool[key] ?? 0) + copies
  }
  return pool
}

export function poolAvailable(pool: PoolState, athleteDefinitionId: string): number {
  return pool[athleteDefinitionId] ?? 0
}

export function canBuyFromPool(pool: PoolState, athleteDefinitionId: string): boolean {
  return poolAvailable(pool, athleteDefinitionId) > 0
}

export function buyFromPool(pool: PoolState, athleteDefinitionId: string): PoolState {
  const available = poolAvailable(pool, athleteDefinitionId)
  if (available <= 0) {
    throw new Error(`Cannot buy ${athleteDefinitionId}: pool empty`)
  }
  return { ...pool, [athleteDefinitionId]: available - 1 }
}

export function sellToPool(pool: PoolState, athleteDefinitionId: string): PoolState {
  return { ...pool, [athleteDefinitionId]: (pool[athleteDefinitionId] ?? 0) + 1 }
}

export function assertPoolNonNegative(pool: PoolState): void {
  for (const [id, count] of Object.entries(pool)) {
    if (count < 0) throw new Error(`Pool negative for ${id}: ${count}`)
  }
}