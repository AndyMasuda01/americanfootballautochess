import { ATHLETE_BY_ID } from '../data/athletes.ts'
import { RULES } from '../data/rules.fixture.ts'
import { placedInstances } from './formation.ts'
import { allHexes, fitScale, hexKey, roleFit, roleForHex } from './hex.ts'
import { passiveTotals } from './passives.ts'
import { RATING_KEYS, type TeamMods } from './schemes.ts'
import type { AthleteDefinition, AthleteInstance, CoachState, FieldUnit, Hex, Ratings, Role, Side } from './types.ts'
import { WALK_ON_RATINGS, minimumFor } from './walkons.ts'

export function starMultiplier(def: Pick<AthleteDefinition, 'starScaling'>, stars: number): number {
  const base = RULES.starMultiplier[stars] ?? 1
  return 1 + (base - 1) * def.starScaling
}

/** Ratings an athlete actually plays with at a role: stars, fit, passive boost and scheme bonuses applied. */
export function effectiveRatings(def: AthleteDefinition, stars: number, role: Role, mods?: TeamMods, boost = 0): { ratings: Ratings; fit: number } {
  const fit = roleFit(def, role)
  const scale = starMultiplier(def, stars) * fitScale(fit) * (1 + boost)
  const ratings = {} as Ratings
  for (const key of RATING_KEYS) ratings[key] = Math.round(def.ratings[key] * scale + (mods?.ratingBonus[key] ?? 0))
  return { ratings, fit }
}

/** Percentage rating boost from Star Power (2★+) and Two-Way Stars (placed on both boards). */
export function passiveBoost(coach: CoachState, inst: AthleteInstance): number {
  const t = passiveTotals(coach)
  let boost = 0
  if (t.starBoost && inst.stars >= 2) boost += t.starBoost
  if (t.twoWayBoost && coach.board.offense[inst.instanceId] && coach.board.defense[inst.instanceId]) boost += t.twoWayBoost
  return boost
}

export function unitFromInstance(coach: CoachState, side: Side, inst: AthleteInstance, hex: Hex, mods?: TeamMods): FieldUnit | null {
  const def = ATHLETE_BY_ID[inst.definitionId]
  if (!def) return null
  const role = roleForHex(side, hex)
  const { ratings, fit } = effectiveRatings(def, inst.stars, role, mods, passiveBoost(coach, inst))
  return {
    uid: inst.instanceId,
    team: side,
    coachId: coach.id,
    definitionId: def.id,
    displayName: def.displayName,
    position: def.primaryPosition,
    stars: inst.stars,
    role,
    hex,
    fit,
    ratings,
  }
}

/** Everyone who takes the field for one side: placed athletes plus walk-ons filling any missing core roles. */
export function buildLineup(coach: CoachState, side: Side, mods?: TeamMods): FieldUnit[] {
  const units: FieldUnit[] = []
  for (const { inst, hex } of placedInstances(coach.board, side)) {
    const u = unitFromInstance(coach, side, inst, hex, mods)
    if (u) units.push(u)
  }

  const occupied = new Set(units.map((u) => hexKey(u.hex)))
  const roleCounts = new Map<Role, number>()
  for (const u of units) roleCounts.set(u.role, (roleCounts.get(u.role) ?? 0) + 1)
  const needed = new Map<Role, number>()

  let walkOnIndex = 0
  for (const slot of minimumFor(side)) {
    needed.set(slot.role, (needed.get(slot.role) ?? 0) + 1)
    if ((roleCounts.get(slot.role) ?? 0) >= needed.get(slot.role)!) continue
    if (units.length >= RULES.maxOnField) break
    let hex: Hex | undefined = occupied.has(hexKey(slot.hex)) ? undefined : slot.hex
    if (!hex) {
      hex = allHexes()
        .filter((h) => roleForHex(side, h) === slot.role && !occupied.has(hexKey(h)))
        .sort((a, b) => Math.abs(a.col - slot.hex.col) - Math.abs(b.col - slot.hex.col))[0]
    }
    if (!hex) continue
    occupied.add(hexKey(hex))
    roleCounts.set(slot.role, (roleCounts.get(slot.role) ?? 0) + 1)
    const base = WALK_ON_RATINGS[slot.position]
    const ratings = {} as Ratings
    for (const key of RATING_KEYS) ratings[key] = Math.round(base[key] + (mods?.ratingBonus[key] ?? 0) * 0.5)
    units.push({
      uid: `${coach.id}_wo_${side}_${walkOnIndex++}`,
      team: side,
      coachId: coach.id,
      definitionId: null,
      displayName: `Walk-on ${slot.position}`,
      position: slot.position,
      stars: 0,
      role: slot.role,
      hex,
      fit: 1,
      ratings,
    })
  }
  return units
}

/** Kicking strength: the best kicker anywhere on the roster (kickers work from the bench), else a walk-on. */
export function kickerRating(coach: CoachState): { rating: number; uid: string; name: string; definitionId: string | null } {
  let best: { rating: number; uid: string; name: string; definitionId: string | null } = {
    rating: (WALK_ON_RATINGS.K.power + WALK_ON_RATINGS.K.hands) / 2,
    uid: `${coach.id}_wo_k`,
    name: 'Walk-on K',
    definitionId: null,
  }
  for (const inst of coach.board.roster) {
    const def = ATHLETE_BY_ID[inst.definitionId]
    if (!def || def.primaryPosition !== 'K') continue
    const rating = ((def.ratings.power + def.ratings.hands) / 2) * starMultiplier(def, inst.stars)
    if (rating > best.rating) best = { rating, uid: inst.instanceId, name: def.displayName, definitionId: def.id }
  }
  const bonus = passiveTotals(coach).kickBonus
  return bonus ? { ...best, rating: best.rating + bonus } : best
}
