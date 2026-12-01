import type { ActionEvent, FieldUnit, PlayResolution } from '../../sim/types.ts'
import type { ClipName } from './clips.ts'

export type PlayPhaseName = 'prep' | 'presnap' | 'live' | 'whistle' | 'celebrate'

/** A one-shot clip window tied to an action event (times are seconds after the snap). */
export type ActionWindow = { clip: ClipName; start: number; end: number; eventT: number; hold: boolean; loop: boolean }

const ONE_SHOT: Partial<Record<ActionEvent['kind'], { actor: number; clip: ClipName; lead: number; tail: number; hold?: boolean; loop?: boolean }[]>> = {
  engage: [
    { actor: 0, clip: 'block', lead: 0, tail: 0.9, loop: true },
    { actor: 1, clip: 'rush', lead: 0, tail: 0.9, loop: true },
  ],
  throw: [{ actor: 0, clip: 'throw', lead: 0.25, tail: 0.45 }],
  catch: [{ actor: 0, clip: 'catch', lead: 0.25, tail: 0.3 }],
  int: [{ actor: 0, clip: 'catch', lead: 0.25, tail: 0.3 }],
  juke: [{ actor: 0, clip: 'juke', lead: 0.1, tail: 0.35 }],
  dive: [{ actor: 0, clip: 'dive', lead: 0.32, tail: 9, hold: true }],
  tackle: [
    { actor: 0, clip: 'tackle', lead: 0.18, tail: 9, hold: true },
    { actor: 1, clip: 'fall', lead: 0.05, tail: 9, hold: true },
  ],
  sack: [
    { actor: 0, clip: 'tackle', lead: 0.18, tail: 9, hold: true },
    { actor: 1, clip: 'fall', lead: 0.05, tail: 9, hold: true },
  ],
  kick: [{ actor: 0, clip: 'kick', lead: 0.25, tail: 0.6 }],
  drop: [{ actor: 0, clip: 'fall', lead: 0.05, tail: 0.6 }],
  td: [{ actor: 0, clip: 'spike', lead: 0, tail: 1.0 }],
}

/** ~1 in 5 broken tackles play the spin clip instead of the side-step juke. Deterministic for replays. */
const SPIN_CHANCE = 20

function jukeUsesSpin(a: ActionEvent): boolean {
  let h = (Math.floor(a.t * 1000) ^ Math.floor(a.impact * 97)) >>> 0
  for (const uid of a.actors) {
    for (let i = 0; i < uid.length; i++) h = (Math.imul(h, 31) + uid.charCodeAt(i)) >>> 0
  }
  return h % 100 < SPIN_CHANCE
}

/**
 * Tackles and sacks list the defender first and the ball carrier second. Normalize to per-unit windows so the animator
 * can look up "what one-shot is this athlete in at time t".
 */
export function buildActionIndex(play: Pick<PlayResolution, 'actions'>): Map<string, ActionWindow[]> {
  const index = new Map<string, ActionWindow[]>()
  for (const a of play.actions) {
    const specs = ONE_SHOT[a.kind]
    if (!specs) continue
    for (const s of specs) {
      const uid = a.actors[s.actor]
      if (!uid) continue
      const spin = a.kind === 'juke' && s.clip === 'juke' && jukeUsesSpin(a)
      const clip: ClipName = spin ? 'spin' : s.clip
      const lead = spin ? 0.12 : s.lead
      const tail = spin ? 0.48 : s.tail
      const list = index.get(uid) ?? []
      list.push({ clip, start: a.t - lead, end: a.t + tail, eventT: a.t - lead, hold: !!s.hold, loop: !!s.loop })
      index.set(uid, list)
    }
  }
  for (const [uid, list] of index) {
    // A diving tackler stays in his dive instead of switching to the standing tackle.
    const dive = list.find((w) => w.clip === 'dive')
    const kept = dive ? list.filter((w) => !(w.clip === 'tackle' && w.end >= dive.start)) : list
    index.set(uid, kept.sort((x, y) => x.start - y.start))
  }
  return index
}

export type AnimInput = {
  phase: PlayPhaseName
  unit: Pick<FieldUnit, 'role' | 'team' | 'position'>
  /** Seconds after the snap (negative during pre-snap). */
  t: number
  /** Ground speed in yards per second. */
  speed: number
  /** Velocity direction relative to the unit's facing: positive = moving forward. */
  forwardness: number
  windows: ActionWindow[] | undefined
  /** True while a lineman is still engaged at the line. */
  engaged: boolean
  /** Celebration flavour for the whistle/celebrate phases. */
  mood: 'scored' | 'scored_on' | 'neutral'
  reducedMotion?: boolean
}

export type AnimOutput = { clip: ClipName; timeScale: number; oneShotTime: number | null }

const LINE_ROLES = new Set(['LINE', 'FRONT'])

export function desiredAnim(i: AnimInput): AnimOutput {
  if (i.phase === 'prep') return { clip: 'idle', timeScale: 1, oneShotTime: null }
  if (i.phase === 'presnap') {
    if (i.speed > 0.8) return locomotion(i)
    if (LINE_ROLES.has(i.unit.role) || (i.unit.role === 'BACK' && i.unit.team === 'offense' && i.unit.position === 'RB')) return { clip: LINE_ROLES.has(i.unit.role) ? 'stance' : 'set', timeScale: 1, oneShotTime: null }
    return { clip: 'set', timeScale: 1, oneShotTime: null }
  }
  if (i.phase === 'celebrate' || i.phase === 'whistle') {
    const w = activeWindow(i.windows, i.t)
    if (w && w.hold) return { clip: w.clip, timeScale: 1, oneShotTime: Math.min(i.t - w.eventT, 5) }
    if (i.mood === 'scored') return { clip: 'celebrate', timeScale: i.reducedMotion ? 0.6 : 1, oneShotTime: null }
    if (i.mood === 'scored_on' && i.phase === 'celebrate') return { clip: 'dejected', timeScale: 1, oneShotTime: null }
    if (i.speed > 0.8) return locomotion(i)
    return { clip: 'idle', timeScale: 1, oneShotTime: null }
  }
  const w = activeWindow(i.windows, i.t)
  if (w) return { clip: w.clip, timeScale: 1, oneShotTime: w.loop ? null : i.t - w.eventT }
  if (i.engaged) return { clip: i.unit.team === 'offense' ? 'block' : 'rush', timeScale: 1, oneShotTime: null }
  return locomotion(i)
}

function activeWindow(windows: ActionWindow[] | undefined, t: number): ActionWindow | null {
  if (!windows) return null
  let hit: ActionWindow | null = null
  for (const w of windows) if (t >= w.start && t <= w.end) hit = w
  return hit
}

function locomotion(i: AnimInput): AnimOutput {
  const s = i.speed
  if (s < 0.6) return { clip: 'idle', timeScale: 1, oneShotTime: null }
  const qb = i.unit.position === 'QB' && i.unit.team === 'offense'
  if (i.forwardness < -0.3 && s < (qb ? 7.5 : 6)) return { clip: qb ? 'dropback' : 'backpedal', timeScale: Math.max(0.6, s / (qb ? 4 : 3.5)), oneShotTime: null }
  if (s < 3.2) return { clip: 'jog', timeScale: Math.max(0.6, s / 2.6), oneShotTime: null }
  if (s < 6.5) return { clip: 'run', timeScale: s / 5.2, oneShotTime: null }
  return { clip: 'sprint', timeScale: s / 7.6, oneShotTime: null }
}

/** Whether a lineman is still locked up: slow, near the line, early in the play. */
export function isEngaged(unit: Pick<FieldUnit, 'role'>, t: number, speed: number, distFromLos: number): boolean {
  if (!LINE_ROLES.has(unit.role)) return false
  return t > 0.15 && t < 3.2 && speed < 2.6 && distFromLos < 3
}
