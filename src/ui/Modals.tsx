import { useState } from 'react'
import type { MatchControllerState, RoundSummary } from '../app/matchController.ts'
import { updateSettings, useSettings, type PlaybackSpeed, type QualityLevel } from '../app/settings.ts'
import { applyVolume } from '../audio/sfx.ts'
import { ATHLETE_BY_ID } from '../data/athletes.ts'
import { standings } from '../sim/match.ts'
import { setUi } from './uiStore.ts'

const OUTCOME_TEXT = { win: 'VICTORY', loss: 'DEFEAT', tie: 'TIE', bye: 'BYE ROUND' } as const

export function RoundSummaryModal({ summary, humanId, onContinue }: { summary: RoundSummary; humanId: string; onContinue: () => void }) {
  return (
    <div className="modal-backdrop">
      <div className="modal panel" data-testid="round-summary">
        <h2>Round {summary.round} results</h2>
        <div className={`outcome is-${summary.outcome}`} data-testid="summary-outcome">
          {OUTCOME_TEXT[summary.outcome]}
        </div>
        {summary.opponentName && (
          <div style={{ textAlign: 'center' }}>
            You <b>{summary.myPoints}</b> – <b>{summary.oppPoints}</b> {summary.opponentName}
            <div style={{ color: 'var(--ink-muted)', fontSize: '0.85rem' }}>
              {summary.damageDealt > 0 && `Dealt ${summary.damageDealt} damage. `}
              {summary.damageTaken > 0 && `Took ${summary.damageTaken} damage.`}
              {summary.damageDealt === 0 && summary.damageTaken === 0 && 'No damage this round.'}
            </div>
          </div>
        )}
        {summary.merges.length > 0 && (
          <div>
            <b>Upgrades:</b> {summary.merges.map((m) => `${ATHLETE_BY_ID[m.definitionId]?.displayName ?? m.definitionId} ${'★'.repeat(m.stars)}`).join(', ')}
          </div>
        )}
        <div className="lines">
          <div className="players__title">
            <span>Around the lobby</span>
          </div>
          {summary.lines.map((l, i) => (
            <div key={i} className={`line${l.aId === humanId || l.bId === humanId ? ' is-mine' : ''}`}>
              <span>
                {l.aName}
                {l.bDamage > 0 && <span className="dmg">-{l.bDamage}</span>}
              </span>
              <span className="line__score">
                {l.aPoints} – {l.bPoints}
              </span>
              <span>
                {l.aDamage > 0 && !l.ghost && <span className="dmg">-{l.aDamage}</span>}
                {l.bName}
                {l.ghost ? ' 👻' : ''}
              </span>
            </div>
          ))}
        </div>
        <div className="modal__actions">
          <button className="btn btn--gold" data-testid="summary-continue" onClick={onContinue} autoFocus>
            Continue<span className="kbd">Space</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const s = useSettings()
  const seg = <T extends string | number>(values: T[], current: T, set: (v: T) => void, label = (v: T) => String(v)) => (
    <div className="seg">
      {values.map((v) => (
        <button key={String(v)} className={`btn btn--small${current === v ? ' is-on' : ' btn--ghost'}`} onClick={() => set(v)}>
          {label(v)}
        </button>
      ))}
    </div>
  )
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal panel" data-testid="settings" onClick={(e) => e.stopPropagation()}>
        <h2>Settings</h2>
        <label className="setting">
          Volume
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={s.volume}
            onChange={(e) => {
              updateSettings({ volume: Number(e.target.value) })
              applyVolume()
            }}
          />
        </label>
        <div className="setting">
          Sound
          {seg(['on', 'muted'], s.muted ? 'muted' : 'on', (v) => {
            updateSettings({ muted: v === 'muted' })
            applyVolume()
          })}
        </div>
        <div className="setting">
          Playback speed
          {seg<PlaybackSpeed>([1, 2, 4], s.speed, (v) => updateSettings({ speed: v }), (v) => `${v}x`)}
        </div>
        <div className="setting">
          Graphics
          {seg<QualityLevel | 'auto'>(['auto', 'low', 'medium', 'high'], s.quality, (v) => updateSettings({ quality: v }))}
        </div>
        <div className="setting">
          Instant replays
          {seg(['on', 'off'], s.replays ? 'on' : 'off', (v) => updateSettings({ replays: v === 'on' }))}
        </div>
        <div className="setting">
          Reduced motion (no shake/flash)
          {seg(['on', 'off'], s.reducedMotion ? 'on' : 'off', (v) => updateSettings({ reducedMotion: v === 'on' }))}
        </div>
        <div className="setting">
          Tips
          {seg(['on', 'off'], s.showTips ? 'on' : 'off', (v) => updateSettings({ showTips: v === 'on' }))}
        </div>
        <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
          Hotkeys: <span className="kbd">D</span> reroll <span className="kbd">F</span> buy XP <span className="kbd">E</span> sell hovered <span className="kbd">Space</span> ready <span className="kbd">Tab</span> offense/defense{' '}
          <span className="kbd">Esc</span> pause <span className="kbd">1</span>
          <span className="kbd">2</span>
          <span className="kbd">3</span> pick passive <span className="kbd">H</span> hide/show offering
        </div>
        <div className="modal__actions">
          <button className="btn btn--gold" onClick={onClose} data-testid="settings-close">
            Done
          </button>
        </div>
      </div>
    </div>
  )
}

export function PauseMenu({ onLeave }: { onLeave: () => void }) {
  const [confirm, setConfirm] = useState(false)
  return (
    <div className="modal-backdrop">
      <div className="modal panel" data-testid="pause-menu" style={{ width: 340 }}>
        <h2>{confirm ? 'Leave match?' : 'Paused'}</h2>
        {confirm ? (
          <>
            <p style={{ margin: 0, color: 'var(--ink-muted)' }}>Your progress is saved at the start of each prep phase, so you can Continue from the main menu.</p>
            <div className="modal__actions">
              <button className="btn btn--ghost" onClick={() => setConfirm(false)}>
                Stay
              </button>
              <button className="btn btn--danger" data-testid="confirm-leave" onClick={onLeave}>
                Leave
              </button>
            </div>
          </>
        ) : (
          <div className="menu__buttons" style={{ width: '100%' }}>
            <button className="btn btn--gold" data-testid="resume" onClick={() => setUi({ paused: false })} autoFocus>
              Resume
            </button>
            <button className="btn" onClick={() => setUi({ settingsOpen: true })}>
              Settings
            </button>
            <button className="btn btn--ghost" data-testid="leave" onClick={() => setConfirm(true)}>
              Leave match
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export function ResultsModal({ state, onMenu, onAgain, showAgain = true }: { state: MatchControllerState; onMenu: () => void; onAgain: () => void; showAgain?: boolean }) {
  const order = standings(state.match.coaches)
  const place = order.findIndex((c) => c.id === state.humanId) + 1
  const won = state.match.winnerId === state.humanId
  return (
    <div className="modal-backdrop">
      <div className="modal panel" data-testid="results">
        <div className={`outcome ${won ? 'is-win' : place <= 4 ? 'is-tie' : 'is-loss'}`}>{won ? 'CHAMPIONS!' : `#${place} PLACE`}</div>
        <div style={{ textAlign: 'center', color: 'var(--ink-muted)' }}>{state.message}</div>
        <div className="standings">
          {order.map((c, i) => (
            <div key={c.id} className={`standing${c.id === state.humanId ? ' is-me' : ''}`}>
              <span className="standing__place">#{i + 1}</span>
              <span>{c.displayName}</span>
              <span>{c.eliminated ? `out R${c.eliminatedRound}` : `${c.hp} HP`}</span>
            </div>
          ))}
        </div>
        <div className="modal__actions">
          <button className="btn btn--ghost" onClick={onMenu}>
            Main menu
          </button>
          {showAgain && (
            <button className="btn btn--gold" data-testid="play-again" onClick={onAgain}>
              Play again
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
