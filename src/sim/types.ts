import type { RULES } from '../data/rules.fixture.ts'

export type Position = 'QB' | 'RB' | 'WR' | 'TE' | 'OL' | 'DL' | 'LB' | 'CB' | 'S' | 'NB' | 'K'

export type Side = 'offense' | 'defense'

export type SchemeTag =
  | 'air_raid'
  | 'power_run'
  | 'play_action'
  | 'short_game'
  | 'cover2'
  | 'man_press'
  | 'pressure'
  | 'zone_soft'

export type RatingKey = 'speed' | 'power' | 'hands' | 'cover' | 'block' | 'pass' | 'vision'

export type Ratings = Record<RatingKey, number>

export type CostTier = 1 | 2 | 3 | 4 | 5

export type AthleteDefinition = {
  id: string
  displayName: string
  artId: string
  primaryPosition: Position
  twoWayPositions: Position[]
  cost: CostTier
  ratings: Ratings
  schemeTags: SchemeTag[]
  starScaling: number
  /** What captions and field labels call him (defaults to the first word of `displayName`). */
  callName?: string
}

export type SchemeBreakpointBonus = Partial<Ratings> & {
  passBias?: number
  runBias?: number
  pressure?: number
  coverage?: number
  deepThreat?: number
  playAction?: number
}

export type SchemeDefinition = {
  id: string
  name: string
  side: Side
  description: string
  tag: SchemeTag
  breakpoints: { count: number; bonus: SchemeBreakpointBonus }[]
}

// ---------------------------------------------------------------------------
// Hex boards and roles

/** Offset hex coordinate ("odd-r"): odd rows are shifted half a column toward higher columns. */
export type Hex = { col: number; row: number }

export type OffenseRole = 'LINE' | 'SLOT' | 'WIDE' | 'POCKET' | 'BACK'
export type DefenseRole = 'FRONT' | 'BOX' | 'NICKEL' | 'CORNER' | 'DEEP'
export type Role = OffenseRole | DefenseRole

export type AthleteInstance = {
  instanceId: string
  definitionId: string
  stars: 1 | 2 | 3
}

export type BoardState = {
  /** Every athlete the coach owns. Bench = roster entries not placed on either board. */
  roster: AthleteInstance[]
  offense: Record<string, Hex>
  defense: Record<string, Hex>
  /** Bench slot for each unplaced athlete. Holes are empty pads. Absent until the bench is rearranged. */
  benchSlots?: (string | null)[]
}

export type AiPersonality = 'economy' | 'aggressive' | 'balanced'

export type CoachState = {
  id: string
  displayName: string
  hp: number
  gold: number
  level: number
  xp: number
  /** Positive = win streak length, negative = loss streak length. */
  streak: number
  eliminated: boolean
  /** Round the coach was eliminated in (for placement order). */
  eliminatedRound: number | null
  board: BoardState
  offensePlayCallId: string
  defensePlayCallId: string
  /** Calls left on for this side. Each snap draws one. Absent means just the single id above. */
  offensePlayCallIds?: string[]
  defensePlayCallIds?: string[]
  focusSchemeTags: SchemeTag[]
  personality: AiPersonality
  lastOpponentId: string | null
  /** Passives taken at each quarter's offering, in pick order. */
  passives: OwnedPassive[]
  /** Free rerolls left this round (from passives). */
  freeRerolls: number
}

/** A picked passive and the quarter it was taken in (some values scale with the quarter). */
export type OwnedPassive = { id: string; quarter: 1 | 2 | 3 | 4 }

export type PoolState = Record<string, number>

export type ShopOffer = {
  offerId: string
  athleteDefinitionId: string
  cost: number
  /** Kept in its slot through rerolls and new rounds until bought or unlocked. */
  locked?: boolean
}

export type ShopState = {
  offers: (ShopOffer | null)[]
  rerollCount: number
  locked: boolean
}

// ---------------------------------------------------------------------------
// Play calls

export type PlayCallModifiers = {
  passBias?: number
  runBias?: number
  pressure?: number
  coverage?: number
  deepThreat?: number
  playAction?: number
  blitz?: number
}

export type RouteType = 'go' | 'post' | 'cross' | 'flat' | 'curl' | 'seam' | 'drag' | 'wheel'

export type OffenseAssignment =
  | { kind: 'route'; route: RouteType }
  | { kind: 'run'; gap: 'inside' | 'outside' }
  | { kind: 'pass_block' }
  | { kind: 'run_block' }
  | { kind: 'chip'; then: RouteType }
  | { kind: 'qb_drop'; steps: 3 | 5 | 7 }
  | { kind: 'qb_handoff' }
  | { kind: 'qb_draw' }
  | { kind: 'fake'; then: 'block' | RouteType }

export type DefenseAssignment =
  | { kind: 'rush' }
  | { kind: 'contain' }
  | { kind: 'blitz' }
  | { kind: 'man'; press: boolean }
  | { kind: 'zone_deep' }
  | { kind: 'zone_flat' }
  | { kind: 'zone_hook' }
  | { kind: 'bracket' }

export type PlayCallDefinition = {
  id: string
  name: string
  side: Side
  description: string
  modifiers: PlayCallModifiers
  /** pass / run / play-action / draw for offense; ignored for defense. */
  family?: 'pass' | 'run' | 'play_action' | 'draw'
  offenseAssignments?: Record<OffenseRole, OffenseAssignment>
  defenseAssignments?: Record<DefenseRole, DefenseAssignment>
  /** One-line hint about what this call beats, shown in the play caller. */
  counters: string
}

// ---------------------------------------------------------------------------
// Presentation / spatial output

export type PlayPhase = 'preSnap' | 'snap' | 'develop' | 'climax' | 'result'

export type ClimaxType =
  | 'stuff'
  | 'chunk'
  | 'explosive_td'
  | 'sack'
  | 'incompletion'
  | 'interception'
  | 'catch'
  | 'run_gain'
  | 'fg'
  | 'punt'
  | 'fumble'

export type PresentationEventType = PlayPhase | 'spotlight'

export type PresentationEvent = {
  t: number
  type: PresentationEventType
  phase?: PlayPhase
  climax?: ClimaxType
  athleteIds?: string[]
  detail?: string
}

export type ActionKind =
  | 'snap'
  | 'handoff'
  | 'fake'
  | 'throw'
  | 'catch'
  | 'drop'
  | 'incomplete'
  | 'juke'
  /** Actors: [diver, carrier]. Followed by a `tackle` at the same time when the dive got him. */
  | 'dive'
  | 'block_win'
  | 'block_loss'
  /** Actors: [blocker, defender]. A block away from the line (downfield stalk, blitz pickup, chip). */
  | 'engage'
  | 'pressure'
  | 'sack'
  | 'tackle'
  | 'int'
  | 'fumble'
  | 'td'
  | 'kick'
  | 'fg'
  | 'fg_miss'
  | 'punt'
  | 'whistle'

export type ActionEvent = {
  /** Seconds after the snap. */
  t: number
  kind: ActionKind
  actors: string[]
  x: number
  y: number
  /** 0..1 how big the moment is; drives hit-stop, shake and camera. */
  impact: number
  /** Juke cut relative to the carrier's facing: +1 = their left, -1 = their right. */
  cut?: 1 | -1
}

/** Field coordinates in yards: x = distance from the offense's own goal line (attacks +x), y = 0..53.3 sideline to sideline. */
export type TrackKey = { t: number; x: number; y: number }

export type BallKey = { t: number; x: number; y: number; z: number; holder: string | null }

export type FieldUnit = {
  uid: string
  team: Side
  coachId: string
  /** null for walk-ons. */
  definitionId: string | null
  displayName: string
  position: Position
  stars: number
  role: Role
  hex: Hex
  fit: number
  ratings: Ratings
}

export type PlayResolution = {
  yards: number
  firstDown: boolean
  touchdown: boolean
  turnover: boolean
  safety: boolean
  sack: boolean
  incompletion: boolean
  interception: boolean
  fumble: boolean
  fgMade: boolean
  fgAttempt: boolean
  punt: boolean
  climax: ClimaxType
  why: string
  /** Key actors for captions and the spotlight. */
  starIds: string[]
  events: PresentationEvent[]
  actions: ActionEvent[]
  units: FieldUnit[]
  tracks: Record<string, TrackKey[]>
  ball: BallKey[]
  /** Seconds from snap to whistle. */
  duration: number
  losX: number
  firstDownX: number
  startState: PlayState
  nextPlayState: PlayState
}

export type PlayState = {
  down: number
  yardsToGo: number
  fieldPosition: number
  playNumber: number
}

export type SeriesResult = {
  offenseCoachId: string
  defenseCoachId: string
  offensePoints: number
  defensePoints: number
  plays: PlayResolution[]
  finalPlayState: PlayState
}

export type MatchupResult = {
  coachAId: string
  coachBId: string
  aOffensePoints: number
  aDefensePoints: number
  bOffensePoints: number
  bDefensePoints: number
  aHpDamage: number
  bHpDamage: number
  /** When true, coach B is a ghost copy and takes no damage. */
  ghost: boolean
}

export type HpDamageInput = {
  myOffensePoints: number
  myDefensePoints: number
  oppOffensePoints: number
  oppDefensePoints: number
  round?: number
}

export type Pairing = {
  aId: string
  bId: string
  /** If set, coach B is a ghost copy of this coach (the odd coach out). */
  ghostOfId?: string
}

export type MatchState = {
  round: number
  coaches: CoachState[]
  pool: PoolState
  matchSeed: number
  winnerId: string | null
  pairings: Pairing[]
}

export type Rules = typeof RULES
