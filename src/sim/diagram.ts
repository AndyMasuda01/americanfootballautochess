import { PLAY_CALL_BY_ID } from '../data/playCalls.ts'
import { RULES } from '../data/rules.fixture.ts'
import { hexToField } from './field.ts'
import { buildLineup } from './lineup.ts'
import { passiveTotals } from './passives.ts'
import type { Vec } from './motion.ts'
import { defAssignment, offAssignment, pickQb, ROUTE_NAMES, routeWaypoints, ZONE_RADIUS, zoneCenter } from './playResolver.ts'
import { teamModsFor } from './schemes.ts'
import type { CoachState, Side } from './types.ts'

export type DiagramMark =
  | { kind: 'route'; uid: string; points: Vec[]; label: string }
  | { kind: 'run'; uid: string; points: Vec[]; label: string }
  | { kind: 'block'; uid: string; points: Vec[] }
  | { kind: 'rush'; uid: string; points: Vec[]; blitz: boolean }
  | { kind: 'zone'; uid: string; center: Vec; radius: number; zone: 'deep' | 'hook' | 'flat' }
  | { kind: 'man'; uid: string; at: Vec; press: boolean }

export type DiagramPlayer = { uid: string; name: string; position: string; at: Vec; walkOn: boolean; side: Side }

export type PlayDiagramData = { losX: number; players: DiagramPlayer[]; marks: DiagramMark[] }

/**
 * An adaptive diagram: the selected call drawn over the coach's actual board (and walk-ons), using the same route and
 * zone geometry the resolver uses.
 */
export function buildPlayDiagram(coach: CoachState, side: Side, callId: string): PlayDiagramData {
  const call = PLAY_CALL_BY_ID[callId]
  const losX = RULES.seriesStartYardline
  const units = buildLineup(coach, side, teamModsFor(coach.board, side, call?.modifiers ?? {}, passiveTotals(coach)))
  const players: DiagramPlayer[] = units.map((u) => ({
    uid: u.uid,
    name: u.displayName,
    position: u.position,
    at: hexToField(side, u.hex, losX),
    walkOn: u.definitionId === null,
    side,
  }))
  const marks: DiagramMark[] = []
  if (!call) return { losX, players, marks }
  const at = (uid: string) => players.find((p) => p.uid === uid)!.at

  if (side === 'offense') {
    const qb = pickQb(units)
    for (const u of units) {
      const s = at(u.uid)
      const a = offAssignment(u, call, qb)
      if (a.kind === 'route' || a.kind === 'chip' || (a.kind === 'fake' && a.then !== 'block')) {
        const route = a.kind === 'route' ? a.route : (a.then as keyof typeof ROUTE_NAMES)
        marks.push({ kind: 'route', uid: u.uid, points: routeWaypoints(route, s), label: ROUTE_NAMES[route] })
      } else if (a.kind === 'run') {
        const lane = a.gap === 'inside' ? s.y + (s.y < 26.65 ? 2 : -2) : s.y + (s.y < 26.65 ? -8 : 8)
        marks.push({ kind: 'run', uid: u.uid, points: [s, { x: losX, y: lane }, { x: losX + 8, y: lane }], label: a.gap === 'inside' ? 'Inside run' : 'Outside run' })
      } else if (a.kind === 'qb_draw') {
        marks.push({ kind: 'run', uid: u.uid, points: [s, { x: s.x - 2, y: s.y }, { x: losX + 8, y: s.y }], label: 'QB draw' })
      } else if (a.kind === 'qb_drop') {
        marks.push({ kind: 'route', uid: u.uid, points: [s, { x: s.x - a.steps * 0.9, y: s.y }], label: `${a.steps}-step drop` })
      } else {
        marks.push({ kind: 'block', uid: u.uid, points: [s, { x: s.x + 1.2, y: s.y }] })
      }
    }
  } else {
    for (const u of units) {
      const s = at(u.uid)
      const a = defAssignment(u, call)
      if (a.kind === 'rush' || a.kind === 'contain' || a.kind === 'blitz') {
        marks.push({ kind: 'rush', uid: u.uid, points: [s, { x: losX - 5, y: s.y + (a.kind === 'contain' ? (s.y < 26.65 ? -2 : 2) : 0) }], blitz: a.kind === 'blitz' })
      } else if (a.kind === 'man') {
        marks.push({ kind: 'man', uid: u.uid, at: s, press: a.press })
      } else {
        const zk = a.kind === 'zone_deep' || a.kind === 'bracket' ? 'zone_deep' : a.kind === 'zone_flat' ? 'zone_flat' : 'zone_hook'
        marks.push({ kind: 'zone', uid: u.uid, center: zoneCenter(zk, s, losX), radius: ZONE_RADIUS[zk], zone: zk === 'zone_deep' ? 'deep' : zk === 'zone_flat' ? 'flat' : 'hook' })
      }
    }
  }
  return { losX, players, marks }
}
