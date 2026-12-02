import { useEffect, useState } from 'react'
import type { MatchControllerState, RoundSummary } from '../../app/matchController.ts'
import { currentTutorialStep } from '../../tutorial/script.ts'

/** Rings the control for this step. The ring is a separate layer so it survives React redraws of the button. */
function Spotlight({ testId }: { testId: string | null }) {
  const [box, setBox] = useState<DOMRect | null>(null)
  useEffect(() => {
    if (!testId) {
      setBox(null)
      return
    }
    const place = () => {
      const el = document.querySelector(`[data-testid="${testId}"]`)
      setBox(el ? el.getBoundingClientRect() : null)
    }
    place()
    const id = window.setInterval(place, 200)
    window.addEventListener('resize', place)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('resize', place)
    }
  }, [testId])
  if (!box) return null
  return (
    <div
      className="tutorial-spot"
      data-testid="tutorial-spot"
      style={{ left: box.left - 6, top: box.top - 6, width: box.width + 12, height: box.height + 12 }}
    />
  )
}

export function TutorialCoach({ state }: { state: MatchControllerState }) {
  const step = currentTutorialStep(state)
  if (!step) return null
  return (
    <>
      <Spotlight testId={step.spotlight} />
      <div className={`tutorial panel${step.id === 'calls' ? ' tutorial--aside' : ''}`} data-testid="tutorial-coach">
        <div className="tutorial__kicker">Practice</div>
        <h2>{step.title}</h2>
        <p>{step.body}</p>
      </div>
    </>
  )
}

export function TutorialDone({ summary, hp, onPlay }: { summary: RoundSummary; hp: number; onPlay: () => void }) {
  return (
    <div className="modal-backdrop">
      <div className="modal panel" data-testid="tutorial-done">
        <h2>That's a round</h2>
        <p>
          You put up {summary.myPoints}, they put up {summary.oppPoints}. Your series plays first, then theirs. You're at {hp} Franchise HP.
        </p>
        <p>A real match adds a Kickoff passive, income, and seven other coaches. Schemes, stars, and shop odds show up as you play.</p>
        <div className="modal__actions">
          <button className="btn btn--gold" data-testid="tutorial-new-match" onClick={onPlay}>
            New match
          </button>
        </div>
      </div>
    </div>
  )
}
