import type { Position } from '../sim/types.ts'
import { ATHLETES } from './athletes.ts'

export type BodyBuild = 'lineman' | 'big' | 'athlete' | 'speedster' | 'passer' | 'kicker'

export type AthleteLook = {
  build: BodyBuild
  skin: string
  hair: string
  number: number
  visor: boolean
  eyeBlack: boolean
  sleeves: boolean
  /** 0..1 head size multiplier on top of the chibi base. */
  headScale: number
  /** 0 clean-shaven, 1 stubble, 2 beard. */
  facial: 0 | 1 | 2
  /** 0 focused, 1 fierce, 2 grin. */
  expression: 0 | 1 | 2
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
  K: [1, 9],
}

/** Athletes whose portraits are women: never roll stubble or a beard. */
const NO_FACIAL_HAIR = new Set(['rb_june', 'te_ivy', 'ol_ria', 'lb_zoe', 's_ember'])

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

function lookFor(id: string, position: Position): AthleteLook {
  const h = hash(id)
  const [lo, hi] = NUMBER_RANGE[position]
  return {
    build: BUILD_BY_POSITION[position],
    skin: SKIN[h % SKIN.length]!,
    hair: HAIR[(h >>> 4) % HAIR.length]!,
    number: lo + ((h >>> 8) % (hi - lo + 1)),
    visor: ((h >>> 12) & 3) === 0,
    eyeBlack: ((h >>> 14) & 1) === 1,
    sleeves: position === 'OL' || position === 'DL' || ((h >>> 15) & 3) === 0,
    headScale: 1 + (((h >>> 18) % 7) - 3) * 0.015,
    facial: NO_FACIAL_HAIR.has(id) ? 0 : ([0, 0, 1, 2] as const)[(h >>> 21) & 3]!,
    expression: ([0, 1, 2, 1] as const)[(h >>> 23) & 3]!,
  }
}

export const ATHLETE_LOOKS: Record<string, AthleteLook> = Object.fromEntries(ATHLETES.map((a) => [a.id, lookFor(a.id, a.primaryPosition)]))

/** Walk-ons get a plain look from their uid so every snap shows the same faceless backup. */
export function walkOnLook(uid: string, position: Position): AthleteLook {
  return { ...lookFor(uid, position), visor: true, eyeBlack: false }
}

export function lookForAthlete(definitionId: string | null, uid: string, position: Position): AthleteLook {
  return (definitionId && ATHLETE_LOOKS[definitionId]) || walkOnLook(uid, position)
}

export type TeamColors = { primary: string; secondary: string; helmet: string; pants: string; accent: string }

export const HOME_TEAM: TeamColors = { primary: '#1f5fd6', secondary: '#ffffff', helmet: '#1a3f9c', pants: '#e9edf5', accent: '#ffb830' }
export const AWAY_TEAM: TeamColors = { primary: '#d6332b', secondary: '#fff4e0', helmet: '#f2f2f2', pants: '#2a2a33', accent: '#ffe066' }
