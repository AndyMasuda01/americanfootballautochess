import { initMatch, runAiPassives, runAiPrep } from '../ai/headlessMatch.ts'
import { ATHLETE_BY_ID } from '../data/athletes.ts'
import { PASSIVE_BY_ID } from '../data/passives.ts'
import { RULES } from '../data/rules.fixture.ts'
import { selectedCalls } from '../sim/calls.ts'
import { dropOnBench, placeOnHex, removeFromSide } from '../sim/formation.ts'
import { boardCap, offerSeed, offeringForRound, pickPassive, rollOffer, type PassiveOffer } from '../sim/passives.ts'
import { buyXp as buyXpOp } from '../sim/leveling.ts'
import {
  applyMatchupToCoaches,
  coachForPairing,
  matchupSeed,
  pickWinner,
  resolveMatchup,
  startRound,
  type MatchupOutcome,
} from '../sim/match.ts'
import type { MergeEvent } from '../sim/merge.ts'
import { buyOffer, initShop, refreshShopForRound, rerollShop, roundIncome, sellInstance, toggleOfferLock as toggleOfferLockOp, toggleShopLock, type IncomeBreakdown } from '../sim/shop.ts'
import { tutorialShop } from '../tutorial/script.ts'
import type { CoachState, Hex, MatchState, MatchupResult, Pairing, SchemeTag, SeriesResult, ShopState, Side } from '../sim/types.ts'

export type TestFlags = {
  shortMatch?: boolean
  startHp?: number
  coaches?: number
  startGold?: number
  seed?: number
}

export type UiPhase = 'prep' | 'combat' | 'roundSummary' | 'finished'

export type CombatStep = 'human-offense' | 'opponent-offense'

export type CombatState = {
  pairing: Pairing
  opponentId: string
  opponentName: string
  humanIsA: boolean
  /** The human's offensive series and the opponent's offensive series. */
  humanSeries: SeriesResult
  opponentSeries: SeriesResult
  result: MatchupResult
  step: CombatStep
}

export type SeriesPoints = { offense: number; defense: number }

/** Points scored by each side over the first `plays` plays of a series (same scoring as the sim's series total). */
export function seriesPointsThrough(series: SeriesResult, plays: number): SeriesPoints {
  let offense = 0
  let defense = 0
  for (const p of series.plays.slice(0, plays)) {
    if (p.interception) {
      if (p.touchdown) defense += RULES.points.defTd
    } else if (p.touchdown) offense += RULES.points.td
    else if (p.fgMade) offense += RULES.points.fg
    else if (p.safety) defense += RULES.points.safety
  }
  return { offense, defense }
}

/**
 * The round score so far while combat plays back. The human's series always plays first, so during the opponent's
 * series its full result is already on the board.
 */
export function liveRoundScore(combat: CombatState, step: CombatStep, current: SeriesPoints): { you: number; opp: number } {
  if (step === 'human-offense') return { you: current.offense, opp: current.defense }
  const first = combat.humanSeries
  return { you: first.offensePoints + current.defense, opp: first.defensePoints + current.offense }
}

export type MatchupLine = {
  aId: string
  bId: string
  aName: string
  bName: string
  aPoints: number
  bPoints: number
  /** Damage coach A deals to coach B. */
  aDamage: number
  /** Damage coach B deals to coach A. */
  bDamage: number
  ghost: boolean
}

export type RoundSummary = {
  round: number
  opponentName: string | null
  myPoints: number
  oppPoints: number
  damageDealt: number
  damageTaken: number
  outcome: 'win' | 'loss' | 'tie' | 'bye'
  lines: MatchupLine[]
  merges: MergeEvent[]
}

export type CombatLogEntry = { round: number; text: string; kind: 'score' | 'turnover' | 'big' | 'info' }

export const SAVE_VERSION = 2

/** Extra prep time on rounds that open a passive offering. */
export const PASSIVE_PICK_MS = 15_000

export type MatchControllerState = {
  version: typeof SAVE_VERSION
  match: MatchState
  humanId: string
  shop: ShopState
  phase: UiPhase
  prepEndsAt: number | null
  /** The human's open passive offering; must be answered before Ready (the timer picks the first option). */
  passiveOffer: PassiveOffer | null
  combat: CombatState | null
  /** Match state with every matchup applied, committed once the human's combat finishes. */
  pendingMatch: MatchState | null
  pendingLines: MatchupLine[]
  summary: RoundSummary | null
  income: IncomeBreakdown | null
  selectedId: string | null
  placementSide: Side
  message: string
  log: CombatLogEntry[]
  roundMerges: MergeEvent[]
  testFlags: TestFlags
}

declare global {
  interface Window {
    __TEST_FLAGS__?: TestFlags
  }
}

export function getTestFlags(): TestFlags {
  if (typeof window === 'undefined') return {}
  const params = new URLSearchParams(window.location.search)
  const win = window.__TEST_FLAGS__
  const num = (k: string) => (params.get(k) !== null ? Number(params.get(k)) : undefined)
  return {
    shortMatch: params.get('shortMatch') === '1' || params.get('shortMatch') === 'true' || win?.shortMatch,
    startHp: win?.startHp ?? num('startHp'),
    coaches: win?.coaches ?? num('coaches'),
    startGold: win?.startGold ?? num('startGold'),
    seed: win?.seed ?? num('seed'),
  }
}

export const HUMAN_ID = 'human'

export function humanCoach(state: MatchControllerState): CoachState {
  const c = state.match.coaches.find((x) => x.id === state.humanId)
  if (!c) throw new Error('Human coach missing')
  return c
}

/** Replace the human coach; optionally the shared pool in the same update so neither overwrites the other. */
function withHuman(state: MatchControllerState, coach: CoachState, pool = state.match.pool): MatchControllerState {
  return {
    ...state,
    match: { ...state.match, pool, coaches: state.match.coaches.map((c) => (c.id === state.humanId ? coach : c)) },
  }
}

function shopSeed(match: MatchState): number {
  return (match.matchSeed * 7 + match.round * 7919 + 13) >>> 0
}

export function initHumanMatch(seed = 42, flags: TestFlags = getTestFlags(), now = Date.now()): MatchControllerState {
  const coachCount = Math.max(2, flags.coaches ?? 8)
  const base = initMatch(flags.seed ?? seed, coachCount)
  const coaches = base.coaches.map((c, i) => {
    let next = c
    if (i === 0) {
      next = { ...c, id: HUMAN_ID, displayName: 'You', personality: 'balanced', focusSchemeTags: ['air_raid', 'cover2'] as SchemeTag[] }
      if (flags.startGold !== undefined) next = { ...next, gold: flags.startGold }
    }
    if (flags.startHp !== undefined) next = { ...next, hp: flags.startHp }
    else if (flags.shortMatch) next = { ...next, hp: 24 }
    return next
  })
  const match = { ...base, coaches }
  const state: MatchControllerState = {
    version: SAVE_VERSION,
    match,
    humanId: HUMAN_ID,
    shop: initShop(match.pool, 1, shopSeed(match)),
    phase: 'prep',
    prepEndsAt: null,
    passiveOffer: null,
    combat: null,
    pendingMatch: null,
    pendingLines: [],
    summary: null,
    income: null,
    selectedId: null,
    placementSide: 'offense',
    message: 'Buy athletes, drag them onto your hexes, pick your calls, then Ready.',
    log: [],
    roundMerges: [],
    testFlags: flags,
  }
  return beginRound(state, now, true)
}

/** One scripted practice round: fixed shop, no Kickoff offer, no prep clock. */
export function tutorialMatch(now = Date.now()): MatchControllerState {
  const state = initHumanMatch(1, { coaches: 2 }, now)
  return { ...state, shop: tutorialShop(), passiveOffer: null, prepEndsAt: null, message: '' }
}

/** Round start: income + XP (from round 2), pairings, a fresh (or locked) shop, passive offerings, then the AI preps. */
export function beginRound(state: MatchControllerState, now: number, first = false): MatchControllerState {
  const before = state.match.coaches.find((c) => c.id === state.humanId)
  const income = !first && before && state.match.round > 1 ? roundIncome(before, state.match.round) : null
  let match = startRound(state.match)
  match = runAiPassives(match, state.humanId)
  match = runAiPrep(match, state.humanId)
  const human = match.coaches.find((c) => c.id === state.humanId)!
  const shop = first ? state.shop : refreshShopForRound(state.shop, match.pool, human.level, shopSeed(match))
  const offering = offeringForRound(match.round)
  const options = offering && !human.eliminated ? rollOffer(human, offerSeed(match.matchSeed, match.round, human.id), offering.quarter) : []
  const passiveOffer = offering && options.length ? { ...offering, options } : null
  const incomeText = income
    ? `Round ${match.round}: +${income.total} gold (${income.base} base, ${income.interest} interest, ${income.streak} streak${income.passive ? `, ${income.passive} booster` : ''}).`
    : state.message
  return {
    ...state,
    match,
    shop,
    income,
    phase: 'prep',
    combat: null,
    pendingMatch: null,
    pendingLines: [],
    summary: null,
    selectedId: null,
    roundMerges: [],
    passiveOffer,
    prepEndsAt: now + RULES.prepTimerMs + (passiveOffer ? PASSIVE_PICK_MS : 0),
    message: passiveOffer ? `${passiveOffer.label}: choose a passive.` : incomeText,
  }
}

/** Take one of the offered passives. One-time effects (gold, XP, HP, athletes) apply immediately. */
export function choosePassive(state: MatchControllerState, id: string): MatchControllerState {
  const offer = state.passiveOffer
  if (state.phase !== 'prep' || !offer || !offer.options.includes(id)) return state
  const def = PASSIVE_BY_ID[id]!
  const seed = offerSeed(state.match.matchSeed, state.match.round, state.humanId)
  const res = pickPassive(humanCoach(state), state.match.pool, id, offer.quarter, seed)
  const granted = res.granted.map((d) => ATHLETE_BY_ID[d]?.displayName ?? d)
  const grantedText = granted.length ? ` Signed ${granted.join(', ')}.` : ''
  const mergeText = res.merges.length ? ` ${res.merges.map((m) => `${'★'.repeat(m.stars)} upgrade!`).join(' ')}` : ''
  return {
    ...withHuman(state, res.coach, res.pool),
    passiveOffer: null,
    roundMerges: [...state.roundMerges, ...res.merges],
    message: `${def.icon} ${def.name} acquired.${grantedText}${mergeText}`,
  }
}

// ---------------------------------------------------------------------------
// Prep actions

export function buyFromShop(state: MatchControllerState, offerId: string): MatchControllerState {
  if (state.phase !== 'prep') return state
  const res = buyOffer(humanCoach(state), state.shop, state.match.pool, offerId, state.placementSide)
  if (res.error) return { ...state, message: buyErrorText(res.error) }
  const name = ATHLETE_BY_ID[res.instance.definitionId]?.displayName ?? 'Athlete'
  const mergeText = res.merges.length ? ` ${res.merges.map((m) => `${'★'.repeat(m.stars)} upgrade!`).join(' ')}` : ''
  return {
    ...withHuman(state, res.coach, res.pool),
    shop: res.shop,
    roundMerges: [...state.roundMerges, ...res.merges],
    message: `Signed ${name}.${mergeText}`,
  }
}

function buyErrorText(error: string): string {
  switch (error) {
    case 'insufficient_gold':
      return 'Not enough gold.'
    case 'bench_full':
      return 'Bench is full: place or sell someone first.'
    case 'pool_empty':
      return 'No copies left in the pool.'
    default:
      return 'That offer is gone.'
  }
}

export function reroll(state: MatchControllerState): MatchControllerState {
  if (state.phase !== 'prep') return state
  const res = rerollShop(humanCoach(state), state.shop, state.match.pool, shopSeed(state.match))
  if ('error' in res) return { ...state, message: 'Not enough gold to reroll.' }
  const free = res.coach.freeRerolls < humanCoach(state).freeRerolls
  return { ...withHuman(state, res.coach), shop: res.shop, message: free ? 'Free reroll!' : 'Shop rerolled.' }
}

export function buyXp(state: MatchControllerState): MatchControllerState {
  if (state.phase !== 'prep') return state
  const before = humanCoach(state)
  const res = buyXpOp(before)
  if ('error' in res) return { ...state, message: res.error === 'max_level' ? 'Already max level.' : 'Not enough gold for XP.' }
  const leveled = res.level > before.level
  return { ...withHuman(state, res), message: leveled ? `Level ${res.level}! ${boardCap(res)} athletes per side.` : `+${RULES.xp.buyAmount} XP.` }
}

export function toggleLock(state: MatchControllerState): MatchControllerState {
  const shop = toggleShopLock(state.shop)
  return { ...state, shop, message: shop.locked ? 'Shop locked for next round.' : 'Shop unlocked.' }
}

export function toggleOfferLock(state: MatchControllerState, offerId: string): MatchControllerState {
  const shop = toggleOfferLockOp(state.shop, offerId)
  const offer = shop.offers.find((o) => o?.offerId === offerId)
  if (!offer) return state
  const name = ATHLETE_BY_ID[offer.athleteDefinitionId]?.displayName ?? 'Athlete'
  return { ...state, shop, message: offer.locked ? `${name} locked: they stay in your shop until you buy them.` : `${name} unlocked.` }
}

export function sellAthlete(state: MatchControllerState, instanceId: string): MatchControllerState {
  if (state.phase !== 'prep') return state
  const res = sellInstance(humanCoach(state), state.match.pool, instanceId)
  if (res.error) return { ...state, message: 'Cannot sell that.' }
  return {
    ...withHuman(state, res.coach, res.pool),
    selectedId: state.selectedId === instanceId ? null : state.selectedId,
    message: `Sold for ${res.refund} gold.`,
  }
}

export function selectAthlete(state: MatchControllerState, instanceId: string | null): MatchControllerState {
  return { ...state, selectedId: state.selectedId === instanceId ? null : instanceId }
}

export function setPlacementSide(state: MatchControllerState, side: Side): MatchControllerState {
  return { ...state, placementSide: side }
}

export function placeAthlete(state: MatchControllerState, side: Side, instanceId: string, hex: Hex): MatchControllerState {
  if (state.phase !== 'prep') return state
  const res = placeOnHex(humanCoach(state), side, instanceId, hex)
  if ('error' in res) {
    const text = res.error === 'board_full' ? `Board full: level up to field more than ${boardCap(humanCoach(state))}.` : res.error === 'bench_full' ? 'Bench is full.' : 'Cannot place there.'
    return { ...state, message: text }
  }
  return { ...withHuman(state, res), selectedId: null, message: '' }
}

export function unplaceAthlete(state: MatchControllerState, side: Side, instanceId: string): MatchControllerState {
  if (state.phase !== 'prep') return state
  const res = removeFromSide(humanCoach(state), side, instanceId)
  if ('error' in res) return { ...state, message: res.error === 'bench_full' ? 'Bench is full.' : '' }
  return { ...withHuman(state, res), message: '' }
}

export function arrangeBench(state: MatchControllerState, side: Side, instanceId: string, slot: number): MatchControllerState {
  if (state.phase !== 'prep') return state
  const res = dropOnBench(humanCoach(state), side, instanceId, slot)
  if ('error' in res) return { ...state, message: res.error === 'bench_full' ? 'Bench is full.' : '' }
  return { ...withHuman(state, res), message: '' }
}

export function setPlayCall(state: MatchControllerState, side: Side, playCallId: string): MatchControllerState {
  const human = humanCoach(state)
  const current = selectedCalls(human, side)
  const on = current.includes(playCallId)
  if (on && current.length === 1) return state
  const next = on ? current.filter((id) => id !== playCallId) : [...current, playCallId]
  const primary = on ? next[0]! : playCallId
  if (side === 'offense') return withHuman(state, { ...human, offensePlayCallId: primary, offensePlayCallIds: next })
  return withHuman(state, { ...human, defensePlayCallId: primary, defensePlayCallIds: next })
}

// ---------------------------------------------------------------------------
// Ready -> combat -> summary

function lineFor(match: MatchState, p: Pairing, out: MatchupOutcome): MatchupLine {
  const name = (id: string) => coachForPairing(match.coaches, id, p)?.displayName ?? id
  return {
    aId: p.aId,
    bId: p.bId,
    aName: name(p.aId),
    bName: name(p.bId),
    aPoints: out.result.aOffensePoints + out.result.aDefensePoints,
    bPoints: out.result.bOffensePoints + out.result.bDefensePoints,
    aDamage: out.result.aHpDamage,
    bDamage: out.result.bHpDamage,
    ghost: out.result.ghost,
  }
}

/** Lock in: every matchup resolves now; HP changes are held until the human's combat has played. */
export function markReady(state: MatchControllerState): MatchControllerState {
  if (state.phase !== 'prep') return state
  if (state.passiveOffer) return { ...state, message: `Choose your ${state.passiveOffer.label} passive first.` }
  const match = state.match
  let coaches = [...match.coaches]
  const lines: MatchupLine[] = []
  let combat: CombatState | null = null
  for (const p of match.pairings) {
    const a = coachForPairing(match.coaches, p.aId, p)
    const b = coachForPairing(match.coaches, p.bId, p)
    if (!a || !b) continue
    const out = resolveMatchup(a, b, matchupSeed(match, p), match.round, !!p.ghostOfId)
    coaches = applyMatchupToCoaches(coaches, out.result, match.round)
    lines.push(lineFor(match, p, out))
    if (p.aId === state.humanId || p.bId === state.humanId) {
      const humanIsA = p.aId === state.humanId
      const opp = humanIsA ? b : a
      combat = {
        pairing: p,
        opponentId: opp.id,
        opponentName: opp.displayName,
        humanIsA,
        humanSeries: humanIsA ? out.aSeries : out.bSeries,
        opponentSeries: humanIsA ? out.bSeries : out.aSeries,
        result: out.result,
        step: 'human-offense',
      }
    }
  }
  const pendingMatch: MatchState = { ...match, coaches }
  const next: MatchControllerState = { ...state, pendingMatch, pendingLines: lines, prepEndsAt: null, selectedId: null }
  if (!combat) return continueFromSummary(presentRoundResult(next), Date.now())
  return { ...next, phase: 'combat', combat, message: `Kickoff vs ${combat.opponentName}` }
}

/** The presentation finished one series. The second series returns straight to the board. */
export function advanceSeries(state: MatchControllerState, now = Date.now()): MatchControllerState {
  if (state.phase !== 'combat' || !state.combat) return state
  if (state.combat.step === 'human-offense') return { ...state, combat: { ...state.combat, step: 'opponent-offense' } }
  return continueFromSummary(presentRoundResult(state), now)
}

export function skipCombat(state: MatchControllerState, now = Date.now()): MatchControllerState {
  if (state.phase !== 'combat') return state
  return continueFromSummary(presentRoundResult(state), now)
}

function seriesLog(round: number, series: SeriesResult, who: string): CombatLogEntry[] {
  const out: CombatLogEntry[] = []
  for (const p of series.plays) {
    if (p.touchdown) out.push({ round, kind: 'score', text: `${who}: TD! ${p.why}` })
    else if (p.fgAttempt) out.push({ round, kind: p.fgMade ? 'score' : 'info', text: `${who}: ${p.why}` })
    else if (p.interception || p.fumble) out.push({ round, kind: 'turnover', text: `${who}: ${p.why}` })
    else if (p.yards >= 15 || p.sack) out.push({ round, kind: 'big', text: `${who}: ${p.why}` })
  }
  return out
}

/** Apply the round's HP and build the log. Online holds here until the server opens the next prep; solo continues immediately. */
export function presentRoundResult(state: MatchControllerState): MatchControllerState {
  if (state.phase !== 'combat' && !state.pendingMatch) return state
  return toSummary(state, state.combat)
}

function toSummary(state: MatchControllerState, combat: CombatState | null): MatchControllerState {
  const match = state.pendingMatch ?? state.match
  const round = state.match.round
  let summary: RoundSummary
  let log = state.log
  if (combat) {
    const r = combat.result
    const aTotal = r.aOffensePoints + r.aDefensePoints
    const bTotal = r.bOffensePoints + r.bDefensePoints
    const my = combat.humanIsA ? aTotal : bTotal
    const opp = combat.humanIsA ? bTotal : aTotal
    summary = {
      round,
      opponentName: combat.opponentName,
      myPoints: my,
      oppPoints: opp,
      damageDealt: combat.humanIsA ? r.aHpDamage : r.bHpDamage,
      damageTaken: combat.humanIsA ? r.bHpDamage : r.aHpDamage,
      outcome: my === opp ? 'tie' : my > opp ? 'win' : 'loss',
      lines: state.pendingLines,
      merges: state.roundMerges,
    }
    log = [...seriesLog(round, combat.humanSeries, 'You'), ...seriesLog(round, combat.opponentSeries, combat.opponentName), ...log].slice(0, 80)
  } else {
    summary = { round, opponentName: null, myPoints: 0, oppPoints: 0, damageDealt: 0, damageTaken: 0, outcome: 'bye', lines: state.pendingLines, merges: state.roundMerges }
  }
  return { ...state, match, pendingMatch: null, combat: null, phase: 'roundSummary', summary, log }
}

/** Leave the round summary: end the match or start the next round. */
export function continueFromSummary(state: MatchControllerState, now: number): MatchControllerState {
  if (state.phase !== 'roundSummary') return state
  const coaches = state.match.coaches
  const winnerId = pickWinner(coaches)
  const human = coaches.find((c) => c.id === state.humanId)
  if (winnerId || human?.eliminated || coaches.every((c) => c.eliminated)) {
    return {
      ...state,
      phase: 'finished',
      match: { ...state.match, winnerId },
      message: winnerId === state.humanId ? 'You win the match!' : human?.eliminated ? 'Eliminated.' : 'Match over.',
    }
  }
  return beginRound({ ...state, match: { ...state.match, round: state.match.round + 1 } }, now)
}

/** Soft timer: at zero an unanswered offering takes its first option and the human is auto-readied. */
export function tick(state: MatchControllerState, now: number): MatchControllerState {
  if (state.phase !== 'prep' || state.prepEndsAt === null || now < state.prepEndsAt) return state
  const picked = state.passiveOffer ? choosePassive(state, state.passiveOffer.options[0]!) : state
  return markReady(picked)
}

export function remainingPrepMs(state: MatchControllerState, now = Date.now()): number {
  if (state.prepEndsAt === null) return 0
  return Math.max(0, state.prepEndsAt - now)
}

/** Adds time while the game is paused so the soft timer doesn't run out. */
export function extendPrep(state: MatchControllerState, ms: number): MatchControllerState {
  if (state.prepEndsAt === null) return state
  return { ...state, prepEndsAt: state.prepEndsAt + ms }
}
