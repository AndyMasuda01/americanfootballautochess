import { useState } from 'react'
import { portraitUrl } from '../data/art.ts'
import { ATHLETE_BY_ID, TIER_COLORS, TIER_NAMES } from '../data/athletes.ts'
import { SCHEMES } from '../data/schemes.ts'
import { findInstance } from '../sim/formation.ts'
import { bestRoleFor, fitLabel, fitScale, ROLE_LABELS, roleFit, roleForHex } from '../sim/hex.ts'
import { effectiveRatings, passiveBoost, starMultiplier } from '../sim/lineup.ts'
import { passiveTotals } from '../sim/passives.ts'
import { countSchemeTags, RATING_KEYS } from '../sim/schemes.ts'
import { sellValue } from '../sim/shop.ts'
import type { AthleteDefinition, CoachState, FieldUnit, Ratings, Role, Side } from '../sim/types.ts'
import { useUi } from './uiStore.ts'

const RATING_LABELS: Record<keyof Ratings, string> = {
  speed: 'Speed',
  power: 'Power',
  hands: 'Hands',
  cover: 'Cover',
  block: 'Block',
  pass: 'Pass',
  vision: 'Vision',
}

/** Portrait image; retries once (the dev server may have restarted), then falls back to the athlete's initial. */
export function Portrait({ def, size }: { def: AthleteDefinition; size?: number }) {
  const url = portraitUrl(def.artId)
  const [attempt, setAttempt] = useState(0)
  if (url && attempt < 2)
    return (
      <img
        key={attempt}
        src={attempt ? `${url}?retry=1` : url}
        alt={def.displayName}
        width={size}
        height={size}
        draggable={false}
        onError={() => setTimeout(() => setAttempt((a) => a + 1), attempt ? 0 : 800)}
      />
    )
  return <span className="card__mono">{def.displayName.slice(0, 1)}</span>
}

export function Stars({ n }: { n: number }) {
  return <span className="stars">{'★'.repeat(n)}</span>
}

type Body = {
  def: AthleteDefinition | null
  name: string
  position: string
  stars: number
  role: Role | null
  side: Side | null
  ratings: Ratings
  base: Ratings
  owner: CoachState | null
  sell: number | null
  where: string
  /** Multipliers behind the shown ratings (stars, fit at `fitRole`, passive boost), as signed percentages. */
  mods: { key: string; label: string; pct: number }[]
}

function ratingMods(def: AthleteDefinition, stars: number, role: Role, boost: number): Body['mods'] {
  const mods: Body['mods'] = []
  const star = starMultiplier(def, stars) - 1
  if (stars > 1) mods.push({ key: 'stars', label: '★'.repeat(stars), pct: star })
  mods.push({ key: 'fit', label: `${ROLE_LABELS[role]} fit`, pct: fitScale(roleFit(def, role)) - 1 })
  if (boost) mods.push({ key: 'boost', label: 'Passives', pct: boost })
  return mods
}

function bodyFor(hover: NonNullable<ReturnType<typeof useHover>>, coaches: CoachState[], side: Side, units: FieldUnit[]): Body | null {
  if (hover.kind === 'definition') {
    const def = ATHLETE_BY_ID[hover.definitionId]
    if (!def) return null
    const role = bestRoleFor(def, side)
    return { def, name: def.displayName, position: def.primaryPosition, stars: 1, role, side, ratings: def.ratings, base: def.ratings, owner: null, sell: null, where: 'In the shop', mods: [] }
  }
  if (hover.kind === 'instance') {
    const owner = coaches.find((c) => c.id === hover.coachId) ?? null
    const inst = owner ? findInstance(owner.board, hover.instanceId) : undefined
    const def = inst ? ATHLETE_BY_ID[inst.definitionId] : undefined
    if (!owner || !inst || !def) return null
    const hex = owner.board[side][inst.instanceId]
    const role = hex ? roleForHex(side, hex) : bestRoleFor(def, side)
    const boost = passiveBoost(owner, inst)
    const { ratings } = effectiveRatings(def, inst.stars, role, undefined, boost)
    const other: Side = side === 'offense' ? 'defense' : 'offense'
    const where = hex
      ? `${side === 'offense' ? 'Offense' : 'Defense'} • ${ROLE_LABELS[role]}`
      : owner.board[other][inst.instanceId]
        ? `Playing ${other} • shown at ${ROLE_LABELS[role]}`
        : `Bench • shown at ${ROLE_LABELS[role]}`
    const mods = ratingMods(def, inst.stars, role, boost)
    return { def, name: def.displayName, position: def.primaryPosition, stars: inst.stars, role: hex ? role : null, side, ratings, base: def.ratings, owner, sell: sellValue(def.id, inst.stars), where, mods }
  }
  const u = units.find((x) => x.uid === hover.uid)
  if (!u) return null
  const def = u.definitionId ? ATHLETE_BY_ID[u.definitionId] ?? null : null
  const mods = def ? ratingMods(def, u.stars, u.role, 0) : []
  return { def, name: u.displayName, position: u.position, stars: u.stars, role: u.role, side: u.team, ratings: u.ratings, base: def?.ratings ?? u.ratings, owner: null, sell: null, where: `${u.team} • ${ROLE_LABELS[u.role]}`, mods }
}

function useHover() {
  return useUi((s) => s.hover)
}

/** Floating athlete card that follows any hovered athlete (shop, board, bench, scouting, combat). */
export function AthleteTooltip({ coaches, side, units = [] }: { coaches: CoachState[]; side: Side; units?: FieldUnit[] }) {
  const hover = useHover()
  const dragging = useUi((s) => s.dragging)
  if (!hover || dragging) return null
  const b = bodyFor(hover, coaches, side, units)
  if (!b) return null
  const tier = b.def ? TIER_COLORS[b.def.cost] : '#5b6270'
  const counts = b.owner && b.side ? countSchemeTags(b.owner.board, b.side, passiveTotals(b.owner).schemeCount) : null
  const fit = b.def && b.role ? fitLabel(roleFit(b.def, b.role)) : null
  const left = Math.min(window.innerWidth - 290, hover.x + 18)
  const top = Math.max(8, Math.min(window.innerHeight - 330, hover.y - 40))
  return (
    <div className="tooltip panel" style={{ left, top, ['--tier' as string]: tier }} data-testid="athlete-tooltip">
      <div className="tooltip__head">
        <div className="tooltip__portrait">{b.def ? <Portrait def={b.def} /> : <span className="card__mono">W</span>}</div>
        <div>
          <div className="tooltip__name">
            {b.name} <Stars n={b.stars} />
          </div>
          <div className="tooltip__sub">
            {b.position}
            {b.def?.twoWayPositions.length ? ` / ${b.def.twoWayPositions.join(', ')}` : ''} • {b.where}
          </div>
          <div className="tooltip__tier">{b.def ? `${TIER_NAMES[b.def.cost]} • ${b.def.cost}g` : 'Walk-on'}</div>
        </div>
      </div>
      <div className="ratings">
        {RATING_KEYS.map((k) => {
          const v = Math.round(b.ratings[k])
          const base = Math.round(b.base[k])
          const cls = v > base ? ' is-boost' : v < base ? ' is-penalty' : ''
          return [
            <span key={`${k}l`}>{RATING_LABELS[k]}</span>,
            <div key={`${k}b`} className={`ratings__bar${cls}`} title={v !== base ? `Base ${base}` : undefined}>
              <div style={{ width: `${Math.min(100, v)}%` }} />
            </div>,
            <b key={`${k}v`}>{v}</b>,
          ]
        })}
      </div>
      {b.mods.length > 0 && (
        <div className="tooltip__mods" data-testid="rating-mods">
          {b.mods.map((m) => {
            const pct = Math.round(m.pct * 100)
            return (
              <span key={m.key} className={pct > 0 ? 'is-up' : pct < 0 ? 'is-down' : ''}>
                {m.label} {pct > 0 ? `+${pct}` : pct}%
              </span>
            )
          })}
        </div>
      )}
      {b.def && (
        <div className="tooltip__tags">
          {b.def.schemeTags.map((t) => {
            const s = SCHEMES.find((x) => x.tag === t)
            const active = (counts?.get(t) ?? 0) >= (s?.breakpoints[0]?.count ?? 99)
            return (
              <span key={t} className={`tag${active ? ' is-active' : ''}`}>
                {s?.name ?? t}
              </span>
            )
          })}
        </div>
      )}
      {fit && b.role && (
        <div className="tooltip__fit">
          Role fit as {ROLE_LABELS[b.role]}: <b className={`fit-${fit}`}>{fit}</b>
        </div>
      )}
      <div className="tooltip__foot">
        <span>{b.sell !== null ? `Sell: ${b.sell}g (E or drag to shop)` : b.def ? 'Click to buy' : 'Fills an empty spot'}</span>
      </div>
    </div>
  )
}
