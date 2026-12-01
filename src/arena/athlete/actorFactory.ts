import { faceDecalUrl } from '../../data/art.ts'
import { lookForAthlete, type TeamColors } from '../../data/athleteLooks.ts'
import { ATHLETE_BY_ID, TIER_COLORS } from '../../data/athletes.ts'
import type { AthleteInstance, FieldUnit } from '../../sim/types.ts'
import type { ActorOptions } from './AthleteActor.ts'

const STAR_SCALE = { 1: 1, 2: 1.08, 3: 1.16 } as const

export function shortName(displayName: string): string {
  const parts = displayName.split(' ')
  return parts[0] ?? displayName
}

export function optionsForInstance(inst: AthleteInstance, team: TeamColors): ActorOptions {
  const def = ATHLETE_BY_ID[inst.definitionId]!
  return {
    look: lookForAthlete(def.id, inst.instanceId, def.primaryPosition),
    team,
    walkOn: false,
    faceUrl: faceDecalUrl(def.artId),
    name: shortName(def.displayName),
    stars: inst.stars,
    tierColor: TIER_COLORS[def.cost],
    scale: STAR_SCALE[inst.stars],
  }
}

export function optionsForUnit(u: FieldUnit, team: TeamColors): ActorOptions {
  const def = u.definitionId ? ATHLETE_BY_ID[u.definitionId] : undefined
  const stars = Math.max(1, Math.min(3, Math.round(u.stars))) as 1 | 2 | 3
  return {
    look: lookForAthlete(u.definitionId, u.uid, u.position),
    team,
    walkOn: !def,
    faceUrl: def ? faceDecalUrl(def.artId) : null,
    name: def ? shortName(def.displayName) : 'Walk-on',
    stars,
    tierColor: def ? TIER_COLORS[def.cost] : '#5b6270',
    scale: def ? STAR_SCALE[stars] : 0.95,
  }
}
