import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { FIELD_WIDTH } from '../sim/field.ts'

const NEUTRAL_FANS = ['#ffb830', '#f2f2f2', '#2a2a33', '#ff7a59', '#8a8fa0']
const HOME_SHARE = 0.55
const AWAY_SHARE = 0.35

type StandSpec = { x: number; z: number; len: number; rotY: number; rows: number }

const STANDS: StandSpec[] = [
  { x: 0, z: -(FIELD_WIDTH / 2 + 14), len: 120, rotY: 0, rows: 9 },
  { x: 0, z: FIELD_WIDTH / 2 + 14, len: 120, rotY: Math.PI, rows: 9 },
  { x: 74, z: 0, len: 70, rotY: -Math.PI / 2, rows: 7 },
  { x: -74, z: 0, len: 70, rotY: Math.PI / 2, rows: 7 },
]

const crowdVertex = /* glsl */ `
  uniform float uTime;
  uniform float uExcite;
  attribute float aSeed;
  attribute vec3 aColor;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    vec3 p = position;
    float wave = sin(uTime * (2.0 + aSeed * 3.0) + aSeed * 40.0);
    float jump = max(0.0, wave) * (0.08 + uExcite * 0.9);
    vec4 world = instanceMatrix * vec4(p, 1.0);
    world.y += jump;
    gl_Position = projectionMatrix * modelViewMatrix * world;
  }
`
const crowdFragment = /* glsl */ `
  varying vec3 vColor;
  uniform float uExcite;
  void main() {
    gl_FragColor = vec4(vColor * (0.75 + uExcite * 0.35), 1.0);
  }
`

type CrowdProps = { density: number; excite: React.MutableRefObject<number>; homeFans: string[]; awayFans: string[] }

function Crowd({ density, excite, homeFans, awayFans }: CrowdProps) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const { count, matrices, colors, picks, seeds } = useMemo(() => {
    const mats: THREE.Matrix4[] = []
    const pks: number[] = []
    const sds: number[] = []
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    let seed = 1
    const rnd = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (const s of STANDS) {
      const perRow = Math.floor((s.len / 1.4) * density)
      for (let r = 0; r < s.rows; r++) {
        for (let i = 0; i < perRow; i++) {
          if (rnd() < 0.12) continue
          const along = (i / perRow - 0.5) * s.len + (rnd() - 0.5) * 0.6
          const out = r * 1.6 + 1.5
          const local = new THREE.Vector3(along, 1.2 + r * 1.15, -out)
          local.applyAxisAngle(new THREE.Vector3(0, 1, 0), s.rotY)
          q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.rotY)
          m.compose(new THREE.Vector3(s.x + local.x, local.y, s.z + local.z), q, new THREE.Vector3(1, 1, 1))
          mats.push(m.clone())
          pks.push(rnd())
          sds.push(rnd())
        }
      }
    }
    return { count: mats.length, matrices: mats, colors: new Float32Array(mats.length * 3), picks: new Float32Array(pks), seeds: new Float32Array(sds) }
  }, [density])

  const geometry = useMemo(() => {
    const g = new THREE.BoxGeometry(0.7, 1.1, 0.5)
    g.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3))
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1))
    return g
  }, [colors, seeds])
  const material = useMemo(
    () => new THREE.ShaderMaterial({ vertexShader: crowdVertex, fragmentShader: crowdFragment, uniforms: { uTime: { value: 0 }, uExcite: { value: 0 } } }),
    [],
  )

  useEffect(() => {
    const im = mesh.current
    if (!im) return
    matrices.forEach((m, i) => im.setMatrixAt(i, m))
    im.instanceMatrix.needsUpdate = true
  }, [matrices])

  // Recolor in place when the matchup changes; positions and seeds stay put.
  useEffect(() => {
    const color = new THREE.Color()
    picks.forEach((p, i) => {
      const [set, u] = p < HOME_SHARE ? [homeFans, p / HOME_SHARE] : p < HOME_SHARE + AWAY_SHARE ? [awayFans, (p - HOME_SHARE) / AWAY_SHARE] : [NEUTRAL_FANS, (p - HOME_SHARE - AWAY_SHARE) / (1 - HOME_SHARE - AWAY_SHARE)]
      color.set(set[Math.min(set.length - 1, Math.floor(u * set.length))]!)
      colors.set([color.r, color.g, color.b], i * 3)
    })
    const attr = geometry.getAttribute('aColor') as THREE.InstancedBufferAttribute
    attr.needsUpdate = true
  }, [picks, colors, geometry, homeFans, awayFans])

  useFrame((_, dt) => {
    material.uniforms.uTime!.value += dt
    const u = material.uniforms.uExcite!
    u.value += (excite.current - u.value) * Math.min(1, dt * 4)
  })

  return <instancedMesh ref={mesh} args={[geometry, material, count]} frustumCulled={false} />
}

function Stands() {
  return (
    <group>
      {STANDS.map((s, i) => (
        <group key={i} position={[s.x, 0, s.z]} rotation-y={s.rotY}>
          {Array.from({ length: s.rows }, (_, r) => (
            <mesh key={r} position={[0, 0.4 + r * 1.15, -(r * 1.6 + 1.5)]}>
              <boxGeometry args={[s.len, 0.8 + r * 0.02, 1.6]} />
              <meshLambertMaterial color={r % 2 ? '#3b3850' : '#45425c'} />
            </mesh>
          ))}
          <mesh position={[0, 1.2, -0.3]}>
            <boxGeometry args={[s.len, 2.4, 0.4]} />
            <meshLambertMaterial color="#1f1b33" />
          </mesh>
        </group>
      ))}
    </group>
  )
}

const LAMP_BASE = new THREE.Color('#fff8dc')

function LightTowers({ excite }: { excite: React.MutableRefObject<number> }) {
  const spots: [number, number][] = [
    [-55, -48],
    [55, -48],
    [-55, 48],
    [55, 48],
  ]
  const lamp = useMemo(() => new THREE.MeshBasicMaterial({ color: '#fff8dc', toneMapped: false }), [])
  const flare = useMemo(() => new THREE.MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.25, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }), [])
  const glow = useRef(0)
  // Lamps run hot (bloom picks them up) and flare when the crowd erupts.
  useFrame((state, dt) => {
    glow.current += (excite.current - glow.current) * Math.min(1, dt * 5)
    const hot = glow.current > 0.8 ? 0.35 * Math.max(0, Math.sin(state.clock.elapsedTime * 18)) : 0
    lamp.color.copy(LAMP_BASE).multiplyScalar(1.2 + glow.current * 1.6 + hot)
    flare.opacity = 0.15 + glow.current * 0.45 + hot * 0.5
  })
  return (
    <group>
      {spots.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 14, 0]}>
            <cylinderGeometry args={[0.35, 0.6, 28, 8]} />
            <meshLambertMaterial color="#6d6a7c" />
          </mesh>
          <mesh position={[0, 29, 0]} rotation-y={Math.atan2(-x, -z)} material={lamp}>
            <boxGeometry args={[7, 3.4, 0.6]} />
          </mesh>
          <mesh position={[0, 29, 0]} material={flare}>
            <sphereGeometry args={[6, 12, 8]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

export type ScoreboardData = { home: string; away: string; homeColor: string; awayColor: string; homeScore: number; awayScore: number; down: string; clock: string }

function Scoreboard({ data }: { data: ScoreboardData }) {
  const { texture, canvas } = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 256
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return { texture: t, canvas: c }
  }, [])
  useEffect(() => {
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#0d0b18'
    ctx.fillRect(0, 0, 512, 256)
    ctx.strokeStyle = '#ffb830'
    ctx.lineWidth = 8
    ctx.strokeRect(6, 6, 500, 244)
    ctx.textAlign = 'center'
    ctx.font = '800 34px "Trebuchet MS", sans-serif'
    ctx.fillStyle = data.homeColor
    ctx.fillText(data.home.slice(0, 12), 130, 60)
    ctx.fillStyle = data.awayColor
    ctx.fillText(data.away.slice(0, 12), 382, 60)
    ctx.font = '900 96px "Arial Black", sans-serif'
    ctx.fillStyle = '#ffffff'
    ctx.fillText(String(data.homeScore), 130, 160)
    ctx.fillText(String(data.awayScore), 382, 160)
    ctx.font = '700 30px "Trebuchet MS", sans-serif'
    ctx.fillStyle = '#ffe14a'
    ctx.fillText(data.down, 256, 225)
    ctx.fillStyle = '#cfcfe0'
    ctx.fillText(data.clock, 256, 110)
    texture.needsUpdate = true
  }, [data, canvas, texture])
  return (
    <group position={[91, 22, 0]} rotation-y={-Math.PI / 2}>
      <mesh>
        <planeGeometry args={[24, 12]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <mesh position={[0, -14, -0.5]}>
        <boxGeometry args={[1.4, 18, 1.4]} />
        <meshLambertMaterial color="#4a4760" />
      </mesh>
    </group>
  )
}

type StadiumProps = { crowdDensity: number; excite: React.MutableRefObject<number>; scoreboard: ScoreboardData; homeFans: string[]; awayFans?: string[] }

export function Stadium({ crowdDensity, excite, scoreboard, homeFans, awayFans = NEUTRAL_FANS }: StadiumProps) {
  return (
    <group>
      <Stands />
      {crowdDensity > 0 && <Crowd density={crowdDensity} excite={excite} homeFans={homeFans} awayFans={awayFans} />}
      <LightTowers excite={excite} />
      <Scoreboard data={scoreboard} />
    </group>
  )
}
