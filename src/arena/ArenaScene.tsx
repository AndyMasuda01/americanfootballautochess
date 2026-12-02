import { PerformanceMonitor } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Bloom, EffectComposer, SMAA, Vignette } from '@react-three/postprocessing'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { CombatState, MatchControllerState } from '../app/matchController.ts'
import type { MatchAction } from '../app/matchReducer.ts'
import { initialQuality, QUALITY_PRESETS, useSettings, type QualityLevel } from '../app/settings.ts'
import { fieldKits, teamFor } from '../data/teams.ts'
import type { Hex, Side } from '../sim/types.ts'
import { useUi } from '../ui/uiStore.ts'
import { makeCameraIntent, CameraRig, type CameraIntent } from './CameraRig.tsx'
import { CombatDirector, type CombatInfo } from './CombatDirector.tsx'
import { benchSlotToWorld, hexToWorld, PREP_FIELD_SHIFT } from './coords.ts'
import { Field } from './Field.tsx'
import type { FxBus } from './fxBus.ts'
import { PrepBoard, type PrepActions } from './PrepBoard.tsx'
import { Stadium, type ScoreboardData } from './Stadium.tsx'
import { Particles } from './vfx/Particles.tsx'
import { Stingers } from './vfx/Stingers.tsx'

export type ArenaPlayback = {
  combat: CombatState
  speed: number
  replays: boolean
  playbackRate: number
  playIndex: number
  pt: number
  gen: number
  humanName: string
  homeId: string
  awayId: string
}

export type ArenaProps = {
  state: MatchControllerState
  dispatch: (a: MatchAction) => void
  bus: FxBus
  paused: boolean
  scoreboard: ScoreboardData
  onCombatInfo: (info: CombatInfo) => void
  /** Online combat. Locks the pace and can join a match already underway. */
  playback?: ArenaPlayback | null
}

export type SceneTestApi = {
  hexToScreen(hex: Hex): { x: number; y: number }
  benchToScreen(slot: number): { x: number; y: number }
}

declare global {
  interface Window {
    __gridironScene?: SceneTestApi
    __gridironFps?: number[]
    __renderInfo?: () => { geometries: number; textures: number; calls: number; objects: number }
  }
}

const QUALITY_ORDER: QualityLevel[] = ['low', 'medium', 'high']
const LEAGUE_NAME = 'GFL'

/** Projects board positions to client pixels so e2e tests can drag athletes onto exact hexes. */
function TestHooks() {
  const { camera, gl, scene } = useThree()
  useEffect(() => {
    window.__renderInfo = () => {
      let objects = 0
      scene.traverse(() => objects++)
      return { geometries: gl.info.memory.geometries, textures: gl.info.memory.textures, calls: gl.info.render.calls, objects }
    }
  }, [gl, scene])
  useEffect(() => {
    const project = (x: number, z: number) => {
      const v = new THREE.Vector3(x, 0.2, z).project(camera)
      const r = gl.domElement.getBoundingClientRect()
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }
    }
    window.__gridironScene = {
      hexToScreen: (hex) => project(...hexToWorld(hex)),
      benchToScreen: (slot) => project(...benchSlotToWorld(slot)),
    }
    return () => {
      delete window.__gridironScene
    }
  }, [camera, gl])
  const samples = useRef<number[]>([])
  useFrame((_, dt) => {
    samples.current.push(dt)
    if (samples.current.length > 240) samples.current.shift()
    window.__gridironFps = samples.current
  })
  return null
}

function PrepCamera({ intent }: { intent: React.MutableRefObject<CameraIntent> }) {
  useEffect(() => {
    intent.current.mode = 'prep'
    intent.current.focus.set(0, 0, 0)
  }, [intent])
  return null
}

export function ArenaScene({ state, dispatch, bus, paused, scoreboard, onCombatInfo, playback }: ArenaProps) {
  const settings = useSettings()
  const scoutingId = useUi((s) => s.scoutingId)
  const [autoQuality, setAutoQuality] = useState<QualityLevel>(() => initialQuality({ ...settings, quality: 'auto' }))
  const quality = settings.quality === 'auto' ? autoQuality : settings.quality
  const preset = QUALITY_PRESETS[quality]
  const camera = useRef<CameraIntent>(makeCameraIntent())
  const excite = useRef(0.15)

  const human = state.match.coaches.find((c) => c.id === state.humanId)!
  const scouted = scoutingId ? state.match.coaches.find((c) => c.id === scoutingId) : null
  const boardCoach = state.phase === 'prep' && scouted && scouted.id !== human.id ? scouted : human
  const side: Side = state.placementSide

  const actions = useMemo<PrepActions>(
    () => ({
      place: (s, instanceId, hex) => dispatch({ type: 'place', side: s, instanceId, hex }),
      unplace: (s, instanceId) => dispatch({ type: 'unplace', side: s, instanceId }),
      bench: (s, instanceId, slot) => dispatch({ type: 'bench', side: s, instanceId, slot }),
      select: (instanceId) => dispatch({ type: 'select', instanceId }),
      sell: (instanceId) => dispatch({ type: 'sell', instanceId }),
    }),
    [dispatch],
  )

  const combat = playback?.combat ?? (state.phase === 'combat' ? state.combat : null)
  const seed = state.match.matchSeed
  const homeId = playback?.homeId ?? human.id
  const awayId = playback?.awayId ?? combat?.opponentId ?? human.id
  const yourTeam = teamFor(human.id, human.id, seed)
  const oppTeam = combat ? teamFor(awayId, human.id, seed) : null
  const kits = combat ? fieldKits(homeId, awayId, human.id, seed) : null
  const humanEnd = { name: playback?.humanName ?? human.displayName, color: teamFor(homeId, human.id, seed).endZone }
  const oppEnd = combat && oppTeam ? { name: combat.opponentName, color: oppTeam.endZone } : null
  const leagueEnd = { name: LEAGUE_NAME, color: yourTeam.endZone }
  const [ownEnd, goalEnd] = oppEnd ? (combat!.step === 'human-offense' ? [humanEnd, oppEnd] : [oppEnd, humanEnd]) : [leagueEnd, leagueEnd]

  return (
    <Canvas
      className="arena-canvas"
      dpr={preset.dpr}
      gl={{ antialias: preset.antialias && !preset.postprocessing, powerPreference: 'high-performance' }}
      camera={{ position: [-34 + PREP_FIELD_SHIFT, 33, 0], fov: 40, near: 0.5, far: 700 }}
      onPointerMissed={() => state.phase === 'prep' && state.selectedId && dispatch({ type: 'select', instanceId: null })}
    >
      <color attach="background" args={['#0c0f2a']} />
      <fog attach="fog" args={['#0c0f2a', 140, 380]} />
      <hemisphereLight args={['#cfe0ff', '#24402a', 0.9]} />
      <directionalLight position={[-30, 60, -20]} intensity={1.6} color="#fff4e0" />
      <directionalLight position={[40, 30, 40]} intensity={0.5} color="#a8c4ff" />
      <ambientLight intensity={0.25} />

      <PerformanceMonitor
        onDecline={() => {
          if (settings.quality !== 'auto') return
          setAutoQuality((q) => QUALITY_ORDER[Math.max(0, QUALITY_ORDER.indexOf(q) - 1)]!)
        }}
      />

      <Field homeName={ownEnd.name} homeColor={ownEnd.color} awayName={goalEnd.name} awayColor={goalEnd.color} />
      <Stadium crowdDensity={preset.crowdDensity} excite={excite} scoreboard={scoreboard} homeFans={yourTeam.fans} awayFans={oppTeam?.fans} />
      <CameraRig intent={camera} bus={bus} />

      {state.phase !== 'combat' && <PrepCamera intent={camera} />}
      {(state.phase === 'prep' || state.phase === 'roundSummary') && (
        <PrepBoard
          key={`${boardCoach.id}-${side}`}
          coach={boardCoach}
          side={side}
          selectedId={boardCoach === human ? state.selectedId : null}
          actions={actions}
          team={teamFor(boardCoach.id, human.id, seed).home}
          outlines={preset.outlines}
          readOnly={state.phase !== 'prep' || boardCoach !== human}
          mirrored={boardCoach !== human}
        />
      )}
      {combat && kits && (
        <CombatDirector
          key={playback ? `${state.match.round}-${playback.homeId}-${combat.step}-${playback.playIndex}-${playback.gen}` : `${state.match.round}-${combat.step}`}
          combat={combat}
          humanName={playback?.humanName ?? human.displayName}
          kits={kits}
          speed={playback?.speed ?? settings.speed}
          playbackRate={playback?.playbackRate}
          initialPlayIndex={playback?.playIndex}
          initialPt={playback?.pt}
          paused={paused}
          replays={playback ? playback.replays : settings.replays}
          reducedMotion={playback ? false : settings.reducedMotion}
          outlines={preset.outlines}
          bus={bus}
          camera={camera}
          excite={excite}
          onSeriesDone={() => dispatch({ type: 'seriesDone' })}
          onInfo={onCombatInfo}
        />
      )}

      <Particles bus={bus} capacity={preset.particles} />
      <Stingers bus={bus} reducedMotion={settings.reducedMotion} />
      <TestHooks />

      {preset.postprocessing && (
        <EffectComposer multisampling={0}>
          <SMAA />
          {preset.bloom ? <Bloom mipmapBlur luminanceThreshold={0.82} luminanceSmoothing={0.2} intensity={0.7} /> : <></>}
          <Vignette eskil={false} offset={0.22} darkness={0.55} />
        </EffectComposer>
      )}
    </Canvas>
  )
}
