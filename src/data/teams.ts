import { createRng, shuffleInPlace } from '../sim/rng.ts'
import type { TeamColors } from './athleteLooks.ts'

/** A coach's franchise colors: the home kit, a white away kit, and the HUD colors that go with them. */
export type Team = {
  name: string
  home: TeamColors
  /** White jersey with the team color as trim; worn when the home kits of two teams are too alike. */
  away: TeamColors
  /** Badge fill behind white text (score bug, lobby avatar). */
  ui: string
  /** Bright enough to read on the dark stadium scoreboard. */
  label: string
  endZone: string
  /** Shirt colors for this team's section of the crowd. */
  fans: string[]
}

const AWAY_JERSEY = '#f1f1f4'

function team(name: string, home: TeamColors, ui: string, label: string, endZone: string): Team {
  const lightPants = luminance(home.pants) > 0.6
  return {
    name,
    home,
    away: { primary: AWAY_JERSEY, secondary: home.primary, helmet: home.helmet, pants: lightPants ? home.primary : home.pants, accent: home.accent },
    ui,
    label,
    endZone,
    fans: [home.primary, home.primary, home.secondary, home.helmet],
  }
}

/** The human's franchise. */
export const HUMAN_TEAM = team('Royal Blue', { primary: '#1f5fd6', secondary: '#ffffff', helmet: '#1a3f9c', pants: '#e9edf5', accent: '#ffb830' }, '#2a66e0', '#7fb2ff', '#1d4fb8')

/**
 * AI franchises by coach slot (`ai_<n>`). Hand-picked so no two read alike, and none is green, which would sink into
 * the turf. Slot 0 is the human's seat in a human match.
 */
export const AI_TEAMS: Team[] = [
  team('Gold Rush', { primary: '#c9961a', secondary: '#1a1a22', helmet: '#1a1a22', pants: '#f4efe0', accent: '#1a1a22' }, '#b8860f', '#ffd36a', '#a37812'),
  team('Crimson & Gold', { primary: '#b3202a', secondary: '#ffd24a', helmet: '#8c1620', pants: '#f2e6c8', accent: '#ffd24a' }, '#c4262f', '#ff7f86', '#9c1c24'),
  team('Brown & Orange', { primary: '#4a2c1d', secondary: '#ff7a1a', helmet: '#ff6a13', pants: '#f4efe6', accent: '#ff7a1a' }, '#6b3d24', '#ffa05c', '#4a2c1d'),
  team('Purple & Gold', { primary: '#5a2aa0', secondary: '#ffd24a', helmet: '#3e1c74', pants: '#ffd24a', accent: '#ffd24a' }, '#6a35b8', '#c39bff', '#4b2388'),
  team('Black & Silver', { primary: '#1c1c22', secondary: '#c8ccd4', helmet: '#c8ccd4', pants: '#c8ccd4', accent: '#ffffff' }, '#3a3d48', '#d5d9e2', '#26262e'),
  team('Orange & Navy', { primary: '#f26a1b', secondary: '#13284f', helmet: '#13284f', pants: '#ffffff', accent: '#13284f' }, '#e8641a', '#ffa060', '#d65a14'),
  team('Teal & Black', { primary: '#0f8a8f', secondary: '#ffffff', helmet: '#111418', pants: '#ffffff', accent: '#f2a03d' }, '#14a3a8', '#6fe3e6', '#0d7176'),
  team('Navy & Silver', { primary: '#122347', secondary: '#b0b7c3', helmet: '#b0b7c3', pants: '#b0b7c3', accent: '#e0e4ea' }, '#24407a', '#9fb6e6', '#1a2f5c'),
]

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

const palettes = new Map<number, Team[]>()

/** One shuffle per match, so every client in the lobby deals the same franchise to the same seat. */
function paletteFor(matchSeed: number): readonly Team[] {
  const key = matchSeed >>> 0
  let dealt = palettes.get(key)
  if (!dealt) {
    dealt = [...AI_TEAMS]
    shuffleInPlace(createRng(key ^ 0xa11ce), dealt)
    palettes.set(key, dealt)
  }
  return dealt
}

function bareId(coachId: string): string {
  return coachId.startsWith('ghost_') ? coachId.slice('ghost_'.length) : coachId
}

/** Online seats are `p0`, `p1`, … A solo coach stays Royal Blue. */
function onlineLobby(humanId: string): boolean {
  return /^p\d+$/.test(humanId)
}

function seatIndex(coachId: string): number | null {
  const slot = /^(?:ai_|p)(\d+)$/.exec(bareId(coachId))
  return slot ? Number(slot[1]) : null
}

/**
 * Franchise for a coach. Solo play keeps you in Royal Blue and AI coaches on their fixed slots.
 * An online lobby deals the franchises from the match seed: the same seat is the same color on every screen, including your own.
 */
export function teamFor(coachId: string, humanId: string, matchSeed = 0): Team {
  const id = bareId(coachId)
  if (onlineLobby(humanId)) {
    const seat = seatIndex(id)
    if (seat !== null) return paletteFor(matchSeed)[seat % AI_TEAMS.length]!
  }
  if (id === humanId) return HUMAN_TEAM
  const slot = /^ai_(\d+)$/.exec(id)
  return AI_TEAMS[(slot ? Number(slot[1]) : hash(id)) % AI_TEAMS.length]!
}

/**
 * Jerseys for a game. Solo: you wear home, and a clashing opponent wears white.
 * Online: both clients use the same rule, so a coach's jersey does not depend on whose screen it is.
 * When the two franchises clash, the higher seat wears white.
 */
export function fieldKits(youId: string, oppId: string, humanId: string, matchSeed = 0): { you: TeamColors; opp: TeamColors } {
  const you = teamFor(youId, humanId, matchSeed)
  const opp = teamFor(oppId, humanId, matchSeed)
  if (!onlineLobby(humanId)) return matchupKits(you, opp)
  if (!jerseysClash(you.home.primary, opp.home.primary)) return { you: you.home, opp: opp.home }
  const youSeat = seatIndex(youId) ?? 0
  const oppSeat = seatIndex(oppId) ?? 0
  if (youSeat > oppSeat) return { you: you.away, opp: opp.home }
  return { you: you.home, opp: opp.away }
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function hueSat(hex: string): { hue: number; sat: number } {
  const [r, g, b] = rgb(hex).map((v) => v / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  const sat = max === 0 ? 0 : d / max
  if (d === 0) return { hue: 0, sat }
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { hue: (h * 60 + 360) % 360, sat }
}

/** Neighbouring hues within this many degrees count as alike (blue vs navy, purple or teal are hard to tell apart for color-blind players). */
const CLASH_HUE = 50

/** True when two jerseys would be hard to tell apart on the field. */
export function jerseysClash(a: string, b: string): boolean {
  const la = luminance(a)
  const lb = luminance(b)
  if (la < 0.05 && lb < 0.05) return true
  const ha = hueSat(a)
  const hb = hueSat(b)
  if (ha.sat < 0.25 || hb.sat < 0.25) return Math.abs(la - lb) < 0.1
  const dh = Math.abs(ha.hue - hb.hue)
  return Math.min(dh, 360 - dh) < CLASH_HUE
}

/** Kits for a game: the human always wears home; the opponent switches to white when the home jerseys clash. */
export function matchupKits(you: Team, opp: Team): { you: TeamColors; opp: TeamColors } {
  return { you: you.home, opp: jerseysClash(you.home.primary, opp.home.primary) ? opp.away : opp.home }
}
