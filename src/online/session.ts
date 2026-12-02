import PartySocket from 'partysocket'
import type { MatchControllerState } from '../app/matchController.ts'
import type { ClientMessage, PrepCommand } from './protocol.ts'
import { PROTOCOL_VERSION, partyHost } from './protocol.ts'
import type { WireError, WireSnapshot } from './authority.ts'

const SERVER_COMMANDS = new Set<PrepCommand['type']>(['buy', 'sell', 'reroll', 'buyXp', 'toggleLock', 'lockOffer', 'place', 'unplace', 'bench', 'setCall', 'ready', 'pickPassive'])

export function isServerCommand(action: { type: string }): action is PrepCommand {
  return SERVER_COMMANDS.has(action.type as PrepCommand['type'])
}

export function seatToken(code: string): string {
  const key = `gridiron.seat.${code}`
  let token = sessionStorage.getItem(key)
  if (!token) {
    token = crypto.randomUUID()
    sessionStorage.setItem(key, token)
  }
  return token
}

export type LobbyConnection = {
  send: (msg: ClientMessage) => void
  subscribe: (fn: (msg: WireSnapshot | WireError) => void) => () => void
  close: () => void
}

/** Open the lobby room for an invite code. Returns null when no host is configured. */
export function connectLobby(code: string, name: string): LobbyConnection | null {
  const host = partyHost()
  if (!host) return null
  const socket = new PartySocket({ host, room: code, party: 'main' })
  const listeners = new Set<(msg: WireSnapshot | WireError) => void>()
  socket.addEventListener('open', () => {
    socket.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'hello', token: seatToken(code), name } satisfies ClientMessage))
  })
  socket.addEventListener('message', (ev) => {
    if (typeof ev.data !== 'string') return
    try {
      const msg = JSON.parse(ev.data) as WireSnapshot | WireError
      if (!msg || msg.v !== PROTOCOL_VERSION) return
      for (const fn of listeners) fn(msg)
    } catch {
      /* ignore malformed frames */
    }
  })
  return {
    send: (msg) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg))
    },
    subscribe: (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    close: () => socket.close(),
  }
}

/** Shift the server prep deadline onto the client clock. */
export function alignPrepClock(state: MatchControllerState, serverNow: number): MatchControllerState {
  if (state.prepEndsAt === null) return state
  return { ...state, prepEndsAt: state.prepEndsAt + (Date.now() - serverNow) }
}
