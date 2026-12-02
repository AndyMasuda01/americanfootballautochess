import { describe, expect, it } from 'vitest'
import { OnlineRoom, type WireSnapshot } from '../../../src/online/authority.ts'
import { RULES } from '../../../src/data/rules.fixture.ts'
import { PROTOCOL_VERSION } from '../../../src/online/protocol.ts'
import { liveBout } from '../../../src/online/watch.ts'

const NOW = 1_700_000_000_000

function send(room: OnlineRoom, connId: string, msg: object, now = NOW) {
  return room.handle(connId, JSON.stringify(msg), now)
}

function snap(outs: { to: string; msg: WireSnapshot | { type: string } }[], connId: string): WireSnapshot {
  const hit = [...outs].reverse().find((o) => o.to === connId && o.msg.type === 'snapshot')
  if (!hit || hit.msg.type !== 'snapshot') throw new Error(`no snapshot for ${connId}`)
  return hit.msg
}

function boot(seed = 7) {
  const room = new OnlineRoom('ABC123')
  send(room, 'c1', { v: PROTOCOL_VERSION, type: 'hello', token: 'ta', name: 'Ann' })
  send(room, 'c2', { v: PROTOCOL_VERSION, type: 'hello', token: 'tb', name: 'Bo' })
  room.start('c1', seed, NOW)
  return room
}

function points(room: OnlineRoom, connId: string) {
  const view = snap(room.snapshots(NOW), connId)
  const combat = view.state?.combat
  if (!combat) return null
  const r = combat.result
  return [r.aOffensePoints + r.aDefensePoints, r.bOffensePoints + r.bDefensePoints, r.aHpDamage, r.bHpDamage]
}

describe('online lobby', () => {
  it('fills empty seats with AI and only the host can start', () => {
    const room = new OnlineRoom('ABC123')
    const joined = send(room, 'c1', { v: PROTOCOL_VERSION, type: 'hello', token: 'ta', name: 'Ann' })
    send(room, 'c2', { v: PROTOCOL_VERSION, type: 'hello', token: 'tb', name: 'Bo' })
    expect(snap(joined, 'c1').youAreHost).toBe(true)
    expect(snap(room.snapshots(NOW), 'c2').youAreHost).toBe(false)
    room.start('c2', 7, NOW)
    expect(snap(room.snapshots(NOW), 'c2').state).toBeNull()
    room.start('c1', 7, NOW)
    const view = snap(room.snapshots(NOW), 'c1')
    expect(view.coachId).toBe('p0')
    expect(view.state?.match.coaches).toHaveLength(8)
    expect(view.state?.match.coaches.filter((c) => c.id.startsWith('p'))).toHaveLength(2)
    expect(view.state?.phase).toBe('prep')
  })

  it('rejects a bad buy and shares the pool when a buy lands', () => {
    const room = boot()
    const before = snap(room.snapshots(NOW), 'c1')
    const offer = before.state!.shop.offers.find((o) => o)
    expect(offer).toBeTruthy()
    const gold = before.state!.match.coaches[0]!.gold
    send(room, 'c1', { v: PROTOCOL_VERSION, type: 'cmd', action: { type: 'buy', offerId: 'missing' } })
    expect(snap(room.snapshots(NOW), 'c1').state!.match.coaches[0]!.gold).toBe(gold)
    send(room, 'c1', { v: PROTOCOL_VERSION, type: 'cmd', action: { type: 'buy', offerId: offer!.offerId } })
    const after = snap(room.snapshots(NOW), 'c1')
    expect(after.state!.match.coaches[0]!.gold).toBe(gold - offer!.cost)
    expect(after.state!.match.pool[offer!.athleteDefinitionId]).toBe((before.state!.match.pool[offer!.athleteDefinitionId] ?? 0) - 1)
    expect(snap(room.snapshots(NOW), 'c2').state!.match.pool[offer!.athleteDefinitionId]).toBe(after.state!.match.pool[offer!.athleteDefinitionId])
  })

  it('resolves once every human locks in, and the same seed replays the same score', () => {
    const play = (seed: number) => {
      const room = boot(seed)
      for (const conn of ['c1', 'c2']) {
        const view = snap(room.snapshots(NOW), conn)
        const passive = view.state?.passiveOffer?.options[0]
        if (passive) send(room, conn, { v: PROTOCOL_VERSION, type: 'cmd', action: { type: 'pickPassive', id: passive } })
        send(room, conn, { v: PROTOCOL_VERSION, type: 'cmd', action: { type: 'ready' } })
      }
      return points(room, 'c1')
    }
    const a = play(11)
    const b = play(11)
    expect(a).not.toBeNull()
    expect(a).toEqual(b)
    expect(snap(boot(11).snapshots(NOW), 'c1').state?.phase).toBe('prep')
  })

  it('reconnects a seat token and drops a protocol mismatch', () => {
    const room = boot()
    room.disconnect('c1', NOW)
    const back = send(room, 'c1b', { v: PROTOCOL_VERSION, type: 'hello', token: 'ta', name: 'Ann' })
    expect(snap(back, 'c1b').coachId).toBe('p0')
    const bad = send(room, 'c3', { v: 0, type: 'hello', token: 'tc', name: 'Cy' })
    expect(bad[0]?.kick).toBe(true)
    expect(bad[0]?.msg.type).toBe('error')
  })

  it('auto-readies the lobby when the server prep timer fires', () => {
    const room = boot()
    const ends = snap(room.snapshots(NOW), 'c1').state!.prepEndsAt!
    const outs = room.tick(ends)
    expect(snap(outs, 'c1').state?.phase).toBe('combat')
    expect(snap(outs, 'c2').state?.combat?.result).toBeTruthy()
  })

  it('waits out every human game, then starts a full prep clock for both coaches', () => {
    const room = boot()
    const prepEnds = snap(room.snapshots(NOW), 'c1').state!.prepEndsAt!
    const started = room.tick(prepEnds)
    const view = snap(started, 'c1')
    const humans = new Set(['p0', 'p1'])
    expect(view.state?.phase).toBe('combat')
    expect(view.bouts.length).toBeGreaterThan(0)
    expect(view.bouts.every((b) => humans.has(b.aId) || humans.has(b.bId))).toBe(true)
    expect(view.combatEndsAt).toBeGreaterThan(prepEnds + 1000)
    room.tick(prepEnds + 1000)
    expect(snap(room.snapshots(prepEnds + 1000), 'c1').state?.phase).toBe('combat')
    const done = room.tick(view.combatEndsAt!)
    const you = snap(done, 'c1')
    const them = snap(done, 'c2')
    expect(you.state?.phase).toBe('prep')
    expect(you.state?.match.round).toBe(2)
    expect(you.state?.prepEndsAt).toBe(view.combatEndsAt! + RULES.prepTimerMs)
    expect(them.state?.prepEndsAt).toBe(you.state?.prepEndsAt)
    expect(you.bouts).toEqual([])
  })

  it('picks the human game with the most time left', () => {
    const bouts = [
      { id: 'short', durationMs: 10_000 },
      { id: 'long', durationMs: 40_000 },
    ]
    expect(liveBout(bouts, 9_000, 'short')?.id).toBe('long')
    expect(liveBout(bouts, 39_600, null)).toBeNull()
  })
})
