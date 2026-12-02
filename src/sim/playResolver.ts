import { ATHLETE_BY_ID, callName } from '../data/athletes.ts'
import { RULES } from '../data/rules.fixture.ts'
import { FIELD_CENTER_Y, FIELD_WIDTH, GOAL_POST, GOAL_X, clampToField, dist, hexToField, runSpeed } from './field.ts'
import { jukeUsesSpin, spinDodge } from './jukeSpin.ts'
import { ROLE_LABELS } from './hex.ts'
import {
  ballFlight,
  easeBetween,
  lerpVec,
  polyline,
  pursue,
  round3,
  sampleTrack,
  sequence,
  type MotionFn,
  type Vec,
} from './motion.ts'
import { createRng, type Rng } from './rng.ts'
import type { TeamMods } from './schemes.ts'
import type {
  ActionEvent,
  ActionKind,
  BallKey,
  ClimaxType,
  DefenseAssignment,
  FieldUnit,
  OffenseAssignment,
  PlayCallDefinition,
  PlayResolution,
  PlayState,
  PresentationEvent,
  RouteType,
} from './types.ts'

export type KickerInfo = { rating: number; uid: string; name: string; definitionId: string | null }

export type PlayInput = {
  seed: number
  playIndex: number
  offense: FieldUnit[]
  defense: FieldUnit[]
  offenseMods: TeamMods
  defenseMods: TeamMods
  offenseCall: PlayCallDefinition
  defenseCall: PlayCallDefinition
  playState: PlayState
  mode: 'normal' | 'fg'
  kicker?: KickerInfo
}

type Outcome = {
  yards: number
  touchdown: boolean
  turnover: boolean
  sack: boolean
  incompletion: boolean
  interception: boolean
  fumble: boolean
  fgMade: boolean
  fgAttempt: boolean
  climax: ClimaxType
  why: string
  starIds: string[]
  endT: number
}

type Ctx = {
  rng: Rng
  input: PlayInput
  los: number
  start: Map<string, Vec>
  motion: Map<string, MotionFn>
  actions: ActionEvent[]
  ball: BallKey[]
  extraUnits: FieldUnit[]
  /** Players locked in a block until this time; post-play pursuit and follow motions start no earlier. */
  hold: Map<string, number>
}

const n = (v: number) => v / 100
const logistic = (x: number) => 1 / (1 + Math.exp(-x))
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/**
 * Chance a carrier breaks a tackle. The slope stays gentle and the ceiling is not automatic,
 * so a starred-up cheap back does not clear a whole defense and a higher-rarity back still has room above him.
 */
export function breakTackleChance(elusive: number, tackle: number, fromBehind: boolean): number {
  return clamp(0.19 + 0.85 * (elusive - tackle) + (fromBehind ? 0.08 : 0), 0.06, 0.62)
}

function gauss(rng: Rng): number {
  return (rng() + rng() + rng() + rng() - 2) * 1.73
}

function shortName(u: FieldUnit): string {
  const def = u.definitionId ? ATHLETE_BY_ID[u.definitionId] : undefined
  return def ? callName(def) : u.displayName
}

function sideTag(u: FieldUnit): string {
  if (u.hex.col < 3) return ' L'
  if (u.hex.col > 3) return ' R'
  return ''
}

function label(u: FieldUnit): string {
  return `${shortName(u)} (${ROLE_LABELS[u.role]}${sideTag(u)})`
}

export const ROUTE_NAMES: Record<RouteType, string> = {
  go: 'Go',
  post: 'Post',
  cross: 'Crosser',
  flat: 'Flat',
  curl: 'Curl',
  seam: 'Seam',
  drag: 'Drag',
  wheel: 'Wheel',
}

function act(ctx: Ctx, t: number, kind: ActionKind, actors: string[], at: Vec, impact: number, cut?: 1 | -1): void {
  ctx.actions.push({
    t: round3(t),
    kind,
    actors,
    x: round3(at.x),
    y: round3(at.y),
    impact: round3(clamp(impact, 0, 1)),
    ...(cut !== undefined ? { cut } : {}),
  })
}

function posOf(ctx: Ctx, uid: string, t: number): Vec {
  const fn = ctx.motion.get(uid)
  return fn ? fn(t) : ctx.start.get(uid)!
}

function startOf(ctx: Ctx, uid: string): Vec {
  return ctx.start.get(uid)!
}

export function pickQb(off: FieldUnit[]): FieldUnit {
  const pocket = off.filter((u) => u.role === 'POCKET')
  const pool = pocket.length ? pocket : off
  return [...pool].sort((a, b) => b.ratings.pass - a.ratings.pass)[0]!
}

export function pickCenter(off: FieldUnit[], qb: FieldUnit): FieldUnit {
  const line = off.filter((u) => u.role === 'LINE')
  if (!line.length) return qb
  return [...line].sort((a, b) => Math.abs(a.hex.col - 3) - Math.abs(b.hex.col - 3))[0]!
}

export function offAssignment(u: FieldUnit, call: PlayCallDefinition, qb: FieldUnit): OffenseAssignment {
  const a = call.offenseAssignments
  if (!a) return { kind: 'pass_block' }
  if (u.uid === qb.uid) return a.POCKET
  if (u.role === 'POCKET') return a.BACK
  return a[u.role as keyof typeof a] ?? { kind: 'pass_block' }
}

export function defAssignment(u: FieldUnit, call: PlayCallDefinition): DefenseAssignment {
  const a = call.defenseAssignments
  if (!a) return { kind: 'zone_hook' }
  return a[u.role as keyof typeof a] ?? { kind: 'zone_hook' }
}

/** Where a back meets the rusher he is protecting the quarterback from: just upfield of the QB, shaded toward that rusher. */
function protectSpot(qb: Vec, rusher: Vec): Vec {
  return clampToField(qb.x + 1.3, qb.y + (rusher.y - qb.y) * 0.45)
}

/** A back steps up into the hole to meet a blitzer; the rusher needs real time to get there. */
function pickupContact(back: Vec, rusher: Vec, rusherSpeed: number): { contact: Vec; engT: number } {
  const contact: Vec = { x: back.x + 1, y: (back.y * 2 + rusher.y) / 3 }
  return { contact, engT: Math.max(0.45, dist(rusher.x, rusher.y, contact.x + 0.45, contact.y) / (rusherSpeed * 0.8)) }
}

/**
 * How long a smoothstep needs to cover `yards` with its fastest moment at `speed`.
 * The curve peaks at 1.5 times the average, so the window is 1.5 times distance over speed.
 */
function smoothTravel(yards: number, speed: number): number {
  return (yards / Math.max(0.5, speed)) * 1.5
}

/** When a defender running at `speed` reaches a moving spot, and the spot he actually runs to. */
function closeOn(from: Vec, at: (t: number) => Vec, speed: number, minT = 0.35): { arrive: number; spot: Vec } {
  let t = minT
  let spot = at(t)
  for (let i = 0; i < 4; i++) {
    t = Math.max(minT, smoothTravel(dist(from.x, from.y, spot.x, spot.y), speed))
    spot = at(t)
  }
  const arrive = Math.max(minT, smoothTravel(dist(from.x, from.y, spot.x, spot.y), speed))
  return { arrive, spot }
}

/** Where a lineman's rusher meets him, and how long that step takes at his real speed. */
function lineEngage(rusher: Vec, blocker: Vec, speed: number): number {
  const contact: Vec = { x: blocker.x - 0.2, y: (blocker.y + rusher.y) / 2 }
  const engaged: Vec = { x: contact.x + 0.45, y: contact.y }
  return Math.max(0.45, smoothTravel(dist(rusher.x, rusher.y, engaged.x, engaged.y), speed))
}

/** How far a man defender is from picking up a receiver by alignment: mostly lateral, a little depth. */
function manCost(ctx: Ctx, d: FieldUnit, r: FieldUnit): number {
  const ds = startOf(ctx, d.uid)
  const rs = startOf(ctx, r.uid)
  return Math.abs(ds.y - rs.y) + Math.abs(ds.x - rs.x) * 0.25
}

function towardMiddle(y: number): number {
  return y < FIELD_CENTER_Y ? 1 : -1
}

/**
 * The downhill lane for a runner lined up at `start`. Inside zone takes a short step toward the
 * middle. An outside run bounces away from it. A draw stays on the track he is already on.
 */
export function runLane(start: Vec, style: 'inside' | 'outside' | 'draw'): number {
  const nudge = style === 'inside' ? 2 : style === 'outside' ? -8 : 0
  return clamp(start.y + towardMiddle(start.y) * nudge, 2, FIELD_WIDTH - 2)
}

/** Pace for closing on a mesh. The smoothstep peak stays inside a runner's real speed. */
export function meshPace(speedRating: number): number {
  return Math.max(1.2, runSpeed(speedRating) / 1.15)
}

/**
 * Where the exchange happens when both run at their own pace. The quarterback cannot leave until
 * `qbDelay` (the snap), so a slow snap or a much faster back puts the mesh closer to him.
 */
export function meetingPoint(qb: Vec, back: Vec, qbPace: number, backPace: number, qbDelay = 0): Vec {
  const span = dist(qb.x, qb.y, back.x, back.y)
  if (span < 0.4) return { x: (qb.x + back.x) / 2, y: (qb.y + back.y) / 2 }
  const q = Math.max(0.5, qbPace)
  const b = Math.max(0.5, backPace)
  const t = (span + Math.max(0, qbDelay) * q) / (q + b)
  const qbTravel = Math.min(span, Math.max(0, t - qbDelay) * q)
  const f = qbTravel / span
  return { x: qb.x + (back.x - qb.x) * f, y: qb.y + (back.y - qb.y) * f }
}

/** How long the snap takes. A center next to the quarterback stays on the normal beat; extra yards add time. */
export function snapCatchTime(from: Vec, to: Vec): number {
  return round3(0.28 + Math.max(0, dist(from.x, from.y, to.x, to.y) - 2) / 16)
}

export function routeWaypoints(route: RouteType, s: Vec, depthScale = 1): Vec[] {
  const m = towardMiddle(s.y)
  const P = (dx: number, dy: number): Vec => clampToField(s.x + dx * depthScale, s.y + dy)
  switch (route) {
    case 'go':
      return [s, P(30, -m * 1)]
    case 'seam':
      return [s, P(26, 0)]
    case 'post':
      return [s, P(10, 0), P(26, m * 10)]
    case 'curl':
      return [s, P(10, 0), P(8.5, m * 1.2)]
    case 'cross':
      return [s, P(3, m * 1), P(5.5, m * 24)]
    case 'drag':
      return [s, P(2, m * 1), P(2.5, m * 18)]
    case 'flat':
      return [s, P(1.5, -m * 1.5), P(3, -m * 9)]
    case 'wheel':
      return [s, P(1, -m * 6), P(20, -m * 8)]
  }
}

const ROUTE_READ_T: Record<RouteType, number> = { go: 2.5, seam: 2.2, post: 2.3, curl: 1.6, cross: 1.6, drag: 1.25, flat: 1.0, wheel: 2.4 }
const DEEP_ROUTES = new Set<RouteType>(['go', 'seam', 'post', 'wheel'])
const SHORT_ROUTES = new Set<RouteType>(['curl', 'drag', 'flat', 'cross'])

type CoverType = 'man' | 'press' | 'zone_deep' | 'zone_flat' | 'zone_hook' | 'bracket' | 'open'

const MATCHUP: Record<Exclude<CoverType, 'open' | 'press'>, Record<RouteType, number>> = {
  man: { go: 0.9, seam: 0.8, post: 0.7, cross: 1.1, drag: 0.8, curl: 0, flat: 0.3, wheel: 0.8 },
  zone_deep: { go: -1.4, seam: 0.9, post: -0.6, curl: 1.4, cross: 0.9, drag: 1.2, flat: 1.5, wheel: -0.3 },
  zone_flat: { go: 1.0, seam: 0.8, post: 0.8, curl: 0.4, cross: 0.2, drag: -0.3, flat: -1.4, wheel: 1.6 },
  zone_hook: { go: 1.2, seam: 0.6, post: -0.2, curl: -1.0, cross: -1.1, drag: -0.8, flat: 0.6, wheel: 1.0 },
  bracket: { go: -2, seam: -2, post: -2, cross: -1.6, drag: -1.4, curl: -1.8, flat: -1.2, wheel: -2 },
}

export function zoneCenter(kind: 'zone_deep' | 'zone_flat' | 'zone_hook', s: Vec, los: number): Vec {
  if (kind === 'zone_deep') return clampToField(Math.max(s.x, los + 15), s.y + (FIELD_CENTER_Y - s.y) * 0.12)
  if (kind === 'zone_hook') return clampToField(los + 7, s.y + (FIELD_CENTER_Y - s.y) * 0.2)
  return clampToField(los + 4, s.y - towardMiddle(s.y) * 4)
}

export const ZONE_RADIUS = { zone_deep: 9, zone_hook: 6, zone_flat: 6 }

type Receiver = {
  u: FieldUnit
  route: RouteType
  path: { at: MotionFn; endT: number }
  readT: number
  delay: number
}

type Coverage = { defender: FieldUnit | null; type: CoverType; extra: number }

type CarrierResult = {
  path: MotionFn
  endT: number
  end: Vec
  touchdown: boolean
  tackler: FieldUnit | null
  jukes: { t: number; defender: FieldUnit; at: Vec; trail: TrailPoint[]; cut: 1 | -1; resume?: TrailPoint }[]
  /** Diving attempts by pursuers who were a step short; `made` means the dive was the tackle. */
  dives: { t: number; defender: FieldUnit; at: Vec; made: boolean; trail: TrailPoint[]; launch: Vec; hit: Vec; resume?: TrailPoint }[]
  /** Where the tackler ran from (his chase), so the presentation never outruns his speed. */
  tacklerTrail: TrailPoint[]
  contactT: number
  fumble: boolean
}

type ChaseCandidate = { u: FieldUnit; pos: Vec; eligibleT: number }

type TrailPoint = { t: number; p: Vec }
/** A pursuer's chase: he runs straight lines at `vd` from the last trail point, which is where he is drawn. */
type Chase = { u: FieldUnit; vd: number; trail: TrailPoint[]; diveChecked: boolean; retries: number; retryAt: number }

/** Time a diver is airborne before his hands reach the carrier. */
const DIVE_AIR = 0.4
/** Distance from the diver's hips to the carrier when his outstretched hands reach the ankles (yards). */
const DIVE_HIP = 1.5
/** How much farther than a running stride the lunge can carry him (yards): about 2.5 yd/s faster than his top speed. */
const DIVE_EXTRA = 1.0
/** Chance a pursuer who ends up a step short actually leaves his feet. */
const DIVE_ATTEMPT = 0.55
/** How long a broken tackle carries a defender who is not chasing again. */
const WHIFF_TIME = 0.4
/** How long a missed dive slides before he stops and stays down. */
const DIVE_SLIDE_TIME = 0.35
/**
 * After a broken tackle he is chasing immediately, but he cannot attempt another tackle until this long has passed.
 * A missed dive does not use this: he stays down.
 */
export const RETRY_COOLDOWN = 1.5
/** Once that cooldown is over, a chasing defender tackles again only from this close. */
const TACKLE_PROXIMITY = 1.15

/** Where a broken tackle takes a defender who is done chasing: a step past the carrier, off to the side he came from. */
function pursuitWhiff(meet: Vec, from: Vec, direction: 1 | -1): Vec {
  return clampToField(meet.x + direction * 1.2, meet.y + (from.y > meet.y ? -1.6 : 1.6))
}

/** Where a defender plants after a miss he is going to chase: just short of the ball, on the line he came in on. */
function pursuitTurn(meet: Vec, from: Vec): Vec {
  const d = dist(from.x, from.y, meet.x, meet.y)
  if (d < 0.01) return meet
  const k = Math.min(0.9, d) / d
  return clampToField(meet.x - (meet.x - from.x) * k, meet.y - (meet.y - from.y) * k)
}

function diveSlide(hit: Vec, made: boolean, direction: 1 | -1): Vec {
  return clampToField(hit.x + direction * (made ? 0.9 : 1.4), hit.y)
}

/**
 * Run a ball carrier downfield against pursuing defenders. Contacts come from geometry (who can reach the carrier first),
 * broken tackles from ratings. Returns the carrier path and the tackle (or touchdown).
 */
function runCarrier(
  ctx: Ctx,
  carrier: FieldUnit,
  startPos: Vec,
  startT: number,
  leadIn: Vec[],
  chasers: ChaseCandidate[],
  elusiveBonus: number,
  direction: 1 | -1 = 1,
): CarrierResult {
  const rng = ctx.rng
  const speed = runSpeed(carrier.ratings.speed) * 0.96
  const goalX = direction === 1 ? GOAL_X + 1.5 : -1.5
  const elusive = 0.45 * n(carrier.ratings.speed) + 0.3 * n(carrier.ratings.power) + 0.25 * n(carrier.ratings.vision) + elusiveBonus

  let waypoints: Vec[] = [startPos, ...leadIn]
  let laneY = (leadIn.at(-1) ?? startPos).y
  const pushDownfield = (from: Vec): Vec => clampToField(goalX, clamp(from.y + (laneY - from.y), 2, FIELD_WIDTH - 2))
  waypoints.push(pushDownfield(waypoints.at(-1)!))

  const remaining: Chase[] = chasers.map((c) => {
    // Pursuers lose a beat reacting and take imperfect angles.
    const t = Math.max(startT, c.eligibleT) + 0.22
    return { u: c.u, vd: runSpeed(c.u.ratings.speed) * (0.84 + 0.1 * n(c.u.ratings.vision)), trail: [{ t, p: posOf(ctx, c.u.uid, t) }], diveChecked: false, retries: 0, retryAt: 0 }
  })
  const jukes: CarrierResult['jukes'] = []
  const dives: CarrierResult['dives'] = []
  let tackler: FieldUnit | null = null
  let tacklerTrail: TrailPoint[] = []
  let contactT = 0
  let end: Vec = waypoints.at(-1)!
  let path = polyline(waypoints, speed, startT)
  const fallFrom = (at: Vec, t: number, distance: number) => {
    const traveled: Vec[] = []
    for (let i = 0; i < waypoints.length; i++) if (path.times[i]! < t) traveled.push(waypoints[i]!)
    const fall = clampToField(at.x + direction * distance, at.y)
    waypoints = [...traveled, at, fall]
    path = polyline(waypoints, speed, startT)
    end = fall
  }

  for (let iter = 0; iter < 10; iter++) {
    path = polyline(waypoints, speed, startT)
    let best: { c: Chase; t: number; samples: TrailPoint[] } | null = null
    let near: { c: Chase; t: number; extra: number } | null = null
    for (const c of remaining) {
      const from = c.trail.at(-1)!
      let reached = false
      let extra = Infinity
      let extraT = 0
      // After a miss he is already chasing. The next tackle waits out the cooldown, then only lands if he has caught up.
      if (c.retries > 0) {
        let pos = from.p
        const samples: TrailPoint[] = []
        let since = 0
        const ready = Math.max(from.t, c.retryAt)
        for (let t = from.t + 0.05; t <= path.endT + 0.01; t += 0.05) {
          const tgt = path.at(t + 0.12)
          const gap = dist(pos.x, pos.y, tgt.x, tgt.y)
          if (gap > 0.01) {
            const step = Math.min(gap, c.vd * 0.05)
            pos = { x: pos.x + ((tgt.x - pos.x) / gap) * step, y: pos.y + ((tgt.y - pos.y) / gap) * step }
          }
          since += 0.05
          if (since >= 0.2) {
            samples.push({ t, p: pos })
            since = 0
          }
          if (t + 1e-6 < ready) continue
          const ball = path.at(t)
          if (dist(pos.x, pos.y, ball.x, ball.y) > TACKLE_PROXIMITY) continue
          if (samples.at(-1)?.t !== t) samples.push({ t, p: pos })
          if (!best || t < best.t) best = { c, t, samples }
          reached = true
          break
        }
        continue
      }
      const windowStart = Math.max(startT, from.t - 0.2)
      for (let t = windowStart; t <= path.endT + 0.01; t += 0.05) {
        const p = path.at(t)
        const reach = c.vd * Math.max(0, t - from.t) + 1.0
        const d = dist(from.p.x, from.p.y, p.x, p.y)
        if (d <= reach) {
          if (!best || t < best.t) best = { c, t, samples: [] }
          reached = true
          break
        }
        // A dive needs a pursuer at full speed: run to a launch point, then cover the rest in the air. `ex` is what
        // the lunge must cover beyond what running would; he leaves his feet the first moment it is within range.
        if (extra > DIVE_EXTRA && t - from.t > 0.3 + DIVE_AIR) {
          const ex = Math.max(0, d - DIVE_HIP) - c.vd * (t - from.t)
          if (ex < extra) {
            extra = ex
            extraT = t
          }
        }
      }
      const spaced = dives.length < 2 && (dives.length === 0 || extraT > dives.at(-1)!.t + 0.5)
      if (!reached && !c.diveChecked && spaced && extra <= DIVE_EXTRA && (!near || extraT < near.t)) near = { c, t: extraT, extra }
    }

    // A pursuer who will end up a step short may leave his feet before anyone else gets there.
    if (near && (!best || near.t < best.t)) {
      near.c.diveChecked = true
      if (rng() < DIVE_ATTEMPT) {
        const c = near.c
        const d = c.u
        const at = path.at(near.t)
        const from = c.trail.at(-1)!
        const span = Math.max(0.01, dist(from.p.x, from.p.y, at.x, at.y))
        const ux = (at.x - from.p.x) / span
        const uy = (at.y - from.p.y) / span
        const hit = clampToField(at.x - ux * DIVE_HIP, at.y - uy * DIVE_HIP)
        const toHit = Math.max(0, span - DIVE_HIP)
        const lunge = Math.min(toHit, c.vd * DIVE_AIR + Math.max(0, near.extra))
        const launch = { x: hit.x - ux * lunge, y: hit.y - uy * lunge }
        const skill = 0.45 * n(d.ratings.power) + 0.3 * n(d.ratings.speed) + 0.25 * n(d.ratings.vision)
        const pMake = clamp(0.55 + 0.5 * (skill - elusive) - 0.2 * (Math.max(0, near.extra) / DIVE_EXTRA), 0.2, 0.65)
        remaining.splice(remaining.indexOf(c), 1)
        const made = rng() < pMake
        const attempt: CarrierResult['dives'][number] = { t: near.t, defender: d, at, made, trail: c.trail, launch, hit }
        dives.push(attempt)
        if (made) {
          tackler = d
          contactT = near.t
          // Tripped up from behind: the carrier stumbles forward a little before going down.
          fallFrom(at, near.t, 0.8 + n(carrier.ratings.power) * 0.8)
          break
        }
        // A miss stays on the ground. He does not get up and chase.
      }
      continue
    }
    if (!best) break

    const chasedFrom = best.c.trail.at(-1)!.p
    if (best.samples.length) best.c.trail = [...best.c.trail, ...best.samples]
    const contactAt = path.at(best.t)
    const d = best.c.u
    const chaseFrom = best.c.trail.at(-1)!.p
    const tackle = 0.5 * n(d.ratings.power) + 0.25 * n(d.ratings.speed) + 0.25 * n(d.ratings.vision)
    const fromBehind = direction === 1 ? chasedFrom.x < contactAt.x - 1.5 : chasedFrom.x > contactAt.x + 1.5
    const pBreak = breakTackleChance(elusive, tackle, fromBehind)
    remaining.splice(remaining.indexOf(best.c), 1)

    if (rng() < pBreak) {
      // A spin dodge picks a side 50/50. A plain juke still cuts away from the chaser.
      // cutSense +1 is the carrier's left; fieldCut is that same step in field y.
      const actors = [carrier.uid, d.uid]
      const spin = jukeUsesSpin(round3(best.t), 0.5, actors)
      const away: 1 | -1 = chaseFrom.y > contactAt.y ? -1 : 1
      const cutSense: 1 | -1 = spin ? spinDodge(round3(best.t), 0.5, actors) : ((away * direction) as 1 | -1)
      const fieldCut = (cutSense * direction) as 1 | -1
      const juke: CarrierResult['jukes'][number] = { t: best.t, defender: d, at: contactAt, trail: best.c.trail, cut: cutSense }
      jukes.push(juke)
      laneY = clamp(contactAt.y + fieldCut * (2 + rng() * 2.5), 2.5, FIELD_WIDTH - 2.5)
      const cut = clampToField(contactAt.x + direction * 1.5, laneY)
      // Re-anchor: keep the traveled path up to the contact, then cut.
      const traveled: Vec[] = []
      for (let i = 0; i < waypoints.length; i++) {
        if (path.times[i]! < best.t) traveled.push(waypoints[i]!)
      }
      waypoints = [...traveled, contactAt, cut]
      waypoints.push(pushDownfield(cut))
      path = polyline(waypoints, speed, startT)
      // Survivors keep closing on the contact while the carrier cuts.
      for (const c of remaining) {
        const from = c.trail.at(-1)!
        if (best.t <= from.t) continue
        const travel = (best.t - from.t) * c.vd * 0.8
        const dd = dist(from.p.x, from.p.y, contactAt.x, contactAt.y)
        const f = dd > 0.01 ? Math.min(1, travel / dd) * 0.85 : 0
        c.trail = [...c.trail, { t: best.t, p: { x: from.p.x + (contactAt.x - from.p.x) * f, y: from.p.y + (contactAt.y - from.p.y) * f } }]
      }
      // He missed and keeps chasing. Another tackle has to wait out the cooldown, and he has to be next to the ball.
      const spot = pursuitTurn(contactAt, chaseFrom)
      juke.resume = { t: best.t, p: spot }
      best.c.retries += 1
      best.c.retryAt = best.t + RETRY_COOLDOWN
      best.c.diveChecked = true
      best.c.trail = [...best.c.trail, { t: best.t, p: spot }]
      remaining.push(best.c)
      continue
    }

    tackler = d
    tacklerTrail = best.c.trail
    contactT = best.t
    fallFrom(contactAt, best.t, 0.6 + n(carrier.ratings.power) * 1.4)
    break
  }

  if (!tackler) {
    path = polyline(waypoints, speed, startT)
    end = waypoints.at(-1)!
  }
  const touchdown = direction === 1 ? end.x >= GOAL_X : end.x <= 0
  const endT = tackler ? contactT + 0.45 : path.endT
  let fumble = false
  if (tackler) {
    const hit = n(tackler.ratings.power) - n(carrier.ratings.power)
    fumble = rng() < clamp(0.012 + 0.04 * Math.max(0, hit), 0.005, 0.05)
  }
  return { path: path.at, endT, end, touchdown, tackler, tacklerTrail, jukes, dives, contactT, fumble }
}

/** After the ball is live, every defender (except overrides) chases the carrier. */
function pursuitMotions(ctx: Ctx, defenders: FieldUnit[], fromT: number, endT: number, carrierPath: MotionFn, skip: Set<string>): void {
  for (const d of defenders) {
    if (skip.has(d.uid)) continue
    const before = ctx.motion.get(d.uid) ?? (() => startOf(ctx, d.uid))
    const t0 = Math.max(fromT, ctx.hold.get(d.uid) ?? 0)
    const chase = pursue(before(t0), t0, endT + 1, runSpeed(d.ratings.speed) * 0.92, carrierPath, 0.3, 1.2)
    ctx.motion.set(d.uid, sequence([{ from: 0, fn: before }, { from: t0, fn: chase }]))
  }
}

/**
 * A pursuer's drawn path: his earlier motion until the chase starts, then straight runs through each point at its time.
 * The points come from `runCarrier`, so no leg is faster than he can run (or, for a dive, lunge).
 */
function chaseMotion(before: MotionFn, trail: TrailPoint[], legs: TrailPoint[]): MotionFn {
  const arriveT = legs[0]!.t
  const lead = trail.filter((p) => p.t < arriveT - 0.05)
  const t0 = lead[0]?.t ?? Math.max(0, arriveT - 0.2)
  const pts = [{ t: t0, p: before(t0) }, ...lead.slice(1), ...legs]
  return (t) => {
    if (t <= t0) return before(t)
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!
      const b = pts[i]!
      if (t <= b.t) return lerpVec(a.p, b.p, b.t - a.t <= 1e-6 ? 1 : (t - a.t) / (b.t - a.t))
    }
    return pts.at(-1)!.p
  }
}

/** Arrival point just short of the carrier, on the line the pursuer is coming from. */
function approach(trail: TrailPoint[], meet: Vec, standoff: number): Vec {
  const from = trail.at(-1)?.p ?? meet
  const d = dist(from.x, from.y, meet.x, meet.y)
  if (d < 0.01) return meet
  const k = Math.min(standoff, d) / d
  return { x: meet.x - (meet.x - from.x) * k, y: meet.y - (meet.y - from.y) * k }
}

/** After a miss, keep chasing until the play ends if he was given another try and nothing later replaces this path. */
function resumedChase(res: CarrierResult, resume: TrailPoint | undefined, speed: number): MotionFn | null {
  if (!resume) return null
  const until = res.tackler ? res.contactT : res.endT
  if (resume.t >= until - 0.05) return null
  return pursue(resume.p, resume.t, until + 1, speed, res.path, 0.3, 1.2)
}

/** Tackler meets the carrier exactly at contact, then goes down with him. A broken tackle turns into a chase, unless he is done. */
function contactOverrides(ctx: Ctx, res: CarrierResult, direction: 1 | -1 = 1): Set<string> {
  const handled = new Set<string>()
  for (const j of res.jukes) {
    const d = j.defender
    const before = ctx.motion.get(d.uid) ?? (() => startOf(ctx, d.uid))
    const at = approach(j.trail, j.at, 0.8)
    const from = j.trail.at(-1)?.p ?? j.at
    const parts: { from: number; fn: MotionFn }[] = [
      { from: 0, fn: chaseMotion(before, j.trail, [{ t: j.t, p: at }]) },
    ]
    // A miss he is chasing starts the pursuit at the plant. A miss he is done with still carries him past.
    const again = resumedChase(res, j.resume, runSpeed(d.ratings.speed) * 0.92)
    if (again && j.resume) parts.push({ from: j.resume.t, fn: again })
    else parts.push({ from: j.t, fn: easeBetween(at, pursuitWhiff(j.at, from, direction), j.t, j.t + WHIFF_TIME) })
    ctx.motion.set(d.uid, sequence(parts))
    handled.add(d.uid)
  }
  // Divers run to a launch point, fly the last stretch at the carrier's heels, then slide and stay down.
  for (const dv of res.dives) {
    const d = dv.defender
    const before = ctx.motion.get(d.uid) ?? (() => startOf(ctx, d.uid))
    const launchT = dv.t - DIVE_AIR
    const slide = diveSlide(dv.hit, dv.made, direction)
    ctx.motion.set(
      d.uid,
      sequence([
        { from: 0, fn: chaseMotion(before, dv.trail, [{ t: launchT, p: dv.launch }, { t: dv.t, p: dv.hit }]) },
        { from: dv.t, fn: easeBetween(dv.hit, slide, dv.t, dv.t + DIVE_SLIDE_TIME) },
      ]),
    )
    handled.add(d.uid)
  }
  if (res.tackler && !res.dives.some((dv) => dv.made)) {
    const d = res.tackler
    const before = ctx.motion.get(d.uid) ?? (() => startOf(ctx, d.uid))
    const meet = res.path(res.contactT)
    const offset = approach(res.tacklerTrail, meet, 0.8)
    ctx.motion.set(
      d.uid,
      sequence([
        { from: 0, fn: chaseMotion(before, res.tacklerTrail, [{ t: res.contactT, p: offset }]) },
        { from: res.contactT, fn: easeBetween(offset, res.end, res.contactT, res.contactT + 0.4) },
      ]),
    )
    handled.add(d.uid)
  }
  return handled
}

function holdAfter(fn: MotionFn, t: number): MotionFn {
  return (tt) => fn(Math.min(tt, t))
}

/** Offense players without the ball jog toward the play once it's decided. */
function offenseFollow(ctx: Ctx, units: FieldUnit[], fromT: number, carrierPath: MotionFn, skip: Set<string>): void {
  for (const u of units) {
    if (skip.has(u.uid)) continue
    const before = ctx.motion.get(u.uid) ?? (() => startOf(ctx, u.uid))
    const t0 = Math.max(fromT, ctx.hold.get(u.uid) ?? 0)
    const follow = pursue(before(t0), t0, t0 + 6, runSpeed(u.ratings.speed) * 0.55, carrierPath, 0, 4)
    ctx.motion.set(u.uid, sequence([{ from: 0, fn: before }, { from: t0, fn: follow }]))
  }
}

function snapBall(ctx: Ctx, center: FieldUnit, receiver: FieldUnit, catchT: number): void {
  const c = startOf(ctx, center.uid)
  const r = posOf(ctx, receiver.uid, catchT)
  ctx.ball.push({ t: 0, x: c.x + 0.4, y: c.y, z: 0.4, holder: center.uid })
  ctx.ball.push(...ballFlight({ x: c.x + 0.4, y: c.y }, r, 0, catchT, 0.25, 0.4, 1.3, 4))
  ctx.ball.push({ t: catchT, x: r.x, y: r.y, z: 1.3, holder: receiver.uid })
}

// ---------------------------------------------------------------------------
// Pass plays

function resolvePass(ctx: Ctx): Outcome {
  const { rng, input, los } = ctx
  const off = input.offense
  const def = input.defense
  const oMods = input.offenseMods
  const dMods = input.defenseMods
  const isPA = input.offenseCall.family === 'play_action'
  const qb = pickQb(off)
  const center = pickCenter(off, qb)
  const qbAssign = offAssignment(qb, input.offenseCall, qb)
  const steps = qbAssign.kind === 'qb_drop' ? qbAssign.steps : 5
  const dropYards = steps === 3 ? 1.2 : steps === 5 ? 2.5 : 4
  const dropDur = steps === 3 ? 0.3 : steps === 5 ? 0.65 : 1.0
  const qbStart = startOf(ctx, qb.uid)
  const qbSpot: Vec = { x: qbStart.x - dropYards, y: qbStart.y }
  const snapCatch = snapCatchTime(startOf(ctx, center.uid), qbStart)

  // Play-action: the back and the quarterback meet for the fake. A wider split makes the fake later.
  const backs = off.filter((u) => u.uid !== qb.uid && offAssignment(u, input.offenseCall, qb).kind === 'fake')
  const fakeBack = backs[0]
  // Linebackers bite as hard as the back is a threat to run; a walk-on sells it for about 1 yard of separation.
  const fakeSell = fakeBack ? clamp(1.75 * (0.4 * n(fakeBack.ratings.speed) + 0.4 * n(fakeBack.ratings.power) + 0.2 * n(fakeBack.ratings.vision)), 0.3, 2.2) : 0.3
  let fakeT = snapCatch
  let fakeMesh: Vec | null = null
  let dropT: number
  let qbMotion: MotionFn
  if (isPA && fakeBack) {
    const backStart = startOf(ctx, fakeBack.uid)
    const qbPace = meshPace(qb.ratings.speed)
    const backPace = meshPace(fakeBack.ratings.speed)
    fakeMesh = meetingPoint(qbStart, backStart, qbPace, backPace, snapCatch)
    const qbLeg = dist(qbStart.x, qbStart.y, fakeMesh.x, fakeMesh.y) / qbPace
    const backLeg = dist(backStart.x, backStart.y, fakeMesh.x, fakeMesh.y) / backPace
    fakeT = Math.max(snapCatch + qbLeg, backLeg) + 0.1
    dropT = fakeT + dropDur
    const mesh = fakeMesh
    qbMotion = sequence([
      { from: 0, fn: easeBetween(qbStart, mesh, snapCatch, Math.max(snapCatch + 0.05, snapCatch + qbLeg)) },
      { from: fakeT, fn: easeBetween(mesh, qbSpot, fakeT, dropT) },
    ])
  } else {
    dropT = snapCatch + dropDur
    qbMotion = easeBetween(qbStart, qbSpot, snapCatch, dropT)
  }
  ctx.motion.set(qb.uid, qbMotion)

  // --- Protection ---
  const rushers = def.filter((u) => ['rush', 'contain', 'blitz'].includes(defAssignment(u, input.defenseCall).kind))
  const blockers = off.filter((u) => {
    if (u.uid === qb.uid) return false
    const a = offAssignment(u, input.offenseCall, qb)
    return a.kind === 'pass_block' || (a.kind === 'fake' && a.then === 'block')
  })
  const backfield = (u: FieldUnit) => u.role === 'BACK' || u.role === 'POCKET'
  const frontBlockers = blockers.filter((u) => !backfield(u))
  const backBlockers = blockers.filter(backfield)
  const chippers = off.filter((u) => u.uid !== qb.uid && offAssignment(u, input.offenseCall, qb).kind === 'chip')
  type RushResult = { rusher: FieldUnit; blocker: FieldUnit | null; won: boolean; winT: number; arrival: number; margin: number; pickup: boolean; chip: FieldUnit | null }
  const rushResults: RushResult[] = []
  const rushOrder = [...rushers].sort((a, b) => Math.abs(startOf(ctx, a.uid).y - FIELD_CENTER_Y) - Math.abs(startOf(ctx, b.uid).y - FIELD_CENTER_Y))
  // The line and receivers take the rushers in front of them; backs pick up whoever is left (usually the blitz).
  const pairs = new Map<string, { blocker: FieldUnit; pickup: boolean }>()
  for (const r of rushOrder) {
    const rs = startOf(ctx, r.uid)
    const b = [...frontBlockers].sort((x, y) => Math.abs(startOf(ctx, x.uid).y - rs.y) - Math.abs(startOf(ctx, y.uid).y - rs.y))[0]
    if (b && Math.abs(startOf(ctx, b.uid).y - rs.y) < 12) {
      frontBlockers.splice(frontBlockers.indexOf(b), 1)
      pairs.set(r.uid, { blocker: b, pickup: false })
    }
  }
  // A chipping back stays in when a rusher would otherwise come free; he only releases if nobody needs picking up.
  const stayIn = new Set<string>()
  for (const pool of [backBlockers, chippers]) {
    for (const r of rushOrder) {
      if (pairs.has(r.uid)) continue
      const rs = startOf(ctx, r.uid)
      const b = [...pool].sort((x, y) => Math.abs(startOf(ctx, x.uid).y - rs.y) - Math.abs(startOf(ctx, y.uid).y - rs.y))[0]
      if (b && Math.abs(startOf(ctx, b.uid).y - rs.y) < 14) {
        pool.splice(pool.indexOf(b), 1)
        pairs.set(r.uid, { blocker: b, pickup: true })
        if (pool === chippers) stayIn.add(b.uid)
      }
    }
  }
  const chipsLeft = [...chippers]
  for (const r of rushOrder) {
    const rs = startOf(ctx, r.uid)
    const kind = defAssignment(r, input.defenseCall).kind
    const pair = pairs.get(r.uid)
    const blocker = pair?.blocker ?? null
    const speed = runSpeed(r.ratings.speed)
    const blitzBoost = kind === 'blitz' ? dMods.blitz * 0.5 : 0
    if (!blocker) {
      const delay = kind === 'blitz' ? 0.3 : 0.1
      const arrival = delay + dist(rs.x, rs.y, qbSpot.x, qbSpot.y) / speed + 0.25
      rushResults.push({ rusher: r, blocker: null, won: true, winT: delay, arrival, margin: 1, pickup: false, chip: null })
      continue
    }
    // A back releasing on a route chips the nearest rusher on his way out: his block rating helps the lineman.
    const chipper = pair!.pickup ? undefined : chipsLeft.find((c) => Math.abs(startOf(ctx, c.uid).y - rs.y) < 5)
    if (chipper) chipsLeft.splice(chipsLeft.indexOf(chipper), 1)
    const chip = chipper ? 0.03 + 0.2 * n(chipper.ratings.block) : 0
    const rushPow = 0.55 * n(r.ratings.power) + 0.45 * n(r.ratings.speed) + dMods.pressure * 0.5 + blitzBoost
    // Picking up a blitz is as much recognition as strength.
    const blockPow = pair!.pickup
      ? 0.5 * n(blocker.ratings.block) + 0.2 * n(blocker.ratings.power) + 0.3 * n(blocker.ratings.vision) - oMods.passBias * 0.2
      : 0.7 * n(blocker.ratings.block) + 0.3 * n(blocker.ratings.power) + chip - oMods.passBias * 0.2
    const margin = rushPow - blockPow
    let pWin = logistic(margin * 6 - 1.05)
    if (kind === 'contain') pWin *= 0.6
    const won = rng() < pWin
    const engT = pair!.pickup ? pickupContact(startOf(ctx, blocker.uid), rs, speed).engT : lineEngage(rs, startOf(ctx, blocker.uid), speed)
    const winT = Math.max(engT, 1.5 - clamp(margin, -0.2, 0.3) * 1.5 + rng() * 0.6)
    const arrival = winT + 6.5 / speed + 0.2
    rushResults.push({ rusher: r, blocker, won, winT, arrival, margin, pickup: pair!.pickup, chip: chipper ?? null })
  }
  // A back who has to cross the formation for the fake cannot also be blocking during the trip.
  if (fakeBack && fakeMesh) {
    for (const r of rushResults) {
      if (r.blocker?.uid !== fakeBack.uid) continue
      const rs = startOf(ctx, r.rusher.uid)
      const leg = dist(fakeMesh.x, fakeMesh.y, rs.x, rs.y)
      const earliest = fakeT + leg / meshPace(fakeBack.ratings.speed)
      if (r.winT < earliest) {
        r.arrival += earliest - r.winT
        r.winT = earliest
      }
    }
  }
  const winners = rushResults.filter((r) => r.won).sort((a, b) => a.arrival - b.arrival)
  const pressure = winners[0] ?? null
  const pressureT = pressure ? pressure.arrival : 4.3 + rng() * 0.6

  // --- Routes ---
  const receivers: Receiver[] = []
  for (const u of off) {
    if (u.uid === qb.uid) continue
    const a = offAssignment(u, input.offenseCall, qb)
    let route: RouteType | null = null
    let delay = 0
    if (a.kind === 'route') route = a.route
    else if (a.kind === 'chip' && !stayIn.has(u.uid)) {
      route = a.then
      delay = 0.55
    } else if (a.kind === 'fake' && a.then !== 'block') {
      route = a.then
      delay = 0.7
    }
    if (!route) continue
    const s = startOf(ctx, u.uid)
    const pts = routeWaypoints(route, s, 0.9 + rng() * 0.22)
    const speed = runSpeed(u.ratings.speed) * (0.92 + rng() * 0.06)
    const line = polyline(pts, speed, delay)
    const readT = ROUTE_READ_T[route] + delay + (rng() - 0.5) * 0.3
    receivers.push({ u, route, path: { at: line.at, endT: line.endT }, readT, delay })
    ctx.motion.set(u.uid, line.at)
  }

  // --- Coverage ---
  const coverers = def.filter((u) => !rushers.includes(u))
  const deepHelp = coverers.some((u) => {
    const k = defAssignment(u, input.defenseCall).kind
    return k === 'zone_deep' || k === 'bracket'
  })
  const coverage = new Map<string, Coverage>()
  const danger = (r: Receiver) => n(r.u.ratings.speed) * 0.5 + n(r.u.ratings.hands) * 0.5
  const byDanger = [...receivers].sort((a, b) => danger(b) - danger(a))

  const manDefs = coverers.filter((u) => defAssignment(u, input.defenseCall).kind === 'man')
  const bracketDefs = coverers.filter((u) => defAssignment(u, input.defenseCall).kind === 'bracket')
  const zoneDefs = coverers.filter((u) => ['zone_deep', 'zone_flat', 'zone_hook'].includes(defAssignment(u, input.defenseCall).kind))

  // Man: greedy nearest pairing by alignment.
  const openMan = [...manDefs]
  const unmatched: Receiver[] = []
  for (const r of byDanger) {
    const rs = startOf(ctx, r.u.uid)
    let bi = -1
    let bd = Infinity
    openMan.forEach((d, i) => {
      const ds = startOf(ctx, d.uid)
      const cost = Math.abs(ds.y - rs.y) + Math.abs(ds.x - rs.x) * 0.25
      if (cost < bd) {
        bd = cost
        bi = i
      }
    })
    if (bi >= 0 && bd < 20) {
      const d = openMan.splice(bi, 1)[0]!
      const press = (defAssignment(d, input.defenseCall) as { press?: boolean }).press === true
      coverage.set(r.u.uid, { defender: d, type: press ? 'press' : 'man', extra: 0 })
    } else unmatched.push(r)
  }
  // Bracket the most dangerous receiver.
  if (bracketDefs.length && byDanger[0]) {
    const top = byDanger[0]
    coverage.set(top.u.uid, { defender: bracketDefs[0]!, type: 'bracket', extra: 0 })
    const idx = unmatched.indexOf(top)
    if (idx >= 0) unmatched.splice(idx, 1)
  }
  // Leftover man defenders spy underneath; extra bracket safeties sit deep.
  for (const d of openMan) zoneDefs.push(d)
  for (const d of bracketDefs.slice(1)) zoneDefs.push(d)

  // Zones: the closest zone defender to the receiver's read point takes him; overloaded zones leak.
  const zoneLoad = new Map<string, Receiver[]>()
  for (const r of unmatched) {
    const p = r.path.at(r.readT)
    let best: { d: FieldUnit; extra: number; type: CoverType } | null = null
    for (const d of zoneDefs) {
      const kindRaw = defAssignment(d, input.defenseCall).kind
      const kind = (kindRaw === 'man' ? 'zone_hook' : kindRaw === 'bracket' ? 'zone_deep' : kindRaw) as 'zone_deep' | 'zone_flat' | 'zone_hook'
      const zc = zoneCenter(kind, startOf(ctx, d.uid), los)
      const extra = Math.max(0, dist(zc.x, zc.y, p.x, p.y) - ZONE_RADIUS[kind])
      if (!best || extra < best.extra) best = { d, extra, type: kind }
    }
    if (best && best.extra < 9) {
      coverage.set(r.u.uid, { defender: best.d, type: best.type, extra: best.extra })
      const list = zoneLoad.get(best.d.uid) ?? []
      list.push(r)
      zoneLoad.set(best.d.uid, list)
    } else coverage.set(r.u.uid, { defender: null, type: 'open', extra: 0 })
  }
  const overload = new Set<string>()
  for (const list of zoneLoad.values()) {
    if (list.length < 2) continue
    const sorted = [...list].sort((a, b) => b.path.at(b.readT).x - a.path.at(a.readT).x)
    for (const r of sorted.slice(1)) overload.add(r.u.uid)
  }

  const blitzers = rushers.filter((u) => defAssignment(u, input.defenseCall).kind === 'blitz').length
  // Where each coverer is expected to be at a given time: with his man, or sitting in his zone.
  const expectedSpot = (d: FieldUnit, t: number): Vec => {
    const mine = receivers.find((r) => {
      const c = coverage.get(r.u.uid)
      return c?.defender?.uid === d.uid && (c.type === 'man' || c.type === 'press' || c.type === 'bracket')
    })
    if (mine) return mine.path.at(t)
    const k = defAssignment(d, input.defenseCall).kind
    const zk = k === 'zone_deep' || k === 'bracket' ? 'zone_deep' : k === 'zone_flat' ? 'zone_flat' : 'zone_hook'
    return zoneCenter(zk, startOf(ctx, d.uid), los)
  }
  const crossers = receivers.filter((r) => r.route === 'cross' || r.route === 'drag').length
  const sepOf = new Map<string, number>()
  for (const r of receivers) {
    const cov = coverage.get(r.u.uid)!
    let sep: number
    if (!cov.defender || cov.type === 'open') {
      const p = r.path.at(r.readT)
      const nearest = Math.min(30, ...coverers.map((d) => {
        const e = expectedSpot(d, r.readT)
        return dist(e.x, e.y, p.x, p.y)
      }))
      sep = clamp(0.45 * nearest - 0.6, 0, 6) + rng() * 1.2
    } else {
      const d = cov.defender
      sep =
        0.1 +
        6 * (n(r.u.ratings.speed) - n(d.ratings.speed)) +
        4.5 * (0.5 * n(r.u.ratings.vision) + 0.5 * n(r.u.ratings.hands) - n(d.ratings.cover))
      if (cov.type === 'press') {
        sep += SHORT_ROUTES.has(r.route) ? -0.8 : r.u.ratings.speed > d.ratings.speed ? 1.0 : -0.6
        sep += MATCHUP.man[r.route]
      } else {
        sep += MATCHUP[cov.type][r.route]
      }
      if ((cov.type === 'man' || cov.type === 'press') && DEEP_ROUTES.has(r.route) && deepHelp) sep -= 1.2
      // Mesh rub: crossing receivers pick off man defenders trailing them.
      if ((cov.type === 'man' || cov.type === 'press') && (r.route === 'cross' || r.route === 'drag') && crossers >= 2) sep += 2.2
      sep += cov.extra * 0.45
      if (overload.has(r.u.uid)) sep += 1.8
      sep -= dMods.coverage * 3
      if (isPA) sep += oMods.playAction * 3 + (cov.type === 'zone_hook' || d.role === 'BOX' ? fakeSell : 0)
      // A back the safeties respect pulls them a step down, opening the shot behind them.
      if (isPA && DEEP_ROUTES.has(r.route) && (cov.type === 'zone_deep' || cov.type === 'bracket')) sep += 0.6 * (fakeSell - 0.7)
      sep += gauss(rng) * 1.1
    }
    if (DEEP_ROUTES.has(r.route)) sep += oMods.deepThreat * 3
    sep += oMods.passBias * 2
    if (blitzers > 0 && SHORT_ROUTES.has(r.route)) sep += 0.4
    sepOf.set(r.u.uid, sep)
  }

  // --- Defender motion before the throw ---
  for (const d of coverers) {
    const ds = startOf(ctx, d.uid)
    const covered = receivers.find((r) => coverage.get(r.u.uid)?.defender?.uid === d.uid)
    const kind = defAssignment(d, input.defenseCall).kind
    if (covered && (kind === 'man' || kind === 'bracket')) {
      const sep = sepOf.get(covered.u.uid) ?? 1
      const cushion = kind === 'bracket' ? 3 : 0
      const speed = runSpeed(d.ratings.speed)
      const aim = (t: number) => {
        const rp = covered.path.at(t)
        return { x: rp.x + cushion, y: rp.y }
      }
      const { arrive, spot } = closeOn(ds, aim, speed)
      const align = easeBetween(ds, spot, 0, arrive)
      const mirror = (t: number) => {
        const rp = covered.path.at(t)
        const grow = clamp(t / Math.max(0.5, covered.readT), 0, 1)
        const gap = 0.7 + Math.max(0, sep) * grow * 0.8
        return { x: rp.x - gap * 0.6 + cushion, y: rp.y + (ds.y > rp.y ? 0.6 : -0.6) * grow }
      }
      const joined = mirror(arrive)
      const hold = { x: spot.x - joined.x, y: spot.y - joined.y }
      ctx.motion.set(d.uid, (t) => {
        if (t < arrive) return align(t)
        const m = mirror(t)
        return { x: m.x + hold.x, y: m.y + hold.y }
      })
    } else {
      const zk = (kind === 'zone_deep' || kind === 'bracket' ? 'zone_deep' : kind === 'zone_flat' ? 'zone_flat' : 'zone_hook') as 'zone_deep' | 'zone_flat' | 'zone_hook'
      const zc = zoneCenter(zk, ds, los)
      const biting = isPA && !!fakeBack && (d.role === 'BOX' || kind === 'zone_hook')
      const biteLen = biting ? 0.2 + 0.25 * fakeSell : 0
      const biteStart = biting ? Math.max(0.05, fakeT - biteLen) : 0.1
      const biteEnd = biteStart + (biting ? biteLen : 0.05)
      const bitten: Vec = biting ? { x: ds.x - 1, y: ds.y } : ds
      const step = easeBetween(ds, bitten, biteStart, biteEnd)
      const drop = polyline([bitten, zc], runSpeed(d.ratings.speed) * 0.85, biteEnd)
      const mine = receivers.filter((r) => coverage.get(r.u.uid)?.defender?.uid === d.uid)
      ctx.motion.set(d.uid, (t) => {
        if (t < biteEnd) return step(t)
        const base = drop.at(t)
        if (!mine.length || t < drop.endT) return base
        const rp = mine[0]!.path.at(t)
        const f = clamp((t - drop.endT) / 1.5, 0, 0.5)
        return { x: base.x + (rp.x - base.x) * f, y: base.y + (rp.y - base.y) * f }
      })
    }
  }

  // --- Line motion ---
  for (const b of [...blockers, ...off.filter((u) => stayIn.has(u.uid))]) {
    const bs = startOf(ctx, b.uid)
    const matchup = rushResults.find((r) => r.blocker?.uid === b.uid)
    const set: Vec = { x: bs.x - 1.1, y: bs.y }
    if (!matchup) {
      if (fakeBack?.uid === b.uid && fakeMesh) {
        ctx.motion.set(
          b.uid,
          sequence([
            { from: 0, fn: easeBetween(bs, fakeMesh, 0, Math.max(0.05, fakeT - 0.1)) },
            { from: fakeT, fn: easeBetween(fakeMesh, set, fakeT, fakeT + 0.5) },
          ]),
        )
      } else ctx.motion.set(b.uid, easeBetween(bs, set, 0, 0.5))
      continue
    }
    const r = matchup.rusher
    const rs = startOf(ctx, r.uid)
    const pick = matchup.pickup ? pickupContact(bs, rs, runSpeed(r.ratings.speed)) : null
    const contact: Vec = pick ? pick.contact : { x: set.x + 0.9, y: (set.y + rs.y) / 2 }
    const engagedB: Vec = { x: contact.x - 0.45, y: contact.y }
    const engagedR: Vec = { x: contact.x + 0.45, y: contact.y }
    const fakeTarget = fakeBack?.uid === b.uid ? fakeMesh : null
    const sellingFake = fakeTarget !== null
    const engT = sellingFake ? matchup.winT : pick ? pick.engT : lineEngage(rs, bs, runSpeed(r.ratings.speed))
    const winT = matchup.winT
    const approach = fakeTarget ? easeBetween(bs, fakeTarget, 0, Math.max(0.05, fakeT - 0.1)) : easeBetween(bs, engagedB, 0, engT)
    ctx.motion.set(
      b.uid,
      sequence([
        { from: 0, fn: approach },
        ...(fakeTarget ? [{ from: fakeT, fn: easeBetween(fakeTarget, engagedB, fakeT, engT) }] : []),
        ...(matchup.won ? [{ from: winT, fn: easeBetween(engagedB, { x: engagedB.x - 0.8, y: engagedB.y + 1 }, winT, winT + 0.4) }] : []),
      ]),
    )
    if (matchup.won) {
      const engaged = easeBetween(rs, engagedR, 0, engT)
      const chase = pursue(engagedR, winT, 8, runSpeed(r.ratings.speed), qbMotion, 0, 0.7)
      ctx.motion.set(r.uid, sequence([{ from: 0, fn: engaged }, { from: winT, fn: chase }]))
      act(ctx, winT, 'block_win', [r.uid, b.uid], engagedR, 0.35)
    } else {
      ctx.motion.set(r.uid, (t) => {
        const p = easeBetween(rs, engagedR, 0, engT)(t)
        return t < engT ? p : { x: engagedR.x + Math.sin(t * 9) * 0.15, y: engagedR.y + Math.cos(t * 7) * 0.12 }
      })
    }
    if (matchup.pickup) act(ctx, engT, 'engage', [b.uid, r.uid], contact, matchup.won ? 0.2 : 0.35)
    if (matchup.chip) {
      const c = matchup.chip
      const cs = startOf(ctx, c.uid)
      const route = ctx.motion.get(c.uid)
      const lean: Vec = { x: cs.x + 0.4, y: cs.y + clamp(rs.y - cs.y, -0.9, 0.9) }
      if (route) ctx.motion.set(c.uid, sequence([{ from: 0, fn: easeBetween(cs, lean, 0, 0.3) }, { from: 0.3, fn: easeBetween(lean, cs, 0.3, 0.55) }, { from: 0.55, fn: route }]))
    }
  }
  for (const rr of rushResults.filter((r) => !r.blocker)) {
    const rs = startOf(ctx, rr.rusher.uid)
    ctx.motion.set(rr.rusher.uid, pursue(rs, rr.winT, 8, runSpeed(rr.rusher.ratings.speed), qbMotion, 0, 0.7))
  }

  snapBall(ctx, center, qb, snapCatch)
  act(ctx, 0, 'snap', [center.uid, qb.uid], startOf(ctx, center.uid), 0.1)
  if (isPA && fakeBack && fakeMesh) act(ctx, fakeT, 'fake', [qb.uid, fakeBack.uid], fakeMesh, 0.25)
  if (pressure) act(ctx, Math.max(0.5, pressure.arrival - 0.45), 'pressure', [pressure.rusher.uid, qb.uid], qbSpot, 0.3)

  // --- QB decision ---
  const vision = n(qb.ratings.vision)
  // The QB's internal clock is noisy: low-vision passers hold the ball too long.
  const feltPressureT = pressureT + 0.25 + gauss(rng) * 0.55 * (1.3 - vision)
  const candidates = receivers
    .map((r) => {
      const readT = Math.max(r.readT, dropT)
      const sep = sepOf.get(r.u.uid) ?? 0
      const depth = r.path.at(readT + 0.7).x - los
      // Expected gain as the QB sees it: catch chance times depth plus room to run.
      const seen = sep + gauss(rng) * (1.25 - vision)
      const pSeen = logistic(-0.4 + 0.9 * seen + 1.2 * n(qb.ratings.pass) - 0.05 * Math.max(0, depth))
      const perceived = pSeen * (Math.max(0, depth) + 1 + 0.5 * clamp(seen, 0, 4)) - (1 - pSeen) * 1.5
      return { r, readT, sep, perceived }
    })
    .filter((c) => c.readT <= feltPressureT - 0.15)
    .sort((a, b) => b.perceived - a.perceived)

  const choice = candidates[0]
  const heldTooLong = !!pressure && !!choice && choice.readT > pressureT - 0.1
  if (!choice || heldTooLong || (choice.perceived < -0.5 && pressure && pressureT < 3)) {
    // Sack, scramble or throwaway.
    const rusher = pressure?.rusher ?? def[0]!
    const qbSpeed = n(qb.ratings.speed)
    const contain = pressure ? defAssignment(rusher, input.defenseCall).kind === 'contain' : false
    const escape = logistic((qbSpeed - n(rusher.ratings.speed)) * 4 - 0.4 - (contain ? 0.6 : 0))
    if (rng() < escape) {
      // Scramble.
      const t0 = pressureT - 0.1
      const qbPos = qbMotion(t0)
      const chasers: ChaseCandidate[] = def.map((d) => ({ u: d, pos: posOf(ctx, d.uid, t0), eligibleT: t0 + (d.uid === rusher.uid ? 0.4 : 0) }))
      const lane = clamp(qbPos.y + (rng() < 0.5 ? -6 : 6), 4, FIELD_WIDTH - 4)
      const res = runCarrier(ctx, qb, qbPos, t0, [{ x: los - 1, y: lane }], chasers, -0.05)
      ctx.motion.set(qb.uid, sequence([{ from: 0, fn: qbMotion }, { from: t0, fn: res.path }]))
      act(ctx, t0, 'juke', [qb.uid, rusher.uid], qbPos, 0.45, lane > qbPos.y ? 1 : -1)
      return finishCarry(ctx, qb, res, t0, def, off, `${label(qb)} escaped ${shortName(rusher)} and scrambled`, 'run')
    }
    const t = pressureT
    const spot = qbMotion(t)
    const fall = clampToField(spot.x - 0.8, spot.y)
    ctx.motion.set(qb.uid, sequence([{ from: 0, fn: holdAfter(qbMotion, t) }, { from: t, fn: easeBetween(spot, fall, t, t + 0.4) }]))
    const rb = ctx.motion.get(rusher.uid) ?? (() => startOf(ctx, rusher.uid))
    ctx.motion.set(rusher.uid, sequence([{ from: 0, fn: rb }, { from: t - 0.35, fn: easeBetween(rb(t - 0.35), spot, t - 0.35, t) }, { from: t, fn: easeBetween(spot, fall, t, t + 0.4) }]))
    const yards = Math.round(fall.x - los)
    act(ctx, t, 'sack', [rusher.uid, qb.uid], spot, 0.85)
    const fumble = rng() < 0.06
    let endT = t + 0.5
    if (fumble) {
      const loose = clampToField(spot.x - 1.5, spot.y + (rng() - 0.5) * 3)
      ctx.ball.push(...ballFlight(spot, loose, t, t + 0.5, 0.6, 1, 0.2, 5))
      const recoverer = [...def].sort((a, b) => dist(posOf(ctx, a.uid, t).x, posOf(ctx, a.uid, t).y, loose.x, loose.y) - dist(posOf(ctx, b.uid, t).x, posOf(ctx, b.uid, t).y, loose.x, loose.y))[0]!
      const rp = posOf(ctx, recoverer.uid, t)
      if (recoverer.uid !== rusher.uid) ctx.motion.set(recoverer.uid, sequence([{ from: 0, fn: ctx.motion.get(recoverer.uid) ?? (() => rp) }, { from: t, fn: easeBetween(rp, loose, t, t + 0.9) }]))
      ctx.ball.push({ t: t + 0.9, x: loose.x, y: loose.y, z: 0.3, holder: recoverer.uid })
      act(ctx, t + 0.15, 'fumble', [qb.uid, recoverer.uid], loose, 0.9)
      endT = t + 1.1
    }
    const freeRusher = !pressure?.blocker
    const why = fumble
      ? `${shortName(rusher)} strip-sacked ${shortName(qb)}: fumble recovered by the defense`
      : freeRusher
        ? `${label(rusher)} came free on the ${input.defenseCall.name} and sacked ${shortName(qb)} in ${t.toFixed(1)}s`
        : `${label(rusher)} beat ${shortName(pressure!.blocker!)} and got home in ${t.toFixed(1)}s`
    return {
      yards: fumble ? 0 : yards,
      touchdown: false,
      turnover: fumble,
      sack: true,
      incompletion: false,
      interception: false,
      fumble,
      fgMade: false,
      fgAttempt: false,
      climax: fumble ? 'fumble' : 'sack',
      why,
      starIds: [rusher.uid, qb.uid],
      endT,
    }
  }

  // --- Throw ---
  const target = choice.r

  /** The one teammate who made the completion possible without touching the ball, if any. */
  const passCredit = (tacklerUid: string | undefined): string => {
    const pickup = rushResults.find((r) => r.pickup && !r.won && defAssignment(r.rusher, input.defenseCall).kind === 'blitz')
    if (pickup) return `; ${shortName(pickup.blocker!)} picked up the blitzing ${shortName(pickup.rusher)}`
    const tc = coverage.get(target.u.uid)!
    const spaced = choice.sep >= 1.5 && tc.defender && tc.defender.uid !== tacklerUid
    if (spaced && isPA && fakeBack && (tc.type === 'zone_hook' || tc.defender!.role === 'BOX')) return `; ${shortName(fakeBack)}'s fake froze ${shortName(tc.defender!)}`
    if (spaced && (tc.type === 'man' || tc.type === 'press') && (target.route === 'cross' || target.route === 'drag') && crossers >= 2) return `; the mesh rub shook ${shortName(tc.defender!)}`
    if (tc.type === 'open' || !tc.defender || choice.sep >= 2) {
      const p = target.path.at(target.readT)
      let best: { d: FieldUnit; r: Receiver; dd: number } | null = null
      for (const r of receivers) {
        if (r === target) continue
        const c = coverage.get(r.u.uid)
        const d = c?.defender
        if (!c || !d || d.uid === tc.defender?.uid || d.uid === tacklerUid) continue
        // Where he would have been without the decoy: his alignment in man, his zone otherwise.
        const e = c.type === 'man' || c.type === 'press' || c.type === 'bracket' ? startOf(ctx, d.uid) : expectedSpot(d, 0)
        const dd = dist(e.x, e.y, p.x, p.y)
        if (dd < 10 && (!best || dd < best.dd)) best = { d, r, dd }
      }
      if (best) return `; ${shortName(best.r.u)}'s ${ROUTE_NAMES[best.r.route]} pulled ${shortName(best.d)} away`
    }
    return ''
  }
  const throwT = Math.min(Math.max(choice.readT, dropT + 0.1), pressureT - 0.1)
  const qbPos = qbMotion(throwT)
  const ballSpeed = 17 + 9 * n(qb.ratings.pass)
  let catchT = throwT + 0.6
  for (let i = 0; i < 4; i++) {
    const p = target.path.at(catchT)
    catchT = throwT + dist(qbPos.x, qbPos.y, p.x, p.y) / ballSpeed + 0.05
  }
  const catchPos = target.path.at(catchT)
  const air = dist(qbPos.x, qbPos.y, catchPos.x, catchPos.y)
  const underPressure = pressure ? throwT > pressureT - 0.45 : false
  const sep = choice.sep
  const pComplete = logistic(-2.0 + 0.8 * sep + 2.0 * n(qb.ratings.pass) + 1.2 * n(target.u.ratings.hands) - 0.05 * air - (underPressure ? 0.5 : 0))
  const cov = coverage.get(target.u.uid)!
  const nearest =
    cov.defender ??
    [...def].sort((a, b) => dist(posOf(ctx, a.uid, catchT).x, posOf(ctx, a.uid, catchT).y, catchPos.x, catchPos.y) - dist(posOf(ctx, b.uid, catchT).x, posOf(ctx, b.uid, catchT).y, catchPos.x, catchPos.y))[0]!

  ctx.motion.set(qb.uid, sequence([{ from: 0, fn: holdAfter(qbMotion, throwT) }, { from: throwT, fn: easeBetween(qbPos, { x: qbPos.x - 0.3, y: qbPos.y }, throwT, throwT + 0.4) }]))
  ctx.ball.push({ t: throwT - 0.05, x: qbPos.x, y: qbPos.y, z: 2, holder: qb.uid })
  const peak = clamp(air * 0.12, 1.2, 7)
  ctx.ball.push(...ballFlight(qbPos, catchPos, throwT, catchT, peak, 2.1, 1.5, 14))
  act(ctx, throwT, 'throw', [qb.uid, target.u.uid], qbPos, clamp(0.2 + air / 50, 0.2, 0.7))

  // Pressure that didn't get home still arrives after the throw.
  if (pressure) {
    const prb = ctx.motion.get(pressure.rusher.uid)!
    const at = Math.max(throwT + 0.15, pressureT)
    ctx.motion.set(pressure.rusher.uid, sequence([{ from: 0, fn: prb }, { from: at, fn: easeBetween(prb(at), { x: qbPos.x - 0.6, y: qbPos.y + 0.4 }, at, at + 0.35) }]))
  }

  // Defenders break on the ball.
  for (const d of coverers) {
    const before = ctx.motion.get(d.uid)!
    const p0 = before(throwT + 0.15)
    const isCov = d.uid === nearest.uid
    const goal = isCov ? { x: catchPos.x - Math.max(0.5, sep * 0.7), y: catchPos.y + 0.6 } : catchPos
    const brk = pursue(p0, throwT + 0.15, catchT + 0.05, runSpeed(d.ratings.speed) * (isCov ? 1 : 0.9), () => goal, 0, isCov ? 0.2 : 1.5)
    ctx.motion.set(d.uid, sequence([{ from: 0, fn: before }, { from: throwT + 0.15, fn: brk }]))
  }

  const roll = rng()
  if (roll > pComplete) {
    const pInt = clamp(0.015 + 0.05 * Math.max(0, -sep) + 0.2 * (n(nearest.ratings.cover) - 0.75) + (underPressure ? 0.08 : 0) + n(nearest.ratings.hands) * 0.05 - 0.03, 0.02, 0.4)
    const intRoll = rng()
    if (intRoll < pInt) {
      // Pick six: the defender returns it the other way.
      const picker = nearest
      const pickPos = posOf(ctx, picker.uid, catchT)
      const meet: Vec = { x: catchPos.x - 0.3, y: catchPos.y }
      const before = ctx.motion.get(picker.uid)!
      ctx.motion.set(picker.uid, sequence([{ from: 0, fn: before }, { from: catchT - 0.25, fn: easeBetween(pickPos, meet, catchT - 0.25, catchT) }]))
      ctx.ball.push({ t: catchT, x: meet.x, y: meet.y, z: 1.4, holder: picker.uid })
      act(ctx, catchT, 'int', [picker.uid, target.u.uid], meet, 0.95)
      const chasers: ChaseCandidate[] = off.map((u) => ({
        u,
        pos: posOf(ctx, u.uid, catchT),
        eligibleT: catchT + (u.uid === target.u.uid ? 0.15 : 0.35),
      }))
      const lead = clampToField(meet.x - 4, meet.y + (meet.y < FIELD_CENTER_Y ? 3 : -3))
      const res = runCarrier(ctx, picker, meet, catchT + 0.1, [lead], chasers, 0, -1)
      const pickerFn = ctx.motion.get(picker.uid)!
      ctx.motion.set(picker.uid, sequence([{ from: 0, fn: pickerFn }, { from: catchT + 0.1, fn: res.path }]))
      const handled = contactOverrides(ctx, res, -1)
      pursuitMotions(ctx, off, catchT + 0.2, res.endT, res.path, handled)
      for (const d of def) {
        if (d.uid === picker.uid) continue
        const fn = ctx.motion.get(d.uid) ?? (() => startOf(ctx, d.uid))
        const escort = pursue(fn(catchT + 0.3), catchT + 0.3, res.endT + 1, runSpeed(d.ratings.speed) * 0.8, res.path, 0.2, 3)
        ctx.motion.set(d.uid, sequence([{ from: 0, fn }, { from: catchT + 0.3, fn: escort }]))
      }
      for (const j of res.jukes) act(ctx, j.t, 'juke', [picker.uid, j.defender.uid], j.at, 0.5, j.cut)
      for (const dv of res.dives) act(ctx, dv.t, 'dive', [dv.defender.uid, picker.uid], dv.at, dv.made ? 0.7 : 0.45)
      const route = ROUTE_NAMES[target.route]
      let why = `${label(picker)} jumped ${shortName(target.u)}'s ${route}`
      if (res.touchdown) {
        act(ctx, res.endT, 'td', [picker.uid], res.end, 1)
        why += res.jukes.length
          ? `, broke ${res.jukes.length} tackle${res.jukes.length > 1 ? 's' : ''} and took it back for a pick six`
          : ' and took it back for a pick six'
      } else if (res.tackler) {
        const big = clamp(0.35 + n(res.tackler.ratings.power) * 0.4, 0.3, 0.9)
        act(ctx, res.contactT, 'tackle', [res.tackler.uid, picker.uid], res.path(res.contactT), big)
        why += `; ${shortName(res.tackler)} brought him down on the return`
      }
      return {
        yards: 0,
        touchdown: res.touchdown,
        turnover: true,
        sack: false,
        incompletion: true,
        interception: true,
        fumble: false,
        fgMade: false,
        fgAttempt: false,
        climax: 'interception',
        why,
        starIds: [picker.uid, res.tackler?.uid ?? target.u.uid],
        endT: res.endT,
      }
    }
    // Incomplete: the ball falls past the receiver.
    const past = clampToField(catchPos.x + 2.5, catchPos.y + (rng() - 0.5) * 2)
    ctx.ball.push(...ballFlight(catchPos, past, catchT, catchT + 0.45, 0.4, 1.5, 0.1, 4).slice(1))
    const dropped = sep > 1.2
    act(ctx, catchT, dropped ? 'drop' : 'incomplete', [target.u.uid, nearest.uid], catchPos, 0.4)
    const why = dropped
      ? `${label(target.u)} had ${sep.toFixed(1)} yards of space on the ${ROUTE_NAMES[target.route]} but dropped it`
      : `${label(nearest)} blanketed ${shortName(target.u)} on the ${ROUTE_NAMES[target.route]} (${Math.max(0, sep).toFixed(1)} yd separation)`
    const tr = ctx.motion.get(target.u.uid)!
    ctx.motion.set(target.u.uid, holdAfter(tr, catchT + 0.3))
    return {
      yards: 0,
      touchdown: false,
      turnover: false,
      sack: false,
      incompletion: true,
      interception: false,
      fumble: false,
      fgMade: false,
      fgAttempt: false,
      climax: 'incompletion',
      why,
      starIds: [nearest.uid, target.u.uid],
      endT: catchT + 0.6,
    }
  }

  // Catch and run after the catch.
  ctx.ball.push({ t: catchT, x: catchPos.x, y: catchPos.y, z: 1.4, holder: target.u.uid })
  act(ctx, catchT, 'catch', [target.u.uid, nearest.uid], catchPos, clamp(0.3 + (catchPos.x - los) / 40, 0.3, 0.8))
  const chasers: ChaseCandidate[] = def.map((d) => {
    const engaged = rushResults.find((r) => r.rusher.uid === d.uid && !r.won)
    return { u: d, pos: posOf(ctx, d.uid, catchT), eligibleT: catchT + (engaged ? 1.2 : d.uid === nearest.uid ? 0.05 : 0.15) }
  })
  const res = runCarrier(ctx, target.u, catchPos, catchT, [], chasers, 0)
  const before = ctx.motion.get(target.u.uid)!
  ctx.motion.set(target.u.uid, sequence([{ from: 0, fn: before }, { from: catchT, fn: res.path }]))
  const open = cov.type === 'open' || !cov.defender
  const base = open
    ? `${label(target.u)} found a hole in the ${input.defenseCall.name}: wide open on the ${ROUTE_NAMES[target.route]}`
    : `${label(target.u)} beat ${shortName(cov.defender!)} on a ${ROUTE_NAMES[target.route]}, ${Math.max(0, sep).toFixed(1)} yards of separation`
  return finishCarry(ctx, target.u, res, catchT, def, off.filter((u) => u.uid !== target.u.uid), base, 'pass', passCredit(res.tackler?.uid))
}

/** Shared tail for any ball carrier: pursuit, contact, tackle/TD/fumble events and outcome. */
function finishCarry(
  ctx: Ctx,
  carrier: FieldUnit,
  res: CarrierResult,
  fromT: number,
  def: FieldUnit[],
  teammates: FieldUnit[],
  baseWhy: string,
  kind: 'pass' | 'run',
  /** A trailing clause crediting a teammate who never touched the ball. */
  credit = '',
): Outcome {
  const los = ctx.los
  const handled = contactOverrides(ctx, res)
  pursuitMotions(ctx, def, fromT + 0.1, res.endT, res.path, handled)
  offenseFollow(ctx, teammates, fromT + 0.4, res.path, new Set([carrier.uid]))
  for (const j of res.jukes) act(ctx, j.t, 'juke', [carrier.uid, j.defender.uid], j.at, 0.5, j.cut)
  for (const dv of res.dives) act(ctx, dv.t, 'dive', [dv.defender.uid, carrier.uid], dv.at, dv.made ? 0.7 : 0.45)
  const missedDives = res.dives.filter((dv) => !dv.made)
  const divingStop = res.dives.some((dv) => dv.made)

  let yards = Math.round(res.end.x - los)
  let why = baseWhy
  let endT = res.endT
  let fumble = false
  let turnover = false
  if (res.touchdown) {
    yards = GOAL_X - los
    act(ctx, res.endT, 'td', [carrier.uid], res.end, 1)
    if (res.jukes.length) why += `, broke ${res.jukes.length} tackle${res.jukes.length > 1 ? 's' : ''} and took it to the house`
    else if (missedDives.length) why += `, slipped ${shortName(missedDives[0]!.defender)}'s diving try and took it to the house`
    else why += ' and outran everyone to the end zone'
  } else if (res.tackler) {
    const big = clamp(0.35 + n(res.tackler.ratings.power) * 0.4 + (yards < 1 ? 0.15 : 0), 0.3, 0.9)
    act(ctx, res.contactT, 'tackle', [res.tackler.uid, carrier.uid], res.path(res.contactT), big)
    if (res.jukes.length) why += `, juked ${[...new Set(res.jukes.map((j) => shortName(j.defender)))].join(' and ')}`
    if (missedDives.length) why += `, slipped a diving ${shortName(missedDives[0]!.defender)}`
    why += divingStop ? `; ${shortName(res.tackler)} dove and tripped up the carrier from behind` : `; ${shortName(res.tackler)} made the stop`
    if (res.fumble) {
      fumble = true
      turnover = true
      const at = res.end
      const loose = clampToField(at.x + 1.2, at.y + (ctx.rng() - 0.5) * 3)
      ctx.ball.push({ t: res.contactT, x: at.x, y: at.y, z: 1, holder: null })
      ctx.ball.push(...ballFlight(at, loose, res.contactT, res.contactT + 0.5, 0.7, 1, 0.2, 5))
      const recoverer = res.tackler
      ctx.ball.push({ t: res.contactT + 0.85, x: loose.x, y: loose.y, z: 0.3, holder: recoverer.uid })
      act(ctx, res.contactT + 0.1, 'fumble', [carrier.uid, recoverer.uid], loose, 0.9)
      why = `${shortName(res.tackler)} punched the ball out of ${shortName(carrier)}'s hands: fumble!`
      endT = res.contactT + 1.1
      yards = 0
    }
  }
  if (los + yards <= 0 && !res.touchdown) {
    yards = -los
  }
  if (!fumble) why += credit
  const climax: ClimaxType = fumble
    ? 'fumble'
    : res.touchdown
      ? 'explosive_td'
      : kind === 'pass'
        ? yards >= 20
          ? 'chunk'
          : 'catch'
        : yards <= 1
          ? 'stuff'
          : yards >= 12
            ? 'chunk'
            : 'run_gain'
  return {
    yards,
    touchdown: res.touchdown,
    turnover,
    sack: false,
    incompletion: false,
    interception: false,
    fumble,
    fgMade: false,
    fgAttempt: false,
    climax,
    why,
    starIds: [carrier.uid, ...(res.tackler ? [res.tackler.uid] : [])],
    endT,
  }
}

// ---------------------------------------------------------------------------
// Run plays (inside zone and QB draw)

function resolveRun(ctx: Ctx): Outcome {
  const { rng, input, los } = ctx
  const off = input.offense
  const def = input.defense
  const oMods = input.offenseMods
  const dMods = input.defenseMods
  const isDraw = input.offenseCall.family === 'draw'
  const qb = pickQb(off)
  const center = pickCenter(off, qb)

  const runners = off.filter((u) => offAssignment(u, input.offenseCall, qb).kind === 'run')
  const carrier = isDraw
    ? qb
    : ([...runners].sort((a, b) => b.ratings.speed + b.ratings.power + b.ratings.vision - (a.ratings.speed + a.ratings.power + a.ratings.vision))[0] ??
      off.filter((u) => u.role === 'BACK')[0] ??
      qb)

  // The quarterback and the back meet for the exchange. A wider split makes the handoff later.
  // A draw has no partner: the quarterback runs from wherever he lined up.
  const qbStart = startOf(ctx, qb.uid)
  const carrierStart = startOf(ctx, carrier.uid)
  const snapCatch = snapCatchTime(startOf(ctx, center.uid), qbStart)
  const qbPace = meshPace(qb.ratings.speed)
  const backPace = meshPace(carrier.ratings.speed)
  let mesh: Vec
  let handoffT: number
  if (isDraw || carrier.uid === qb.uid) {
    mesh = { x: qbStart.x - 1.2, y: qbStart.y }
    handoffT = snapCatch + 0.55
    ctx.motion.set(qb.uid, easeBetween(qbStart, mesh, snapCatch, handoffT))
  } else {
    mesh = meetingPoint(qbStart, carrierStart, qbPace, backPace, snapCatch)
    const qbLeg = dist(qbStart.x, qbStart.y, mesh.x, mesh.y) / qbPace
    const backLeg = dist(carrierStart.x, carrierStart.y, mesh.x, mesh.y) / backPace
    handoffT = Math.max(snapCatch + qbLeg, backLeg) + 0.1
    ctx.motion.set(carrier.uid, easeBetween(carrierStart, mesh, 0, Math.max(0.05, backLeg)))
    const away = mesh.y >= qbStart.y ? -1 : 1
    const qbAfter = { x: mesh.x - 1.4, y: mesh.y + away * 1.2 }
    ctx.motion.set(
      qb.uid,
      sequence([
        { from: 0, fn: easeBetween(qbStart, mesh, snapCatch, Math.max(snapCatch + 0.05, snapCatch + qbLeg)) },
        { from: handoffT, fn: easeBetween(mesh, qbAfter, handoffT, handoffT + 0.8) },
      ]),
    )
  }
  // Both runs continue straight from where the ball is secured. A draw does not bend toward the middle.
  // The unused roll is the old gap-side pick, so an inside-zone play keeps the same blocks and tackles.
  rng()
  const gapY = mesh.y

  // Blocking assignments.
  const blockers = off.filter((u) => {
    if (u.uid === carrier.uid || u.uid === qb.uid) return false
    const a = offAssignment(u, input.offenseCall, qb).kind
    return a === 'run_block' || a === 'pass_block' || a === 'run'
  })
  const runFitters = def.filter((u) => {
    const k = defAssignment(u, input.defenseCall).kind
    return u.role === 'FRONT' || u.role === 'BOX' || k === 'blitz' || (u.role === 'NICKEL' && k !== 'zone_deep')
  })
  const secondary = def.filter((u) => !runFitters.includes(u))

  type Fit = { d: FieldUnit; blocker: FieldUnit | null; defWon: boolean; inGap: boolean; releaseT: number; margin: number; pickup?: boolean }
  const fits: Fit[] = []
  const openBlockers = [...blockers]
  // The back is saved for the man who can reach the quarterback. The line takes the defenders in front of it.
  const protectors: FieldUnit[] = []
  if (isDraw) {
    for (let i = openBlockers.length - 1; i >= 0; i--) {
      if (openBlockers[i]!.role === 'BACK') protectors.push(openBlockers.splice(i, 1)[0]!)
    }
  }
  const fitOrder = [...runFitters].sort((a, b) => Math.abs(startOf(ctx, a.uid).y - gapY) - Math.abs(startOf(ctx, b.uid).y - gapY))
  const comboHelp = Math.max(0, blockers.length - runFitters.length)
  for (const d of fitOrder) {
    const ds = startOf(ctx, d.uid)
    let bi = -1
    let bd = Infinity
    openBlockers.forEach((b, i) => {
      const dd = Math.abs(startOf(ctx, b.uid).y - ds.y)
      if (dd < bd) {
        bd = dd
        bi = i
      }
    })
    const inGap = Math.abs(ds.y - gapY) <= 3.5
    const blocker = bi >= 0 && bd < 14 ? openBlockers.splice(bi, 1)[0]! : null
    if (!blocker) {
      fits.push({ d, blocker: null, defWon: true, inGap, releaseT: handoffT, margin: -1 })
      continue
    }
    const k = defAssignment(d, input.defenseCall).kind
    let shed = 0.6 * n(d.ratings.power) + 0.4 * n(d.ratings.speed) + dMods.pressure * 0.3 + dMods.blitz * 0.3
    if (k === 'blitz') shed += 0.12
    if (k === 'zone_hook' || k === 'zone_flat' || k === 'zone_deep') shed -= 0.12
    if (k === 'man') shed -= 0.08
    if (isDraw && (k === 'blitz' || k === 'rush')) shed -= 0.25
    const block = 0.65 * n(blocker.ratings.block) + 0.35 * n(blocker.ratings.power) + oMods.runBias * 0.5 + 0.05 * Math.min(2, comboHelp)
    const defWon = rng() < logistic((shed - block) * 6.5 - 1.25)
    // A dominant block holds longer: the margin decides how long the defender stays walled off.
    const releaseT = defWon ? handoffT + (inGap ? 0.1 : 0.35) : handoffT + 1.1 + 2 * clamp(block - shed + 0.15, 0, 0.45) + rng() * 0.6
    if (!defWon) {
      ctx.hold.set(d.uid, releaseT)
      ctx.hold.set(blocker.uid, releaseT)
    }
    fits.push({ d, blocker, defWon, inGap, releaseT, margin: block - shed })
  }

  // The back steps up on the free rusher, the man who would otherwise tackle the quarterback.
  const taken = new Set<string>()
  for (const back of protectors) {
    const threatScore = (f: Fit) => {
      const k = defAssignment(f.d, input.defenseCall).kind
      const lane = Math.abs(startOf(ctx, f.d.uid).y - gapY)
      const reachesQb = k === 'blitz' || f.d.role === 'BOX' || f.d.role === 'NICKEL'
      return lane + (reachesQb ? 0 : 8)
    }
    const threat = [...fits]
      .filter((f) => !taken.has(f.d.uid) && !(f.blocker && !f.defWon))
      .sort((a, b) => threatScore(a) - threatScore(b))[0]
    if (!threat) {
      openBlockers.push(back)
      continue
    }
    taken.add(threat.d.uid)
    const d = threat.d
    const k = defAssignment(d, input.defenseCall).kind
    let rush = 0.55 * n(d.ratings.power) + 0.45 * n(d.ratings.speed) + dMods.pressure * 0.5
    if (k === 'blitz') rush += dMods.blitz * 0.5 + 0.12
    if (k === 'zone_hook' || k === 'zone_flat' || k === 'zone_deep') rush -= 0.12
    if (k === 'man') rush -= 0.08
    if (k === 'blitz' || k === 'rush') rush -= 0.25
    const block = 0.5 * n(back.ratings.block) + 0.2 * n(back.ratings.power) + 0.3 * n(back.ratings.vision) + oMods.runBias * 0.3
    const margin = block - rush
    const defWon = rng() < logistic(-margin * 6 - 1.05)
    const inGap = Math.abs(startOf(ctx, d.uid).y - gapY) <= 3.5
    const releaseT = defWon ? handoffT + (inGap ? 0.15 : 0.4) : handoffT + 1.0 + 2 * clamp(margin + 0.15, 0, 0.45) + rng() * 0.6
    const previous = threat.blocker
    threat.blocker = back
    threat.defWon = defWon
    threat.releaseT = releaseT
    threat.margin = margin
    threat.pickup = true
    if (!defWon) {
      ctx.hold.set(d.uid, releaseT)
      ctx.hold.set(back.uid, releaseT)
    }
    if (previous) {
      const from = startOf(ctx, previous.uid)
      const meet = protectSpot(startOf(ctx, qb.uid), startOf(ctx, d.uid))
      const spot = { x: meet.x - 0.45, y: meet.y }
      const leg = smoothTravel(dist(from.x, from.y, spot.x, spot.y), runSpeed(previous.ratings.speed))
      const shedAt = Math.max(0.7, leg)
      ctx.motion.set(
        previous.uid,
        sequence([
          { from: 0, fn: easeBetween(from, spot, 0, leg) },
          { from: shedAt, fn: easeBetween(spot, { x: spot.x - 0.6, y: spot.y - 0.8 }, shedAt, shedAt + 0.4) },
        ]),
      )
    }
  }

  // Motions for the trenches.
  for (const f of fits) {
    const ds = startOf(ctx, f.d.uid)
    const k = defAssignment(f.d, input.defenseCall).kind
    const upfield = isDraw && (k === 'blitz' || k === 'rush')
    if (!f.blocker) {
      const aim = { x: ds.x - (upfield ? 3 : 0.5), y: ds.y + (gapY - ds.y) * 0.3 }
      const pace = runSpeed(f.d.ratings.speed) * 0.75
      const endT = Math.max(handoffT, dist(ds.x, ds.y, aim.x, aim.y) / pace)
      ctx.motion.set(f.d.uid, easeBetween(ds, aim, 0, endT))
      continue
    }
    const bs = startOf(ctx, f.blocker.uid)
    const contact: Vec = f.pickup ? protectSpot(startOf(ctx, qb.uid), ds) : { x: los + 0.3, y: (ds.y + bs.y) / 2 }
    const bEng: Vec = { x: contact.x - 0.45, y: contact.y }
    const dEng: Vec = { x: contact.x + 0.45, y: contact.y }
    // Smoothstep peaks at 1.5x the average speed, so pace legs at 0.75x top speed.
    const pace = runSpeed(f.d.ratings.speed) * 0.75
    const rushEng = Math.max(0.4, dist(ds.x, ds.y, dEng.x, dEng.y) / pace)
    const stepUp = smoothTravel(dist(bs.x, bs.y, bEng.x, bEng.y), runSpeed(f.blocker.ratings.speed))
    const engT = f.pickup ? Math.max(rushEng, stepUp) : rushEng
    const approachT = f.pickup ? engT : 0.4
    if (f.defWon) {
      const shedTo: Vec = f.inGap ? { x: los - 1.2, y: contact.y + (gapY - contact.y) * 0.5 } : { x: los + 0.2, y: contact.y }
      const shedAt = Math.max(0.7, approachT)
      ctx.motion.set(
        f.blocker.uid,
        sequence([
          { from: 0, fn: easeBetween(bs, bEng, 0, approachT) },
          { from: shedAt, fn: easeBetween(bEng, { x: bEng.x - 0.6, y: bEng.y - 0.8 }, shedAt, shedAt + 0.4) },
        ]),
      )
      const shedT = Math.max(0.55, engT + 0.05)
      const shedEnd = shedT + Math.max(handoffT + 0.25 - shedT, dist(dEng.x, dEng.y, shedTo.x, shedTo.y) / pace)
      ctx.motion.set(f.d.uid, sequence([{ from: 0, fn: easeBetween(ds, dEng, 0, engT) }, { from: shedT, fn: easeBetween(dEng, shedTo, shedT, shedEnd) }]))
      if (f.inGap) act(ctx, f.pickup ? approachT : 0.6, 'block_win', [f.d.uid, f.blocker.uid], dEng, 0.4)
    } else {
      // Sealed: driven back and walled off away from the lane.
      const drive = 1.2 + n(f.blocker.ratings.power) * 1.5
      const away = Math.sign(contact.y - gapY) || 1
      const sealB: Vec = { x: bEng.x + drive, y: bEng.y + away * 1.6 }
      const sealD: Vec = { x: dEng.x + drive, y: dEng.y + away * 1.6 }
      ctx.motion.set(
        f.blocker.uid,
        sequence([
          { from: 0, fn: easeBetween(bs, bEng, 0, approachT) },
          { from: approachT, fn: easeBetween(bEng, sealB, approachT, Math.max(1.8, approachT + 1.4)) },
        ]),
      )
      ctx.motion.set(f.d.uid, sequence([{ from: 0, fn: easeBetween(ds, dEng, 0, engT) }, { from: engT, fn: easeBetween(dEng, sealD, engT, Math.max(1.8, engT + 0.8)) }]))
    }
  }
  // Clear-outs: route runners drag their man, and vertical routes push deep help back, until the defender reads run.
  const routePaths = new Map<string, { route: RouteType; at: MotionFn }>()
  for (const u of off) {
    if (u.uid === carrier.uid || u.uid === qb.uid) continue
    const a = offAssignment(u, input.offenseCall, qb)
    if (a.kind !== 'route') continue
    const line = polyline(routeWaypoints(a.route, startOf(ctx, u.uid)), runSpeed(u.ratings.speed) * 0.9, 0)
    ctx.motion.set(u.uid, line.at)
    routePaths.set(u.uid, { route: a.route, at: line.at })
  }
  const clearOuts: { d: FieldUnit; r: FieldUnit; route: RouteType }[] = []
  const unclaimed = off.filter((u) => routePaths.has(u.uid))
  for (const d of secondary) {
    const k = defAssignment(d, input.defenseCall).kind
    const ds = startOf(ctx, d.uid)
    let pick: FieldUnit | undefined
    if (k === 'man') {
      pick = [...unclaimed].sort((a, b) => manCost(ctx, d, a) - manCost(ctx, d, b))[0]
      if (pick && manCost(ctx, d, pick) >= 20) pick = undefined
      if (pick) unclaimed.splice(unclaimed.indexOf(pick), 1)
    } else if (k === 'zone_deep' || k === 'bracket') {
      pick = off.find((u) => {
        const rp = routePaths.get(u.uid)
        return rp && DEEP_ROUTES.has(rp.route) && Math.abs(startOf(ctx, u.uid).y - ds.y) < 14
      })
    }
    if (!pick) continue
    const rp = routePaths.get(pick.uid)!
    // Low-vision defenders keep running with the decoy longer before they read run.
    const readT = handoffT + 0.35 + 0.9 * (1 - n(d.ratings.vision))
    if (k === 'man') {
      const side = ds.y > startOf(ctx, pick.uid).y ? 0.7 : -0.7
      const speed = runSpeed(d.ratings.speed)
      const aim = (t: number) => {
        const p = rp.at(Math.min(t, readT))
        return { x: p.x - 0.6, y: p.y + side }
      }
      const { arrive, spot } = closeOn(ds, aim, speed)
      const align = easeBetween(ds, spot, 0, arrive)
      const joined = aim(arrive)
      const hold = { x: spot.x - joined.x, y: spot.y - joined.y }
      ctx.motion.set(d.uid, (t) => {
        if (t < arrive) return align(t)
        const p = aim(t)
        return { x: p.x + hold.x, y: p.y + hold.y }
      })
    } else {
      ctx.motion.set(d.uid, easeBetween(ds, clampToField(ds.x + 7, ds.y + (FIELD_CENTER_Y - ds.y) * 0.1), 0.1, readT))
    }
    ctx.hold.set(d.uid, readT)
    clearOuts.push({ d, r: pick, route: rp.route })
  }

  // Second level: leftover blockers (receivers, uncovered linemen) take the secondary defender nearest the lane.
  type Stalk = { b: FieldUnit; d: FieldUnit; held: boolean }
  const stalks: Stalk[] = []
  const lanePoint: Vec = { x: los + 4, y: gapY }
  const loose = secondary
    .filter((d) => !clearOuts.some((c) => c.d.uid === d.uid))
    .sort((a, b) => dist(startOf(ctx, a.uid).x, startOf(ctx, a.uid).y, lanePoint.x, lanePoint.y) - dist(startOf(ctx, b.uid).x, startOf(ctx, b.uid).y, lanePoint.x, lanePoint.y))
  for (const d of loose) {
    const ds = startOf(ctx, d.uid)
    const meet: Vec = clampToField(Math.max(los + 2, ds.x - 1.5), ds.y + (gapY - ds.y) * 0.25)
    const near = [...openBlockers].sort((a, b) => dist(startOf(ctx, a.uid).x, startOf(ctx, a.uid).y, meet.x, meet.y) - dist(startOf(ctx, b.uid).x, startOf(ctx, b.uid).y, meet.x, meet.y))[0]
    if (!near || dist(startOf(ctx, near.uid).x, startOf(ctx, near.uid).y, meet.x, meet.y) > 16) {
      const k = defAssignment(d, input.defenseCall).kind
      const back = k === 'zone_deep' ? 2.5 : k === 'man' ? 1 : 1.5
      ctx.motion.set(d.uid, easeBetween(ds, { x: ds.x + back, y: ds.y }, 0.1, handoffT + 0.3))
      continue
    }
    openBlockers.splice(openBlockers.indexOf(near), 1)
    const bs = startOf(ctx, near.uid)
    const engageT = Math.max(handoffT, dist(bs.x, bs.y, meet.x, meet.y) / (runSpeed(near.ratings.speed) * 0.8))
    const block = 0.6 * n(near.ratings.block) + 0.25 * n(near.ratings.power) + 0.15 * n(near.ratings.speed) + oMods.runBias * 0.3
    const shed = 0.45 * n(d.ratings.power) + 0.3 * n(d.ratings.speed) + 0.25 * n(d.ratings.vision)
    const margin = block - shed
    const held = rng() < logistic(margin * 6 + 0.4)
    const holdT = held ? engageT + 0.7 + 2 * clamp(margin + 0.2, 0, 0.5) + rng() * 0.3 : engageT + 0.05
    const bEng: Vec = { x: meet.x - 0.45, y: meet.y }
    const dEng: Vec = { x: meet.x + 0.45, y: meet.y }
    const drive = held ? 0.6 + n(near.ratings.power) * 0.8 : 0
    ctx.motion.set(near.uid, sequence([{ from: 0, fn: easeBetween(bs, bEng, 0.05, engageT) }, { from: engageT, fn: easeBetween(bEng, { x: bEng.x + drive, y: bEng.y }, engageT, Math.max(engageT + 0.3, holdT)) }]))
    ctx.motion.set(d.uid, sequence([{ from: 0, fn: easeBetween(ds, dEng, 0.1, engageT) }, { from: engageT, fn: easeBetween(dEng, { x: dEng.x + drive, y: dEng.y }, engageT, Math.max(engageT + 0.3, holdT)) }]))
    ctx.hold.set(d.uid, holdT)
    ctx.hold.set(near.uid, holdT)
    if (held) act(ctx, engageT, 'engage', [near.uid, d.uid], meet, 0.3)
    stalks.push({ b: near, d, held })
  }
  // Anyone still free climbs toward the lane.
  for (const b of openBlockers) {
    const bs = startOf(ctx, b.uid)
    const aim = { x: los + 4, y: bs.y + (gapY - bs.y) * 0.3 }
    const pace = runSpeed(b.ratings.speed) * 0.75
    const endT = 0.1 + Math.max(1.3, dist(bs.x, bs.y, aim.x, aim.y) / pace)
    ctx.motion.set(b.uid, easeBetween(bs, aim, 0.1, endT))
  }

  snapBall(ctx, center, qb, snapCatch)
  act(ctx, 0, 'snap', [center.uid, qb.uid], startOf(ctx, center.uid), 0.1)
  if (isDraw || carrier.uid === qb.uid) act(ctx, snapCatch + 0.25, 'fake', [qb.uid], mesh, 0.25)
  else {
    ctx.ball.push({ t: handoffT, x: mesh.x, y: mesh.y, z: 1.2, holder: carrier.uid })
    act(ctx, handoffT, 'handoff', [qb.uid, carrier.uid], mesh, 0.2)
  }

  // Ball carrier vs. pursuit.
  const chasers: ChaseCandidate[] = []
  for (const f of fits) {
    const p = posOf(ctx, f.d.uid, Math.max(f.releaseT, handoffT))
    const backside = !f.inGap && f.blocker && !f.defWon
    chasers.push({ u: f.d, pos: p, eligibleT: f.releaseT + (backside ? 0.4 : 0) })
  }
  for (const d of secondary) {
    const eligibleT = Math.max(handoffT + 0.3, ctx.hold.get(d.uid) ?? 0)
    chasers.push({ u: d, pos: posOf(ctx, d.uid, eligibleT), eligibleT })
  }

  const lead: Vec[] = [{ x: Math.max(mesh.x + 0.6, los - 0.4), y: gapY }]
  // Every sealed defender in the gap widens the hole the carrier runs through.
  const hole = Math.min(0.1, 0.05 * fits.filter((f) => f.inGap && f.blocker && !f.defWon).length)
  const res = runCarrier(ctx, carrier, mesh, handoffT, lead, chasers, oMods.runBias * 0.4 + (isDraw ? 0.03 : 0) + hole)
  const carrierBefore = ctx.motion.get(carrier.uid) ?? (() => carrierStart)
  ctx.motion.set(carrier.uid, sequence([{ from: 0, fn: carrierBefore }, { from: handoffT, fn: res.path }]))

  const keyBlock = fits.find((f) => f.inGap && f.blocker && !f.defWon)
  const keyLoss = fits.find((f) => f.inGap && f.defWon)
  const blitzed = def.some((d) => defAssignment(d, input.defenseCall).kind === 'blitz')
  const gained = res.touchdown || res.end.x - los >= 6
  // Credit the downfield help on a good gain: a held stalk block first, else a decoy route.
  const tackler = res.tackler?.uid
  const credited = stalks.filter((s) => s.held && s.d.uid !== tackler)
  const stalk = credited.find((s) => s.b.role !== 'LINE') ?? credited[0]
  const clear = clearOuts.find((c) => c.d.uid !== tackler)
  const credit = !gained ? '' : stalk ? `; ${shortName(stalk.b)} walled off ${shortName(stalk.d)} downfield` : clear ? `; ${shortName(clear.r)}'s ${ROUTE_NAMES[clear.route]} cleared out ${shortName(clear.d)}` : ''
  let why: string
  const laneText = 'ran straight ahead'
  if (isDraw && blitzed && gained) why = `The ${input.defenseCall.name} ran right past ${label(qb)} on the draw`
  else if (keyLoss && res.end.x - los <= 1) why = `${label(keyLoss.d)} ${keyLoss.blocker ? `shed ${shortName(keyLoss.blocker)}` : 'came in unblocked'} and stuffed ${shortName(carrier)} at the line`
  else if (keyBlock) why = `${shortName(keyBlock.blocker!)} sealed ${shortName(keyBlock.d)}; ${label(carrier)} ${laneText}`
  else why = `${label(carrier)} ${laneText}`

  return finishCarry(ctx, carrier, res, handoffT, def, off.filter((u) => u.uid !== carrier.uid), why, 'run', credit)
}

// ---------------------------------------------------------------------------
// Field goals

function resolveFieldGoal(ctx: Ctx): Outcome {
  const { rng, input, los } = ctx
  const kicker = input.kicker ?? { rating: 46, uid: 'kicker', name: 'Walk-on K', definitionId: null }
  const distance = GOAL_X - los + 17
  const pMake = clamp(0.98 - Math.max(0, distance - 20) * 0.02 + (kicker.rating - 60) / 180, 0.05, 0.97)
  const made = rng() < pMake
  const off = input.offense
  const def = input.defense
  const holderSpot: Vec = { x: los - 7, y: FIELD_CENTER_Y }
  const kickerUnit: FieldUnit = {
    uid: kicker.uid,
    team: 'offense',
    coachId: off[0]?.coachId ?? 'kicker',
    definitionId: kicker.definitionId,
    displayName: kicker.name,
    position: 'K',
    stars: 1,
    role: 'BACK',
    hex: { col: 3, row: 3 },
    fit: 1,
    ratings: { speed: 50, power: kicker.rating, hands: kicker.rating, cover: 20, block: 20, pass: 50, vision: 50 },
  }
  ctx.extraUnits.push(kickerUnit)
  const kickerStart: Vec = { x: holderSpot.x - 2.5, y: FIELD_CENTER_Y - 1.5 }
  ctx.start.set(kickerUnit.uid, kickerStart)
  ctx.motion.set(kickerUnit.uid, easeBetween(kickerStart, { x: holderSpot.x - 0.3, y: FIELD_CENTER_Y - 0.3 }, 0.55, 1.15))
  const qb = pickQb(off)
  const center = pickCenter(off, qb)
  // Everyone else blocks or rushes in place.
  for (const u of off) {
    if (u.uid === qb.uid) {
      ctx.start.set(u.uid, { x: holderSpot.x, y: holderSpot.y + 0.8 })
      continue
    }
    const s = startOf(ctx, u.uid)
    const tight: Vec = { x: los - 1, y: FIELD_CENTER_Y + (s.y - FIELD_CENTER_Y) * 0.25 }
    ctx.start.set(u.uid, tight)
    ctx.motion.set(u.uid, easeBetween(tight, { x: tight.x - 0.8, y: tight.y }, 0, 0.6))
  }
  for (const d of def) {
    const s = startOf(ctx, d.uid)
    const tight: Vec = { x: los + 1.2 + (d.role === 'DEEP' ? 20 : 0), y: FIELD_CENTER_Y + (s.y - FIELD_CENTER_Y) * 0.3 }
    ctx.start.set(d.uid, tight)
    ctx.motion.set(d.uid, easeBetween(tight, { x: tight.x - 1.3, y: tight.y }, 0, 0.9))
  }
  const c = startOf(ctx, center.uid)
  ctx.ball.push({ t: 0, x: c.x + 0.4, y: c.y, z: 0.4, holder: center.uid })
  ctx.ball.push(...ballFlight({ x: c.x + 0.4, y: c.y }, holderSpot, 0, 0.45, 0.2, 0.4, 0.4, 5))
  const kickT = 1.15
  // Aim the landing past the uprights. A make stays between them the whole way; a miss is already wide at the crossbar and finishes wider.
  const endX = GOAL_POST.x + GOAL_POST.carry
  const z0 = 0.3
  const z1 = 0.45
  const fPost = (GOAL_POST.x - holderSpot.x) / (endX - holderSpot.x)
  const half = GOAL_POST.halfWidth
  const gap = 0.55
  const endOffset = made ? (rng() - 0.5) * 2 * (half - gap) : (rng() < 0.5 ? -1 : 1) * ((half + gap + rng() * 3.5) / fPost)
  const end: Vec = { x: endX, y: FIELD_CENTER_Y + endOffset }
  const flightT = 0.8 + distance / 40
  const base = z0 + (z1 - z0) * fPost
  const quad = 4 * fPost * (1 - fPost)
  const clear = GOAL_POST.crossbar + 1.6
  const minPeak = quad > 1e-4 ? Math.max(0, (clear - base) / quad) : clear
  const peak = Math.max(9 + distance * 0.12, minPeak)
  ctx.ball.push({ t: 0.45, x: holderSpot.x, y: holderSpot.y, z: 0.3, holder: null })
  const flight = ballFlight(holderSpot, end, kickT, kickT + flightT, peak, z0, z1, 24)
  // A make is over once it splits the uprights. The rest of the flight is out the back of the end zone.
  const throughT = round3(kickT + flightT * fPost)
  const throughZ = z0 + (z1 - z0) * fPost + 4 * peak * fPost * (1 - fPost)
  const throughY = holderSpot.y + (end.y - holderSpot.y) * fPost
  if (made) {
    ctx.ball.push(...flight.filter((k) => k.t < throughT - 0.02), {
      t: throughT,
      x: GOAL_POST.x,
      y: round3(throughY),
      z: round3(throughZ),
      holder: null,
    })
  } else ctx.ball.push(...flight)
  act(ctx, 0, 'snap', [center.uid], c, 0.1)
  act(ctx, kickT, 'kick', [kickerUnit.uid], holderSpot, 0.35)
  act(ctx, made ? throughT : kickT + flightT, made ? 'fg' : 'fg_miss', [kickerUnit.uid], made ? { x: GOAL_POST.x, y: throughY } : end, made ? 0.75 : 0.5)
  return {
    yards: 0,
    touchdown: false,
    turnover: !made,
    sack: false,
    incompletion: false,
    interception: false,
    fumble: false,
    fgMade: made,
    fgAttempt: true,
    climax: 'fg',
    why: made ? `${kicker.name} drilled it from ${distance} yards` : `${kicker.name}'s ${distance}-yarder sailed wide`,
    starIds: [kickerUnit.uid],
    endT: made ? throughT : kickT + flightT + 0.2,
  }
}

// ---------------------------------------------------------------------------

export function resolvePlay(input: PlayInput): PlayResolution {
  const rng = createRng((input.seed ^ Math.imul(input.playIndex + 1, 0x9e3779b9)) >>> 0)
  const los = input.playState.fieldPosition
  const ctx: Ctx = { rng, input, los, start: new Map(), motion: new Map(), actions: [], ball: [], extraUnits: [], hold: new Map() }
  for (const u of input.offense) ctx.start.set(u.uid, hexToField('offense', u.hex, los))
  for (const u of input.defense) ctx.start.set(u.uid, hexToField('defense', u.hex, los))

  let outcome: Outcome
  if (input.mode === 'fg') outcome = resolveFieldGoal(ctx)
  else if (input.offenseCall.family === 'run' || input.offenseCall.family === 'draw') outcome = resolveRun(ctx)
  else outcome = resolvePass(ctx)

  const whistleT = outcome.endT + 0.25
  // A made kick ends as it clears the uprights, so the broadcast does not follow the ball out of bounds.
  const duration = round3(outcome.fgMade ? outcome.endT : outcome.endT + 0.9)
  // A downfield block that would only start after the tackle never happens.
  ctx.actions = ctx.actions.filter((a) => a.kind !== 'engage' || a.t < outcome.endT)
  ctx.actions.push({ t: round3(whistleT), kind: 'whistle', actors: [], x: 0, y: 0, impact: 0 })
  ctx.actions.sort((a, b) => a.t - b.t)

  const units = [...input.offense, ...input.defense, ...ctx.extraUnits]
  const tracks: Record<string, ReturnType<typeof sampleTrack>> = {}
  for (const u of units) {
    const fn = ctx.motion.get(u.uid) ?? (() => ctx.start.get(u.uid)!)
    tracks[u.uid] = sampleTrack(fn, duration)
  }
  // Flight samples are rounded, so round possession keys the same way; at equal times possession wins (sorted last),
  // otherwise a catch can land a hair before the flight's final sample and leave the ball loose behind the runner.
  const ball = ctx.ball
    .map((k) => ({ ...k, t: round3(k.t) }))
    .sort((a, b) => a.t - b.t || (a.holder ? 1 : 0) - (b.holder ? 1 : 0))

  // Down and distance.
  const ps = input.playState
  const next: PlayState = { ...ps, playNumber: ps.playNumber + 1 }
  let firstDown = false
  const safety = !outcome.turnover && !outcome.touchdown && ps.fieldPosition + outcome.yards <= 0
  if (outcome.touchdown && !outcome.interception) next.fieldPosition = GOAL_X
  else if (!outcome.turnover && !outcome.fgAttempt) {
    next.fieldPosition = clamp(ps.fieldPosition + outcome.yards, 0, GOAL_X)
    next.yardsToGo = ps.yardsToGo - outcome.yards
    if (next.yardsToGo <= 0) {
      firstDown = true
      next.down = 1
      next.yardsToGo = Math.min(10, GOAL_X - next.fieldPosition)
    } else next.down = ps.down + 1
  }

  const { presnapMs } = RULES.presentation
  const climaxAction = ctx.actions.find((a) => ['td', 'int', 'sack', 'tackle', 'incomplete', 'drop', 'fg', 'fg_miss', 'fumble'].includes(a.kind))
  const events: PresentationEvent[] = [
    { t: 0, type: 'preSnap', phase: 'preSnap', detail: 'Set the formation' },
    { t: presnapMs, type: 'snap', phase: 'snap', detail: 'Ball snapped' },
    { t: presnapMs + 200, type: 'develop', phase: 'develop', detail: 'Play develops' },
    {
      t: presnapMs + Math.round((climaxAction?.t ?? outcome.endT) * 1000),
      type: 'climax',
      phase: 'climax',
      climax: outcome.climax,
      athleteIds: outcome.starIds,
      detail: outcome.why,
    },
    { t: presnapMs + Math.round(duration * 1000), type: 'result', phase: 'result', climax: outcome.climax, detail: `${outcome.yards} yards` },
  ]

  return {
    yards: outcome.yards,
    firstDown,
    touchdown: outcome.touchdown,
    turnover: outcome.turnover,
    safety,
    sack: outcome.sack,
    incompletion: outcome.incompletion,
    interception: outcome.interception,
    fumble: outcome.fumble,
    fgMade: outcome.fgMade,
    fgAttempt: outcome.fgAttempt,
    punt: false,
    climax: outcome.climax,
    why: outcome.why,
    starIds: outcome.starIds,
    events,
    actions: ctx.actions,
    units,
    tracks,
    ball,
    duration,
    losX: los,
    firstDownX: Math.min(GOAL_X, los + ps.yardsToGo),
    startState: ps,
    nextPlayState: next,
  }
}
