import type { Hex, Position, Ratings, Role, Side } from './types.ts'

/** Practice-squad fillers so every snap has a complete-looking unit. Deliberately weaker than any 1-cost athlete. */
export const WALK_ON_RATINGS: Record<Position, Ratings> = {
  QB: { speed: 50, power: 45, hands: 45, cover: 15, block: 15, pass: 52, vision: 48 },
  RB: { speed: 66, power: 55, hands: 45, cover: 35, block: 30, pass: 20, vision: 45 },
  WR: { speed: 70, power: 40, hands: 52, cover: 40, block: 20, pass: 20, vision: 45 },
  TE: { speed: 55, power: 60, hands: 50, cover: 35, block: 55, pass: 20, vision: 42 },
  OL: { speed: 35, power: 62, hands: 30, cover: 20, block: 62, pass: 15, vision: 35 },
  DL: { speed: 45, power: 62, hands: 25, cover: 25, block: 52, pass: 15, vision: 35 },
  LB: { speed: 58, power: 58, hands: 30, cover: 48, block: 40, pass: 20, vision: 45 },
  CB: { speed: 70, power: 38, hands: 38, cover: 58, block: 20, pass: 15, vision: 45 },
  S: { speed: 66, power: 48, hands: 38, cover: 55, block: 30, pass: 15, vision: 48 },
  NB: { speed: 68, power: 42, hands: 36, cover: 52, block: 24, pass: 15, vision: 46 },
  K: { speed: 45, power: 52, hands: 50, cover: 15, block: 15, pass: 40, vision: 40 },
}

export type WalkOnSlot = { role: Role; position: Position; hex: Hex }

/** Minimum unit per side; walk-ons fill any of these roles that the coach left short. Order = fill priority. */
export const OFFENSE_MINIMUM: WalkOnSlot[] = [
  { role: 'POCKET', position: 'QB', hex: { col: 3, row: 1 } },
  { role: 'LINE', position: 'OL', hex: { col: 3, row: 0 } },
  { role: 'LINE', position: 'OL', hex: { col: 2, row: 0 } },
  { role: 'LINE', position: 'OL', hex: { col: 4, row: 0 } },
  { role: 'WIDE', position: 'WR', hex: { col: 0, row: 0 } },
  { role: 'BACK', position: 'RB', hex: { col: 3, row: 2 } },
]

export const DEFENSE_MINIMUM: WalkOnSlot[] = [
  { role: 'FRONT', position: 'DL', hex: { col: 2, row: 0 } },
  { role: 'FRONT', position: 'DL', hex: { col: 4, row: 0 } },
  { role: 'BOX', position: 'LB', hex: { col: 3, row: 1 } },
  { role: 'CORNER', position: 'CB', hex: { col: 0, row: 2 } },
  { role: 'CORNER', position: 'CB', hex: { col: 6, row: 2 } },
  { role: 'DEEP', position: 'S', hex: { col: 3, row: 3 } },
]

export function minimumFor(side: Side): WalkOnSlot[] {
  return side === 'offense' ? OFFENSE_MINIMUM : DEFENSE_MINIMUM
}
