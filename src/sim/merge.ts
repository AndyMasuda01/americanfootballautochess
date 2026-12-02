import type { AthleteInstance, BoardState, CoachState, Hex, Side } from './types.ts'

export type MergeEvent = { definitionId: string; stars: 2 | 3; instanceId: string }

function placementScore(board: BoardState, id: string): number {
  return (id in board.offense ? 2 : 0) + (id in board.defense ? 1 : 0)
}

/** How many 1-star copies are invested in a unit of this star level. 2★ is three copies; 3★ is two of those. */
export function copiesInStar(stars: number): number {
  if (stars <= 1) return 1
  if (stars === 2) return 3
  return 6
}

/** Copies at this star level required to merge into the next star. */
function copiesToMerge(stars: 1 | 2): number {
  return stars === 1 ? 3 : 2
}

function hexOn(board: BoardState, side: Side, id: string): Hex | undefined {
  return board[side][id]
}

/** The upgrade occupies one hex: the side being viewed, if any copy in the merge stood there. */
function landingBoards(board: BoardState, keeperId: string, others: AthleteInstance[], prefer?: Side): Pick<BoardState, 'offense' | 'defense'> {
  const offense = { ...board.offense }
  const defense = { ...board.defense }
  for (const o of others) {
    delete offense[o.instanceId]
    delete defense[o.instanceId]
  }
  const hexFor = (side: Side): Hex | undefined =>
    hexOn(board, side, keeperId) ?? others.map((o) => hexOn(board, side, o.instanceId)).find((hex) => hex !== undefined)
  const order: Side[] = prefer ? [prefer, prefer === 'offense' ? 'defense' : 'offense'] : ['offense', 'defense']
  const side = order.find((s) => hexFor(s))
  delete offense[keeperId]
  delete defense[keeperId]
  if (side === 'offense') offense[keeperId] = hexFor('offense')!
  else if (side === 'defense') defense[keeperId] = hexFor('defense')!
  return { offense, defense }
}

/**
 * Three 1-stars become a 2-star. Two 2-stars become a 3-star.
 * The upgrade lands on one side — the board being viewed, when a merged copy stood there —
 * so six copies become one 3-star instead of a star on both sides.
 * Cascades in the same pass.
 */
export function mergeAll(coach: CoachState, prefer?: Side): { coach: CoachState; merges: MergeEvent[] } {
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
    const ready = [...groups.values()].find((g) => g.length >= copiesToMerge(g[0]!.stars as 1 | 2))
    if (!ready) break

    const take = copiesToMerge(ready[0]!.stars as 1 | 2)
    const chosen = [...ready]
      .sort((a, b) => placementScore(board, b.instanceId) - placementScore(board, a.instanceId))
      .slice(0, take)
    const keeper = chosen[0]!
    const others = chosen.slice(1)
    const { offense, defense } = landingBoards(board, keeper.instanceId, others, prefer)

    const stars = (keeper.stars + 1) as 2 | 3
    const otherIds = new Set(others.map((o) => o.instanceId))
    const roster = board.roster
      .filter((r) => !otherIds.has(r.instanceId))
      .map((r) => (r.instanceId === keeper.instanceId ? { ...r, stars } : r))
    const benchSlots = board.benchSlots?.map((id) => (id && otherIds.has(id) ? null : id))
    board = { roster, offense, defense, ...(benchSlots ? { benchSlots } : {}) }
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

/** Star level that buying one more 1-star copy would create (0 if none). */
export function wouldUpgradeTo(coach: CoachState, definitionId: string): 0 | 2 | 3 {
  const owned = ownedCopies(coach, definitionId)
  if (owned.oneStar < 2) return 0
  let one = owned.oneStar + 1
  let two = owned.twoStar
  while (one >= 3) {
    one -= 3
    two += 1
  }
  return two >= 2 ? 3 : 2
}

/**
 * Pips toward the next star. Loose 1-stars fill 3 pips. A held 2-star with no loose
 * 1-stars fills 2 pips toward the 3-star.
 */
export function copiesTowardNextStar(coach: CoachState, definitionId: string): { have: number; need: 2 | 3 } {
  const owned = ownedCopies(coach, definitionId)
  if (owned.twoStar >= 1 && owned.oneStar % 3 === 0) return { have: Math.min(owned.twoStar, 2), need: 2 }
  return { have: owned.oneStar % 3, need: 3 }
}
