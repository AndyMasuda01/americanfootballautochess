import { useMemo } from 'react'
import type { MatchAction } from '../../app/matchReducer.ts'
import { PLAY_CALLS, PLAY_CALL_BY_ID } from '../../data/playCalls.ts'
import { selectedCalls } from '../../sim/calls.ts'
import type { CoachState, Side } from '../../sim/types.ts'
import { setUi } from '../uiStore.ts'
import { AdaptiveDiagram } from './PlayDiagram.tsx'

function callLabel(ids: string[]): string {
  const names = ids.map((id) => PLAY_CALL_BY_ID[id]?.name).filter((name): name is string => !!name)
  return names.join(' · ') || '—'
}

export function PlayCallChips({ coach, onOpen }: { coach: CoachState; onOpen: () => void }) {
  return (
    <div className="callbtns">
      <button className="btn callchip" data-testid="open-playcaller" onClick={onOpen}>
        <small>Offense calls</small>
        <span className="callchip__name">{callLabel(selectedCalls(coach, 'offense'))}</span>
      </button>
      <button className="btn callchip" onClick={onOpen}>
        <small>Defense calls</small>
        <span className="callchip__name">{callLabel(selectedCalls(coach, 'defense'))}</span>
      </button>
    </div>
  )
}

/** Drawer listing every call for the active side with a diagram drawn from the coach's actual board. */
export function PlayCallerDrawer({ coach, side, dispatch }: { coach: CoachState; side: Side; dispatch: (a: MatchAction) => void }) {
  const calls = useMemo(() => PLAY_CALLS.filter((c) => c.side === side), [side])
  const current = new Set(selectedCalls(coach, side))
  return (
    <div className="drawer panel" data-testid="playcaller">
      <div className="drawer__head">
        <div>
          <h2>{side === 'offense' ? 'Offensive' : 'Defensive'} calls</h2>
          <p className="drawer__note">Each snap picks one of the calls you leave on.</p>
        </div>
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
          <button key={c.id} className={`call${current.has(c.id) ? ' is-on' : ''}`} data-testid={`call-${c.id}`} onClick={() => dispatch({ type: 'setCall', side, playCallId: c.id })}>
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
