import { CATEGORY_LABELS, PASSIVES, type Quarter } from '../data/passives.ts'
import { standings } from '../sim/match.ts'
import { runHeadlessMatch, type PassivePicker } from './headlessMatch.ts'

export type PassiveBalanceRow = {
  id: string
  name: string
  category: string
  picks: number
  /** Mean placement relative to the coaches offered a passive in the same match and round (negative = strong). */
  delta: number
  avgPlace: number
  deltaByQuarter: number[]
}

export type PassiveBalanceReport = {
  matches: number
  avgRounds: number
  spread: number
  rows: PassiveBalanceRow[]
}

type Acc = { n: number; delta: number; place: number }

/**
 * AI lobbies where every coach picks passives at random, so each passive's effect on final placement is measured
 * independent of AI preference. Raw placement is biased (only survivors see later offerings), so each pick is scored
 * against the other coaches offered a passive in the same match and round.
 */
export function measurePassiveBalance(matches: number, firstSeed = 10_000): PassiveBalanceReport {
  let picks: { coachId: string; quarter: Quarter; id: string }[] = []
  const randomPicker: PassivePicker = (coach, options, quarter, rng) => {
    const id = options[Math.floor(rng() * options.length)]!
    picks.push({ coachId: coach.id, quarter, id })
    return id
  }
  const overall = new Map<string, Acc>()
  const byQuarter = new Map<string, Acc>()
  const add = (map: Map<string, Acc>, key: string, delta: number, place: number) => {
    const a = map.get(key) ?? { n: 0, delta: 0, place: 0 }
    a.n++
    a.delta += delta
    a.place += place
    map.set(key, a)
  }
  let roundsSum = 0

  for (let m = 0; m < matches; m++) {
    picks = []
    const res = runHeadlessMatch({ seed: firstSeed + m * 7, passivePicker: randomPicker })
    roundsSum += res.rounds
    const place = new Map(standings(res.coaches).map((c, i) => [c.id, i + 1]))
    for (const q of [1, 2, 3, 4] as Quarter[]) {
      const group = picks.filter((p) => p.quarter === q)
      if (group.length < 2) continue
      const mean = group.reduce((s, p) => s + place.get(p.coachId)!, 0) / group.length
      for (const p of group) {
        const pl = place.get(p.coachId)!
        add(overall, p.id, pl - mean, pl)
        add(byQuarter, `${p.id}@${q}`, pl - mean, pl)
      }
    }
  }

  const mean = (a: Acc | undefined, k: 'delta' | 'place') => (a && a.n ? a[k] / a.n : NaN)
  const r2 = (v: number) => Math.round(v * 100) / 100
  const rows = PASSIVES.map((p) => {
    const a = overall.get(p.id)
    return {
      id: p.id,
      name: p.name,
      category: CATEGORY_LABELS[p.category],
      picks: a?.n ?? 0,
      delta: r2(mean(a, 'delta')),
      avgPlace: r2(mean(a, 'place')),
      deltaByQuarter: [1, 2, 3, 4].map((q) => r2(mean(byQuarter.get(`${p.id}@${q}`), 'delta'))),
    }
  }).sort((a, b) => a.delta - b.delta)
  const deltas = rows.map((r) => r.delta)
  return { matches, avgRounds: r2(roundsSum / matches), spread: r2(Math.max(...deltas) - Math.min(...deltas)), rows }
}
