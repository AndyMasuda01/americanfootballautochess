import { RULES } from '../data/rules.fixture.ts'
import { FIELD_CENTER_Y } from '../sim/field.ts'
import { BOARD_COLS, BOARD_ROWS } from '../sim/hex.ts'
import type { Hex } from '../sim/types.ts'

/**
 * World space: 1 unit = 1 yard. +X runs downfield toward the far goal (field x - 50), +Z runs across the field
 * (field y - center), +Y is up. The human always attacks +X when on offense.
 */
export function fieldToWorld(x: number, y: number): [number, number] {
  return [x - 50, y - FIELD_CENTER_Y]
}

/** Opponent series are mirrored so both teams attack toward the far end zone on screen. */
export function playToWorld(x: number, y: number): [number, number] {
  return fieldToWorld(x, y)
}

// ---------------------------------------------------------------------------
// Prep board: a regular hex grid on the 30, twenty yards back from midfield so the GFL shield stays upfield of the tiles.

export const HEX_RADIUS = 2.55
const HEX_W = Math.sqrt(3) * HEX_RADIUS
const HEX_ROW_STEP = 1.5 * HEX_RADIUS

/** Yards toward the near goal from the old midfield framing. The 50 is world x 0, so this lands the board on the 30. */
export const PREP_FIELD_SHIFT = -20

/** Board center in world space (rows extend toward the camera at -X). */
export const BOARD_ORIGIN: [number, number] = [2 + PREP_FIELD_SHIFT, 0]

/** Row 0 is the front (line of scrimmage side, far from the camera); row 3 is closest to the camera. */
export function hexToWorld(h: Hex): [number, number] {
  // ((row % 2) + 2) % 2 keeps row -1 odd. The line's upfield edge is drawn against that off-board row.
  const odd = ((h.row % 2) + 2) % 2 === 1 ? 0.5 : 0
  const x = BOARD_ORIGIN[0] - (h.row - (BOARD_ROWS - 1) / 2) * HEX_ROW_STEP
  const z = BOARD_ORIGIN[1] + (h.col + odd - (BOARD_COLS - 1) / 2 - 0.25) * HEX_W
  return [x, z]
}

export function nearestHex(x: number, z: number, maxDist = HEX_RADIUS * 1.05): Hex | null {
  let best: Hex | null = null
  let bestD = Infinity
  for (let row = 0; row < BOARD_ROWS; row++) {
    for (let col = 0; col < BOARD_COLS; col++) {
      const [hx, hz] = hexToWorld({ col, row })
      const d = Math.hypot(hx - x, hz - z)
      if (d < bestD) {
        bestD = d
        best = { col, row }
      }
    }
  }
  return bestD <= maxDist ? best : null
}

export const BENCH_SLOTS = RULES.benchSize
const BENCH_SPACING = 3.1

export function benchSlotToWorld(i: number): [number, number] {
  const x = BOARD_ORIGIN[0] - (BOARD_ROWS / 2) * HEX_ROW_STEP - 4.2
  const z = (i - (BENCH_SLOTS - 1) / 2) * BENCH_SPACING
  return [x, z]
}

/** 180° around the board center so a scouted team faces the camera, as they will in combat. */
export function mirrorBoardPoint(x: number, z: number): [number, number] {
  return [2 * BOARD_ORIGIN[0] - x, 2 * BOARD_ORIGIN[1] - z]
}

export function nearestBenchSlot(x: number, z: number): number | null {
  const [bx] = benchSlotToWorld(0)
  if (Math.abs(x - bx) > 2.2) return null
  const i = Math.round(z / BENCH_SPACING + (BENCH_SLOTS - 1) / 2)
  return i >= 0 && i < BENCH_SLOTS ? i : null
}
