import type { MatchAction } from '../../app/matchReducer.ts'
import { ATHLETE_BY_ID, TIER_COLORS, TIER_NAMES } from '../../data/athletes.ts'
import { RULES } from '../../data/rules.fixture.ts'
import { SCHEMES } from '../../data/schemes.ts'
import { maxLevel, shopOddsForLevel, xpToNext } from '../../sim/leveling.ts'
import { copiesTowardNextStar, wouldUpgradeTo } from '../../sim/merge.ts'
import { boardCap, passiveTotals } from '../../sim/passives.ts'
import { interestGold, sellValue } from '../../sim/shop.ts'
import type { CoachState, CostTier, ShopState } from '../../sim/types.ts'
import { Portrait } from '../AthleteTooltip.tsx'
import { getUi, setUi, useUi } from '../uiStore.ts'

const TIERS: CostTier[] = [1, 2, 3, 4, 5]

function OddsStrip({ level }: { level: number }) {
  const odds = shopOddsForLevel(level)
  return (
    <div className="odds" data-testid="odds-strip" aria-label="Shop odds">
      {TIERS.map((t, i) => (
        <span key={t} className={`odds__cell${odds[i] === 0 ? ' is-zero' : ''}`} style={{ color: TIER_COLORS[t] }} data-testid={`odds-${t}`}>
          {odds[i]}%
        </span>
      ))}
      <div className="odds__table panel">
        <table>
          <thead>
            <tr>
              <th>Lvl</th>
              {TIERS.map((t) => (
                <th key={t} style={{ color: TIER_COLORS[t] }}>
                  {TIER_NAMES[t]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: maxLevel() }, (_, i) => i + 1).map((lv) => (
              <tr key={lv} className={lv === level ? 'is-current' : ''}>
                <td>{lv}</td>
                {shopOddsForLevel(lv).map((p, i) => (
                  <td key={i} style={{ color: p ? TIER_COLORS[(i + 1) as CostTier] : undefined, opacity: p ? 1 : 0.35 }}>
                    {p}%
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function ShopBar({ coach, shop, dispatch, disabled = false }: { coach: CoachState; shop: ShopState; dispatch: (a: MatchAction) => void; disabled?: boolean }) {
  const overShop = useUi((s) => s.overShop)
  const dragging = useUi((s) => s.dragging)
  const need = xpToNext(coach.level)
  const atMax = need === null
  const totals = passiveTotals(coach)
  const interest = interestGold(coach.gold, totals.interestPer)
  const freeReroll = coach.freeRerolls > 0
  const dragInst = dragging ? coach.board.roster.find((r) => r.instanceId === dragging) : null
  const sellGold = dragInst ? sellValue(dragInst.definitionId, dragInst.stars) : null
  return (
    <div className={`shopbar panel${overShop && dragging ? ' is-sell-target' : ''}`} data-shop-drop data-testid="shop-bar">
      <div className="shopbar__left">
        <div className="level">
          <span className="level__label">Level</span>
          <span className="level__num" data-testid="coach-level">
            {coach.level}
          </span>
          <span className="level__label">• {boardCap(coach)} per side</span>
        </div>
        <div className="xpbar" title={atMax ? 'Max level' : `${coach.xp}/${need} XP`}>
          <div style={{ width: atMax ? '100%' : `${(coach.xp / need) * 100}%` }} />
        </div>
        <div className="xptext" data-testid="coach-xp">
          {atMax ? 'Max level' : `${coach.xp} / ${need} XP • +${RULES.xp.passivePerRound + totals.roundXp} each round`}
        </div>
        <button className="btn btn--small" data-testid="buy-xp" disabled={disabled || atMax || coach.gold < RULES.xp.buyCost} onClick={() => dispatch({ type: 'buyXp' })}>
          Buy XP ({RULES.xp.buyCost}g)<span className="kbd">F</span>
        </button>
        <OddsStrip level={coach.level} />
      </div>

      <div className="offers">
        {shop.offers.map((offer, i) => {
          if (!offer) return <div key={i} className="card is-empty" data-testid={`shop-offer-${i}`} />
          const def = ATHLETE_BY_ID[offer.athleteDefinitionId]!
          const upgrade = wouldUpgradeTo(coach, def.id)
          const owned = coach.board.roster.some((r) => r.definitionId === def.id)
          const copies = copiesTowardNextStar(coach, def.id)
          const tags = def.schemeTags.map((t) => SCHEMES.find((s) => s.tag === t)?.name ?? t).join(' • ')
          return (
            <div key={offer.offerId} className={`card-slot${offer.locked ? ' is-locked' : ''}`}>
              <button
                className={`card${upgrade ? ' is-upgrade' : ''}${owned ? ' is-owned' : ''}${offer.locked ? ' is-locked' : ''}`}
                data-owned={owned ? 'true' : undefined}
                title={owned ? `${def.displayName} is already on your roster` : undefined}
                style={{ ['--tier' as string]: TIER_COLORS[def.cost] }}
                data-testid={`shop-offer-${i}`}
                data-tier={def.cost}
                disabled={disabled || coach.gold < offer.cost}
                onClick={() => {
                  dispatch({ type: 'buy', offerId: offer.offerId })
                  const h = getUi().hover
                  if (h?.kind === 'definition' && h.definitionId === def.id) setUi({ hover: null })
                }}
                onPointerEnter={(e) => setUi({ hover: { kind: 'definition', definitionId: def.id, x: e.clientX, y: e.clientY - 200 } })}
                onPointerLeave={() => {
                  const h = getUi().hover
                  if (h?.kind === 'definition' && h.definitionId === def.id) setUi({ hover: null })
                }}
              >
                <div className="card__art">
                  <Portrait def={def} />
                  <span className="card__pos">
                    {def.primaryPosition}
                    {def.twoWayPositions.length ? `/${def.twoWayPositions[0]}` : ''}
                  </span>
                  {upgrade > 0 && <span className="card__upgrade">→ {'★'.repeat(upgrade)}</span>}
                </div>
                <div className="card__body">
                  <span className={`card__name${def.displayName.length > 18 ? ' is-long' : ''}`} title={def.displayName}>
                    {def.displayName}
                  </span>
                  <span className="card__tags">{tags}</span>
                  <div className="card__foot">
                    <span className="copies" title={`${copies.have}/${copies.need} copies toward the next star`}>
                      {Array.from({ length: copies.need }, (_, k) => (
                        <i key={k} className={k < copies.have ? 'is-have' : ''} />
                      ))}
                    </span>
                    <span className="card__cost">{offer.cost}g</span>
                  </div>
                </div>
              </button>
              <button
                className="card__lock"
                data-testid={`lock-offer-${i}`}
                aria-pressed={!!offer.locked}
                title={offer.locked ? `Unlock ${def.displayName}` : `Lock ${def.displayName}: keep them in your shop through rerolls and next round`}
                onClick={() => dispatch({ type: 'lockOffer', offerId: offer.offerId })}
              >
                {offer.locked ? '🔒' : '🔓'}
              </button>
            </div>
          )
        })}
      </div>

      <div className="shopbar__right">
        <div>
          <div className="gold" data-testid="gold">
            <span className="gold__coin" />
            {coach.gold}
          </div>
          <div className="gold__interest">
            +{interest} interest{totals.roundGold ? ` +${totals.roundGold} booster` : ''} next round
          </div>
        </div>
        <button className="btn btn--gold" data-testid="reroll" disabled={disabled || (!freeReroll && coach.gold < RULES.rerollCost)} onClick={() => dispatch({ type: 'reroll' })}>
          {freeReroll ? `Free reroll ×${coach.freeRerolls}` : `Reroll ${RULES.rerollCost}g`}
          <span className="kbd">D</span>
        </button>
        <button className={`btn btn--small${shop.locked ? ' is-on' : ' btn--ghost'}`} data-testid="lock-shop" onClick={() => dispatch({ type: 'toggleLock' })}>
          {shop.locked ? '🔒 Locked' : '🔓 Lock shop'}
        </button>
      </div>
      {overShop && dragging && (
        <div className="shopbar__sell" data-testid="sell-drop">
          {sellGold !== null ? `Sell for ${sellGold}g` : 'Drop to sell'}
        </div>
      )}
    </div>
  )
}
