import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { playSound } from '../../audio/sfx.ts'
import { PASSIVE_PICK_MS, type CombatLogEntry, type MatchControllerState } from '../../app/matchController.ts'
import type { MatchAction } from '../../app/matchReducer.ts'
import { updateSettings, useSettings, type PlaybackSpeed } from '../../app/settings.ts'
import type { CombatInfo } from '../../arena/CombatDirector.tsx'
import { RULES } from '../../data/rules.fixture.ts'
import { teamFor, type Team } from '../../data/teams.ts'
import { placedCount } from '../../sim/formation.ts'
import { boardCap, offeringForRound, passiveTotals, quarterLabel } from '../../sim/passives.ts'
import { schemeStatuses } from '../../sim/schemes.ts'
import type { CoachState, SchemeBreakpointBonus, Side } from '../../sim/types.ts'
import { setUi, useUi } from '../uiStore.ts'
import { PassiveTray } from './PassiveOffer.tsx'

function Timer({ endsAt, total, paused }: { endsAt: number | null; total: number; paused: boolean }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [])
  const left = endsAt === null ? 0 : Math.max(0, endsAt - now)
  const secs = Math.ceil(left / 1000)
  const ticked = useRef<number | null>(null)
  useEffect(() => {
    if (endsAt === null || paused || secs < 1 || secs > 3 || ticked.current === secs) return
    ticked.current = secs
    playSound('countdown', secs)
  }, [secs, endsAt, paused])
  useEffect(() => {
    ticked.current = null
  }, [endsAt])
  if (endsAt === null) return null
  const frac = Math.min(1, left / total)
  const C = 2 * Math.PI * 18
  return (
    <div className={`timer${secs <= 10 ? ' is-low' : ''}${secs <= 3 && !paused ? ' is-final' : ''}`} key={secs <= 3 ? secs : 'timer'} data-testid="prep-timer" title={paused ? 'Paused' : 'Auto-ready at zero'}>
      <svg width={44} height={44}>
        <circle cx={22} cy={22} r={18} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth={4} />
        <circle cx={22} cy={22} r={18} fill="none" stroke={secs <= 10 ? '#ff5a6a' : '#ffcf4a'} strokeWidth={4} strokeDasharray={`${C * frac} ${C}`} strokeLinecap="round" />
      </svg>
      <span className="timer__text">{paused ? '❚❚' : secs}</span>
    </div>
  )
}

export function TopBar({ state, dispatch, paused }: { state: MatchControllerState; dispatch: (a: MatchAction) => void; paused: boolean }) {
  const human = state.match.coaches.find((c) => c.id === state.humanId)!
  const cap = boardCap(human)
  const side = state.placementSide
  const tab = (s: Side, label: string) => (
    <button className={side === s ? 'is-on' : ''} data-testid={`side-${s}`} onClick={() => dispatch({ type: 'setSide', side: s })}>
      {label}
      <span className="sidetabs__count">
        {placedCount(human.board, s)}/{cap}
      </span>
    </button>
  )
  const quarter = quarterLabel(state.match.round)
  const offerRound = offeringForRound(state.match.round)
  return (
    <div className="topbar panel">
      <div>
        <div className="topbar__round">
          <span className={`qbadge${quarter === 'OT' ? ' is-ot' : ''}`} data-testid="quarter" title={quarter === 'OT' ? 'Overtime: stage damage is at its peak' : undefined}>
            {quarter}
          </span>
          <span data-testid="round">Round {state.match.round}</span>
        </div>
        <div className="topbar__phase">
          {offerRound?.quarter === 3 ? 'Halftime' : 'Prep'} • {state.match.coaches.filter((c) => !c.eliminated).length} alive
        </div>
      </div>
      <PassiveTray passives={human.passives} />
      <Timer endsAt={state.prepEndsAt} total={RULES.prepTimerMs + (offerRound ? PASSIVE_PICK_MS : 0)} paused={paused} />
      <div className="sidetabs" title="Tab to switch">
        {tab('offense', 'Offense')}
        {tab('defense', 'Defense')}
      </div>
      <button className="btn btn--gold" data-testid="ready" onClick={() => dispatch({ type: 'ready' })}>
        Ready<span className="kbd">Space</span>
      </button>
      <button className="btn btn--ghost btn--small" data-testid="pause" title="Esc" onClick={() => setUi({ paused: true })}>
        ❚❚
      </button>
    </div>
  )
}

function teamStyle(team: Team): CSSProperties {
  return { ['--team' as string]: team.ui }
}

function useHpHit(hp: number): number | null {
  const prev = useRef(hp)
  const [loss, setLoss] = useState<number | null>(null)
  useEffect(() => {
    const before = prev.current
    prev.current = hp
    if (hp >= before) return
    setLoss(before - hp)
    const id = window.setTimeout(() => setLoss(null), 2300)
    return () => window.clearTimeout(id)
  }, [hp])
  return loss
}

function PlayerRow({
  coach,
  state,
  humanOpp,
  scouting,
  lockScout,
}: {
  coach: MatchControllerState['match']['coaches'][number]
  state: MatchControllerState
  humanOpp: string | null
  scouting: string | null
  lockScout: boolean
}) {
  const loss = useHpHit(coach.hp)
  const me = coach.id === state.humanId
  const cls = ['player', me && 'is-me', coach.id === humanOpp && 'is-opp', scouting === coach.id && 'is-scouting', coach.eliminated && 'is-out', loss && 'is-hit'].filter(Boolean).join(' ')
  return (
    <button
      className={cls}
      data-testid={`player-${coach.id}`}
      aria-disabled={state.phase !== 'prep'}
      onClick={() => state.phase === 'prep' && !lockScout && setUi({ scoutingId: me || scouting === coach.id ? null : coach.id })}
    >
      <span className="player__avatar" style={teamStyle(teamFor(coach.id, state.humanId, state.match.matchSeed))}>
        {coach.displayName.replace(/^Coach\s+/, '').slice(0, 2).toUpperCase()}
      </span>
      <span>
        <div className="player__name">
          {coach.displayName}
          {coach.id === humanOpp && !me ? ' ⚔' : ''}
        </div>
        <div className="player__meta">
          Lv {coach.level}
          {coach.streak >= 2 ? ` • 🔥${coach.streak}` : coach.streak <= -2 ? ` • ❄${-coach.streak}` : ''}
          <PassiveTray passives={coach.passives} small />
        </div>
        <div className={`hpbar${coach.hp <= 32 ? ' is-low' : ''}`}>
          <div style={{ width: `${Math.min(100, (Math.max(0, coach.hp) / RULES.hpStarting) * 100)}%` }} />
        </div>
      </span>
      <span className="player__hp">
        {Math.max(0, coach.hp)}
        {loss !== null && (
          <span className="player__dmg" data-testid={`player-dmg-${coach.id}`}>
            -{loss}
          </span>
        )}
      </span>
    </button>
  )
}

export function PlayerList({ state, opponentId, hidden = false, lockScout = false }: { state: MatchControllerState; opponentId: string | null; hidden?: boolean; lockScout?: boolean }) {
  const scouting = useUi((s) => s.scoutingId)
  const coaches = [...state.match.coaches].sort((a, b) => Number(a.eliminated) - Number(b.eliminated) || b.hp - a.hp)
  const pairedWith = (id: string) => {
    const p = state.match.pairings.find((x) => x.aId === id || x.bId === id)
    if (!p) return null
    return p.aId === id ? p.bId : p.aId
  }
  const humanOpp = opponentId ?? pairedWith(state.humanId)
  return (
    <div className={`players panel${hidden ? ' is-hidden' : ''}`} data-testid="player-list" aria-hidden={hidden}>
      <div className="players__title">
        <span>Lobby</span>
        <span>{state.phase === 'prep' && !lockScout ? 'click to scout' : ''}</span>
      </div>
      {coaches.map((c) => (
        <PlayerRow key={c.id} coach={c} state={state} humanOpp={humanOpp} scouting={scouting} lockScout={lockScout} />
      ))}
    </div>
  )
}

function bonusText(b: SchemeBreakpointBonus | undefined): string {
  if (!b) return ''
  return Object.entries(b)
    .map(([k, v]) => (typeof v === 'number' && Math.abs(v) < 1 ? `${k} +${Math.round(v * 100)}%` : `${k} +${v}`))
    .join(', ')
}

export function Synergies({ coach, side }: { coach: CoachState; side: Side }) {
  const statuses = schemeStatuses(coach.board, side, passiveTotals(coach).schemeCount).sort((a, b) => Number(b.activeBreakpoint !== null) - Number(a.activeBreakpoint !== null) || b.count - a.count)
  return (
    <div className="synergies panel" data-testid="synergies">
      <div className="players__title">
        <span>{side} schemes</span>
      </div>
      {statuses.map((s) => (
        <div key={s.scheme.id} className={`syn${s.activeBreakpoint !== null ? ' is-active' : s.count > 0 ? ' is-some' : ''}`}>
          <span className="syn__badge">{s.count}</span>
          <span>
            <div className="syn__name">{s.scheme.name}</div>
            <div className="syn__pips">
              {s.scheme.breakpoints.map((bp, i) => (
                <span key={bp.count}>
                  {i > 0 ? ' › ' : ''}
                  {s.count >= bp.count ? <b>{bp.count}</b> : bp.count}
                </span>
              ))}
            </div>
          </span>
          <div className="syn__tip panel">
            <b>{s.scheme.name}</b>
            <div style={{ color: 'var(--ink-muted)', margin: '0.2rem 0' }}>{s.scheme.description}</div>
            {s.scheme.breakpoints.map((bp) => (
              <div key={bp.count} style={{ color: s.count >= bp.count ? 'var(--gold)' : undefined }}>
                ({bp.count}) {bonusText(bp.bonus)}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

const SPEEDS: PlaybackSpeed[] = [1, 2, 4]

type CombatHudProps = {
  info: CombatInfo | null
  score: { you: number; opp: number } | null
  yourTeam: Team
  opponentTeam: Team | null
  dispatch: (a: MatchAction) => void
  canSkip?: boolean
  /** Another coach's game. The banner uses their name. */
  spectator?: boolean
  /** Online lobbies hide speed and skip so every coach waits out the same replay. */
  showControls?: boolean
}

export function CombatHud({ info, score, yourTeam, opponentTeam, dispatch, canSkip = true, spectator = false, showControls = true }: CombatHudProps) {
  const settings = useSettings()
  if (!info || !score || !opponentTeam) return null
  const humanOff = info.step === 'human-offense'
  const offenseScore = humanOff ? score.you : score.opp
  const defenseScore = humanOff ? score.opp : score.you
  const offenseColor = teamStyle(humanOff ? yourTeam : opponentTeam)
  const defenseColor = teamStyle(humanOff ? opponentTeam : yourTeam)
  const ord = ['', '1st', '2nd', '3rd', '4th'][info.down] ?? `${info.down}th`
  const ballOn = info.ballOn <= 50 ? `OWN ${Math.round(info.ballOn)}` : `OPP ${Math.round(100 - info.ballOn)}`
  return (
    <>
      {info.replay && <div className="letterbox" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />}
      <div className="scorebug panel" data-testid="scorebug">
        <div className="scorebug__team" style={offenseColor}>
          <span>{info.offenseName}</span>
          <span className="scorebug__score" data-testid="score-offense">
            {offenseScore}
          </span>
        </div>
        <div className="scorebug__mid">
          <div className="scorebug__down">
            {ord} &amp; {info.toGo >= 100 - info.ballOn ? 'Goal' : Math.max(1, Math.round(info.toGo))}
          </div>
          <div className="scorebug__ball">
            {ballOn} • Play {info.playIndex + 1}/{info.playCount}
          </div>
        </div>
        <div className="scorebug__team" style={defenseColor}>
          <span className="scorebug__score" data-testid="score-defense">
            {defenseScore}
          </span>
          <span>{info.defenseName}</span>
        </div>
      </div>
      {info.replay && <div className="replay-tag">⟲ REPLAY</div>}
      <div className="series-banner" key={info.step}>
        {spectator ? `${info.offenseName} ON OFFENSE` : humanOff ? "YOU'RE ON OFFENSE" : "YOU'RE ON DEFENSE"}
        <small>vs {humanOff || spectator ? info.defenseName : info.offenseName}</small>
      </div>
      {info.result && (
        <div className="caption panel" key={`${info.step}-${info.playIndex}`} data-testid="play-caption">
          <div className="caption__result">{info.result}</div>
          {info.why && <div className="caption__why">{info.why}</div>}
        </div>
      )}
      {showControls && (
        <div className="speedbar panel">
          {SPEEDS.map((s) => (
            <button key={s} className={`btn btn--small${settings.speed === s ? ' is-on' : ' btn--ghost'}`} data-testid={`speed-${s}`} onClick={() => updateSettings({ speed: s })}>
              {s}x
            </button>
          ))}
          <button className="btn btn--small btn--ghost" data-testid="skip-combat" disabled={!canSkip} onClick={() => canSkip && dispatch({ type: 'skipCombat' })}>
            Skip ⏭
          </button>
        </div>
      )}
    </>
  )
}

export function WatchBar({
  bouts,
  activeId,
  holding,
  onPick,
}: {
  bouts: { id: string; aName: string; bName: string }[]
  activeId: string | null
  holding: boolean
  onPick: (id: string) => void
}) {
  if (bouts.length < 2 && !holding) return null
  return (
    <div className="watchbar panel" data-testid="watch-bar">
      {bouts.map((b) => (
        <button
          key={b.id}
          type="button"
          className={`btn btn--small${b.id === activeId ? ' is-on' : ' btn--ghost'}`}
          data-testid={`watch-${b.id}`}
          onClick={() => onPick(b.id)}
        >
          {b.aName} vs {b.bName}
        </button>
      ))}
      {holding && (
        <div className="watchbar__hold" data-testid="watch-hold">
          Waiting for the other games
        </div>
      )}
    </div>
  )
}

export function CombatLog({ log }: { log: CombatLogEntry[] }) {
  const [open, setOpen] = useState(false)
  if (!log.length) return null
  if (!open)
    return (
      <button className="btn btn--small btn--ghost" style={{ position: 'absolute', right: 12, bottom: 12 }} onClick={() => setOpen(true)} data-testid="open-log">
        📜 Log ({log.length})
      </button>
    )
  return (
    <div className="log panel" data-testid="combat-log">
      <div className="players__title">
        <span>Combat log</span>
        <button className="btn btn--small btn--ghost" onClick={() => setOpen(false)}>
          ✕
        </button>
      </div>
      {log.map((e, i) => (
        <div key={i} className={`log__entry is-${e.kind}`}>
          <b>R{e.round}</b> {e.text}
        </div>
      ))}
    </div>
  )
}

const TIPS: { round: number; text: string }[] = [
  { round: 1, text: '<b>Buy</b> an athlete, then <b>drag</b> it from the bench onto a hex. Hexes are color-coded by role: put receivers on WIDE, linemen on LINE.' },
  { round: 2, text: 'Every athlete plays <b>both ways</b>. Switch to <b>Defense</b> (Tab) and place someone there too: empty spots are filled by weak walk-ons.' },
  { round: 3, text: 'Three copies merge into a <b>★★</b> athlete, and two of those make a <b>★★★</b>. Cards glowing gold will upgrade when bought.' },
  { round: 4, text: 'Leave on the <b>play calls</b> you want (bottom left). Each snap picks one. The diagram is your real lineup, and the counters line says what that call beats.' },
  { round: 5, text: '<b>Buy XP</b> (F) to field more athletes and see rarer tiers in the shop. Hover the odds strip for the full table.' },
  { round: 6, text: 'Click a coach in the lobby list to <b>scout</b> their board before you lock in your calls.' },
  { round: 8, text: 'Holding 10/20/30+ gold earns <b>interest</b>. Win or lose streaks pay bonus gold.' },
]

export function TipCard({ round }: { round: number }) {
  const settings = useSettings()
  const [dismissed, setDismissed] = useState<number | null>(null)
  const tip = TIPS.find((t) => t.round === round)
  if (!settings.showTips || !tip || dismissed === round) return null
  return (
    <div className="tip panel" data-testid="tip">
      <div dangerouslySetInnerHTML={{ __html: tip.text }} />
      <button className="btn btn--small btn--ghost" onClick={() => setDismissed(round)}>
        Got it
      </button>
      <button className="btn btn--small btn--ghost" style={{ marginLeft: 6 }} onClick={() => updateSettings({ showTips: false })}>
        Hide tips
      </button>
    </div>
  )
}
