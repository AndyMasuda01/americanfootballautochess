import { playbackCursor, type PlaybackCursor } from '../arena/choreo.ts'
import type { CombatState, CombatStep } from '../app/matchController.ts'

/** One human matchup, played at 1x for everyone in the lobby. */
export type WatchBout = {
  id: string
  aId: string
  bId: string
  aName: string
  bName: string
  /** Wall-clock length of both series at 1x, including replays and hit-stops. */
  durationMs: number
  combat: CombatState
}

export type WatchSel = {
  round: number
  id: string
  /** Your own matchup. Playback order is still side A, then side B, on every screen. */
  mine: boolean
  step: CombatStep
  playIndex: number
  pt: number
  gen: number
}

export function pairingId(aId: string, bId: string): string {
  return `${aId}|${bId}`
}

/** The human game with the most playback still ahead. Games under half a second are already over. */
export function liveBout<T extends { id: string; durationMs: number }>(bouts: T[], elapsedMs: number, skipId: string | null): T | null {
  let best: T | null = null
  let bestLeft = 0
  for (const bout of bouts) {
    if (bout.id === skipId) continue
    const left = bout.durationMs - elapsedMs
    if (left < 500) continue
    if (left > bestLeft) {
      best = bout
      bestLeft = left
    }
  }
  return best
}

export function cursorAt(combat: CombatState, elapsedMs: number): PlaybackCursor {
  return playbackCursor(combat.humanSeries, combat.opponentSeries, Math.max(0, elapsedMs) / 1000)
}

/**
 * First thing to put on screen when combat opens.
 * Your game and every other game use the same tape: side A on offense, then side B.
 */
export function openingWatch(round: number, combat: CombatState | null, bouts: WatchBout[], elapsedMs: number): WatchSel | null {
  if (combat) {
    const id = pairingId(combat.pairing.aId, combat.pairing.bId)
    const source = bouts.find((b) => b.id === id)?.combat ?? combat
    const cur = cursorAt(source, elapsedMs)
    if (cur.done) return { round, id, mine: true, step: 'human-offense', playIndex: 0, pt: 0, gen: 0 }
    return { round, id, mine: true, step: cur.step, playIndex: cur.playIndex, pt: cur.pt, gen: 0 }
  }
  const bout = liveBout(bouts, elapsedMs, null) ?? bouts[0]
  if (!bout) return null
  const cur = cursorAt(bout.combat, elapsedMs)
  if (cur.done) return { round, id: bout.id, mine: false, step: 'human-offense', playIndex: 0, pt: 0, gen: 0 }
  return { round, id: bout.id, mine: false, step: cur.step, playIndex: cur.playIndex, pt: cur.pt, gen: 0 }
}
