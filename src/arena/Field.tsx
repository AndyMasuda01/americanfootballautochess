import { useMemo } from 'react'
import * as THREE from 'three'
import { drawGflShield } from '../brand/gflShield.ts'
import { FIELD_CENTER_Y, FIELD_MAX_X, FIELD_MIN_X, FIELD_WIDTH, GOAL_POST } from '../sim/field.ts'
import { toon } from './athlete/materials.ts'
import { fieldToWorld } from './coords.ts'

const PX_PER_YARD = 18
const LEN = 120

function drawField(homeName: string, awayName: string, homeColor: string, awayColor: string): HTMLCanvasElement {
  const w = LEN * PX_PER_YARD
  const h = Math.round(FIELD_WIDTH * PX_PER_YARD)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  // Mowing stripes every 5 yards.
  for (let i = 0; i < LEN / 5; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#3f9a45' : '#47a84d'
    ctx.fillRect(i * 5 * PX_PER_YARD, 0, 5 * PX_PER_YARD, h)
  }
  // End zones.
  const ez = (x0: number, color: string, label: string, flip: boolean) => {
    ctx.fillStyle = color
    ctx.fillRect(x0, 0, 10 * PX_PER_YARD, h)
    ctx.save()
    ctx.translate(x0 + 5 * PX_PER_YARD, h / 2)
    ctx.rotate(flip ? Math.PI / 2 : -Math.PI / 2)
    ctx.font = `900 ${Math.round(PX_PER_YARD * 5.2)}px "Arial Black", Impact, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 10
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'
    ctx.strokeText(label, 0, 0)
    ctx.fillStyle = 'rgba(255,255,255,0.18)'
    ctx.fillText(label, 0, 0)
    ctx.restore()
  }
  ez(0, homeColor, homeName, false)
  ez(110 * PX_PER_YARD, awayColor, awayName, true)

  ctx.strokeStyle = '#ffffff'
  ctx.fillStyle = '#ffffff'
  // Yard lines every 5, thicker goal lines.
  for (let yd = 10; yd <= 110; yd += 5) {
    ctx.lineWidth = yd === 10 || yd === 110 ? 6 : 3
    ctx.beginPath()
    ctx.moveTo(yd * PX_PER_YARD, 0)
    ctx.lineTo(yd * PX_PER_YARD, h)
    ctx.stroke()
  }
  // Hash marks every yard.
  const hashY = [0.6, FIELD_WIDTH / 2 - 3.1, FIELD_WIDTH / 2 + 3.1, FIELD_WIDTH - 0.6]
  ctx.lineWidth = 2
  for (let yd = 11; yd < 110; yd++) {
    if (yd % 5 === 0) continue
    for (const hy of hashY) {
      ctx.beginPath()
      ctx.moveTo(yd * PX_PER_YARD, (hy - 0.5) * PX_PER_YARD)
      ctx.lineTo(yd * PX_PER_YARD, (hy + 0.5) * PX_PER_YARD)
      ctx.stroke()
    }
  }
  // Numbers.
  ctx.font = `800 ${Math.round(PX_PER_YARD * 2.4)}px "Trebuchet MS", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let yd = 20; yd <= 100; yd += 10) {
    const label = String(yd <= 60 ? yd - 10 : 110 - yd)
    for (const [ny, rot] of [
      [9, 0],
      [FIELD_WIDTH - 9, Math.PI],
    ] as const) {
      ctx.save()
      ctx.translate(yd * PX_PER_YARD, ny * PX_PER_YARD)
      ctx.rotate(rot)
      ctx.fillText(label, 0, 0)
      ctx.restore()
    }
  }
  // Midfield logo: the GFL shield, painted on the 50.
  ctx.save()
  ctx.translate(60 * PX_PER_YARD, h / 2)
  // The broadcast camera sits on the low-y sideline, so flip the emblem to read upright from there.
  ctx.rotate(Math.PI)
  ctx.globalAlpha = 0.92
  drawGflShield(ctx, PX_PER_YARD * 10)
  ctx.restore()
  // Sidelines.
  ctx.lineWidth = 8
  ctx.strokeRect(0, 0, w, h)
  return c
}

type FieldProps = { homeName?: string; awayName?: string; homeColor?: string; awayColor?: string }

export function Field({ homeName = 'HOME', awayName = 'AWAY', homeColor = '#1d4fb8', awayColor = '#b8261f' }: FieldProps) {
  const texture = useMemo(() => {
    const t = new THREE.CanvasTexture(drawField(homeName, awayName, homeColor, awayColor))
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return t
  }, [homeName, awayName, homeColor, awayColor])
  // Field center (yard 50 of play) is world x = 0; texture spans -10..110 in play yards.
  const [cx] = fieldToWorld(50, 0)
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[cx, 0, 0]} receiveShadow name="field">
        <planeGeometry args={[LEN, FIELD_WIDTH]} />
        <meshLambertMaterial map={texture} />
      </mesh>
      {/* Sideline apron */}
      <mesh rotation-x={-Math.PI / 2} position={[cx, -0.02, 0]}>
        <planeGeometry args={[LEN + 24, FIELD_WIDTH + 22]} />
        <meshLambertMaterial color="#2f7a36" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[cx, -0.04, 0]}>
        <planeGeometry args={[LEN + 60, FIELD_WIDTH + 80]} />
        <meshLambertMaterial color="#5d5a66" />
      </mesh>
      <GoalPost fieldX={FIELD_MAX_X} outward={1} />
      <GoalPost fieldX={FIELD_MIN_X} outward={-1} />
    </group>
  )
}

const postMat = toon('#ffe14a', '#6a4e08')

/** A rounded tube. Cylinder geometry points up the local Y axis. */
function Pole({ x1, y1, z1, x2, y2, z2, radius }: { x1: number; y1: number; z1: number; x2: number; y2: number; z2: number; radius: number }) {
  const { length, position, quaternion } = useMemo(() => {
    const dir = new THREE.Vector3(x2 - x1, y2 - y1, z2 - z1)
    const length = Math.max(0.05, dir.length())
    const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
    const position: [number, number, number] = [(x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2]
    return { length, position, quaternion }
  }, [x1, y1, z1, x2, y2, z2])
  return (
    <mesh position={position} quaternion={quaternion} material={postMat} castShadow>
      <cylinderGeometry args={[radius, radius, length, 20]} />
    </mesh>
  )
}

function Knob({ position, radius, scale }: { position: [number, number, number]; radius: number; scale?: [number, number, number] }) {
  return (
    <mesh position={position} scale={scale} material={postMat} castShadow>
      <sphereGeometry args={[radius, 18, 14]} />
    </mesh>
  )
}

/**
 * Chunky yellow gooseneck. The opening stays on the real uprights and crossbar so kicks still
 * pass through or sail wide of the posts. `outward` is +1 behind the far end zone, -1 behind the near one.
 */
function GoalPost({ fieldX, outward }: { fieldX: number; outward: 1 | -1 }) {
  const [px, pz] = fieldToWorld(fieldX, FIELD_CENTER_Y)
  const half = GOAL_POST.halfWidth
  // Sit the bar a little high and the uprights a little wide so the fat tubes don't eat the opening.
  const bar = GOAL_POST.crossbar + 0.55
  const top = bar + 13
  const pole = GOAL_POST.poleRadius
  const left = pz - half - GOAL_POST.poleOutset
  const right = pz + half + GOAL_POST.poleOutset
  const baseX = px + outward * 3.6
  const elbowY = 2.6
  return (
    <group>
      <Knob position={[baseX, 0.38, pz]} radius={0.78} scale={[1.15, 0.42, 1.15]} />
      <Pole x1={baseX} y1={0.4} z1={pz} x2={baseX} y2={elbowY} z2={pz} radius={0.48} />
      <Knob position={[baseX, elbowY, pz]} radius={0.62} />
      <Pole x1={baseX} y1={elbowY} z1={pz} x2={px} y2={bar} z2={pz} radius={0.4} />
      <Knob position={[px, bar, pz]} radius={0.42} />
      <Pole x1={px} y1={bar} z1={left} x2={px} y2={bar} z2={right} radius={pole} />
      <Pole x1={px} y1={bar} z1={left} x2={px} y2={top} z2={left} radius={pole} />
      <Pole x1={px} y1={bar} z1={right} x2={px} y2={top} z2={right} radius={pole} />
      <Knob position={[px, bar, left]} radius={0.36} />
      <Knob position={[px, bar, right]} radius={0.36} />
      <Knob position={[px, top, left]} radius={0.5} />
      <Knob position={[px, top, right]} radius={0.5} />
    </group>
  )
}

/** Blue line of scrimmage and yellow first-down line laid on the turf. */
export function FieldLines({ losX, firstDownX }: { losX: number; firstDownX: number | null }) {
  const [lx] = fieldToWorld(losX, 0)
  const fd = firstDownX !== null && firstDownX < 100 ? fieldToWorld(firstDownX, 0)[0] : null
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[lx, 0.025, 0]}>
        <planeGeometry args={[0.35, FIELD_WIDTH]} />
        <meshBasicMaterial color="#3aa0ff" transparent opacity={0.85} />
      </mesh>
      {fd !== null && (
        <mesh rotation-x={-Math.PI / 2} position={[fd, 0.026, 0]}>
          <planeGeometry args={[0.35, FIELD_WIDTH]} />
          <meshBasicMaterial color="#ffe14a" transparent opacity={0.95} />
        </mesh>
      )}
    </group>
  )
}
