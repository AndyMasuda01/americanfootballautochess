import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { APP_NAME } from '../app/constants.ts'
import { clearSave, hasSave } from '../app/save.ts'
import { GflShield } from './GflShield.tsx'
import { SettingsModal } from './Modals.tsx'

export function MainMenu() {
  const navigate = useNavigate()
  const [settings, setSettings] = useState(false)
  const canResume = hasSave()
  const search = window.location.search
  return (
    <div className="menu" data-testid="main-menu">
      <div className="menu__lights" />
      <div className="menu__card panel">
        <GflShield size={104} className="menu__shield" />
        <h1 className="menu__title">{APP_NAME.split(' ').map((w) => <div key={w}>{w}</div>)}</h1>
        <p className="menu__sub">Draft chibi athletes, place them on offense and defense hexes, call your plays, then watch the auto-battle. Last coach standing wins.</p>
        <div className="menu__buttons">
          {canResume && (
            <button className="btn btn--gold" data-testid="continue-match" onClick={() => navigate(`/match?resume=1${search ? `&${search.slice(1)}` : ''}`)}>
              Continue
            </button>
          )}
          <button
            className={`btn${canResume ? '' : ' btn--gold'}`}
            data-testid="start-match"
            onClick={() => {
              clearSave()
              navigate(`/match${search}`)
            }}
          >
            New match
          </button>
          <button className="btn btn--ghost" onClick={() => setSettings(true)}>
            Settings
          </button>
        </div>
      </div>
      {settings && <SettingsModal onClose={() => setSettings(false)} />}
    </div>
  )
}
