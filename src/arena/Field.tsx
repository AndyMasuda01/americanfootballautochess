import { useMemo } from 'react'
import * as THREE from 'three'
import { FIELD_WIDTH } from '../sim/field.ts'
import { fieldToWorld } from './coords.ts'

const PX_PER_YARD = 18
const LEN = 120

function drawField(homeName: string, awayName: string): HTMLCanvasElement {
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
  ez(0, '#1d4fb8', homeName, false)
  ez(110 * PX_PER_YARD, '#b8261f', awayName, true)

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
  // Midfield logo.
  ctx.save()
  ctx.translate(60 * PX_PER_YARD, h / 2)
  // The broadcast camera sits on the low-y sideline, so flip the emblem to read upright from there.
  ctx.rotate(Math.PI)
  ctx.globalAlpha = 0.55
  ctx.lineWidth = PX_PER_YARD * 0.5
  ctx.strokeStyle = '#ffcf4a'
  ctx.beginPath()
  ctx.arc(0, 0, PX_PER_YARD * 4.4, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = 'rgba(20,16,48,0.55)'
  ctx.beginPath()
  ctx.arc(0, 0, PX_PER_YARD * 4.1, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ffcf4a'
  ctx.beginPath()
  ctx.ellipse(0, -PX_PER_YARD * 1.2, PX_PER_YARD * 1.9, PX_PER_YARD * 1.1, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.font = `900 ${Math.round(PX_PER_YARD * 1.5)}px "Arial Black", sans-serif`
  ctx.fillText('GRIDIRON', 0, PX_PER_YARD * 1.6)
  ctx.restore()
  // Sidelines.
  ctx.lineWidth = 8
  ctx.strokeRect(0, 0, w, h)
  return c
}

export function Field({ homeName = 'HOME', awayName = 'AWAY' }: { homeName?: string; awayName?: string }) {
  const texture = useMemo(() => {
    const t = new THREE.CanvasTexture(drawField(homeName, awayName))
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return t
  }, [homeName, awayName])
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
