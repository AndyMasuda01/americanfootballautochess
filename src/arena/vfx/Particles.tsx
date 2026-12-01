import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { VfxKind } from '../choreo.ts'
import type { FxBus } from '../fxBus.ts'

type P = { alive: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; grav: number; drag: number; spin: number; color: THREE.Color }

const CONFETTI = ['#ffb830', '#3d8bff', '#ff5a7a', '#3fbf5f', '#ffffff', '#b45cff']
const tmpM = new THREE.Matrix4()
const tmpQ = new THREE.Quaternion()
const tmpE = new THREE.Euler()
const tmpS = new THREE.Vector3()
const tmpP = new THREE.Vector3()

function rand(a: number, b: number) {
  return a + Math.random() * (b - a)
}

/** Pooled particle bursts (one InstancedMesh) + expanding shockwave rings. */
export function Particles({ bus, capacity }: { bus: FxBus; capacity: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const pool = useMemo<P[]>(
    () => Array.from({ length: capacity }, () => ({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0.2, grav: 0, drag: 0, spin: 0, color: new THREE.Color() })),
    [capacity],
  )
  const cursor = useRef(0)
  const rings = useRef<{ mesh: THREE.Mesh; life: number; max: number; size: number }[]>([])
  const ringGroup = useRef<THREE.Group>(null)

  useEffect(() => {
    const g = ringGroup.current
    if (!g) return
    const list: typeof rings.current = []
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }))
      m.rotation.x = -Math.PI / 2
      m.visible = false
      g.add(m)
      list.push({ mesh: m, life: 0, max: 0.5, size: 6 })
    }
    rings.current = list
    return () => {
      for (const r of list) {
        r.mesh.geometry.dispose()
        ;(r.mesh.material as THREE.Material).dispose()
        g.remove(r.mesh)
      }
    }
  }, [])

  useEffect(() => {
    const spawn = (count: number, init: (p: P) => void) => {
      for (let i = 0; i < count; i++) {
        const p = pool[cursor.current]!
        cursor.current = (cursor.current + 1) % pool.length
        p.alive = true
        p.life = 0
        p.spin = rand(-8, 8)
        init(p)
      }
    }
    const ring = (x: number, z: number, size: number, color: string) => {
      const r = rings.current.find((q) => !q.mesh.visible) ?? rings.current[0]
      if (!r) return
      r.mesh.visible = true
      r.mesh.position.set(x, 0.08, z)
      r.life = 0
      r.max = 0.45
      r.size = size
      ;(r.mesh.material as THREE.MeshBasicMaterial).color.set(color)
    }
    return bus.on((e) => {
      if (e.type !== 'vfx') return
      const { x, z } = e
      const k: VfxKind = e.kind
      const n = (base: number) => Math.round(base * (0.6 + e.intensity * 0.8))
      if (k === 'dust' || k === 'turf') {
        spawn(n(k === 'turf' ? 10 : 16), (p) => {
          p.x = x + rand(-0.6, 0.6)
          p.y = 0.2
          p.z = z + rand(-0.6, 0.6)
          p.vx = rand(-2.5, 2.5)
          p.vy = rand(1, 3.5)
          p.vz = rand(-2.5, 2.5)
          p.max = rand(0.5, 0.9)
          p.size = rand(0.18, 0.38)
          p.grav = 6
          p.drag = 2.5
          p.color.set(k === 'turf' ? (Math.random() < 0.5 ? '#3d8f3f' : '#6b4a2b') : '#d8cbb0')
        })
      } else if (k === 'impact') {
        spawn(n(22), (p) => {
          const a = Math.random() * Math.PI * 2
          const s = rand(4, 9)
          p.x = x
          p.y = 1.2
          p.z = z
          p.vx = Math.cos(a) * s
          p.vy = rand(1, 5)
          p.vz = Math.sin(a) * s
          p.max = rand(0.25, 0.45)
          p.size = rand(0.12, 0.26)
          p.grav = 4
          p.drag = 4
          p.color.set(Math.random() < 0.6 ? '#fff3b0' : '#ffffff')
        })
      } else if (k === 'sparkle') {
        spawn(n(18), (p) => {
          const a = Math.random() * Math.PI * 2
          p.x = x + Math.cos(a) * 0.4
          p.y = rand(1.5, 3)
          p.z = z + Math.sin(a) * 0.4
          p.vx = Math.cos(a) * rand(1, 3)
          p.vy = rand(1, 4)
          p.vz = Math.sin(a) * rand(1, 3)
          p.max = rand(0.5, 0.9)
          p.size = rand(0.1, 0.2)
          p.grav = -1
          p.drag = 2
          p.color.set(e.color ?? '#9fe8ff')
        })
      } else if (k === 'confetti') {
        spawn(n(140), (p) => {
          p.x = x + rand(-6, 6)
          p.y = rand(8, 16)
          p.z = z + rand(-10, 10)
          p.vx = rand(-2, 2)
          p.vy = rand(-1, 3)
          p.vz = rand(-2, 2)
          p.max = rand(2.4, 3.6)
          p.size = rand(0.18, 0.3)
          p.grav = 2.2
          p.drag = 1.2
          p.color.set(CONFETTI[Math.floor(Math.random() * CONFETTI.length)]!)
        })
      } else if (k === 'fireworks') {
        for (let b = 0; b < 3; b++) {
          const cx = x + rand(-10, 10)
          const cz = z + rand(-14, 14)
          const cy = rand(18, 26)
          const col = CONFETTI[Math.floor(Math.random() * CONFETTI.length)]!
          spawn(n(40), (p) => {
            const th = Math.random() * Math.PI * 2
            const ph = Math.acos(rand(-1, 1))
            const s = rand(6, 10)
            p.x = cx
            p.y = cy
            p.z = cz
            p.vx = Math.sin(ph) * Math.cos(th) * s
            p.vy = Math.cos(ph) * s
            p.vz = Math.sin(ph) * Math.sin(th) * s
            p.max = rand(1.0, 1.6)
            p.size = rand(0.2, 0.35)
            p.grav = 4
            p.drag = 1.6
            p.color.set(col)
          })
        }
      } else if (k === 'speedlines') {
        spawn(n(12), (p) => {
          p.x = x + rand(-1, 1)
          p.y = rand(0.5, 2.5)
          p.z = z + rand(-1, 1)
          p.vx = rand(-8, 8)
          p.vy = 0
          p.vz = rand(-8, 8)
          p.max = 0.25
          p.size = 0.12
          p.grav = 0
          p.drag = 0
          p.color.set('#ffffff')
        })
      } else if (k === 'shockwave') {
        ring(x, z, 7 + e.intensity * 5, e.color ?? '#ffffff')
      } else if (k === 'flash') {
        ring(x, z, 12, e.color ?? '#ffe066')
      }
    })
  }, [bus, pool])

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const im = mesh.current
    if (!im) return
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i]!
      if (p.alive) {
        p.life += dt
        if (p.life >= p.max) p.alive = false
      }
      if (!p.alive) {
        tmpM.makeScale(0, 0, 0)
        im.setMatrixAt(i, tmpM)
        continue
      }
      const damp = Math.exp(-p.drag * dt)
      p.vx *= damp
      p.vz *= damp
      p.vy = p.vy * damp - p.grav * dt
      p.x += p.vx * dt
      p.y = Math.max(0.05, p.y + p.vy * dt)
      p.z += p.vz * dt
      const f = 1 - p.life / p.max
      tmpE.set(p.life * p.spin, p.life * p.spin * 0.7, 0)
      tmpQ.setFromEuler(tmpE)
      tmpS.setScalar(p.size * (0.4 + 0.6 * f))
      tmpP.set(p.x, p.y, p.z)
      tmpM.compose(tmpP, tmpQ, tmpS)
      im.setMatrixAt(i, tmpM)
      im.setColorAt(i, p.color)
    }
    im.instanceMatrix.needsUpdate = true
    if (im.instanceColor) im.instanceColor.needsUpdate = true
    for (const r of rings.current) {
      if (!r.mesh.visible) continue
      r.life += dt
      const f = r.life / r.max
      if (f >= 1) {
        r.mesh.visible = false
        continue
      }
      r.mesh.scale.setScalar(0.5 + f * r.size)
      ;(r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - f) * 0.85
    }
  })

  const geometry = useMemo(() => new THREE.OctahedronGeometry(1, 0), [])
  const material = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), [])
  return (
    <group>
      <instancedMesh ref={mesh} args={[geometry, material, capacity]} frustumCulled={false} onUpdate={(im) => im.setColorAt(0, new THREE.Color('#ffffff'))} />
      <group ref={ringGroup} />
    </group>
  )
}
