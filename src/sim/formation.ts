import { RULES } from '../data/rules.fixture.ts'
import { isValidHex, sameHex } from './hex.ts'
import { boardSizeForLevel } from './leveling.ts'
import type { AthleteInstance, BoardState, CoachState, Hex, Side } from './types.ts'

export function createEmptyBoard(): BoardState {
  return { roster: [], offense: {}, defense: {} }
}

export function isPlaced(board: BoardState, instanceId: string): boolean {
  return instanceId in board.offense || instanceId in board.defense
}

/** Bench = owned athletes not placed on either board. */
export function benchOf(board: BoardState): AthleteInstance[] {
  return board.roster.filter((r) => !isPlaced(board, r.instanceId))
}

export function placedCount(board: BoardState, side: Side): number {
  return Object.keys(board[side]).length
}

export function instanceAt(board: BoardState, side: Side, hex: Hex): string | null {
  for (const [id, h] of Object.entries(board[side])) {
    if (sameHex(h, hex)) return id
  }
  return null
}

export function findInstance(board: BoardState, instanceId: string): AthleteInstance | undefined {
  return board.roster.find((r) => r.instanceId === instanceId)
}

export function placedInstances(board: BoardState, side: Side): { inst: AthleteInstance; hex: Hex }[] {
  const out: { inst: AthleteInstance; hex: Hex }[] = []
  for (const inst of board.roster) {
    const hex = board[side][inst.instanceId]
    if (hex) out.push({ inst, hex })
  }
  return out
}

export type PlacementError = 'not_in_roster' | 'invalid_hex' | 'board_full' | 'bench_full' | 'not_placed'

/**
 * Place (or move) an athlete onto a hex. Two-way: the same athlete may also sit on the other side's board.
 * Dropping onto an occupied hex swaps: a moving athlete trades hexes, a bench athlete sends the occupant off this board.
 */
export function placeOnHex(coach: CoachState, side: Side, instanceId: string, hex: Hex): CoachState | { error: PlacementError } {
  if (!findInstance(coach.board, instanceId)) return { error: 'not_in_roster' }
  if (!isValidHex(hex)) return { error: 'invalid_hex' }

  const sideMap = { ...coach.board[side] }
  const current = sideMap[instanceId]
  const occupant = instanceAt(coach.board, side, hex)

  if (occupant === instanceId) return coach

  if (current) {
    if (occupant) sideMap[occupant] = current
    sideMap[instanceId] = { ...hex }
    return { ...coach, board: { ...coach.board, [side]: sideMap } }
  }

  if (occupant) {
    delete sideMap[occupant]
  } else if (Object.keys(sideMap).length >= boardSizeForLevel(coach.level)) {
    return { error: 'board_full' }
  }
  sideMap[instanceId] = { ...hex }
  const next: CoachState = { ...coach, board: { ...coach.board, [side]: sideMap } }
  if (occupant && benchOf(next.board).length > RULES.benchSize) return { error: 'bench_full' }
  return next
}

/** Take an athlete off one side's board. They return to the bench unless they still play the other side. */
export function removeFromSide(coach: CoachState, side: Side, instanceId: string): CoachState | { error: PlacementError } {
  if (!(instanceId in coach.board[side])) return { error: 'not_placed' }
  const sideMap = { ...coach.board[side] }
  delete sideMap[instanceId]
  const next: CoachState = { ...coach, board: { ...coach.board, [side]: sideMap } }
  if (benchOf(next.board).length > RULES.benchSize) return { error: 'bench_full' }
  return next
}

export function validateBoard(coach: CoachState): boolean {
  const cap = boardSizeForLevel(coach.level)
  const ids = new Set(coach.board.roster.map((r) => r.instanceId))
  if (ids.size !== coach.board.roster.length) return false
  for (const side of ['offense', 'defense'] as const) {
    const entries = Object.entries(coach.board[side])
    if (entries.length > cap) return false
    const seen = new Set<string>()
    for (const [id, hex] of entries) {
      if (!ids.has(id) || !isValidHex(hex)) return false
      const key = `${hex.col},${hex.row}`
      if (seen.has(key)) return false
      seen.add(key)
    }
  }
  return benchOf(coach.board).length <= RULES.benchSize
}
