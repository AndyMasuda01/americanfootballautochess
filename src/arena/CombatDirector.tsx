import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { CombatState } from '../app/matchController.ts'
import { playSound, setCrowdLevel } from '../audio/sfx.ts'
import { AWAY_TEAM, HOME_TEAM } from '../data/athleteLooks.ts'
import { RULES } from '../data/rules.fixture.ts'
import type { FieldUnit, PlayResolution, SeriesResult } from '../sim/types.ts'
import { optionsForUnit } from './athlete/actorFactory.ts'
import { AthleteActor } from './athlete/AthleteActor.ts'
import { buildActionIndex, desiredAnim, isEngaged, type PlayPhaseName } from './athlete/animState.ts'
import type { CameraIntent } from './CameraRig.tsx'
import { beatsFor, buildTimeline, climaxBeat, segmentAt, type Beat, type Segment } from './choreo.ts'
import { fieldToWorld } from './coords.ts'
import { FieldLines } from './Field.tsx'
import type { FxBus } from './fxBus.ts'
import { sampleBall, sampleTrack, trackVelocity } from './trackSample.ts'
import { getUi, setUi } from '../ui/uiStore.ts'
import { stingerColor } from './vfx/Stingers.tsx'

export type CombatInfo = {
  step: CombatState['step']
  offenseName: string
  defenseName: string
  playIndex: number
  playCount: number
  down: number
  toGo: number
  ballOn: number
  segment: Segment
  why: string | null
  result: string | null
  points: { offense: number; defense: number }
  replay: boolean
  units: FieldUnit[]
}

export type DirectorProps = {
  combat: CombatState
  humanName: string
  speed: number
  paused: boolean
  replays: boolean
  reducedMotion: boolean
  outlines: boolean
  bus: FxBus
  camera: React.MutableRefObject<CameraIntent>
  excite: React.MutableRefObject<number>
  onSeriesDone: () => void
  onInfo: (info: CombatInfo) => void
}

/** Every interception is returned for a defensive score (pick-six); `touchdown` is only set for offensive scores. */
function scoringTeam(p: PlayResolution): 'offense' | 'defense' | null {
  if (p.touchdown || p.fgMade) return 'offense'
  if (p.interception || p.safety) return 'defense'
  return null
}

function resultText(p: PlayResolution): string {
  if (p.interception) return 'PICK SIX'
  if (p.touchdown) return 'TOUCHDOWN'
  if (p.fgAttempt) return p.fgMade ? 'FIELD GOAL GOOD' : 'FIELD GOAL NO GOOD'
  if (p.fumble) return 'FUMBLE'
  if (p.sack) return `SACK ${p.yards}`
  if (p.incompletion) return 'INCOMPLETE'
  if (p.safety) return 'SAFETY'
  return `${p.yards >= 0 ? '+' : ''}${p.yards} YDS${p.firstDown ? ' • FIRST DOWN' : ''}`
}

function seriesPoints(s: SeriesResult, upTo: number): { offense: number; defense: number } {
  let offense = 0
  let defense = 0
  s.plays.slice(0, upTo).forEach((p) => {
    if (p.touchdown) offense += RULES.points.td
    else if (p.fgMade) offense += RULES.points.fg
    else if (p.interception) defense += RULES.points.defTd
    else if (p.safety) defense += RULES.points.safety
  })
  return { offense, defense }
}

function Football({ ballRef, trailRef }: { ballRef: React.RefObject<THREE.Group | null>; trailRef: React.RefObject<THREE.Line | null> }) {
  const line = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(32 * 3), 3))
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#fff6c8', transparent: true, opacity: 0.8, toneMapped: false }))
    l.frustumCulled = false
    return l
  }, [])
  useEffect(() => () => {
    line.geometry.dispose()
    ;(line.material as THREE.Material).dispose()
  }, [line])
  return (
    <group>
      <group ref={ballRef}>
        <mesh scale={[0.42, 0.26, 0.26]}>
          <sphereGeometry args={[1, 18, 12]} />
          <meshToonMaterial color="#8a4a22" />
        </mesh>
        <mesh position={[0, 0.25, 0]} scale={[0.2, 0.02, 0.04]}>
          <boxGeometry />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      </group>
      <primitive object={line} ref={trailRef} />
    </group>
  )
}

/** Plays a human-vs-opponent matchup: two series, every snap choreographed from the sim's tracks and action events. */
export function CombatDirector(props: DirectorProps) {
  const { combat } = props
  const series = combat.step === 'human-offense' ? combat.humanSeries : combat.opponentSeries
  const humanOnOffense = combat.step === 'human-offense'
  const offenseTeam = humanOnOffense ? HOME_TEAM : AWAY_TEAM
  const defenseTeam = humanOnOffense ? AWAY_TEAM : HOME_TEAM
  const rate = humanOnOffense ? 1 : RULES.presentation.opponentSeriesRate
  // The parent keys this component per series, so play index always starts at 0.
  const [playIndex, setPlayIndex] = useState(0)
  const play = series.plays[Math.min(playIndex, series.plays.length - 1)]!

  const groupRef = useRef<THREE.Group>(null)
  const actors = useRef(new Map<string, AthleteActor>())
  const ballRef = useRef<THREE.Group>(null)
  const trailRef = useRef<THREE.Line>(null)
  const trailPts = useRef<THREE.Vector3[]>([])

  const timeline = useMemo(() => buildTimeline(play, { firstPlay: playIndex === 0, replays: props.replays, reducedMotion: props.reducedMotion, rate }), [play, playIndex, props.replays, props.reducedMotion, rate])
  const beats = useMemo(() => beatsFor(play, props.reducedMotion), [play, props.reducedMotion])
  const climax = useMemo(() => climaxBeat(beats), [beats])
  const windows = useMemo(() => buildActionIndex(play), [play])
  const huddle = useMemo(() => huddleSpots(play), [play])

  const clock = useRef({ pt: 0, freeze: 0, fired: new Set<number>(), lastSeg: '' as Segment | '', punchUntil: -1, qbUntil: -1, done: false })
  useEffect(() => {
    clock.current = { pt: 0, freeze: 0, fired: new Set(), lastSeg: '', punchUntil: -1, qbUntil: -1, done: false }
    trailPts.current = []
  }, [play])

  // Actor lifecycle: one actor per unit uid in the series; hide units not in this play.
  useEffect(() => {
    const g = groupRef.current
    if (!g) return
    const ids = new Set(play.units.map((u) => u.uid))
    for (const u of play.units) {
      if (!actors.current.has(u.uid)) {
        const a = new AthleteActor(optionsForUnit(u, u.team === 'offense' ? offenseTeam : defenseTeam))
        a.showNameplate(false)
        a.object.userData.uid = u.uid
        actors.current.set(u.uid, a)
        g.add(a.object)
      }
      const a = actors.current.get(u.uid)!
      a.object.visible = true
      a.setOutlines(props.outlines)
      const h = huddle.get(u.uid)!
      a.setPosition(h.x, h.z)
      a.setHeading(u.team === 'offense' ? 0 : Math.PI)
    }
    for (const [uid, a] of actors.current) if (!ids.has(uid)) a.object.visible = false
  }, [play, huddle, offenseTeam, defenseTeam, props.outlines])

  useEffect(() => {
    const map = actors.current
    const g = groupRef.current
    return () => {
      for (const a of map.values()) {
        g?.remove(a.object)
        a.dispose()
      }
      map.clear()
    }
  }, [series])

  const infoBase = (seg: Segment, revealed: boolean): CombatInfo => ({
    step: combat.step,
    offenseName: humanOnOffense ? props.humanName : combat.opponentName,
    defenseName: humanOnOffense ? combat.opponentName : props.humanName,
    playIndex,
    playCount: series.plays.length,
    down: play.startState.down,
    toGo: play.startState.yardsToGo,
    ballOn: play.startState.fieldPosition,
    segment: seg,
    why: revealed ? play.why : null,
    result: revealed ? resultText(play) : null,
    points: seriesPoints(series, revealed ? playIndex + 1 : playIndex),
    replay: seg === 'replay',
    units: play.units,
  })

  const fire = (b: Beat, inReplay: boolean) => {
    const [wx, wz] = fieldToWorld(b.x, b.y)
    for (const v of b.vfx) props.bus.emit({ type: 'vfx', kind: v, x: v === 'confetti' || v === 'fireworks' ? wx + 4 : wx, z: wz, intensity: 0.6 + Math.min(0.4, b.shake) })
    if (inReplay) return
    if (b.sound) playSound(b.sound, 1)
    if (b.kind === 'td' || b.kind === 'int') playSound('cheer', 1.2)
    if (b.shake > 0) props.bus.emit({ type: 'shake', amount: b.shake })
    if (b.hitStopMs > 0) clock.current.freeze = b.hitStopMs / 1000
    if (b.stinger) props.bus.emit({ type: 'stinger', text: b.stinger, color: stingerColor(b.kind), x: wx, z: wz })
    if (b.kind === 'td' || b.kind === 'int' || b.kind === 'fumble') props.bus.emit({ type: 'flash', color: b.kind === 'td' ? '#ffe066' : '#ff6b6b' })
    if (b.camera === 'punch') clock.current.punchUntil = clock.current.pt + 0.8
    if (b.camera === 'qb') clock.current.qbUntil = clock.current.pt + 0.9
    props.excite.current = Math.max(props.excite.current, b.crowd)
  }

  useFrame((_, rawDt) => {
    const c = clock.current
    const dt = Math.min(rawDt, 0.05)
    if (c.done) return
    let adv = props.paused ? 0 : dt * props.speed
    if (c.freeze > 0 && adv > 0) {
      c.freeze -= dt
      adv = 0
    }
    c.pt += adv
    props.excite.current += (0.15 - props.excite.current) * Math.min(1, dt * 0.8)
    setCrowdLevel(props.excite.current)

    const seg = segmentAt(timeline, c.pt)
    if (seg.name !== c.lastSeg) {
      c.lastSeg = seg.name
      props.onInfo(infoBase(seg.name, seg.name !== 'presnap' && seg.name !== 'live'))
    }

    // Map presentation time to sim time.
    let simT: number
    let phase: PlayPhaseName
    let animRate = rate
    if (seg.name === 'presnap') {
      simT = 0
      phase = 'presnap'
      animRate = 1
    } else if (seg.name === 'live') {
      simT = Math.min(play.duration, seg.local * rate)
      phase = 'live'
    } else if (seg.name === 'replay' && timeline.replay) {
      simT = timeline.replay.from + seg.local * timeline.replay.rate
      phase = 'live'
      animRate = timeline.replay.rate
    } else {
      simT = play.duration + seg.local
      phase = seg.name === 'celebrate' ? 'celebrate' : 'whistle'
      animRate = 1
    }

    if (seg.name === 'live') {
      beats.forEach((b, i) => {
        if (!c.fired.has(i) && simT >= b.t) {
          c.fired.add(i)
          fire(b, false)
        }
      })
    } else if (seg.name === 'replay' && climax && !c.fired.has(-1) && simT >= climax.t) {
      c.fired.add(-1)
      fire(climax, true)
    }

    const scoredBy = scoringTeam(play)
    const animDt = adv * animRate
    const tTrack = Math.min(simT, play.duration)

    // Athletes.
    for (const u of play.units) {
      const a = actors.current.get(u.uid)
      if (!a) continue
      const track = play.tracks[u.uid]
      let px: number
      let pz: number
      let speed = 0
      let heading = u.team === 'offense' ? 0 : Math.PI
      let moveDir = heading
      if (phase === 'presnap') {
        const start = sampleTrack(track, 0)
        const [sx, sz] = fieldToWorld(start.x, start.y)
        const h = huddle.get(u.uid)!
        const jog = Math.min(1, seg.local / Math.max(0.01, seg.length * 0.7))
        const e = jog < 1 ? jog * jog * (3 - 2 * jog) : 1
        px = h.x + (sx - h.x) * e
        pz = h.z + (sz - h.z) * e
        if (jog < 1) {
          const dx = sx - h.x
          const dz = sz - h.z
          speed = (Math.hypot(dx, dz) / Math.max(0.01, seg.length * 0.7)) * 1.5 * Math.sin(Math.PI * jog)
          moveDir = Math.atan2(-dz, dx)
          if (speed > 0.8) heading = moveDir
        }
      } else {
        const p = sampleTrack(track, tTrack)
        ;[px, pz] = fieldToWorld(p.x, p.y)
        heading = a.heading
        if (phase === 'live') {
          const v = trackVelocity(track, tTrack)
          speed = v.speed
          moveDir = Math.atan2(-v.vy, v.vx)
          // Defenders backpedal in coverage: keep facing the offense while drifting backward.
          const backpedal = u.team === 'defense' && v.vx > 0 && speed < 6 && Math.abs(v.vx) > Math.abs(v.vy) && tTrack < 2.2
          if (speed > 0.9) heading = backpedal ? Math.PI : moveDir
        }
      }
      a.setPosition(px, pz)
      a.faceToward(heading, Math.max(animDt, 0.0001), phase === 'presnap' ? 8 : 14)
      const fwd = speed > 0.1 ? Math.cos(moveDir - a.heading) : 1
      const mood = scoredBy === null ? 'neutral' : scoredBy === u.team ? 'scored' : 'scored_on'
      const engaged = phase === 'live' && isEngaged(u, tTrack, speed, Math.abs(px + 50 - play.losX))
      const anim = desiredAnim({ phase, unit: u, t: phase === 'presnap' ? -1 : simT, speed, forwardness: fwd, windows: windows.get(u.uid), engaged, mood, reducedMotion: props.reducedMotion })
      a.update(anim, animDt)
    }

    // Ball.
    const ball = sampleBall(play.ball, phase === 'presnap' ? 0 : tTrack)
    const bObj = ballRef.current
    if (bObj) {
      if (ball.holder && actors.current.get(ball.holder)) {
        const h = actors.current.get(ball.holder)!
        const hp = h.object.position
        bObj.position.set(hp.x + Math.cos(h.heading) * 0.45, 1.55, hp.z - Math.sin(h.heading) * 0.45)
        bObj.rotation.set(0, h.heading, 0.3)
        trailPts.current = []
      } else {
        const [bx, bz] = fieldToWorld(ball.x, ball.y)
        bObj.position.set(bx, Math.max(0.2, ball.z), bz)
        bObj.rotation.x += animDt * 28
        trailPts.current.push(bObj.position.clone())
        if (trailPts.current.length > 32) trailPts.current.shift()
      }
    }
    const tl = trailRef.current
    if (tl) {
      const pos = tl.geometry.getAttribute('position') as THREE.BufferAttribute
      const pts = trailPts.current
      for (let i = 0; i < 32; i++) {
        const p = pts[Math.max(0, pts.length - 32 + i)] ?? bObj?.position ?? new THREE.Vector3()
        pos.setXYZ(i, p.x, p.y, p.z)
      }
      pos.needsUpdate = true
      tl.visible = pts.length > 2
    }

    // Camera intent.
    const cam = props.camera.current
    cam.time += adv
    const bp = bObj?.position ?? new THREE.Vector3()
    if (seg.name === 'presnap') {
      const [lx] = fieldToWorld(play.losX, 0)
      cam.mode = 'broadcast'
      cam.focus.lerp(new THREE.Vector3(lx, 0, 0), Math.min(1, dt * 3))
    } else if (seg.name === 'replay') {
      cam.mode = 'replay'
      cam.side = (play.startState.playNumber % 2 === 0 ? 1 : -1) as 1 | -1
      cam.focus.lerp(bp, Math.min(1, dt * 6))
    } else if (seg.name === 'celebrate' && scoredBy) {
      cam.mode = 'orbit'
      cam.focus.lerp(bp, Math.min(1, dt * 3))
    } else if (c.pt < c.punchUntil) {
      cam.mode = 'punch'
      cam.focus.lerp(bp, Math.min(1, dt * 8))
    } else if (c.pt < c.qbUntil && ball.holder) {
      cam.mode = 'qb'
      cam.focus.lerp(new THREE.Vector3(bp.x, 0, bp.z), Math.min(1, dt * 6))
    } else {
      cam.mode = 'follow'
      cam.focus.lerp(new THREE.Vector3(bp.x, 0, bp.z), Math.min(1, dt * 4))
    }

    if (c.pt >= timeline.total) {
      c.done = true
      if (playIndex + 1 < series.plays.length) setPlayIndex(playIndex + 1)
      else props.onSeriesDone()
    }
  })

  return (
    <group>
      <group
        ref={groupRef}
        onPointerMove={(e) => {
          let o: THREE.Object3D | null = e.object
          while (o && !o.userData.uid) o = o.parent
          const uid = o?.userData.uid as string | undefined
          if (!uid) return
          e.stopPropagation()
          const h = getUi().hover
          if (h?.kind !== 'unit' || h.uid !== uid) setUi({ hover: { kind: 'unit', uid, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY } })
        }}
        onPointerOut={() => getUi().hover?.kind === 'unit' && setUi({ hover: null })}
      />
      <Football ballRef={ballRef} trailRef={trailRef} />
      <FieldLines losX={play.losX} firstDownX={play.fgAttempt ? null : play.firstDownX} />
    </group>
  )
}

/** Where each unit starts the pre-snap jog: a huddle behind the ball for the offense, a loose cluster for the defense. */
function huddleSpots(play: PlayResolution): Map<string, { x: number; z: number }> {
  const out = new Map<string, { x: number; z: number }>()
  const off = play.units.filter((u) => u.team === 'offense')
  const def = play.units.filter((u) => u.team === 'defense')
  const place = (list: FieldUnit[], cx: number, radius: number) =>
    list.forEach((u, i) => {
      const a = (i / Math.max(1, list.length)) * Math.PI * 2
      const [wx, wz] = fieldToWorld(cx, 26.65)
      out.set(u.uid, { x: wx + Math.cos(a) * radius, z: wz + Math.sin(a) * radius })
    })
  place(off, play.losX - 8, 2.2)
  place(def, play.losX + 7, 3.4)
  return out
}
