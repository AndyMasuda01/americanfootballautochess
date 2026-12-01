import type { AthleteInstance, BoardState, CoachState } from './types.ts'

export type MergeEvent = { definitionId: string; stars: 2 | 3; instanceId: string }

function placementScore(board: BoardState, id: string): number {
  return (id in board.offense ? 2 : 0) + (id in board.defense ? 1 : 0)
}

/**
 * Combine every set of 3 copies of the same athlete at the same star level into one copy a star higher.
 * The merged athlete keeps any board positions the originals held (offense and defense separately).
 * Cascades (three 2-stars become a 3-star).
 */
export function mergeAll(coach: CoachState): { coach: CoachState; merges: MergeEvent[] } {
  let board = coach.board
  const merges: MergeEvent[] = []

  for (let guard = 0; guard < 20; guard++) {
    const groups = new Map<string, AthleteInstance[]>()
    for (const inst of board.roster) {
      if (inst.stars >= 3) continue
      const key = `${inst.definitionId}|${inst.stars}`
      const list = groups.get(key) ?? []
      list.push(inst)
      groups.set(key, list)
    }
    const ready = [...groups.values()].find((g) => g.length >= 3)
    if (!ready) break

    const trio = [...ready]
      .sort((a, b) => placementScore(board, b.instanceId) - placementScore(board, a.instanceId))
      .slice(0, 3)
    const keeper = trio[0]!
    const others = trio.slice(1)
    const offense = { ...board.offense }
    const defense = { ...board.defense }

    for (const side of [offense, defense]) {
      if (!side[keeper.instanceId]) {
        const donor = others.find((o) => side[o.instanceId])
        if (donor) side[keeper.instanceId] = side[donor.instanceId]!
      }
      for (const o of others) delete side[o.instanceId]
    }

    const stars = (keeper.stars + 1) as 2 | 3
    const otherIds = new Set(others.map((o) => o.instanceId))
    const roster = board.roster
      .filter((r) => !otherIds.has(r.instanceId))
      .map((r) => (r.instanceId === keeper.instanceId ? { ...r, stars } : r))
    board = { roster, offense, defense }
    merges.push({ definitionId: keeper.definitionId, stars, instanceId: keeper.instanceId })
  }

  return { coach: { ...coach, board }, merges }
}

export type OwnedCopies = { oneStar: number; twoStar: number; threeStar: number }

export function ownedCopies(coach: CoachState, definitionId: string): OwnedCopies {
  const out: OwnedCopies = { oneStar: 0, twoStar: 0, threeStar: 0 }
  for (const r of coach.board.roster) {
    if (r.definitionId !== definitionId) continue
    if (r.stars === 1) out.oneStar++
    else if (r.stars === 2) out.twoStar++
    else out.threeStar++
  }
  return out
}

/** Star level that buying one more copy would create (0 if none). */
export function wouldUpgradeTo(coach: CoachState, definitionId: string): 0 | 2 | 3 {
  const owned = ownedCopies(coach, definitionId)
  if (owned.oneStar >= 2) {
    return owned.twoStar >= 2 ? 3 : 2
  }
  return 0
}

/** Progress toward the next star for display, e.g. 2 of 3. */
export function copiesTowardNextStar(coach: CoachState, definitionId: string): { have: number; need: 3 } {
  const owned = ownedCopies(coach, definitionId)
  return { have: owned.oneStar % 3, need: 3 }
}
