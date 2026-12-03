import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { FIELD_CENTER_Y, GOAL_POST } from '../sim/field.ts'
import { fieldToWorld, PREP_FIELD_SHIFT } from './coords.ts'
import type { FxBus } from './fxBus.ts'

export type CameraMode = 'prep' | 'broadcast' | 'follow' | 'punch' | 'orbit' | 'replay' | 'goal' | 'qb' | 'summary'

/** Mutable camera intent written by the director every frame (no React re-render). */
export type CameraIntent = { mode: CameraMode; focus: THREE.Vector3; time: number; side: 1 | -1; cut: number }

export function makeCameraIntent(): CameraIntent {
  return { mode: 'prep', focus: new THREE.Vector3(0, 0, 0), time: 0, side: 1, cut: 0 }
}

const desiredPos = new THREE.Vector3()
const desiredLook = new THREE.Vector3()

function shot(intent: CameraIntent, aspect: number): { pos: THREE.Vector3; look: THREE.Vector3; fov: number; stiffness: number } {
  const f = intent.focus
  const narrow = aspect < 1.2 ? 1.35 : 1
  switch (intent.mode) {
    case 'prep':
      desiredPos.set(-34 * narrow + PREP_FIELD_SHIFT, 33 * narrow, 0)
      desiredLook.set(0.5 + PREP_FIELD_SHIFT, 0, 0)
      return { pos: desiredPos, look: desiredLook, fov: 40, stiffness: 3 }
    case 'summary':
      desiredPos.set(-20, 34, -40)
      desiredLook.set(0, 0, 0)
      return { pos: desiredPos, look: desiredLook, fov: 45, stiffness: 1.2 }
    case 'broadcast':
      desiredPos.set(f.x - 12 * narrow, 17 * narrow, f.z - 24 * narrow)
      desiredLook.set(f.x + 4, 0, f.z * 0.6)
      return { pos: desiredPos, look: desiredLook, fov: 40, stiffness: 2.2 }
    case 'follow':
      desiredPos.set(f.x - 11 * narrow, 13 * narrow, f.z - 19 * narrow)
      desiredLook.set(f.x + 3, 1, f.z)
      return { pos: desiredPos, look: desiredLook, fov: 42, stiffness: 3.2 }
    case 'qb':
      desiredPos.set(f.x - 10, 7, f.z - 5)
      desiredLook.set(f.x + 8, 1, f.z)
      return { pos: desiredPos, look: desiredLook, fov: 45, stiffness: 3 }
    case 'punch':
      desiredPos.set(f.x - 5.5, 6.5, f.z - 10)
      desiredLook.set(f.x, 1.2, f.z)
      return { pos: desiredPos, look: desiredLook, fov: 36, stiffness: 6 }
    case 'orbit': {
      const a = intent.time * 0.6
      desiredPos.set(f.x + Math.cos(a) * 11, 5 + Math.sin(intent.time * 0.8) * 0.8, f.z + Math.sin(a) * 11)
      desiredLook.set(f.x, 1.5, f.z)
      return { pos: desiredPos, look: desiredLook, fov: 40, stiffness: 2.5 }
    }
    case 'replay':
      desiredPos.set(f.x + 7, 3.2, f.z + 10 * intent.side)
      desiredLook.set(f.x - 1, 1.3, f.z)
      return { pos: desiredPos, look: desiredLook, fov: 34, stiffness: 4 }
    case 'goal': {
      const g = goalFraming(intent.side)
      desiredPos.set(g.pos[0], g.pos[1], g.pos[2])
      desiredLook.set(g.look[0], g.look[1], g.look[2])
      return { pos: desiredPos, look: desiredLook, fov: g.fov, stiffness: 4 }
    }
  }
}

function cutsIn(mode: CameraMode): boolean {
  return mode === 'replay' || mode === 'goal'
}

/** Made-kick replay: behind the far uprights, just above the bar, looking through the opening. */
export function goalFraming(side: 1 | -1): { pos: [number, number, number]; look: [number, number, number]; fov: number } {
  const [px, pz] = fieldToWorld(GOAL_POST.x, FIELD_CENTER_Y)
  return {
    pos: [px + 14, GOAL_POST.crossbar + 1.6, pz + 5.5 * side],
    look: [px, GOAL_POST.crossbar, pz],
    fov: 48,
  }
}

export function CameraRig({ intent, bus }: { intent: React.MutableRefObject<CameraIntent>; bus: FxBus }) {
  const { camera, size } = useThree()
  const look = useRef(new THREE.Vector3(0, 0, 0))
  const shake = useRef(0)
  const lastMode = useRef<CameraMode>('prep')
  const lastCut = useRef(0)
  const initialized = useRef(false)

  useEffect(() => bus.on((e) => e.type === 'shake' && (shake.current = Math.min(1.2, shake.current + e.amount))), [bus])

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const cam = camera as THREE.PerspectiveCamera
    const s = shot(intent.current, size.width / Math.max(1, size.height))
    const cut =
      (intent.current.mode !== lastMode.current && (cutsIn(intent.current.mode) || cutsIn(lastMode.current))) ||
      intent.current.cut !== lastCut.current
    lastMode.current = intent.current.mode
    lastCut.current = intent.current.cut
    if (!initialized.current || cut) {
      cam.position.copy(s.pos)
      look.current.copy(s.look)
      initialized.current = true
    } else {
      const k = 1 - Math.exp(-s.stiffness * dt)
      cam.position.lerp(s.pos, k)
      look.current.lerp(s.look, k)
    }
    if (Math.abs(cam.fov - s.fov) > 0.05) {
      cam.fov += (s.fov - cam.fov) * (1 - Math.exp(-3 * dt))
      cam.updateProjectionMatrix()
    }
    cam.lookAt(look.current)
    if (shake.current > 0.001) {
      const a = shake.current
      cam.position.x += (Math.random() - 0.5) * a
      cam.position.y += (Math.random() - 0.5) * a
      cam.position.z += (Math.random() - 0.5) * a
      shake.current *= Math.exp(-7 * dt)
    }
  })
  return null
}
