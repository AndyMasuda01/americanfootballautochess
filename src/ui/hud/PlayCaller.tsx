import { useMemo } from 'react'
import type { MatchAction } from '../../app/matchReducer.ts'
import { PLAY_CALLS, PLAY_CALL_BY_ID } from '../../data/playCalls.ts'
import type { CoachState, Side } from '../../sim/types.ts'
import { setUi } from '../uiStore.ts'
import { AdaptiveDiagram } from './PlayDiagram.tsx'

export function PlayCallChips({ coach, onOpen }: { coach: CoachState; onOpen: () => void }) {
  return (
    <div className="callbtns">
      <button className="btn callchip" data-testid="open-playcaller" onClick={onOpen}>
        <small>Offense call</small>
        {PLAY_CALL_BY_ID[coach.offensePlayCallId]?.name ?? '—'}
      </button>
      <button className="btn callchip" onClick={onOpen}>
        <small>Defense call</small>
        {PLAY_CALL_BY_ID[coach.defensePlayCallId]?.name ?? '—'}
      </button>
    </div>
  )
}

/** Drawer listing every call for the active side with a diagram drawn from the coach's actual board. */
export function PlayCallerDrawer({ coach, side, dispatch }: { coach: CoachState; side: Side; dispatch: (a: MatchAction) => void }) {
  const calls = useMemo(() => PLAY_CALLS.filter((c) => c.side === side), [side])
  const current = side === 'offense' ? coach.offensePlayCallId : coach.defensePlayCallId
  return (
    <div className="drawer panel" data-testid="playcaller">
      <div className="drawer__head">
        <h2>{side === 'offense' ? 'Offensive' : 'Defensive'} play call</h2>
        <div className="seg">
          <button className={`btn btn--small${side === 'offense' ? ' is-on' : ' btn--ghost'}`} onClick={() => dispatch({ type: 'setSide', side: 'offense' })}>
            Offense
          </button>
          <button className={`btn btn--small${side === 'defense' ? ' is-on' : ' btn--ghost'}`} onClick={() => dispatch({ type: 'setSide', side: 'defense' })}>
            Defense
          </button>
          <button className="btn btn--small btn--ghost" data-testid="close-playcaller" onClick={() => setUi({ playCallerOpen: false })}>
            ✕
          </button>
        </div>
      </div>
      <div className="drawer__list">
        {calls.map((c) => (
          <button key={c.id} className={`call${c.id === current ? ' is-on' : ''}`} data-testid={`call-${c.id}`} onClick={() => dispatch({ type: 'setCall', side, playCallId: c.id })}>
            <span className="call__name">{c.name}</span>
            <AdaptiveDiagram coach={coach} side={side} callId={c.id} />
            <span className="call__desc">{c.description}</span>
            <span className="call__counter">{c.counters}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
