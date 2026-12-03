import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { seriesPointsThrough, type CombatState } from '../app/matchController.ts'
import { playSound, setCrowdLevel } from '../audio/sfx.ts'
import type { TeamColors } from '../data/athleteLooks.ts'
import { PASSIVES } from '../data/passives.ts'
import { RULES } from '../data/rules.fixture.ts'
import { FIELD_CENTER_Y, GOAL_POST } from '../sim/field.ts'
import type { FieldUnit, PlayResolution } from '../sim/types.ts'
import { optionsForUnit } from './athlete/actorFactory.ts'
import { AthleteActor } from './athlete/AthleteActor.ts'
import { buildActionIndex, desiredAnim, isEngaged, type PlayPhaseName } from './athlete/animState.ts'
import type { CameraIntent } from './CameraRig.tsx'
import { beatsFor, buildTimeline, climaxBeat, segmentAt, type Beat, type Segment } from './choreo.ts'
import { fieldToWorld } from './coords.ts'
import { FieldLines } from './Field.tsx'
import type { FxBus } from './fxBus.ts'
import { ballVelocity, sampleBall, sampleTrack, trackVelocity } from './trackSample.ts'
import { getUi, setUi } from '../ui/uiStore.ts'
import { stingerColor } from './vfx/Stingers.tsx'
import { BALL_RADII, groundClearance, LooseBall, type BallLane } from './ballPhysics.ts'
import type { ClipName } from './athlete/clips.ts'

/** Scorebug denominator. The longest a series can run, so "Play 1/1" cannot spoil a score or turnover. */
const SERIES_PLAY_CAP = RULES.maxPlaysPerSeries + Math.max(0, ...PASSIVES.map((p) => p.effects(1).extraSnaps ?? 0))

/** Seconds into the spike clip when the ball leaves the hand (the arm is slamming down). */
const SPIKE_RELEASE = 0.42
/** Clips where a ball carrier tucks the ball against the chest instead of swinging the arm. */
const TUCK_CLIPS = new Set<ClipName>(['idle', 'jog', 'run', 'sprint', 'backpedal'])
const TUCK_ARM = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.3, 0, 0.35))
const TUCK_FOREARM = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 1.55))
const UP = new THREE.Vector3(0, 1, 0)
const LONG = new THREE.Vector3(1, 0, 0)
const v1 = new THREE.Vector3()
const v2 = new THREE.Vector3()
const q1 = new THREE.Quaternion()
const q2 = new THREE.Quaternion()
const e1 = new THREE.Euler()

/** After a kick crosses the uprights, the bounce is not allowed to change its mind. */
function kickLane(fieldY: number): BallLane {
  const [postX] = fieldToWorld(GOAL_POST.x, 0)
  const half = GOAL_POST.halfWidth
  const edge = 0.35
  const offset = fieldY - FIELD_CENTER_Y
  if (Math.abs(offset) < half) return { minX: postX + 0.15, minZ: -(half - edge), maxZ: half - edge }
  // A miss stays outside the painted upright. A bounce is not allowed to hop back through the goal.
  const clear = half + GOAL_POST.poleOutset + GOAL_POST.poleRadius + BALL_RADII.long + edge
  if (offset >= 0) return { minX: postX + 0.15, minZ: clear, maxZ: 40 }
  return { minX: postX + 0.15, minZ: -40, maxZ: -clear }
}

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
  kits: { you: TeamColors; opp: TeamColors }
  speed: number
  /** Series pace. Online locks both series to 1. Solo speeds up the opponent's series. */
  playbackRate?: number
  /** Join a game already in progress at this play. */
  initialPlayIndex?: number
  initialPt?: number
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

/** A pick six sets both flags. A tackled interception is a turnover with no points. */
function scoringTeam(p: PlayResolution): 'offense' | 'defense' | null {
  if (p.interception && p.touchdown) return 'defense'
  if (p.touchdown || p.fgMade) return 'offense'
  if (p.safety) return 'defense'
  return null
}

function resultText(p: PlayResolution): string {
  if (p.interception && p.touchdown) return 'PICK SIX'
  if (p.interception) return 'INTERCEPTION'
  if (p.touchdown) return 'TOUCHDOWN'
  if (p.fgAttempt) return p.fgMade ? 'FIELD GOAL GOOD' : 'FIELD GOAL NO GOOD'
  if (p.fumble) return 'FUMBLE'
  if (p.sack) return `SACK ${p.yards}`
  if (p.incompletion) return 'INCOMPLETE'
  if (p.safety) return 'SAFETY'
  return `${p.yards >= 0 ? '+' : ''}${p.yards} YDS${p.firstDown ? ' • FIRST DOWN' : ''}`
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
  const offenseTeam = humanOnOffense ? props.kits.you : props.kits.opp
  const defenseTeam = humanOnOffense ? props.kits.opp : props.kits.you
  const rate = props.playbackRate ?? (humanOnOffense ? 1 : RULES.presentation.opponentSeriesRate)
  const startPlay = Math.max(0, Math.min(props.initialPlayIndex ?? 0, Math.max(0, series.plays.length - 1)))
  const [playIndex, setPlayIndex] = useState(startPlay)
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

  const tdAction = useMemo(() => play.actions.find((a) => a.kind === 'td') ?? null, [play])
  const kickT = useMemo(() => play.actions.find((a) => a.kind === 'kick')?.t ?? null, [play])
  const phys = useRef({ ball: new LooseBall(), active: false, spiked: false, lastT: 0, spin: 0 })
  const tuck = useRef(new Map<string, number>())

  const clock = useRef({ pt: 0, freeze: 0, fired: new Set<number>(), lastSeg: '' as Segment | '', replayIx: null as number | null, punchUntil: -1, qbUntil: -1, done: false })
  useEffect(() => {
    const resume = playIndex === startPlay ? Math.max(0, props.initialPt ?? 0) : 0
    const fired = new Set<number>()
    if (resume > 0) {
      const seg = segmentAt(timeline, resume)
      let simT = 0
      if (seg.name === 'live') simT = Math.min(play.duration, seg.local * rate)
      else if (seg.name !== 'presnap') simT = play.duration
      beats.forEach((b, i) => {
        if (b.t <= simT + 1e-6) fired.add(i)
      })
    }
    clock.current = { pt: resume, freeze: 0, fired, lastSeg: '', replayIx: null, punchUntil: -1, qbUntil: -1, done: false }
    trailPts.current = []
    Object.assign(phys.current, { active: false, spiked: false, lastT: 0, spin: 0 })
  }, [play, playIndex, startPlay, props.initialPt, timeline, beats, rate])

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
    playCount: SERIES_PLAY_CAP,
    down: play.startState.down,
    toGo: play.startState.yardsToGo,
    ballOn: play.startState.fieldPosition,
    segment: seg,
    why: revealed ? play.why : null,
    result: revealed ? resultText(play) : null,
    points: seriesPointsThrough(series, revealed ? playIndex + 1 : playIndex),
    replay: seg === 'replay',
    units: play.units,
  })

  const fire = (b: Beat, inReplay: boolean) => {
    const [wx, wz] = fieldToWorld(b.x, b.y)
    for (const v of b.vfx) props.bus.emit({ type: 'vfx', kind: v, x: v === 'confetti' || v === 'fireworks' ? wx + 4 : wx, z: wz, intensity: 0.6 + Math.min(0.4, b.shake) })
    if (inReplay) return
    if (b.sound) playSound(b.sound, 1)
    if (b.kind === 'td' || b.kind === 'int') playSound('cheer', 1.2)
    else if (b.stinger && b.sound !== 'cheer' && b.sound !== 'aww') playSound('cheer', 0.75)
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
    } else if (seg.name === 'replay' && seg.replay !== null) {
      const clip = timeline.replays[seg.replay]!
      simT = clip.from + seg.local * clip.rate
      phase = 'live'
      animRate = clip.rate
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

    // Ball ownership this frame: the sim's holder, unless the ball was spiked or has gone loose.
    const P = phys.current
    const replayCut = seg.replay !== null && c.replayIx !== null && seg.replay !== c.replayIx
    if (seg.replay !== c.replayIx) {
      c.replayIx = seg.replay
      trailPts.current = []
      P.lastT = simT
      P.active = false
      P.spiked = false
    }
    if (phase === 'presnap' || simT < P.lastT - 1e-3) {
      P.active = false
      P.spiked = false
    }
    const simDt = Math.max(0, Math.min(0.1, simT - P.lastT))
    P.lastT = simT
    const ball = sampleBall(play.ball, phase === 'presnap' ? 0 : tTrack)
    const spikeNow = !P.spiked && phase !== 'presnap' && !!tdAction && simT >= tdAction.t + SPIKE_RELEASE
    const carrierUid = P.spiked || spikeNow ? null : ball.holder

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
          // Quarterbacks drop back facing downfield, eyes on their reads.
          const dropback = u.team === 'offense' && u.position === 'QB' && v.vx < -0.3 && speed < 7.5 && Math.abs(v.vx) > Math.abs(v.vy) * 0.7
          if (speed > 0.9) heading = backpedal ? Math.PI : dropback ? 0 : moveDir
        }
      }
      a.setPosition(px, pz)
      a.faceToward(heading, Math.max(animDt, 0.0001), phase === 'presnap' ? 8 : 14)
      const fwd = speed > 0.1 ? Math.cos(moveDir - a.heading) : 1
      const mood = scoredBy === null ? 'neutral' : scoredBy === u.team ? 'scored' : 'scored_on'
      const engaged = phase === 'live' && isEngaged(u, tTrack, speed, Math.abs(px + 50 - play.losX))
      const anim = desiredAnim({ phase, unit: u, t: phase === 'presnap' ? -1 : simT, speed, forwardness: fwd, windows: windows.get(u.uid), engaged, mood, reducedMotion: props.reducedMotion })
      a.update(anim, animDt)

      // Ball carriers tuck the ball high and tight instead of pumping the carrying arm.
      const tuckTarget = carrierUid === u.uid && TUCK_CLIPS.has(anim.clip) ? 1 : 0
      const w = (tuck.current.get(u.uid) ?? 0) + (tuckTarget - (tuck.current.get(u.uid) ?? 0)) * Math.min(1, dt * 12)
      tuck.current.set(u.uid, w)
      if (w > 0.01) {
        a.rig.bones.armR.quaternion.slerp(TUCK_ARM, w)
        a.rig.bones.forearmR.quaternion.slerp(TUCK_FOREARM, w)
      }
    }

    // Ball.
    const bObj = ballRef.current
    if (bObj) {
      const handOf = (actor: AthleteActor, out: THREE.Vector3) => {
        actor.rig.hands.R.getWorldPosition(out)
        bObj.parent?.worldToLocal(out)
        return out.addScaledVector(v2.set(Math.cos(actor.heading), 0, -Math.sin(actor.heading)), 0.1)
      }
      const spiker = spikeNow ? actors.current.get(tdAction!.actors[0]!) : undefined
      if (spiker) {
        // Slam it into the turf: down and a little forward, with a wobble.
        P.spiked = true
        P.active = true
        const dir = new THREE.Vector3(Math.cos(spiker.heading), 0, -Math.sin(spiker.heading))
        q1.setFromEuler(e1.set(0, spiker.heading, -0.9))
        P.ball.launch(handOf(spiker, v1), dir.clone().multiplyScalar(3.2).setY(-12), q1, new THREE.Vector3(dir.z, 0, -dir.x).multiplyScalar(9), play.startState.playNumber * 131 + 7)
      }
      const holder = carrierUid ? actors.current.get(carrierUid) : undefined
      if (holder && !P.spiked) P.active = false
      else if (!P.active && !P.spiked && phase !== 'presnap') {
        // The sim lets go of the ball when it lands (incompletions, fumbles) or when its keys run out (field goals).
        const v = ballVelocity(play.ball, tTrack)
        const last = play.ball[play.ball.length - 1]!
        const landing = !play.fgAttempt && ball.z < 0.45 && v.vz < -0.5
        // A made kick stays on its flight and cuts. Letting it go loose sends it out of bounds before the replay.
        if (!play.fgMade && (landing || tTrack >= last.t)) {
          const [bx, bz] = fieldToWorld(ball.x, ball.y)
          const vel = new THREE.Vector3(v.vx, v.vz, v.vy)
          const tumbling = play.fgAttempt && kickT !== null && tTrack >= kickT
          const spinAxis = tumbling ? new THREE.Vector3(v.vy, 0, -v.vx).normalize().multiplyScalar(-14) : vel.clone().normalize().multiplyScalar(26)
          P.ball.launch(v1.set(bx, Math.max(0.2, ball.z), bz), vel, bObj.quaternion, spinAxis, play.startState.playNumber * 97 + playIndex, tumbling ? kickLane(ball.y) : null)
          P.active = true
        }
      }

      if (P.active) {
        P.ball.step(simDt)
        bObj.position.copy(P.ball.pos)
        bObj.quaternion.copy(P.ball.quat)
        if (P.ball.bounces === 0 && P.ball.pos.y > 0.8) trailPts.current.push(bObj.position.clone())
        else trailPts.current.splice(0, 3)
      } else if (holder) {
        handOf(holder, bObj.position)
        bObj.quaternion.setFromEuler(e1.set(0, holder.heading, 0.45))
        trailPts.current = []
      } else {
        const [bx, bz] = fieldToWorld(ball.x, ball.y)
        const v = phase === 'presnap' ? { vx: 0, vy: 0, vz: 0 } : ballVelocity(play.ball, tTrack)
        const speed = Math.hypot(v.vx, v.vy, v.vz)
        if (play.fgAttempt && kickT !== null && tTrack >= kickT) {
          // Kicks tumble end over end.
          P.spin += animDt * 14
          bObj.quaternion.setFromEuler(e1.set(0, Math.atan2(-v.vy, v.vx), -P.spin))
        } else if (speed > 1) {
          // Passes and snaps spiral around the direction of travel.
          P.spin += animDt * 26
          q1.setFromUnitVectors(LONG, v1.set(v.vx, v.vz, v.vy).normalize())
          bObj.quaternion.copy(q1).multiply(q2.setFromAxisAngle(LONG, P.spin))
        } else if (play.fgAttempt) {
          bObj.quaternion.setFromEuler(e1.set(0, 0, Math.PI / 2 - 0.15))
        } else {
          bObj.quaternion.setFromAxisAngle(UP, 0)
        }
        bObj.position.set(bx, Math.max(ball.z, groundClearance(bObj.quaternion)), bz)
        if (speed > 1) trailPts.current.push(bObj.position.clone())
      }
      if (trailPts.current.length > 32) trailPts.current.splice(0, trailPts.current.length - 32)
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
      cam.side = (play.startState.playNumber % 2 === 0 ? 1 : -1) as 1 | -1
      if (play.fgMade) {
        cam.mode = 'goal'
        const [px, pz] = fieldToWorld(GOAL_POST.x, FIELD_CENTER_Y)
        cam.focus.set(px, GOAL_POST.crossbar, pz)
      } else {
        cam.mode = 'replay'
        if (replayCut) {
          cam.focus.copy(bp)
          cam.cut += 1
        } else cam.focus.lerp(bp, Math.min(1, dt * 6))
      }
    } else if (seg.name === 'celebrate' && scoredBy) {
      cam.mode = 'orbit'
      const scorer = tdAction ? actors.current.get(tdAction.actors[0]!) : undefined
      cam.focus.lerp(scorer ? v1.set(scorer.object.position.x, 0, scorer.object.position.z) : bp, Math.min(1, dt * 3))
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
