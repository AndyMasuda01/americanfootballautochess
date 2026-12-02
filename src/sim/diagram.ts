import { PLAY_CALL_BY_ID } from '../data/playCalls.ts'
import { RULES } from '../data/rules.fixture.ts'
import { hexToField } from './field.ts'
import { buildLineup } from './lineup.ts'
import { passiveTotals } from './passives.ts'
import type { Vec } from './motion.ts'
import { defAssignment, meetingPoint, meshPace, offAssignment, pickCenter, pickQb, ROUTE_NAMES, routeWaypoints, runLane, snapCatchTime, ZONE_RADIUS, zoneCenter } from './playResolver.ts'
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
    const runners = units.filter((u) => u.uid !== qb.uid && offAssignment(u, call, qb).kind === 'run')
    const carrier = [...runners].sort((a, b) => b.ratings.speed + b.ratings.power + b.ratings.vision - (a.ratings.speed + a.ratings.power + a.ratings.vision))[0]
    const center = pickCenter(units, qb)
    const snap = snapCatchTime(at(center.uid), at(qb.uid))
    const mesh = carrier ? meetingPoint(at(qb.uid), at(carrier.uid), meshPace(qb.ratings.speed), meshPace(carrier.ratings.speed), snap) : null
    const faker = units.find((u) => u.uid !== qb.uid && offAssignment(u, call, qb).kind === 'fake')
    const fakeMesh = faker ? meetingPoint(at(qb.uid), at(faker.uid), meshPace(qb.ratings.speed), meshPace(faker.ratings.speed), snap) : null
    for (const u of units) {
      const s = at(u.uid)
      const a = offAssignment(u, call, qb)
      if (a.kind === 'route' || a.kind === 'chip' || (a.kind === 'fake' && a.then !== 'block')) {
        const route = a.kind === 'route' ? a.route : (a.then as keyof typeof ROUTE_NAMES)
        marks.push({ kind: 'route', uid: u.uid, points: routeWaypoints(route, s), label: ROUTE_NAMES[route] })
      } else if (a.kind === 'fake' && fakeMesh) {
        marks.push({ kind: 'route', uid: u.uid, points: [s, fakeMesh], label: 'Fake' })
      } else if (a.kind === 'run' && mesh && u.uid === carrier?.uid) {
        marks.push({ kind: 'run', uid: u.uid, points: [s, mesh, { x: losX + 8, y: mesh.y }], label: a.gap === 'inside' ? 'Inside run' : 'Outside run' })
      } else if (a.kind === 'run') {
        const lane = runLane(s, a.gap === 'inside' ? 'inside' : 'outside')
        marks.push({ kind: 'run', uid: u.uid, points: [s, { x: losX, y: lane }, { x: losX + 8, y: lane }], label: a.gap === 'inside' ? 'Inside run' : 'Outside run' })
      } else if (call.family === 'draw' && u.role === 'BACK') {
        const qbAt = at(qb.uid)
        marks.push({ kind: 'block', uid: u.uid, points: [s, { x: qbAt.x + 1.4, y: qbAt.y }] })
      } else if (a.kind === 'qb_draw') {
        const lane = runLane(s, 'draw')
        marks.push({ kind: 'run', uid: u.uid, points: [s, { x: s.x - 2, y: lane }, { x: losX + 8, y: lane }], label: 'QB draw' })
      } else if (a.kind === 'qb_handoff' && mesh) {
        marks.push({ kind: 'route', uid: u.uid, points: [s, mesh], label: 'Handoff' })
      } else if (a.kind === 'qb_drop') {
        const spot = { x: s.x - a.steps * 0.9, y: s.y }
        marks.push({ kind: 'route', uid: u.uid, points: fakeMesh ? [s, fakeMesh, spot] : [s, spot], label: `${a.steps}-step drop` })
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
