import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useReducer, useRef } from 'react'
import * as THREE from 'three'
import type { TeamColors } from '../data/athleteLooks.ts'
import { RULES } from '../data/rules.fixture.ts'
import { benchLayout, instanceAt } from '../sim/formation.ts'
import { allHexes, fitLabel, hexesForRole, hexKey, ROLE_LABELS, roleFit, roleForHex } from '../sim/hex.ts'
import { boardCap, passiveTotals } from '../sim/passives.ts'
import { buildLineup } from '../sim/lineup.ts'
import { teamModsFor } from '../sim/schemes.ts'
import type { CoachState, Hex, Role, Side } from '../sim/types.ts'
import { ATHLETE_BY_ID } from '../data/athletes.ts'
import { optionsForInstance } from './athlete/actorFactory.ts'
import { AthleteActor } from './athlete/AthleteActor.ts'
import { benchSlotToWorld, HEX_RADIUS, hexToWorld, mirrorBoardPoint, nearestBenchSlot, nearestHex } from './coords.ts'
import { getUi, setUi, useUi } from '../ui/uiStore.ts'

export const ROLE_COLORS: Record<Role, string> = {
  LINE: '#6c7da3',
  SLOT: '#3f9cc4',
  WIDE: '#3fbf7a',
  POCKET: '#e3b52f',
  BACK: '#d07a45',
  FRONT: '#d0513f',
  BOX: '#d08b3f',
  NICKEL: '#9a6ad6',
  CORNER: '#3f8fd6',
  DEEP: '#35b0a6',
}

export type PrepActions = {
  place(side: Side, instanceId: string, hex: Hex): void
  unplace(side: Side, instanceId: string): void
  bench(side: Side, instanceId: string, slot: number): void
  select(instanceId: string | null): void
  sell(instanceId: string): void
}

const IDLE = { clip: 'idle' as const, timeScale: 1, oneShotTime: null }
/** Athletes read larger on the board than on the field so each one fills its hex. */
const PREP_SCALE = 1.3

const labelTex = new Map<string, THREE.CanvasTexture>()
function roleLabelTexture(text: string, color: string): THREE.CanvasTexture {
  const key = `${text}|${color}`
  let t = labelTex.get(key)
  if (!t) {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 64
    const ctx = c.getContext('2d')!
    ctx.font = '900 40px "Trebuchet MS", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 8
    ctx.strokeStyle = 'rgba(10,8,20,0.75)'
    ctx.strokeText(text.toUpperCase(), 128, 34)
    ctx.fillStyle = color
    ctx.fillText(text.toUpperCase(), 128, 34)
    t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    labelTex.set(key, t)
  }
  return t
}

const hexGeo = new THREE.CylinderGeometry(HEX_RADIUS * 0.93, HEX_RADIUS * 0.93, 0.14, 6)
const hexRimGeo = new THREE.RingGeometry(HEX_RADIUS * 0.86, HEX_RADIUS * 0.95, 6)
const EVEN_NEIGHBORS = [
  [1, 0],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [-1, 1],
  [0, 1],
] as const
const ODD_NEIGHBORS = [
  [1, 0],
  [-1, 0],
  [0, -1],
  [1, -1],
  [0, 1],
  [1, 1],
] as const

function boardPoint(hex: Hex, mirrored: boolean): [number, number] {
  const [x, z] = hexToWorld(hex)
  return mirrored ? mirrorBoardPoint(x, z) : [x, z]
}

function HexTile({ side, hex, state, recommended, onClick, mirrored }: { side: Side; hex: Hex; state: 'idle' | 'target' | 'blocked' | 'selected'; recommended: boolean; onClick: () => void; mirrored: boolean }) {
  const role = roleForHex(side, hex)
  const [x, z] = boardPoint(hex, mirrored)
  const color = ROLE_COLORS[role]
  const emissive = state === 'target' ? 0.9 : state === 'selected' ? 0.6 : recommended ? 0.38 : 0.15
  const opacity = state === 'target' ? 0.75 : recommended ? 0.58 : 0.42
  return (
    <group position={[x, 0.07, z]} name={`hex-${side}-${hex.col}-${hex.row}`}>
      <mesh geometry={hexGeo} rotation-y={Math.PI / 6} onClick={(e) => (e.stopPropagation(), onClick())}>
        <meshStandardMaterial color={state === 'blocked' ? '#5a2a2a' : color} transparent opacity={opacity} emissive={color} emissiveIntensity={emissive} roughness={0.7} />
      </mesh>
      <mesh geometry={hexRimGeo} rotation-x={-Math.PI / 2} position-y={0.08}>
        <meshBasicMaterial color={state === 'target' ? '#ffffff' : color} transparent opacity={0.9} toneMapped={false} />
      </mesh>
    </group>
  )
}

/** Soft halo plus a light rim, the same treatment as an owned shop card, in the zone color. */
function zoneGlowTexture(color: string): THREE.CanvasTexture {
  const w = 128
  const h = 4
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const base = new THREE.Color(color)
  const data = ctx.createImageData(w, h)
  for (let x = 0; x < w; x++) {
    const d = Math.abs((x + 0.5) / w - 0.5) * 2
    const halo = Math.exp(-7.5 * d * d)
    const rim = Math.exp(-90 * d * d)
    const mix = rim * 0.75
    const r = Math.round((base.r + (1 - base.r) * mix) * 255)
    const g = Math.round((base.g + (1 - base.g) * mix) * 255)
    const b = Math.round((base.b + (1 - base.b) * mix) * 255)
    const a = Math.round(Math.min(1, halo * 0.92) * 255)
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4
      data.data[i] = r
      data.data[i + 1] = g
      data.data[i + 2] = b
      data.data[i + 3] = a
    }
  }
  ctx.putImageData(data, 0, 0)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

/** Outer edge of the great-fit zone. Each edge takes its hex's role color. Shared sides inside the zone stay dark. */
function SectionBorder({ hexes, side, mirrored }: { hexes: Hex[]; side: Side; mirrored: boolean }) {
  const { bars, materials } = useMemo(() => {
    const materials = new Map<string, THREE.MeshBasicMaterial>()
    const materialFor = (color: string) => {
      let mat = materials.get(color)
      if (!mat) {
        mat = new THREE.MeshBasicMaterial({
          map: zoneGlowTexture(color),
          transparent: true,
          depthWrite: false,
          depthTest: false,
          toneMapped: false,
        })
        materials.set(color, mat)
      }
      return mat
    }
    const inside = new Set(hexes.map((h) => hexKey(h)))
    const bars: { pos: [number, number, number]; rot: number; len: number; color: string }[] = []
    for (const h of hexes) {
      const color = ROLE_COLORS[roleForHex(side, h)]
      materialFor(color)
      const [x, z] = boardPoint(h, mirrored)
      const deltas = h.row % 2 === 1 ? ODD_NEIGHBORS : EVEN_NEIGHBORS
      for (const [dc, dr] of deltas) {
        const n = { col: h.col + dc, row: h.row + dr }
        if (inside.has(hexKey(n))) continue
        const [nx, nz] = boardPoint(n, mirrored)
        const dx = nx - x
        const dz = nz - z
        const dist = Math.hypot(dx, dz) || 1
        bars.push({ pos: [(x + nx) / 2, 0.24, (z + nz) / 2], rot: Math.atan2(-dz, dx), len: dist / Math.sqrt(3), color })
      }
    }
    return { bars, materials }
  }, [hexes, side, mirrored])
  useEffect(
    () => () => {
      for (const mat of materials.values()) {
        mat.map?.dispose()
        mat.dispose()
      }
    },
    [materials],
  )
  if (!bars.length) return null
  return (
    <group>
      {bars.map((b, i) => (
        <group key={i} position={b.pos} rotation={[0, b.rot, 0]}>
          <mesh rotation-x={-Math.PI / 2} material={materials.get(b.color)} renderOrder={8}>
            <planeGeometry args={[1.35, b.len]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function RoleLabels({ side, mirrored }: { side: Side; mirrored: boolean }) {
  const roles: Role[] = side === 'offense' ? ['LINE', 'SLOT', 'WIDE', 'POCKET', 'BACK'] : ['FRONT', 'BOX', 'NICKEL', 'CORNER', 'DEEP']
  // Mirrored boards face the camera; flip the label yaw so the text still reads upright.
  const rot: [number, number, number] = mirrored ? [-Math.PI / 2, Math.PI, Math.PI / 2] : [-Math.PI / 2, 0, -Math.PI / 2]
  return (
    <group>
      {roles.map((role) => {
        const hexes = hexesForRole(side, role)
        // Label once per contiguous zone: use the hex nearest the zone's centroid, pushed to the board edge.
        const pts = hexes.map((h) => boardPoint(h, mirrored))
        const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length
        const groups = role === 'WIDE' || role === 'SLOT' || role === 'NICKEL' ? [pts.filter((p) => p[1] < 0), pts.filter((p) => p[1] > 0)] : [pts]
        return groups.map((g, i) => {
          if (!g.length) return null
          const gz = g.reduce((s, p) => s + p[1], 0) / g.length
          return (
            <mesh key={`${role}${i}`} position={[cx + (mirrored ? -1.6 : 1.6), 0.2, gz]} rotation={rot}>
              <planeGeometry args={[4.2, 1.05]} />
              <meshBasicMaterial map={roleLabelTexture(ROLE_LABELS[role], ROLE_COLORS[role])} transparent depthWrite={false} toneMapped={false} />
            </mesh>
          )
        })
      })}
    </group>
  )
}

type DragState = { id: string; from: 'board' | 'bench'; startX: number; startY: number; active: boolean; world: THREE.Vector3 }

function ActorNode({
  instanceId,
  coach,
  team,
  target,
  outlines,
  drag,
  onDown,
  highlight,
  readOnly,
  facing,
}: {
  readOnly: boolean
  instanceId: string
  coach: CoachState
  team: TeamColors
  target: [number, number]
  outlines: boolean
  drag: React.MutableRefObject<DragState | null>
  onDown: (e: ThreeEvent<PointerEvent>, id: string) => void
  highlight: string | null
  facing: number
}) {
  const inst = coach.board.roster.find((r) => r.instanceId === instanceId)!
  const { definitionId, stars } = inst
  const actor = useMemo(() => new AthleteActor(optionsForInstance({ instanceId, definitionId, stars }, team)), [instanceId, definitionId, stars, team])
  const spawn = useRef(target)
  useEffect(() => {
    actor.setPosition(spawn.current[0], spawn.current[1])
    actor.setHeading(facing)
    actor.object.scale.setScalar(PREP_SCALE)
    return () => actor.dispose()
  }, [actor, facing])
  useEffect(() => actor.setOutlines(outlines), [actor, outlines])
  useEffect(() => actor.setHighlight(highlight !== null, highlight ?? undefined), [actor, highlight])

  useFrame((_, dt) => {
    const d = drag.current
    const o = actor.object.position
    if (d && d.active && d.id === instanceId) {
      o.lerp(new THREE.Vector3(d.world.x, 1.2, d.world.z), Math.min(1, dt * 20))
    } else {
      const k = Math.min(1, dt * 10)
      o.x += (target[0] - o.x) * k
      o.z += (target[1] - o.z) * k
      o.y += (0 - o.y) * k
    }
    actor.update(IDLE, dt)
  })

  return (
    <primitive
      object={actor.object}
      onPointerDown={(e: ThreeEvent<PointerEvent>) => onDown(e, instanceId)}
      onPointerOver={(e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation()
        document.body.style.cursor = readOnly ? 'help' : 'grab'
        setUi({ hover: { kind: 'instance', instanceId, coachId: coach.id, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY } })
      }}
      onPointerOut={() => {
        document.body.style.cursor = ''
        const h = getUi().hover
        if (h?.kind === 'instance' && h.instanceId === instanceId) setUi({ hover: null })
      }}
    />
  )
}

function WalkOnGhosts({ coach, side, mirrored }: { coach: CoachState; side: Side; mirrored: boolean }) {
  const ghosts = useMemo(() => buildLineup(coach, side, teamModsFor(coach.board, side, {}, passiveTotals(coach))).filter((u) => u.definitionId === null), [coach, side])
  return (
    <group>
      {ghosts.map((g) => {
        const [x, z] = boardPoint(g.hex, mirrored)
        return (
          <group key={g.uid} position={[x, 0, z]}>
            <mesh position-y={1.1}>
              <capsuleGeometry args={[0.55, 1.1, 4, 10]} />
              <meshBasicMaterial color="#c8cbe0" transparent opacity={0.22} depthWrite={false} />
            </mesh>
            <mesh position={[0, 2.5, 0]} rotation-y={mirrored ? Math.PI / 2 : -Math.PI / 2}>
              <planeGeometry args={[2.6, 0.65]} />
              <meshBasicMaterial map={roleLabelTexture(`walk-on ${g.position}`, '#c8cbe0')} transparent depthWrite={false} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}

/** Prep-phase board: hex tiles for one side, placed athletes, walk-on ghosts and the bench row. */
export function PrepBoard({
  coach,
  side,
  selectedId,
  actions,
  team,
  outlines,
  readOnly = false,
  /** Scouted boards face the camera (180°), matching how that team faces you in combat. */
  mirrored = false,
}: {
  coach: CoachState
  side: Side
  selectedId: string | null
  actions: PrepActions
  team: TeamColors
  outlines: boolean
  readOnly?: boolean
  mirrored?: boolean
}) {
  const drag = useRef<DragState | null>(null)
  const { gl, camera } = useThree()
  const hoverHex = useRef<Hex | null>(null)
  const hoverSlot = useRef<number | null>(null)
  const [, force] = useReducer((n: number) => n + 1, 0)
  const layout = benchLayout(coach.board)
  const placed = Object.entries(coach.board[side])
  const cap = boardCap(coach)
  const full = placed.length >= cap
  const facing = mirrored ? Math.PI : 0

  const targets = new Map<string, [number, number]>()
  for (const [id, hex] of placed) targets.set(id, boardPoint(hex, mirrored))
  layout.forEach((id, i) => {
    if (!id) return
    const [x, z] = benchSlotToWorld(i)
    targets.set(id, mirrored ? mirrorBoardPoint(x, z) : [x, z])
  })
  // Athletes on the other side's board only are not shown on this board.
  const visible = [...placed.map(([id]) => id), ...layout.filter((id): id is string => id !== null)]

  const onDown = (e: ThreeEvent<PointerEvent>, id: string) => {
    e.stopPropagation()
    if (readOnly) return
    const from = id in coach.board[side] ? 'board' : 'bench'
    drag.current = { id, from, startX: e.nativeEvent.clientX, startY: e.nativeEvent.clientY, active: false, world: e.point.clone() }
  }

  useEffect(() => {
    const el = gl.domElement
    const ray = new THREE.Raycaster()
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
    const hit = new THREE.Vector3()
    const ndc = new THREE.Vector2()
    const move = (ev: PointerEvent) => {
      const d = drag.current
      if (!d) return
      if (!d.active && Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY) > 6) {
        d.active = true
        setUi({ dragging: d.id, hover: null })
        document.body.style.cursor = 'grabbing'
        force()
      }
      if (!d.active) return
      const rect = el.getBoundingClientRect()
      ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      if (ray.ray.intersectPlane(plane, hit)) d.world.copy(hit)
      const nh = nearestHex(hit.x, hit.z)
      const ns = nearestBenchSlot(hit.x, hit.z)
      const changed = (nh?.col ?? -1) !== (hoverHex.current?.col ?? -1) || (nh?.row ?? -1) !== (hoverHex.current?.row ?? -1) || ns !== hoverSlot.current
      hoverHex.current = nh
      hoverSlot.current = ns
      const overShop = !!document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-shop-drop]')
      if (overShop !== getUi().overShop) setUi({ overShop })
      if (changed) force()
    }
    const up = (ev: PointerEvent) => {
      const d = drag.current
      drag.current = null
      document.body.style.cursor = ''
      if (!d) return
      if (!d.active) {
        actions.select(d.id)
        return
      }
      setUi({ dragging: null, overShop: false })
      hoverHex.current = null
      hoverSlot.current = null
      force()
      if (document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-shop-drop]')) {
        actions.sell(d.id)
        return
      }
      const slot = nearestBenchSlot(d.world.x, d.world.z)
      if (slot !== null) {
        actions.bench(side, d.id, slot)
        return
      }
      const nh = nearestHex(d.world.x, d.world.z)
      if (nh) actions.place(side, d.id, nh)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
  }, [gl, camera, actions, side, coach])

  const dragId = drag.current?.active ? drag.current.id : null
  const dragDef = dragId ? ATHLETE_BY_ID[coach.board.roster.find((r) => r.instanceId === dragId)?.definitionId ?? ''] : null
  // Shop cards hover a definition; athletes on the board hover an instance. Either one previews the great-fit zone.
  const hoverFocus = useUi((s) => {
    const h = s.hover
    if (!h || s.dragging) return null
    if (h.kind === 'definition') return `def:${h.definitionId}`
    if (h.kind === 'instance') return `inst:${h.coachId}:${h.instanceId}`
    return null
  })
  const hoverDef = (() => {
    if (!hoverFocus) return null
    if (hoverFocus.startsWith('def:')) return ATHLETE_BY_ID[hoverFocus.slice(4)] ?? null
    const rest = hoverFocus.slice(5)
    const sep = rest.indexOf(':')
    if (rest.slice(0, sep) !== coach.id) return null
    const inst = coach.board.roster.find((r) => r.instanceId === rest.slice(sep + 1))
    return inst ? (ATHLETE_BY_ID[inst.definitionId] ?? null) : null
  })()
  const focusDef = dragDef ?? hoverDef
  // Kickers never take a hex. They kick from the bench, so that row is the recommendation.
  const benchHome = focusDef?.primaryPosition === 'K'
  const greatHexes = focusDef && !benchHome ? allHexes().filter((h) => fitLabel(roleFit(focusDef, roleForHex(side, h))) === 'Great') : []
  const greatKeys = new Set(greatHexes.map((h) => hexKey(h)))
  const tileState = (h: Hex): 'idle' | 'target' | 'blocked' | 'selected' => {
    const hv = hoverHex.current
    const occupied = instanceAt(coach.board, side, h)
    if (hv && hv.col === h.col && hv.row === h.row && dragId) {
      const moving = dragId in coach.board[side]
      return !moving && full && !occupied ? 'blocked' : 'target'
    }
    if (selectedId && !occupied && !full) return 'selected'
    return 'idle'
  }

  const fitColor = (id: string): string | null => {
    if (selectedId === id) return '#ffe066'
    const hex = coach.board[side][id]
    if (!hex) return null
    const inst = coach.board.roster.find((r) => r.instanceId === id)
    const def = inst && ATHLETE_BY_ID[inst.definitionId]
    if (!def) return null
    const f = fitLabel(roleFit(def, roleForHex(side, hex)))
    return f === 'Poor' ? '#ff5a5a' : null
  }

  return (
    <group>
      {allHexes().map((h) => (
        <HexTile
          key={`${h.col},${h.row}`}
          side={side}
          hex={h}
          state={tileState(h)}
          recommended={greatKeys.has(hexKey(h))}
          mirrored={mirrored}
          onClick={() => {
            if (!readOnly && selectedId) actions.place(side, selectedId, h)
          }}
        />
      ))}
      <SectionBorder hexes={greatHexes} side={side} mirrored={mirrored} />
      <RoleLabels side={side} mirrored={mirrored} />
      <WalkOnGhosts coach={coach} side={side} mirrored={mirrored} />
      {/* Bench pads */}
      {Array.from({ length: RULES.benchSize }, (_, i) => {
        const [bx, bz] = benchSlotToWorld(i)
        const [x, z] = mirrored ? mirrorBoardPoint(bx, bz) : [bx, bz]
        const hot = dragId !== null && hoverSlot.current === i
        const recommended = benchHome && !hot
        return (
          <group key={i} position={[x, 0.06, z]} rotation-x={-Math.PI / 2}>
            <mesh name={`bench-${i}`}>
              <circleGeometry args={[1.25, 24]} />
              <meshBasicMaterial color={hot ? '#ffe066' : recommended ? '#ffe7a0' : '#1b1830'} transparent opacity={hot ? 0.9 : recommended ? 0.85 : 0.55} depthWrite={false} />
            </mesh>
            {recommended && (
              <mesh>
                <ringGeometry args={[1.2, 1.48, 28]} />
                <meshBasicMaterial color="#fff6c4" transparent opacity={0.95} toneMapped={false} depthWrite={false} />
              </mesh>
            )}
          </group>
        )
      })}
      {visible.map((id) => (
        <ActorNode
          key={id}
          instanceId={id}
          coach={coach}
          team={team}
          target={targets.get(id)!}
          outlines={outlines}
          drag={drag}
          onDown={onDown}
          highlight={fitColor(id)}
          readOnly={readOnly}
          facing={facing}
        />
      ))}
    </group>
  )
}
