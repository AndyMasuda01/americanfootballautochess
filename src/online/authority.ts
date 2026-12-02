import { initMatch, runAiPassives, runAiPrep } from '../ai/headlessMatch.ts'
import { SAVE_VERSION, type CombatState, type MatchControllerState, type MatchupLine } from '../app/matchController.ts'
import { RULES } from '../data/rules.fixture.ts'
import {
  buyFromShop,
  buyXp,
  choosePassive,
  placeAthlete,
  sellAthlete,
  setPlayCall,
  toggleLock,
  toggleOfferLock,
  arrangeBench,
  unplaceAthlete,
  PASSIVE_PICK_MS,
} from '../app/matchController.ts'
import { boutWallMs } from '../arena/choreo.ts'
import { coachForPairing, matchupSeed, pickWinner, resolveMatchup, startRound, applyMatchupToCoaches } from '../sim/match.ts'
import { offerSeed, offeringForRound, rollOffer, type PassiveOffer } from '../sim/passives.ts'
import { initShop, refreshShopForRound, rerollShop, roundIncome } from '../sim/shop.ts'
import type { CoachState, MatchState, ShopState } from '../sim/types.ts'
import {
  COMBAT_END_SLACK_MS,
  EMPTY_ROOM_MS,
  MAX_HUMANS,
  PROTOCOL_VERSION,
  sanitizeName,
  type ClientMessage,
  type PrepCommand,
} from './protocol.ts'
import { pairingId, type WatchBout } from './watch.ts'

export type LobbySeatView = {
  name: string
  coachId: string | null
  host: boolean
  connected: boolean
  you: boolean
}

export type WireSnapshot = {
  v: typeof PROTOCOL_VERSION
  type: 'snapshot'
  code: string
  serverNow: number
  youAreHost: boolean
  coachId: string | null
  readyIds: string[]
  seats: LobbySeatView[]
  state: MatchControllerState | null
  /** Human matchups playing during combat. Empty otherwise. */
  bouts: WatchBout[]
  combatStartedAt: number | null
  /** Server time when every human replay has finished and prep opens. */
  combatEndsAt: number | null
}

export type WireError = { v: typeof PROTOCOL_VERSION; type: 'error'; error: string }

export type Outbound = { to: string; msg: WireSnapshot | WireError; kick?: boolean }

type Seat = { token: string; name: string; coachId: string | null; connId: string | null }
type Conn = { token: string | null; hits: number[] }

const PREP_TYPES = new Set<PrepCommand['type']>(['buy', 'sell', 'reroll', 'buyXp', 'toggleLock', 'lockOffer', 'place', 'unplace', 'bench', 'setCall', 'ready', 'pickPassive'])

function shopSeed(match: MatchState, coachIndex: number): number {
  return (match.matchSeed * 7 + match.round * 7919 + 13 + coachIndex * 9973) >>> 0
}

function incomeText(coach: CoachState, round: number): string {
  const income = roundIncome(coach, round)
  return `Round ${round}: +${income.total} gold (${income.base} base, ${income.interest} interest, ${income.streak} streak${income.passive ? `, ${income.passive} booster` : ''}).`
}

/** Authoritative lobby + match. One instance per room; tests drive it directly. */
export class OnlineRoom {
  private seats: Seat[] = []
  private conns = new Map<string, Conn>()
  private hostToken: string | null = null
  private phase: 'lobby' | 'prep' | 'combat' | 'finished' = 'lobby'
  private match: MatchState | null = null
  private shops = new Map<string, ShopState>()
  private offers = new Map<string, PassiveOffer | null>()
  private messages = new Map<string, string>()
  private merges = new Map<string, MatchControllerState['roundMerges']>()
  private ready = new Set<string>()
  private combats = new Map<string, CombatState>()
  private watchers = new Set<string>()
  private lines: MatchupLine[] = []
  private pending: MatchState | null = null
  private bouts: WatchBout[] = []
  private prepEndsAt: number | null = null
  private combatDeadline: number | null = null
  private combatStartedAt: number | null = null
  private vacantSince: number | null = null
  readonly code: string

  constructor(code: string) {
    this.code = code
  }

  handle(connId: string, raw: string, now: number): Outbound[] {
    this.expireIfEmpty(now)
    let msg: ClientMessage
    try {
      msg = JSON.parse(raw) as ClientMessage
    } catch {
      return [{ to: connId, msg: { v: PROTOCOL_VERSION, type: 'error', error: 'Bad message.' } }]
    }
    if (!msg || typeof msg !== 'object' || msg.v !== PROTOCOL_VERSION) {
      return [{ to: connId, msg: { v: PROTOCOL_VERSION, type: 'error', error: 'Protocol mismatch. Refresh the page.' }, kick: true }]
    }
    const conn = this.conns.get(connId) ?? { token: null, hits: [] }
    this.conns.set(connId, conn)
    conn.hits = conn.hits.filter((t) => now - t < 2000)
    if (conn.hits.length >= 25) return [{ to: connId, msg: { v: PROTOCOL_VERSION, type: 'error', error: 'Slow down.' } }]
    conn.hits.push(now)

    if (msg.type === 'hello') return this.hello(connId, conn, msg.token, msg.name, now)
    const seat = this.seats.find((s) => s.connId === connId)
    if (!seat) return [{ to: connId, msg: { v: PROTOCOL_VERSION, type: 'error', error: 'Join the lobby first.' } }]
    if (msg.type === 'start') {
      this.start(connId, (Math.imul(this.code.length * 997, now) ^ now) >>> 0, now)
      return this.snapshots(now)
    }
    if (msg.type === 'doneWatching') return []
    if (msg.type === 'cmd') {
      if (!this.isPrepCommand(msg.action)) return [{ to: connId, msg: { v: PROTOCOL_VERSION, type: 'error', error: 'Unknown command.' } }]
      this.command(seat, msg.action, now)
      return this.snapshots(now)
    }
    return [{ to: connId, msg: { v: PROTOCOL_VERSION, type: 'error', error: 'Unknown message.' } }]
  }

  disconnect(connId: string, now: number): Outbound[] {
    const seat = this.seats.find((s) => s.connId === connId)
    if (seat) seat.connId = null
    this.conns.delete(connId)
    if (this.conns.size === 0) this.vacantSince = now
    return this.snapshots(now)
  }

  tick(now: number): Outbound[] {
    this.expireIfEmpty(now)
    if (this.phase === 'prep' && this.prepEndsAt !== null && now >= this.prepEndsAt) {
      for (const id of this.livingHumans()) {
        const offer = this.offers.get(id)
        if (offer?.options[0]) this.apply(id, { type: 'pickPassive', id: offer.options[0] })
      }
      this.resolveRound(now)
      return this.snapshots(now)
    }
    if (this.phase === 'combat' && this.combatDeadline !== null && now >= this.combatDeadline) {
      this.advance(now)
      return this.snapshots(now)
    }
    return []
  }

  /** Test hook: start with a fixed seed. */
  start(connId: string, seed: number, now: number): void {
    const seat = this.seats.find((s) => s.connId === connId)
    if (!seat || seat.token !== this.hostToken || this.phase !== 'lobby') return
    if (!this.seats.length) return
    const base = initMatch(seed, MAX_HUMANS)
    const coaches = base.coaches.map((coach, i) => {
      const human = this.seats[i]
      if (!human) return coach
      human.coachId = `p${i}`
      return { ...coach, id: human.coachId, displayName: human.name, personality: 'balanced' as const }
    })
    this.match = { ...base, coaches }
    this.phase = 'prep'
    this.beginRound(now, true)
  }

  private hello(connId: string, conn: Conn, token: string, name: string, now: number): Outbound[] {
    if (!token || token.length > 80) return [{ to: connId, msg: { v: PROTOCOL_VERSION, type: 'error', error: 'Missing seat token.' }, kick: true }]
    const display = sanitizeName(name)
    const existing = this.seats.find((s) => s.token === token)
    if (existing) {
      existing.connId = connId
      existing.name = display
      conn.token = token
      this.vacantSince = null
      return this.snapshots(now)
    }
    if (this.phase !== 'lobby') return [{ to: connId, msg: { v: PROTOCOL_VERSION, type: 'error', error: 'That match already started.' }, kick: true }]
    if (this.seats.length >= MAX_HUMANS) return [{ to: connId, msg: { v: PROTOCOL_VERSION, type: 'error', error: 'Lobby is full.' }, kick: true }]
    const taken = new Set(this.seats.map((s) => s.name))
    let unique = display
    let n = 2
    while (taken.has(unique)) unique = `${display} ${n++}`.slice(0, 24)
    this.seats.push({ token, name: unique, coachId: null, connId })
    if (!this.hostToken) this.hostToken = token
    conn.token = token
    this.vacantSince = null
    return this.snapshots(now)
  }

  private command(seat: Seat, action: PrepCommand, now: number): void {
    if (this.phase !== 'prep' || !seat.coachId) {
      if (seat.coachId) this.messages.set(seat.coachId, 'Round is resolving.')
      return
    }
    const coach = this.match?.coaches.find((c) => c.id === seat.coachId)
    if (!coach || coach.eliminated) {
      this.messages.set(seat.coachId, 'Eliminated — spectating.')
      return
    }
    if (this.ready.has(seat.coachId) && action.type !== 'ready') {
      this.messages.set(seat.coachId, 'Locked in. Waiting for the lobby.')
      return
    }
    if (action.type === 'ready') {
      if (this.offers.get(seat.coachId)) {
        this.messages.set(seat.coachId, 'Choose your passive first.')
        return
      }
      this.ready.add(seat.coachId)
      this.messages.set(seat.coachId, 'Locked in. Waiting for the lobby.')
      if (this.livingHumans().every((id) => this.ready.has(id))) this.resolveRound(now)
      return
    }
    if (action.type === 'reroll') {
      this.reroll(seat.coachId)
      return
    }
    this.apply(seat.coachId, action)
  }

  /** Rerolls use a per-coach seed so two humans don't share a shop sequence. */
  private reroll(coachId: string): void {
    const match = this.match
    if (!match) return
    const index = match.coaches.findIndex((c) => c.id === coachId)
    const coach = match.coaches[index]
    const shop = this.shops.get(coachId)
    if (!coach || !shop) return
    const res = rerollShop(coach, shop, match.pool, shopSeed(match, index))
    if ('error' in res) {
      this.messages.set(coachId, 'Not enough gold to reroll.')
      return
    }
    const free = res.coach.freeRerolls < coach.freeRerolls
    this.match = { ...match, coaches: match.coaches.map((c) => (c.id === coachId ? res.coach : c)) }
    this.shops.set(coachId, res.shop)
    this.messages.set(coachId, free ? 'Free reroll!' : 'Shop rerolled.')
  }

  private apply(coachId: string, action: PrepCommand): void {
    const before = this.controller(coachId, 'prep')
    let next = before
    if (action.type === 'buy') next = buyFromShop(before, action.offerId)
    else if (action.type === 'sell') next = sellAthlete(before, action.instanceId)
    else if (action.type === 'buyXp') next = buyXp(before)
    else if (action.type === 'toggleLock') next = toggleLock(before)
    else if (action.type === 'lockOffer') next = toggleOfferLock(before, action.offerId)
    else if (action.type === 'place') next = placeAthlete(before, action.side, action.instanceId, action.hex)
    else if (action.type === 'unplace') next = unplaceAthlete(before, action.side, action.instanceId)
    else if (action.type === 'bench') next = arrangeBench(before, action.side, action.instanceId, action.slot)
    else if (action.type === 'setCall') next = setPlayCall(before, action.side, action.playCallId)
    else if (action.type === 'pickPassive') next = choosePassive(before, action.id)
    this.match = next.match
    this.shops.set(coachId, next.shop)
    this.offers.set(coachId, next.passiveOffer)
    this.messages.set(coachId, next.message)
    this.merges.set(coachId, next.roundMerges)
  }

  private beginRound(now: number, first: boolean): void {
    if (!this.match) return
    const notes = new Map<string, string>()
    if (!first && this.match.round > 1) {
      for (const id of this.humanIds()) {
        const coach = this.match.coaches.find((c) => c.id === id)
        if (coach && !coach.eliminated) notes.set(id, incomeText(coach, this.match.round))
      }
    }
    const humans = new Set(this.humanIds())
    let match = startRound(this.match)
    match = runAiPassives(match, humans)
    match = runAiPrep(match, humans)
    this.match = match
    this.ready.clear()
    this.combats.clear()
    this.watchers.clear()
    this.lines = []
    this.pending = null
    this.bouts = []
    this.combatStartedAt = null
    let anyOffer = false
    for (const id of humans) {
      const index = match.coaches.findIndex((c) => c.id === id)
      const coach = match.coaches[index]
      if (!coach || coach.eliminated) {
        this.messages.set(id, 'Eliminated — spectating.')
        continue
      }
      const seed = shopSeed(match, index)
      const prev = this.shops.get(id)
      this.shops.set(id, first || !prev ? initShop(match.pool, coach.level, seed) : refreshShopForRound(prev, match.pool, coach.level, seed))
      const offering = offeringForRound(match.round)
      const options = offering ? rollOffer(coach, offerSeed(match.matchSeed, match.round, id), offering.quarter) : []
      const offer = offering && options.length ? { ...offering, options } : null
      this.offers.set(id, offer)
      this.merges.set(id, [])
      if (offer) anyOffer = true
      this.messages.set(id, offer ? `${offer.label}: choose a passive.` : (notes.get(id) ?? 'Buy athletes, place them, then Ready.'))
    }
    this.phase = 'prep'
    this.prepEndsAt = now + RULES.prepTimerMs + (anyOffer ? PASSIVE_PICK_MS : 0)
    this.combatDeadline = null
  }

  private resolveRound(now: number): void {
    if (!this.match || this.phase !== 'prep') return
    const match = this.match
    let coaches = [...match.coaches]
    const lines: MatchupLine[] = []
    this.combats.clear()
    for (const p of match.pairings) {
      const a = coachForPairing(match.coaches, p.aId, p)
      const b = coachForPairing(match.coaches, p.bId, p)
      if (!a || !b) continue
      const out = resolveMatchup(a, b, matchupSeed(match, p), match.round, !!p.ghostOfId)
      coaches = applyMatchupToCoaches(coaches, out.result, match.round)
      const name = (id: string) => coachForPairing(match.coaches, id, p)?.displayName ?? id
      lines.push({
        aId: p.aId,
        bId: p.bId,
        aName: name(p.aId),
        bName: name(p.bId),
        aPoints: out.result.aOffensePoints + out.result.aDefensePoints,
        bPoints: out.result.bOffensePoints + out.result.bDefensePoints,
        aDamage: out.result.aHpDamage,
        bDamage: out.result.bHpDamage,
        ghost: out.result.ghost,
      })
      const humans = this.humanIds()
      for (const id of [p.aId, p.bId]) {
        if (!humans.includes(id)) continue
        const humanIsA = p.aId === id
        const opp = humanIsA ? b : a
        this.combats.set(id, {
          pairing: p,
          opponentId: opp.id,
          opponentName: opp.displayName,
          humanIsA,
          humanSeries: humanIsA ? out.aSeries : out.bSeries,
          opponentSeries: humanIsA ? out.bSeries : out.aSeries,
          result: out.result,
          step: 'human-offense',
        })
        this.watchers.add(id)
      }
      if (humans.includes(p.aId) || humans.includes(p.bId)) {
        this.bouts.push({
          id: pairingId(p.aId, p.bId),
          aId: p.aId,
          bId: p.bId,
          aName: name(p.aId),
          bName: name(p.bId),
          durationMs: boutWallMs(out.aSeries, out.bSeries),
          combat: {
            pairing: p,
            opponentId: b.id,
            opponentName: b.displayName,
            humanIsA: true,
            humanSeries: out.aSeries,
            opponentSeries: out.bSeries,
            result: out.result,
            step: 'human-offense',
          },
        })
      }
    }
    this.lines = lines
    this.pending = { ...match, coaches }
    this.phase = 'combat'
    this.prepEndsAt = null
    this.combatStartedAt = now
    if (this.bouts.length === 0) {
      this.combatDeadline = now
      this.advance(now)
      return
    }
    // Prep opens when the longest human game has played out at 1x. AI games do not hold the lobby.
    const longest = Math.max(...this.bouts.map((b) => b.durationMs))
    this.combatDeadline = now + longest + COMBAT_END_SLACK_MS
  }

  private advance(now: number): void {
    if (!this.match || !this.pending) return
    const match = this.pending
    const winnerId = pickWinner(match.coaches)
    const humansLeft = this.humanIds().filter((id) => !match.coaches.find((c) => c.id === id)?.eliminated)
    if (winnerId || humansLeft.length === 0) {
      this.match = { ...match, winnerId: winnerId ?? match.coaches[0]!.id }
      this.phase = 'finished'
      this.pending = null
      this.prepEndsAt = null
      this.combatDeadline = null
      this.combatStartedAt = null
      this.bouts = []
      for (const id of this.humanIds()) {
        const eliminated = match.coaches.find((c) => c.id === id)?.eliminated
        this.messages.set(id, id === this.match.winnerId ? 'You win the match!' : eliminated ? 'Eliminated.' : 'Match over.')
      }
      return
    }
    this.match = { ...match, round: match.round + 1 }
    this.pending = null
    this.combatStartedAt = null
    this.bouts = []
    this.beginRound(now, false)
  }

  private controller(coachId: string, phase: MatchControllerState['phase']): MatchControllerState {
    const match = this.match!
    const index = match.coaches.findIndex((c) => c.id === coachId)
    return {
      version: SAVE_VERSION,
      match,
      humanId: coachId,
      shop: this.shops.get(coachId) ?? initShop(match.pool, 1, shopSeed(match, Math.max(0, index))),
      phase,
      prepEndsAt: this.prepEndsAt,
      passiveOffer: this.offers.get(coachId) ?? null,
      combat: this.combats.get(coachId) ?? null,
      pendingMatch: this.pending,
      pendingLines: this.lines,
      summary: null,
      income: null,
      selectedId: null,
      placementSide: 'offense',
      message: this.messages.get(coachId) ?? '',
      log: [],
      roundMerges: this.merges.get(coachId) ?? [],
      testFlags: {},
    }
  }

  private humanIds(): string[] {
    return this.seats.flatMap((s) => (s.coachId ? [s.coachId] : []))
  }

  private livingHumans(): string[] {
    return this.humanIds().filter((id) => !this.match?.coaches.find((c) => c.id === id)?.eliminated)
  }

  private expireIfEmpty(now: number): void {
    if (this.vacantSince === null || this.conns.size > 0) return
    if (now - this.vacantSince < EMPTY_ROOM_MS) return
    this.seats = []
    this.hostToken = null
    this.phase = 'lobby'
    this.match = null
    this.shops.clear()
    this.offers.clear()
    this.messages.clear()
    this.merges.clear()
    this.ready.clear()
    this.combats.clear()
    this.watchers.clear()
    this.lines = []
    this.pending = null
    this.prepEndsAt = null
    this.combatDeadline = null
    this.combatStartedAt = null
    this.bouts = []
    this.vacantSince = null
  }

  private isPrepCommand(action: PrepCommand): action is PrepCommand {
    if (!action || typeof action !== 'object' || !PREP_TYPES.has(action.type)) return false
    if (action.type === 'place') {
      const hex = action.hex
      return (action.side === 'offense' || action.side === 'defense') && !!hex && Number.isInteger(hex.col) && Number.isInteger(hex.row) && typeof action.instanceId === 'string'
    }
    if (action.type === 'unplace') return (action.side === 'offense' || action.side === 'defense') && typeof action.instanceId === 'string'
    if (action.type === 'bench') {
      return (action.side === 'offense' || action.side === 'defense') && typeof action.instanceId === 'string' && Number.isInteger(action.slot)
    }
    if (action.type === 'buy' || action.type === 'sell' || action.type === 'lockOffer' || action.type === 'pickPassive' || action.type === 'setCall') {
      const id = 'offerId' in action ? action.offerId : 'instanceId' in action ? action.instanceId : 'id' in action ? action.id : action.playCallId
      return typeof id === 'string' && id.length > 0 && id.length < 80
    }
    return true
  }

  snapshots(now: number): Outbound[] {
    return [...this.conns.keys()].map((id) => ({ to: id, msg: this.view(id, now) }))
  }

  private view(connId: string, now: number): WireSnapshot {
    const seat = this.seats.find((s) => s.connId === connId)
    const coachId = seat?.coachId ?? null
    const playing = this.phase === 'prep' || this.phase === 'combat' || this.phase === 'finished'
    const phase = this.phase === 'lobby' ? 'prep' : this.phase
    return {
      v: PROTOCOL_VERSION,
      type: 'snapshot',
      code: this.code,
      serverNow: now,
      youAreHost: !!seat && seat.token === this.hostToken,
      coachId,
      readyIds: [...this.ready],
      seats: this.seats.map((s) => ({
        name: s.name,
        coachId: s.coachId,
        host: s.token === this.hostToken,
        connected: s.connId !== null && this.conns.has(s.connId),
        you: s.connId === connId,
      })),
      state: this.phase === 'lobby' || !coachId || !playing ? null : this.controller(coachId, phase),
      bouts: this.phase === 'combat' ? this.bouts : [],
      combatStartedAt: this.phase === 'combat' ? this.combatStartedAt : null,
      combatEndsAt: this.phase === 'combat' ? this.combatDeadline : null,
    }
  }
}
