import { ATHLETE_BY_ID } from '../data/athletes.ts'
import { SCHEMES } from '../data/schemes.ts'
import { placedInstances } from './formation.ts'
import type { PassiveTotals } from './passives.ts'
import type { BoardState, PlayCallModifiers, RatingKey, Ratings, SchemeBreakpointBonus, SchemeDefinition, SchemeTag, Side } from './types.ts'

export const RATING_KEYS: RatingKey[] = ['speed', 'power', 'hands', 'cover', 'block', 'pass', 'vision']

export type TeamMods = {
  ratingBonus: Ratings
  passBias: number
  runBias: number
  pressure: number
  coverage: number
  deepThreat: number
  playAction: number
  blitz: number
}

export function emptyRatings(): Ratings {
  return { speed: 0, power: 0, hands: 0, cover: 0, block: 0, pass: 0, vision: 0 }
}

export function emptyTeamMods(): TeamMods {
  return { ratingBonus: emptyRatings(), passBias: 0, runBias: 0, pressure: 0, coverage: 0, deepThreat: 0, playAction: 0, blitz: 0 }
}

/**
 * Trait counts count each unique athlete once (TFT style). `extra` (System Coach) is added to this side's biggest
 * fielded scheme, preferring one it pushes onto a new breakpoint.
 */
export function countSchemeTags(board: BoardState, side: Side, extra = 0): Map<SchemeTag, number> {
  const seen = new Set<string>()
  const counts = new Map<SchemeTag, number>()
  for (const { inst } of placedInstances(board, side)) {
    if (seen.has(inst.definitionId)) continue
    seen.add(inst.definitionId)
    const def = ATHLETE_BY_ID[inst.definitionId]
    if (!def) continue
    for (const tag of def.schemeTags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }
  if (extra) {
    let best: { tag: SchemeTag; score: number } | null = null
    for (const scheme of SCHEMES) {
      const n = counts.get(scheme.tag) ?? 0
      if (scheme.side !== side || n === 0) continue
      const reaches = scheme.breakpoints.some((bp) => n < bp.count && n + extra >= bp.count)
      const score = (reaches ? 100 : 0) + n
      if (!best || score > best.score) best = { tag: scheme.tag, score }
    }
    if (best) counts.set(best.tag, counts.get(best.tag)! + extra)
  }
  return counts
}

export type SchemeStatus = {
  scheme: SchemeDefinition
  count: number
  activeBreakpoint: number | null
  nextBreakpoint: number | null
  bonus: SchemeBreakpointBonus | null
}

export function schemeStatuses(board: BoardState, side: Side, extra = 0): SchemeStatus[] {
  const counts = countSchemeTags(board, side, extra)
  return SCHEMES.filter((s) => s.side === side).map((scheme) => {
    const count = counts.get(scheme.tag) ?? 0
    let active: SchemeDefinition['breakpoints'][number] | null = null
    let next: number | null = null
    for (const bp of [...scheme.breakpoints].sort((a, b) => a.count - b.count)) {
      if (count >= bp.count) active = bp
      else if (next === null) next = bp.count
    }
    return { scheme, count, activeBreakpoint: active?.count ?? null, nextBreakpoint: next, bonus: active?.bonus ?? null }
  })
}

export function activeSchemeBonuses(board: BoardState, side: Side, extra = 0): SchemeBreakpointBonus[] {
  return schemeStatuses(board, side, extra)
    .map((s) => s.bonus)
    .filter((b): b is SchemeBreakpointBonus => b !== null)
}

export function addBonus(mods: TeamMods, bonus: SchemeBreakpointBonus | PlayCallModifiers): TeamMods {
  const next: TeamMods = { ...mods, ratingBonus: { ...mods.ratingBonus } }
  for (const key of RATING_KEYS) {
    const v = (bonus as Partial<Ratings>)[key]
    if (v !== undefined) next.ratingBonus[key] += v
  }
  next.passBias += bonus.passBias ?? 0
  next.runBias += bonus.runBias ?? 0
  next.pressure += bonus.pressure ?? 0
  next.coverage += bonus.coverage ?? 0
  next.deepThreat += bonus.deepThreat ?? 0
  next.playAction += bonus.playAction ?? 0
  next.blitz += (bonus as PlayCallModifiers).blitz ?? 0
  return next
}

export function teamModsFor(board: BoardState, side: Side, callModifiers?: PlayCallModifiers, passives?: PassiveTotals): TeamMods {
  let mods = emptyTeamMods()
  for (const b of activeSchemeBonuses(board, side, passives?.schemeCount ?? 0)) mods = addBonus(mods, b)
  if (callModifiers) mods = addBonus(mods, callModifiers)
  if (passives) mods = addBonus(mods, passives[side])
  return mods
}
