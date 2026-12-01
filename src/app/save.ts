import { dedupeRoster } from '../sim/formation.ts'
import { SAVE_VERSION, type MatchControllerState } from './matchController.ts'

const KEY = 'gridiron.save.v1'

export type SaveStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function store(): SaveStore | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

/** Saves are only written during prep, when the state is stable (no half-played combat). */
export function saveMatch(state: MatchControllerState, s: SaveStore | null = store(), now = Date.now()): void {
  if (!s || state.phase !== 'prep') return
  const remaining = state.prepEndsAt === null ? null : Math.max(0, state.prepEndsAt - now)
  s.setItem(KEY, JSON.stringify({ savedAt: now, remaining, state }))
}

export function loadMatch(s: SaveStore | null = store(), now = Date.now()): MatchControllerState | null {
  if (!s) return null
  const raw = s.getItem(KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as { remaining: number | null; state: MatchControllerState }
    if (parsed.state?.version !== SAVE_VERSION || !Array.isArray(parsed.state.match?.coaches)) return null
    const state = parsed.state
    const coaches = state.match.coaches.map((c) => {
      const board = dedupeRoster(c.board)
      return board === c.board ? c : { ...c, board }
    })
    return { ...state, match: { ...state.match, coaches }, prepEndsAt: parsed.remaining === null ? null : now + parsed.remaining }
  } catch {
    return null
  }
}

export function hasSave(s: SaveStore | null = store()): boolean {
  return loadMatch(s) !== null
}

export function clearSave(s: SaveStore | null = store()): void {
  s?.removeItem(KEY)
}
