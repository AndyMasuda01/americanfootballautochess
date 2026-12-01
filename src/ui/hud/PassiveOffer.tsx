import { useEffect, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import type { MatchAction } from '../../app/matchReducer.ts'
import { playSound } from '../../audio/sfx.ts'
import { CATEGORY_COLORS, CATEGORY_LABELS, PASSIVE_BY_ID, QUARTERS } from '../../data/passives.ts'
import type { PassiveOffer } from '../../sim/passives.ts'
import type { OwnedPassive } from '../../sim/types.ts'
import { getUi } from '../uiStore.ts'

const SUBTITLES: Record<number, string> = {
  1: 'Pick your first passive. It lasts all game.',
  2: 'A new passive for the 2nd quarter. It stacks with what you have.',
  3: 'Adjust at the half. Your new passive stacks with the rest.',
  4: 'One last edge for the 4th quarter.',
}

/** TFT-style offering: three flipped-in cards, pick one. Can be hidden to look at the board first. */
export function PassiveOfferModal({ offer, owned, dispatch }: { offer: PassiveOffer; owned: OwnedPassive[]; dispatch: (a: MatchAction) => void }) {
  const [hidden, setHidden] = useState(false)
  const halftime = offer.quarter === 3
  const short = QUARTERS[offer.quarter - 1]!.short

  useEffect(() => {
    playSound('offer')
  }, [offer.quarter])

  const pick = (id: string) => {
    playSound('passive')
    dispatch({ type: 'pickPassive', id })
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ui = getUi()
      if (ui.paused || ui.settingsOpen || e.target instanceof HTMLInputElement) return
      const n = Number(e.key)
      if (n >= 1 && n <= offer.options.length && !hidden) {
        e.preventDefault()
        playSound('passive')
        dispatch({ type: 'pickPassive', id: offer.options[n - 1]! })
      } else if (e.key.toLowerCase() === 'h') setHidden((h) => !h)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [offer, hidden, dispatch])

  if (hidden) {
    return (
      <button className="offer-peek panel" data-testid="passive-show" onClick={() => setHidden(false)}>
        <span className="offer-peek__icon">✦</span>
        {offer.label}: choose a passive<span className="kbd">H</span>
      </button>
    )
  }

  return (
    <div className={`offer${halftime ? ' is-halftime' : ''}`} data-testid="passive-offer" data-quarter={offer.quarter}>
      <div className="offer__head">
        <div className="offer__quarter">{short}</div>
        <h2 className="offer__title" data-testid="passive-offer-title">
          {offer.label}
        </h2>
        <div className="offer__sub">{SUBTITLES[offer.quarter]}</div>
      </div>
      <div className="offer__cards">
        {offer.options.map((id, i) => {
          const def = PASSIVE_BY_ID[id]!
          const color = CATEGORY_COLORS[def.category]
          return (
            <button
              key={id}
              className="pcard"
              style={{ ['--cat' as string]: color, ['--i' as string]: i }}
              data-testid={`passive-option-${i}`}
              data-passive={id}
              data-category={def.category}
              onClick={() => pick(id)}
            >
              <span className="pcard__shine" />
              <span className="pcard__cat">{CATEGORY_LABELS[def.category]}</span>
              <span className="pcard__icon">{def.icon}</span>
              <span className="pcard__name">{def.name}</span>
              <span className="pcard__text">{def.text(offer.quarter)}</span>
              <span className="pcard__key">{i + 1}</span>
            </button>
          )
        })}
      </div>
      <div className="offer__foot">
        {owned.length > 0 && (
          <div className="offer__owned">
            <span>Your passives</span>
            <PassiveTray passives={owned} />
          </div>
        )}
        <button className="btn btn--ghost btn--small" data-testid="passive-hide" onClick={() => setHidden(true)}>
          Hide to view board<span className="kbd">H</span>
        </button>
      </div>
    </div>
  )
}

const TIP_W = 230

/**
 * A row of owned passive badges with hover descriptions. The tip is portaled to the body so panels can't clip it, and
 * opens toward the middle of the screen.
 */
export function PassiveTray({ passives, small }: { passives: OwnedPassive[]; small?: boolean }) {
  const [hover, setHover] = useState<{ p: OwnedPassive; rect: DOMRect } | null>(null)
  if (!passives.length) return null
  const tip = hover && PASSIVE_BY_ID[hover.p.id]
  let style: CSSProperties | undefined
  if (hover) {
    const r = hover.rect
    const vw = window.innerWidth
    style =
      r.left > vw / 2
        ? { left: Math.max(8, r.left - TIP_W - 10), top: r.top + r.height / 2, transform: 'translateY(-50%)' }
        : { left: Math.min(vw - TIP_W - 8, Math.max(8, r.left + r.width / 2 - TIP_W / 2)), top: r.bottom + 8 }
  }
  return (
    <span className={`ptray${small ? ' is-small' : ''}`} data-testid={small ? undefined : 'passive-tray'}>
      {passives.map((p) => {
        const def = PASSIVE_BY_ID[p.id]
        if (!def) return null
        return (
          <span
            key={p.id}
            className="ptray__badge"
            style={{ ['--cat' as string]: CATEGORY_COLORS[def.category] }}
            data-passive={p.id}
            onMouseEnter={(e) => setHover({ p, rect: e.currentTarget.getBoundingClientRect() })}
            onMouseLeave={() => setHover(null)}
          >
            {def.icon}
          </span>
        )
      })}
      {hover &&
        tip &&
        createPortal(
          <span className="ptray__tip panel" style={{ ...style, width: TIP_W }} data-testid="passive-tip">
            <b>{tip.name}</b> <em>({QUARTERS[hover.p.quarter - 1]!.short} • {CATEGORY_LABELS[tip.category]})</em>
            <br />
            {tip.text(hover.p.quarter)}
          </span>,
          document.body,
        )}
    </span>
  )
}
