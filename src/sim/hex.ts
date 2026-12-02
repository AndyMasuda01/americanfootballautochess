import type { AthleteDefinition, DefenseRole, Hex, OffenseRole, Position, Role, Side } from './types.ts'

export const BOARD_COLS = 7
export const BOARD_ROWS = 4

export const OFFENSE_ROLES: OffenseRole[] = ['LINE', 'SLOT', 'WIDE', 'POCKET', 'BACK']
export const DEFENSE_ROLES: DefenseRole[] = ['FRONT', 'BOX', 'NICKEL', 'CORNER', 'DEEP']

export const ROLE_LABELS: Record<Role, string> = {
  LINE: 'Line',
  SLOT: 'Slot',
  WIDE: 'Wide',
  POCKET: 'Pocket',
  BACK: 'Backfield',
  FRONT: 'Front',
  BOX: 'Box',
  NICKEL: 'Nickel',
  CORNER: 'Corner',
  DEEP: 'Deep',
}

export const ROLE_HINTS: Record<Role, string> = {
  LINE: 'Blocks: pass protection and run lanes',
  SLOT: 'Inside receiver or tight end',
  WIDE: 'Outside receiver',
  POCKET: 'Passer (best passer here is the QB)',
  BACK: 'Ball carrier and pass protector',
  FRONT: 'Pass rush and run stopping at the line',
  BOX: 'Linebacker: run fits, blitzes, hook zones',
  NICKEL: 'Slot defender: flats and blitzes',
  CORNER: 'Covers wide receivers',
  DEEP: 'Safety: deep help and last line',
}

export function hexKey(h: Hex): string {
  return `${h.col},${h.row}`
}

export function parseHexKey(key: string): Hex {
  const [c, r] = key.split(',').map(Number)
  return { col: c ?? 0, row: r ?? 0 }
}

export function isValidHex(h: Hex): boolean {
  return Number.isInteger(h.col) && Number.isInteger(h.row) && h.col >= 0 && h.col < BOARD_COLS && h.row >= 0 && h.row < BOARD_ROWS
}

export function sameHex(a: Hex | undefined, b: Hex | undefined): boolean {
  return !!a && !!b && a.col === b.col && a.row === b.row
}

export function allHexes(): Hex[] {
  const out: Hex[] = []
  for (let row = 0; row < BOARD_ROWS; row++) {
    for (let col = 0; col < BOARD_COLS; col++) out.push({ col, row })
  }
  return out
}

/** Neighbours in odd-r offset layout. */
export function hexNeighbors(h: Hex): Hex[] {
  const odd = h.row % 2 === 1
  const deltas = odd
    ? [
        [1, 0],
        [-1, 0],
        [0, -1],
        [1, -1],
        [0, 1],
        [1, 1],
      ]
    : [
        [1, 0],
        [-1, 0],
        [-1, -1],
        [0, -1],
        [-1, 1],
        [0, 1],
      ]
  return deltas.map(([dc, dr]) => ({ col: h.col + dc!, row: h.row + dr! })).filter(isValidHex)
}

/** Lateral position of a column in "column units" including the odd-row half shift. */
export function hexLateral(h: Hex): number {
  return h.col + (h.row % 2 === 1 ? 0.5 : 0)
}

export function roleForHex(side: Side, h: Hex): Role {
  if (side === 'offense') {
    if (h.row === 0) {
      if (h.col === 0 || h.col === BOARD_COLS - 1) return 'WIDE'
      if (h.col === 1 || h.col === BOARD_COLS - 2) return 'SLOT'
      return 'LINE'
    }
    if (h.row === 1) return 'POCKET'
    return 'BACK'
  }
  if (h.row === 0) return 'FRONT'
  if (h.row === 1) return h.col >= 2 && h.col <= 4 ? 'BOX' : 'NICKEL'
  if (h.row === 2) return 'CORNER'
  return 'DEEP'
}

export function roleSide(role: Role): Side {
  return (OFFENSE_ROLES as Role[]).includes(role) ? 'offense' : 'defense'
}

/** How well each position plays each role (1 = natural fit). */
export const ROLE_FIT: Record<Position, Record<Role, number>> = {
  QB: { POCKET: 1, BACK: 0.55, SLOT: 0.4, WIDE: 0.35, LINE: 0.2, FRONT: 0.2, BOX: 0.25, NICKEL: 0.25, CORNER: 0.25, DEEP: 0.3 },
  RB: { BACK: 1, SLOT: 0.75, WIDE: 0.6, POCKET: 0.45, LINE: 0.35, FRONT: 0.35, BOX: 0.5, NICKEL: 0.5, CORNER: 0.4, DEEP: 0.45 },
  WR: { WIDE: 1, SLOT: 0.95, BACK: 0.6, POCKET: 0.35, LINE: 0.2, FRONT: 0.2, BOX: 0.3, NICKEL: 0.5, CORNER: 0.55, DEEP: 0.45 },
  TE: { SLOT: 1, LINE: 0.8, BACK: 0.7, WIDE: 0.7, POCKET: 0.3, FRONT: 0.55, BOX: 0.6, NICKEL: 0.45, CORNER: 0.3, DEEP: 0.35 },
  OL: { LINE: 1, SLOT: 0.45, BACK: 0.35, WIDE: 0.25, POCKET: 0.2, FRONT: 0.6, BOX: 0.4, NICKEL: 0.25, CORNER: 0.15, DEEP: 0.15 },
  DL: { LINE: 0.6, SLOT: 0.35, BACK: 0.3, WIDE: 0.2, POCKET: 0.2, FRONT: 1, BOX: 0.65, NICKEL: 0.35, CORNER: 0.2, DEEP: 0.2 },
  LB: { LINE: 0.5, SLOT: 0.55, BACK: 0.55, WIDE: 0.35, POCKET: 0.25, FRONT: 0.75, BOX: 1, NICKEL: 0.8, CORNER: 0.5, DEEP: 0.6 },
  CB: { LINE: 0.15, SLOT: 0.5, BACK: 0.4, WIDE: 0.55, POCKET: 0.2, FRONT: 0.25, BOX: 0.45, NICKEL: 0.9, CORNER: 1, DEEP: 0.75 },
  S: { LINE: 0.2, SLOT: 0.45, BACK: 0.5, WIDE: 0.45, POCKET: 0.2, FRONT: 0.35, BOX: 0.7, NICKEL: 0.85, CORNER: 0.75, DEEP: 1 },
  // Great only in the nickel. Other spots stay under the suggestion threshold so the glow points at the purple hexes.
  NB: { LINE: 0.15, SLOT: 0.5, BACK: 0.35, WIDE: 0.45, POCKET: 0.2, FRONT: 0.25, BOX: 0.6, NICKEL: 1, CORNER: 0.65, DEEP: 0.55 },
  K: { LINE: 0.15, SLOT: 0.2, BACK: 0.2, WIDE: 0.2, POCKET: 0.3, FRONT: 0.15, BOX: 0.15, NICKEL: 0.15, CORNER: 0.15, DEEP: 0.2 },
}

const TWO_WAY_FIT_FACTOR = 0.9

export function positionFit(primary: Position, twoWay: Position[], role: Role): number {
  let fit = ROLE_FIT[primary][role]
  for (const p of twoWay) fit = Math.max(fit, ROLE_FIT[p][role] * TWO_WAY_FIT_FACTOR)
  return fit
}

export function roleFit(def: Pick<AthleteDefinition, 'primaryPosition' | 'twoWayPositions'>, role: Role): number {
  return positionFit(def.primaryPosition, def.twoWayPositions, role)
}

/** Ratings multiplier from fit: a natural fit plays at 100%, a total mismatch at 40%. */
export function fitScale(fit: number): number {
  return 0.4 + 0.6 * Math.max(0, Math.min(1, fit))
}

export function fitLabel(fit: number): 'Great' | 'Good' | 'Okay' | 'Poor' {
  if (fit >= 0.95) return 'Great'
  if (fit >= 0.75) return 'Good'
  if (fit >= 0.5) return 'Okay'
  return 'Poor'
}

/** Best role for a position on a side (used for AI and walk-ons). */
export function bestRoleFor(def: Pick<AthleteDefinition, 'primaryPosition' | 'twoWayPositions'>, side: Side): Role {
  const roles: Role[] = side === 'offense' ? OFFENSE_ROLES : DEFENSE_ROLES
  let best = roles[0]!
  let bestFit = -1
  for (const role of roles) {
    const f = roleFit(def, role)
    if (f > bestFit) {
      bestFit = f
      best = role
    }
  }
  return best
}

export function hexesForRole(side: Side, role: Role): Hex[] {
  return allHexes().filter((h) => roleForHex(side, h) === role)
}
