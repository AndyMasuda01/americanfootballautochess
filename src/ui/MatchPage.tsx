import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { getTestFlags, humanCoach, initHumanMatch, liveRoundScore, tutorialMatch, type MatchControllerState } from '../app/matchController.ts'
import { matchReducer, type MatchAction } from '../app/matchReducer.ts'
import { alignPrepClock, isServerCommand } from '../online/session.ts'
import type { PrepCommand } from '../online/protocol.ts'
import { clearSave, loadMatch, saveMatch } from '../app/save.ts'
import { ArenaScene, type ArenaPlayback } from '../arena/ArenaScene.tsx'
import type { CombatInfo } from '../arena/CombatDirector.tsx'
import { FxBus } from '../arena/fxBus.ts'
import type { ScoreboardData } from '../arena/Stadium.tsx'
import { playSound, stopCrowd } from '../audio/sfx.ts'
import { teamFor } from '../data/teams.ts'
import { AthleteTooltip } from './AthleteTooltip.tsx'
import { CombatHud, CombatLog, PlayerList, Synergies, TipCard, TopBar, WatchBar } from './hud/Panels.tsx'
import { cursorAt, liveBout, openingWatch, pairingId, type WatchBout, type WatchSel } from '../online/watch.ts'
import { PassiveOfferModal } from './hud/PassiveOffer.tsx'
import { PlayCallChips, PlayCallerDrawer } from './hud/PlayCaller.tsx'
import { ShopBar } from './hud/ShopBar.tsx'
import { PauseMenu, ResultsModal, SettingsModal } from './Modals.tsx'
import { currentTutorialStep, gateTutorialAction } from '../tutorial/script.ts'
import { getUi, setUi, useUi } from './uiStore.ts'
import { TutorialCoach, TutorialDone } from './hud/Tutorial.tsx'

declare global {
  interface Window {
    __gridiron?: { getState: () => MatchControllerState; dispatch: (a: MatchAction) => void }
  }
}

export type OnlineMatch = {
  sendCommand: (action: PrepCommand) => void
  sendDone: () => void
  /** Latest authoritative view. Your playback stays local until the server opens prep. */
  synced: MatchControllerState
  serverNow: number
  bouts: WatchBout[]
  combatStartedAt: number | null
}

function withLocalView(cur: MatchControllerState, next: MatchControllerState): MatchControllerState {
  return {
    ...next,
    placementSide: cur.placementSide,
    selectedId: cur.phase === 'prep' && next.phase === 'prep' && cur.match.round === next.match.round ? cur.selectedId : null,
    log: cur.log.length > next.log.length ? cur.log : next.log,
  }
}

function initialState(): MatchControllerState {
  const params = new URLSearchParams(window.location.search)
  if (params.get('tutorial') === '1') return tutorialMatch(Date.now())
  if (params.get('resume') === '1') {
    const saved = loadMatch()
    if (saved) return saved
  }
  const flags = getTestFlags()
  return initHumanMatch(flags.seed ?? Math.floor(Math.random() * 1e9), flags, Date.now())
}

function FlashOverlay({ bus }: { bus: FxBus }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(
    () =>
      bus.on((e) => {
        const el = ref.current
        if (e.type !== 'flash' || !el) return
        el.style.background = `radial-gradient(circle, ${e.color} 0%, transparent 70%)`
        el.classList.remove('is-on')
        void el.offsetWidth
        el.classList.add('is-on')
      }),
    [bus],
  )
  return <div ref={ref} className="flash" />
}

export default function MatchPage({ online }: { online?: OnlineMatch } = {}) {
  const [state, rawDispatch] = useReducer(matchReducer, undefined, () => online?.synced ?? initialState())
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const tutorial = searchParams.get('tutorial') === '1'
  const tutorialRef = useRef(tutorial)
  tutorialRef.current = tutorial
  const seenSnap = useRef(false)
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  }, [state])
  const [watch, setWatch] = useState<WatchSel | null>(null)
  const [holding, setHolding] = useState(false)
  const watchRef = useRef<WatchSel | null>(null)
  const boutsRef = useRef<WatchBout[]>([])
  boutsRef.current = online?.bouts ?? []
  const clock = useRef<{ startedAt: number; localStart: number } | null>(null)
  if (online?.combatStartedAt != null) {
    if (!clock.current || clock.current.startedAt !== online.combatStartedAt) {
      const elapsedAtSnap = Math.max(0, online.serverNow - online.combatStartedAt)
      clock.current = { startedAt: online.combatStartedAt, localStart: Date.now() - elapsedAtSnap }
    }
  } else if (state.phase !== 'combat') clock.current = null
  const elapsedNow = () => (clock.current ? Math.max(0, Date.now() - clock.current.localStart) : 0)
  const elapsedRef = useRef(elapsedNow)
  elapsedRef.current = elapsedNow
  const opened = online && state.phase === 'combat' ? openingWatch(state.match.round, state.combat, online.bouts, elapsedNow()) : null
  const watchLive = watch?.round === state.match.round ? watch : opened
  if (watchLive && watch?.round !== watchLive.round) {
    watchRef.current = watchLive
    setWatch(watchLive)
    if (holding) setHolding(false)
  } else watchRef.current = watchLive
  const dispatch = useCallback(
    (a: MatchAction) => {
      if (online && isServerCommand(a)) {
        online.sendCommand(a)
        return
      }
      if (online && (a.type === 'continue' || a.type === 'tick' || a.type === 'new')) {
        if (a.type === 'continue') online.sendDone()
        return
      }
      if (online && (a.type === 'seriesDone' || a.type === 'skipCombat')) {
        if (a.type === 'skipCombat') return
        const w = watchRef.current
        if (!w) return
        if (w.step === 'human-offense') {
          const next: WatchSel = { ...w, step: 'opponent-offense', playIndex: 0, pt: 0, gen: w.gen + 1 }
          watchRef.current = next
          setWatch(next)
          setHolding(false)
          return
        }
        const elapsed = elapsedRef.current()
        const nxt = liveBout(boutsRef.current, elapsed, w.id)
        const cur = nxt ? cursorAt(nxt.combat, elapsed) : null
        if (nxt && cur && !cur.done) {
          const next: WatchSel = { round: w.round, id: nxt.id, mine: false, step: cur.step, playIndex: cur.playIndex, pt: cur.pt, gen: w.gen + 1 }
          watchRef.current = next
          setWatch(next)
          setHolding(false)
          return
        }
        setHolding(true)
        return
      }
      if (tutorialRef.current) {
        const gated = gateTutorialAction(stateRef.current, a)
        if (!gated) return
        a = gated
      }
      rawDispatch(a)
    },
    [online],
  )
  useEffect(() => {
    if (!online) return
    const cur = stateRef.current
    const next = alignPrepClock(online.synced, online.serverNow)
    if (cur.phase === 'combat' && next.phase === 'combat' && cur.match.round === next.match.round) return
    rawDispatch({ type: 'load', state: withLocalView(cur, next) })
  }, [online])
  useEffect(() => {
    if (state.phase !== 'combat') setHolding(false)
  }, [state.phase])
  const bus = useMemo(() => new FxBus(), [])
  const [latestCombatInfo, setCombatInfo] = useState<CombatInfo | null>(null)
  const combatInfo = state.phase === 'combat' ? latestCombatInfo : null
  const paused = useUi((s) => s.paused)
  const settingsOpen = useUi((s) => s.settingsOpen)
  const playCallerOpen = useUi((s) => s.playCallerOpen)
  const human = humanCoach(state)

  useEffect(() => {
    window.__gridiron = { getState: () => stateRef.current, dispatch }
    return () => {
      delete window.__gridiron
    }
  }, [dispatch])

  // Soft prep timer (paused time is added back so the clock freezes). Online matches use the server clock.
  useEffect(() => {
    if (online) return
    const id = setInterval(() => {
      if (getUi().paused || getUi().settingsOpen) dispatch({ type: 'pauseExtend', ms: 250 })
      else dispatch({ type: 'tick', now: Date.now() })
    }, 250)
    return () => clearInterval(id)
  }, [dispatch, online])

  // Autosave at prep; a finished match clears the save. Online lobbies are not the local save.
  // Practice never writes the save, so Continue still opens the real match.
  useEffect(() => {
    if (online || tutorial) return
    if (state.phase === 'prep') saveMatch(state)
    if (state.phase === 'finished') clearSave()
  }, [state, online, tutorial])

  const tutorialStep = tutorial ? currentTutorialStep(state)?.id : null
  useEffect(() => {
    if (tutorialStep === 'calls') setUi({ playCallerOpen: true })
    else if (tutorial && tutorialStep === 'ready') setUi({ playCallerOpen: false })
  }, [tutorial, tutorialStep])

  useEffect(() => {
    if (state.phase !== 'prep') setUi({ scoutingId: null, playCallerOpen: false, hover: null })
    if (state.phase === 'roundSummary' || state.phase === 'finished') stopCrowd()
    if (state.phase === 'combat') playSound('whistle')
  }, [state.phase])

  // Shop/economy sounds from state diffs.
  const prev = useRef(state)
  useEffect(() => {
    const a = humanCoach(prev.current)
    const b = humanCoach(state)
    if (state.roundMerges.length > prev.current.roundMerges.length) playSound('merge')
    else if (b.board.roster.length > a.board.roster.length) playSound('buy')
    else if (b.board.roster.length < a.board.roster.length) playSound('sell')
    if (b.level > a.level) playSound('levelUp')
    if (state.shop.rerollCount > prev.current.shop.rerollCount) playSound('reroll')
    if (state.match.round > prev.current.match.round && b.gold > a.gold) playSound('coin')
    prev.current = state
  }, [state])

  // Leaving mid-match asks first (progress is saved at each prep phase).
  useEffect(() => {
    if (state.phase === 'finished') return
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [state.phase])

  // Hotkeys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      const s = stateRef.current
      const ui = getUi()
      if (e.key === 'Escape') {
        if (ui.settingsOpen) setUi({ settingsOpen: false })
        else if (ui.playCallerOpen) setUi({ playCallerOpen: false })
        else setUi({ paused: !ui.paused })
        e.preventDefault()
        return
      }
      if (ui.paused || ui.settingsOpen) return
      const k = e.key.toLowerCase()
      if (k === ' ' || e.code === 'Space') {
        e.preventDefault()
        if (s.phase === 'prep') dispatch({ type: 'ready' })
        return
      }
      if (s.phase !== 'prep') return
      if (k === 'd') dispatch({ type: 'reroll' })
      else if (k === 'f') dispatch({ type: 'buyXp' })
      else if (k === 'tab') {
        e.preventDefault()
        dispatch({ type: 'setSide', side: s.placementSide === 'offense' ? 'defense' : 'offense' })
      } else if (k === 'e') {
        const h = ui.hover
        if (h?.kind === 'instance' && h.coachId === s.humanId) {
          dispatch({ type: 'sell', instanceId: h.instanceId })
          setUi({ hover: null })
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dispatch])

  const activeBout = online?.bouts.find((b) => b.id === watchLive?.id) ?? null
  // Every screen plays side A, then side B, so both coaches are on the same snap.
  const shownCombat =
    state.phase !== 'combat' ? null : online ? (activeBout && watchLive ? { ...activeBout.combat, step: watchLive.step } : null) : state.combat
  const playback: ArenaPlayback | null =
    online && shownCombat && watchLive && activeBout
      ? {
          combat: shownCombat,
          speed: 1,
          replays: true,
          playbackRate: 1,
          playIndex: watchLive.playIndex,
          pt: watchLive.pt,
          gen: watchLive.gen,
          humanName: activeBout.aName,
          homeId: activeBout.aId,
          awayId: activeBout.bId,
        }
      : null
  const pickWatch = (id: string) => {
    if (!online || state.phase !== 'combat') return
    const elapsed = elapsedNow()
    const bout = online.bouts.find((b) => b.id === id)
    if (!bout) return
    const cur = cursorAt(bout.combat, elapsed)
    const ownId = state.combat ? pairingId(state.combat.pairing.aId, state.combat.pairing.bId) : null
    const mine = id === ownId
    const gen = (watchLive?.gen ?? 0) + 1
    const next: WatchSel = cur.done
      ? { round: state.match.round, id, mine, step: 'human-offense', playIndex: 0, pt: 0, gen }
      : { round: state.match.round, id, mine, step: cur.step, playIndex: cur.playIndex, pt: cur.pt, gen }
    watchRef.current = next
    setWatch(next)
    setHolding(false)
  }
  const seed = state.match.matchSeed
  const yourTeam = teamFor(state.humanId, state.humanId, seed)
  const homeId = playback?.homeId ?? state.humanId
  const awayId = playback?.awayId ?? shownCombat?.opponentId ?? null
  const homeTeam = teamFor(homeId, state.humanId, seed)
  const awayTeam = awayId ? teamFor(awayId, state.humanId, seed) : null
  const homeName = activeBout?.aName ?? human.displayName
  const awayName = activeBout?.bName ?? shownCombat?.opponentName ?? ''
  const liveScore = useMemo(() => (combatInfo && shownCombat ? liveRoundScore(shownCombat, combatInfo.step, combatInfo.points) : null), [combatInfo, shownCombat])
  const scoreboard = useMemo<ScoreboardData>(() => {
    if (combatInfo && liveScore && awayTeam) {
      const ord = ['', '1ST', '2ND', '3RD', '4TH'][combatInfo.down] ?? ''
      return {
        home: homeName,
        away: awayName,
        homeColor: homeTeam.label,
        awayColor: awayTeam.label,
        homeScore: liveScore.you,
        awayScore: liveScore.opp,
        down: `${ord} & ${Math.max(1, Math.round(combatInfo.toGo))}`,
        clock: `PLAY ${combatInfo.playIndex + 1}`,
      }
    }
    return {
      home: human.displayName,
      away: 'LOBBY',
      homeColor: yourTeam.label,
      awayColor: '#cfcfe0',
      homeScore: human.hp,
      awayScore: state.match.round,
      down: 'HP • ROUND',
      clock: state.phase === 'prep' ? 'PREP' : '',
    }
  }, [combatInfo, liveScore, awayTeam, homeTeam, yourTeam, human, homeName, awayName, state.match.round, state.phase])

  const leave = () => {
    setUi({ paused: false })
    stopCrowd()
    navigate('/')
  }

  if (tutorial && state.phase === 'combat' && combatInfo?.result) seenSnap.current = true
  if (!tutorial || state.phase === 'prep') seenSnap.current = false

  const inPrep = state.phase === 'prep'
  const scoutingId = useUi((s) => s.scoutingId)
  const scouted = scoutingId ? state.match.coaches.find((c) => c.id === scoutingId) : null

  return (
    <div className="match" data-testid="match" data-phase={state.phase}>
      <ArenaScene state={state} dispatch={dispatch} bus={bus} paused={paused || settingsOpen} scoreboard={scoreboard} onCombatInfo={setCombatInfo} playback={playback} />
      <FlashOverlay bus={bus} />
      <div className="hud">
        {inPrep && (
          <>
            <TopBar state={state} dispatch={dispatch} paused={paused} />
            <Synergies coach={scouted ?? human} side={state.placementSide} />
            {!scouted && <PlayCallChips coach={human} onOpen={() => setUi({ playCallerOpen: true })} />}
            {!scouted && <ShopBar coach={human} shop={state.shop} dispatch={dispatch} />}
            {state.message && (
              <div className="toast panel" key={state.message} data-testid="message">
                {state.message}
              </div>
            )}
            {!tutorial && <TipCard round={state.match.round} />}
            {scouted && (
              <div className="scout-banner panel" data-testid="scout-banner">
                Scouting {scouted.displayName} ({state.placementSide}) • click them again to return
              </div>
            )}
            {playCallerOpen && !scouted && <PlayCallerDrawer coach={human} side={state.placementSide} dispatch={dispatch} />}
          </>
        )}
        {tutorial && state.phase !== 'roundSummary' && <TutorialCoach state={state} />}
        {inPrep && state.passiveOffer && !paused && !settingsOpen && <PassiveOfferModal offer={state.passiveOffer} owned={human.passives} dispatch={dispatch} />}
        <PlayerList state={state} opponentId={null} hidden={state.phase === 'combat'} lockScout={tutorial} />
        {state.phase === 'combat' && (
          <CombatHud
            info={combatInfo}
            score={liveScore}
            yourTeam={homeTeam}
            opponentTeam={awayTeam}
            dispatch={dispatch}
            canSkip={!tutorial || seenSnap.current}
            spectator={!!online}
            showControls={!online}
          />
        )}
        {online && state.phase === 'combat' && <WatchBar bouts={online.bouts} activeId={watchLive?.id ?? null} holding={holding} onPick={pickWatch} />}
        {inPrep && !playCallerOpen && <CombatLog log={state.log} />}
        <AthleteTooltip coaches={state.match.coaches} side={state.placementSide} units={combatInfo?.units} />
      </div>
      {tutorial && state.phase === 'roundSummary' && state.summary && (
        <TutorialDone
          summary={state.summary}
          hp={human.hp}
          onPlay={() => {
            navigate('/match', { replace: true })
            dispatch({ type: 'new', seed: Math.floor(Math.random() * 1e9), flags: {}, now: Date.now() })
          }}
        />
      )}
      {state.phase === 'finished' && (
        <ResultsModal
          state={state}
          onMenu={leave}
          showAgain={!online}
          onAgain={() => dispatch({ type: 'new', seed: Math.floor(Math.random() * 1e9), flags: state.testFlags, now: Date.now() })}
        />
      )}
      {paused && !settingsOpen && <PauseMenu onLeave={leave} />}
      {settingsOpen && <SettingsModal onClose={() => setUi({ settingsOpen: false })} />}
    </div>
  )
}
