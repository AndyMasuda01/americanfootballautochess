import type { Hex, Side } from '../sim/types.ts'

/** Bump when the wire format changes. Mismatched clients are disconnected. */
export const PROTOCOL_VERSION = 2

export const LOBBY_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const MAX_HUMANS = 8
/** Extra wait after the longest human replay so a late frame still finishes before prep opens. */
export const COMBAT_END_SLACK_MS = 1_500
export const EMPTY_ROOM_MS = 60_000

export type PrepCommand =
  | { type: 'buy'; offerId: string }
  | { type: 'sell'; instanceId: string }
  | { type: 'reroll' }
  | { type: 'buyXp' }
  | { type: 'toggleLock' }
  | { type: 'lockOffer'; offerId: string }
  | { type: 'place'; side: Side; instanceId: string; hex: Hex }
  | { type: 'unplace'; side: Side; instanceId: string }
  | { type: 'bench'; side: Side; instanceId: string; slot: number }
  | { type: 'setCall'; side: Side; playCallId: string }
  | { type: 'ready' }
  | { type: 'pickPassive'; id: string }

export type ClientMessage =
  | { v: number; type: 'hello'; token: string; name: string }
  | { v: number; type: 'start' }
  | { v: number; type: 'cmd'; action: PrepCommand }
  | { v: number; type: 'doneWatching' }

export function randomLobbyCode(rng: () => number = Math.random): string {
  let code = ''
  for (let i = 0; i < 6; i++) code += LOBBY_CODE_ALPHABET[Math.floor(rng() * LOBBY_CODE_ALPHABET.length)]!
  return code
}

export function sanitizeName(name: string): string {
  const clean = name.replace(/[^\p{L}\p{N} _.'-]/gu, '').trim().slice(0, 24)
  return clean || 'Coach'
}

export function partyHost(): string | null {
  const configured = import.meta.env.VITE_PARTYKIT_HOST?.trim()
  if (configured) return configured
  if (import.meta.env.DEV) return '127.0.0.1:8787'
  return null
}

export function inviteUrl(code: string): string {
  const base = import.meta.env.BASE_URL ?? '/'
  const path = `${base}lobby/${code}`.replace(/\/{2,}/g, '/')
  return `${window.location.origin}${path.startsWith('/') ? path : `/${path}`}`
}
