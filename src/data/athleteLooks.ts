import type { Position } from '../sim/types.ts'
import { ATHLETES } from './athletes.ts'

export type BodyBuild = 'lineman' | 'big' | 'athlete' | 'speedster' | 'passer' | 'kicker'

export type AthleteLook = {
  build: BodyBuild
  skin: string
  hair: string
  number: number
  visor: boolean
  sleeves: boolean
  /** 0..1 head size multiplier on top of the chibi base. */
  headScale: number
  /** 0 clean-shaven, 1 stubble, 2 beard. */
  facial: 0 | 1 | 2
  /** 0 focused, 1 fierce, 2 grin. */
  expression: 0 | 1 | 2
  /** A bar under the eyes, or a wing that sweeps toward the temple. */
  eyeBlack: false | 'bar' | 'wing'
  /** Upper-lip mustache, separate from a full beard. */
  mustache: boolean
  freckles: boolean
}

const SKIN = ['#f6d7c3', '#eac09b', '#d9a47a', '#b77b52', '#8e5a3a', '#6a4129']
const HAIR = ['#2a1d16', '#4a2f1e', '#7a4b2a', '#c9a15a', '#e0c08a', '#1b1b1b', '#a33a2a']

const BUILD_BY_POSITION: Record<Position, BodyBuild> = {
  OL: 'lineman',
  DL: 'lineman',
  TE: 'big',
  LB: 'big',
  RB: 'athlete',
  S: 'athlete',
  WR: 'speedster',
  CB: 'speedster',
  NB: 'speedster',
  QB: 'passer',
  K: 'kicker',
}

const NUMBER_RANGE: Record<Position, [number, number]> = {
  QB: [1, 19],
  RB: [20, 49],
  WR: [10, 19],
  TE: [80, 89],
  OL: [60, 79],
  DL: [90, 99],
  LB: [40, 59],
  CB: [20, 39],
  S: [20, 49],
  NB: [20, 39],
  K: [1, 9],
}

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

function hashedLook(id: string, position: Position): AthleteLook {
  const h = hash(id)
  const [lo, hi] = NUMBER_RANGE[position]
  return {
    build: BUILD_BY_POSITION[position],
    skin: SKIN[h % SKIN.length]!,
    hair: HAIR[(h >>> 4) % HAIR.length]!,
    number: lo + ((h >>> 8) % (hi - lo + 1)),
    visor: false,
    eyeBlack: false,
    sleeves: position === 'OL' || position === 'DL',
    headScale: 1,
    facial: 0,
    expression: 0,
    mustache: false,
    freckles: false,
  }
}

/**
 * The face on the field matches the position portrait: same skin, hair, facial hair,
 * expression, eye black, visor, and jersey number.
 */
const PORTRAIT_LOOK: Record<Position, Omit<AthleteLook, 'build' | 'headScale' | 'sleeves'>> = {
  QB: { skin: '#c47a45', hair: '#3b2416', number: 12, visor: false, eyeBlack: false, facial: 0, expression: 0, mustache: false, freckles: false },
  RB: { skin: '#6b3a22', hair: '#1a120e', number: 28, visor: false, eyeBlack: 'bar', facial: 0, expression: 2, mustache: false, freckles: false },
  WR: { skin: '#e8b48a', hair: '#1a120e', number: 11, visor: true, eyeBlack: false, facial: 0, expression: 0, mustache: false, freckles: false },
  TE: { skin: '#8d5a32', hair: '#1a120e', number: 88, visor: false, eyeBlack: false, facial: 2, expression: 0, mustache: false, freckles: false },
  OL: { skin: '#f0c9a0', hair: '#e0a84a', number: 71, visor: false, eyeBlack: 'bar', facial: 2, expression: 0, mustache: false, freckles: false },
  DL: { skin: '#4a2c1c', hair: '#1a120e', number: 99, visor: false, eyeBlack: false, facial: 0, expression: 1, mustache: false, freckles: false },
  LB: { skin: '#74361d', hair: '#1a120e', number: 54, visor: false, eyeBlack: false, facial: 0, expression: 0, mustache: false, freckles: false },
  CB: { skin: '#d9a06a', hair: '#3a2414', number: 24, visor: false, eyeBlack: 'wing', facial: 0, expression: 0, mustache: false, freckles: false },
  S: { skin: '#e0b48a', hair: '#1a120e', number: 21, visor: false, eyeBlack: false, facial: 0, expression: 0, mustache: false, freckles: false },
  NB: { skin: '#c48a5a', hair: '#1a120e', number: 26, visor: false, eyeBlack: 'bar', facial: 1, expression: 0, mustache: false, freckles: false },
  K: { skin: '#f3d0b4', hair: '#b85a32', number: 3, visor: false, eyeBlack: false, facial: 0, expression: 0, mustache: false, freckles: true },
}

function portraitLook(position: Position): AthleteLook {
  return {
    ...PORTRAIT_LOOK[position],
    build: BUILD_BY_POSITION[position],
    headScale: 1,
    sleeves: position === 'OL' || position === 'DL',
  }
}

export const ATHLETE_LOOKS: Record<string, AthleteLook> = Object.fromEntries(ATHLETES.map((a) => [a.id, portraitLook(a.primaryPosition)]))

/** Walk-ons get a plain look from their uid so every snap shows the same faceless backup. */
export function walkOnLook(uid: string, position: Position): AthleteLook {
  return { ...hashedLook(uid, position), visor: true, eyeBlack: false, facial: 0, mustache: false, freckles: false }
}

export function lookForAthlete(definitionId: string | null, uid: string, position: Position): AthleteLook {
  return (definitionId && ATHLETE_LOOKS[definitionId]) || walkOnLook(uid, position)
}

/** One uniform; franchises and their home/away kits live in `teams.ts`. */
export type TeamColors = { primary: string; secondary: string; helmet: string; pants: string; accent: string }
