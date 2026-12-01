import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { FxBus } from '../fxBus.ts'

const texCache = new Map<string, THREE.CanvasTexture>()

/** Chunky stinger text with a stacked "extrusion" for a 3D look, drawn once per text/color. */
function stingerTexture(text: string, color: string): THREE.CanvasTexture {
  const key = `${text}|${color}`
  const hit = texCache.get(key)
  if (hit) return hit
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 256
  const ctx = c.getContext('2d')!
  const size = text.length > 10 ? 112 : 136
  ctx.font = `900 ${size}px "Arial Black", Impact, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  for (let i = 12; i > 0; i--) {
    ctx.fillStyle = `rgba(20,10,40,${0.5 + i * 0.03})`
    ctx.fillText(text, 512 + i * 1.2, 128 + i * 1.6)
  }
  ctx.lineWidth = 16
  ctx.strokeStyle = '#140a28'
  ctx.strokeText(text, 512, 128)
  const g = ctx.createLinearGradient(0, 60, 0, 200)
  g.addColorStop(0, '#ffffff')
  g.addColorStop(0.45, color)
  g.addColorStop(1, color)
  ctx.fillStyle = g
  ctx.fillText(text, 512, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  texCache.set(key, t)
  return t
}

type Live = { sprite: THREE.Sprite; age: number; life: number }

export function Stingers({ bus, reducedMotion }: { bus: FxBus; reducedMotion: boolean }) {
  const group = useRef<THREE.Group>(null)
  const live = useRef<Live[]>([])

  useEffect(
    () =>
      bus.on((e) => {
        if (e.type !== 'stinger' || !group.current) return
        for (const l of live.current) l.age = Math.max(l.age, l.life - 0.15)
        const mat = new THREE.SpriteMaterial({ map: stingerTexture(e.text, e.color), transparent: true, depthTest: false, toneMapped: false })
        const sprite = new THREE.Sprite(mat)
        sprite.position.set(e.x, 6.5, e.z)
        sprite.renderOrder = 20
        sprite.scale.set(0.01, 0.01, 1)
        group.current.add(sprite)
        live.current.push({ sprite, age: 0, life: reducedMotion ? 1.1 : 1.6 })
      }),
    [bus, reducedMotion],
  )

  useFrame((_, dt) => {
    const keep: Live[] = []
    for (const l of live.current) {
      l.age += Math.min(dt, 0.05)
      const f = l.age / l.life
      if (f >= 1) {
        group.current?.remove(l.sprite)
        l.sprite.material.dispose()
        continue
      }
      // Pop in with overshoot, hold, then shrink away.
      const pop = l.age < 0.18 ? (l.age / 0.18) * 1.35 : l.age < 0.3 ? 1.35 - ((l.age - 0.18) / 0.12) * 0.35 : 1
      const out = f > 0.8 ? 1 - (f - 0.8) / 0.2 : 1
      const wobble = reducedMotion ? 0 : Math.sin(l.age * 18) * 0.04 * (1 - f)
      const base = 16
      l.sprite.scale.set(base * pop * (1 + wobble), (base / 4) * pop * (1 - wobble), 1)
      l.sprite.material.opacity = out
      l.sprite.position.y = 6.5 + l.age * 1.2
      keep.push(l)
    }
    live.current = keep
  })

  return <group ref={group} />
}

export function stingerColor(kind: string): string {
  return kind === 'td' || kind === 'fg' ? '#ffd84a' : kind === 'int' || kind === 'fumble' ? '#ff6b6b' : kind === 'sack' || kind === 'tackle' ? '#ff9f43' : '#7fd3ff'
}
