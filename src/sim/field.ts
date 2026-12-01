import { hexLateral } from './hex.ts'
import type { Hex, Side } from './types.ts'

/** Field is 100 yards between goal lines plus two 10-yard end zones, 53.3 yards wide. */
export const FIELD_WIDTH = 53.3
export const FIELD_CENTER_Y = FIELD_WIDTH / 2
export const FIELD_MIN_X = -10
export const FIELD_MAX_X = 110
export const GOAL_X = 100

/** Lateral offset (yards from the middle of the field) for each board column. */
const COLUMN_LATERAL = [-18, -9, -3.2, 0, 3.2, 9, 18]
const OFFENSE_ROW_DEPTH = [1, 4.5, 6.5, 8.5]
const DEFENSE_ROW_DEPTH = [1.2, 5, 8, 14]

export function lateralForColumn(colUnits: number): number {
  const c = Math.max(0, Math.min(COLUMN_LATERAL.length - 1, colUnits))
  const i = Math.floor(c)
  const f = c - i
  const a = COLUMN_LATERAL[i]!
  const b = COLUMN_LATERAL[Math.min(COLUMN_LATERAL.length - 1, i + 1)]!
  return a + (b - a) * f
}

/** Where a hex lines up on the field, given the line of scrimmage. Offense attacks +x. */
export function hexToField(side: Side, hex: Hex, losX: number): { x: number; y: number } {
  const lateral = lateralForColumn(hexLateral(hex))
  const depth = side === 'offense' ? OFFENSE_ROW_DEPTH[hex.row]! : DEFENSE_ROW_DEPTH[hex.row]!
  return {
    x: side === 'offense' ? losX - depth : losX + depth,
    // Defense faces the offense, so its left/right mirrors: column 0 lines up across from offense column 0.
    y: FIELD_CENTER_Y + lateral,
  }
}

export function clampToField(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.max(FIELD_MIN_X + 0.5, Math.min(FIELD_MAX_X - 0.5, x)),
    y: Math.max(0.6, Math.min(FIELD_WIDTH - 0.6, y)),
  }
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by)
}

/** Running speed in yards per second from a 0..100+ speed rating. */
export function runSpeed(speedRating: number): number {
  return 4.6 + 4.0 * Math.min(1.2, Math.max(0, speedRating) / 100)
}
