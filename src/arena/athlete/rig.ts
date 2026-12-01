import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { AthleteLook, BodyBuild, TeamColors } from '../../data/athleteLooks.ts'
import { faceTexture, helmetLogoTexture, numberTexture, outlineMaterial, toon, toonGradient } from './materials.ts'

/** Named pivots the code-authored clips animate. */
export const BONES = ['hips', 'spine', 'head', 'armL', 'armR', 'forearmL', 'forearmR', 'legL', 'legR', 'shinL', 'shinR'] as const
export type BoneName = (typeof BONES)[number]

type BuildDims = { width: number; torso: number; leg: number; arm: number; head: number; pads: number }

const DIMS: Record<BodyBuild, BuildDims> = {
  lineman: { width: 1.28, torso: 0.86, leg: 0.62, arm: 0.6, head: 0.6, pads: 1.25 },
  big: { width: 1.12, torso: 0.88, leg: 0.7, arm: 0.62, head: 0.6, pads: 1.15 },
  athlete: { width: 0.98, torso: 0.84, leg: 0.74, arm: 0.62, head: 0.62, pads: 1.05 },
  speedster: { width: 0.88, torso: 0.82, leg: 0.8, arm: 0.62, head: 0.62, pads: 0.95 },
  passer: { width: 0.94, torso: 0.84, leg: 0.74, arm: 0.64, head: 0.63, pads: 1.0 },
  kicker: { width: 0.86, torso: 0.8, leg: 0.76, arm: 0.6, head: 0.62, pads: 0.85 },
}

export type ChibiRig = {
  root: THREE.Group
  bones: Record<BoneName, THREE.Object3D>
  /** Head ball inside the helmet, carrying the painted face. */
  face: THREE.Mesh
  outlines: THREE.Mesh[]
  /** Palm anchors at the end of each forearm (for carrying the ball). */
  hands: { L: THREE.Object3D; R: THREE.Object3D }
  height: number
  setOutlines(visible: boolean): void
  dispose(): void
}

const geoCache = new Map<string, THREE.BufferGeometry>()
function geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geoCache.get(key)
  if (!g) {
    g = make()
    geoCache.set(key, g)
  }
  return g as T
}

function capsule(r: number, len: number) {
  return geo(`cap${r.toFixed(3)}_${len.toFixed(3)}`, () => new THREE.CapsuleGeometry(r, len, 4, 10))
}

function addOutline(mesh: THREE.Mesh, list: THREE.Mesh[], thickness = 1.08): void {
  const o = new THREE.Mesh(mesh.geometry, outlineMaterial())
  o.scale.setScalar(thickness)
  o.raycast = () => {}
  mesh.add(o)
  list.push(o)
}

function part(geometry: THREE.BufferGeometry, mat: THREE.Material, outlines: THREE.Mesh[], outline = true): THREE.Mesh {
  const m = new THREE.Mesh(geometry, mat)
  m.castShadow = false
  if (outline) addOutline(m, outlines)
  return m
}

/** Half-width of the helmet's face opening (azimuth from the front). */
const OPEN_AZ = Math.PI * 0.25
/** Polar angle (from the top) of the brow edge, and of the shell's bottom rim. */
const BROW = Math.PI * 0.4
const RIM = Math.PI * 0.88
/** The center stripe starts at the brow: angle from +X in the helmet's vertical XY plane. */
const HELMET_BROW_A = Math.PI / 2 - BROW

/**
 * Shell with a face opening: everything but the front wedge down to the rim, plus the wedge above the brow.
 * Segment steps match (0.04π tall, π/30 wide) so the two pieces share seam vertices.
 */
function helmetShell(r: number): THREE.BufferGeometry {
  const back = new THREE.SphereGeometry(r, 45, 22, Math.PI + OPEN_AZ, Math.PI * 2 - OPEN_AZ * 2, 0, RIM)
  const brow = new THREE.SphereGeometry(r, 15, 10, Math.PI - OPEN_AZ, OPEN_AZ * 2, 0, BROW)
  // Jaw guards close the lower corners of the opening.
  const jaw = Math.PI / 15
  const jawL = new THREE.SphereGeometry(r, 2, 4, Math.PI - OPEN_AZ, jaw, Math.PI * 0.72, RIM - Math.PI * 0.72)
  const jawR = new THREE.SphereGeometry(r, 2, 4, Math.PI + OPEN_AZ - jaw, jaw, Math.PI * 0.72, RIM - Math.PI * 0.72)
  const parts = [back, brow, jawL, jawR]
  const g = mergeGeometries(parts)!
  for (const p of parts) p.dispose()
  return g
}

/** Facemask: two bars that wrap around the face and sink into the jaw guards, joined by a center bar. */
function cageGeometry(r: number): THREE.BufferGeometry {
  const at = (theta: number, az: number, rr: number) => new THREE.Vector3(rr * Math.sin(theta) * Math.cos(az), rr * Math.cos(theta), rr * Math.sin(theta) * Math.sin(az))
  const tube = (pts: THREE.Vector3[]) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 4, r * 0.048, 6, false)
  const span = OPEN_AZ * 1.25
  const bar = (theta: number) => {
    const pts: THREE.Vector3[] = []
    for (let i = 0; i <= 8; i++) {
      const az = -span + (i / 8) * span * 2
      pts.push(at(theta, az, r * (1 + 0.16 * Math.cos((az / span) * (Math.PI / 2)))))
    }
    return tube(pts)
  }
  const center: THREE.Vector3[] = []
  for (let i = 0; i <= 6; i++) center.push(at(Math.PI * (0.63 + (i / 6) * 0.23), 0, r * 1.16))
  const parts = [bar(Math.PI * 0.7), bar(Math.PI * 0.81), tube(center)]
  const g = mergeGeometries(parts)!
  for (const p of parts) p.dispose()
  return g
}

/** Two decal planes, one on each side of the helmet. */
function logoPlanes(r: number): THREE.BufferGeometry {
  const planes = [1, -1].map((s) => {
    const p = new THREE.PlaneGeometry(r * 0.62, r * 0.62)
    if (s < 0) p.rotateY(Math.PI)
    p.translate(-r * 0.08, r * 0.04, s * r * 1.035)
    return p
  })
  const g = mergeGeometries(planes)!
  for (const p of planes) p.dispose()
  return g
}

const logoMats = new Map<string, THREE.MeshToonMaterial>()
function logoMaterial(fill: string, edge: string): THREE.MeshToonMaterial {
  const key = `${fill}|${edge}`
  let m = logoMats.get(key)
  if (!m) {
    m = new THREE.MeshToonMaterial({ map: helmetLogoTexture(fill, edge), gradientMap: toonGradient(), transparent: true, alphaTest: 0.5 })
    logoMats.set(key, m)
  }
  return m
}

let visorMat: THREE.MeshBasicMaterial | null = null
function visorMaterial(): THREE.MeshBasicMaterial {
  visorMat ??= new THREE.MeshBasicMaterial({ color: '#2a2150', transparent: true, opacity: 0.72 })
  return visorMat
}

function luminance(hex: string): number {
  const c = new THREE.Color(hex)
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
}

/** Whichever of `a` / `b` stands out more against `base`. */
function contrast(base: string, a: string, b: string): string {
  const l = luminance(base)
  return Math.abs(luminance(a) - l) >= Math.abs(luminance(b) - l) ? a : b
}

/**
 * Build a chibi football player from rigid parts. Faces +X, feet at y = 0. Hierarchy:
 * root > hips > { spine > { head, armL > forearmL, armR > forearmR }, legL > shinL, legR > shinR }.
 */
export function buildChibi(look: AthleteLook, team: TeamColors, walkOn: boolean): ChibiRig {
  const d = DIMS[look.build]
  const outlines: THREE.Mesh[] = []
  const jersey = toon(team.primary)
  const trim = toon(team.secondary)
  const pants = toon(team.pants)
  const helmet = toon(team.helmet)
  const skin = toon(look.skin)
  const sock = toon(team.primary)
  const cleat = toon('#1d1b24')
  const mask = toon('#e9e9ef')
  const glove = toon(walkOn ? '#d8d8d8' : team.accent)

  const root = new THREE.Group()
  root.name = 'athlete'

  const hips = new THREE.Group()
  hips.name = 'hips'
  const legTotal = d.leg * 2
  hips.position.y = legTotal
  root.add(hips)

  const pelvis = part(geo(`pelvis${d.width}`, () => new THREE.SphereGeometry(0.42 * d.width, 14, 10)), pants, outlines)
  pelvis.scale.set(0.85, 0.6, 1)
  hips.add(pelvis)

  // Spine + torso.
  const spine = new THREE.Group()
  spine.name = 'spine'
  spine.position.y = 0.12
  hips.add(spine)
  const torsoGeo = geo(`torso${d.width}_${d.torso}`, () => new THREE.CapsuleGeometry(0.4 * d.width, d.torso * 0.55, 6, 14))
  const torso = part(torsoGeo, jersey, outlines)
  torso.position.y = d.torso * 0.5
  torso.scale.set(0.82, 1, 1)
  spine.add(torso)

  const padsMesh = part(geo(`pads${d.pads}`, () => new THREE.SphereGeometry(0.5 * d.pads, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2)), jersey, outlines)
  padsMesh.position.y = d.torso * 0.86
  padsMesh.scale.set(0.95, 0.7, 1.25)
  spine.add(padsMesh)

  const stripeMat = trim
  const stripe = new THREE.Mesh(geo(`stripe${d.width}`, () => new THREE.TorusGeometry(0.36 * d.width, 0.035, 6, 20)), stripeMat)
  stripe.rotation.x = Math.PI / 2
  stripe.position.y = d.torso * 0.18
  stripe.scale.set(0.84, 1, 1)
  spine.add(stripe)

  // Jersey numbers on chest and back.
  const numTex = numberTexture(look.number, team.secondary, '#141018')
  const numMat = new THREE.MeshBasicMaterial({ map: numTex, transparent: true, depthWrite: false })
  const numGeo = geo('numPlane', () => new THREE.PlaneGeometry(0.5, 0.5))
  const back = new THREE.Mesh(numGeo, numMat)
  back.position.set(-0.34 * d.width, d.torso * 0.5, 0)
  back.rotation.y = -Math.PI / 2
  spine.add(back)
  const front = new THREE.Mesh(numGeo, numMat)
  front.position.set(0.34 * d.width, d.torso * 0.5, 0)
  front.rotation.y = Math.PI / 2
  front.scale.setScalar(0.7)
  spine.add(front)

  // Head + helmet, built around the shell center (front = +X): a face on a head ball, the shell with its face
  // opening, a dark lining, the cage, the center stripe and a team star on each side.
  const head = new THREE.Group()
  head.name = 'head'
  head.position.y = d.torso + 0.32
  spine.add(head)
  const hr = d.head * look.headScale
  const k = hr.toFixed(3)
  const helm = new THREE.Group()
  helm.position.y = hr * 0.75
  helm.scale.set(1.02, 0.95, 0.98)
  head.add(helm)

  const faceMat = new THREE.MeshBasicMaterial({ map: faceTexture(look, walkOn), color: '#eeeeee' })
  const face = new THREE.Mesh(geo(`headball${k}`, () => new THREE.SphereGeometry(hr * 0.88, 40, 24)), faceMat)
  helm.add(face)

  const shellGeo = geo(`shell${k}`, () => helmetShell(hr))
  helm.add(part(shellGeo, helmet, outlines))
  const lining = new THREE.Mesh(shellGeo, outlineMaterial())
  lining.scale.setScalar(0.985)
  helm.add(lining)
  helm.add(new THREE.Mesh(geo(`cage${k}`, () => cageGeometry(hr)), mask))

  const stripeColor = contrast(team.helmet, team.primary, team.secondary)
  const crown = new THREE.Mesh(geo(`hstripe${k}`, () => new THREE.TorusGeometry(hr, hr * 0.06, 6, 40, Math.PI * 1.2)), toon(stripeColor))
  crown.rotation.z = HELMET_BROW_A
  crown.scale.z = 2.2
  helm.add(crown)

  const dark = luminance(team.helmet) < 0.45
  helm.add(new THREE.Mesh(geo(`logos${k}`, () => logoPlanes(hr)), logoMaterial(dark ? team.accent : team.primary, dark ? '#ffffff' : '#15121f')))

  if (look.visor && !walkOn) {
    const visor = new THREE.Mesh(
      geo(`visor${k}`, () => new THREE.SphereGeometry(hr * 0.97, 15, 4, Math.PI - OPEN_AZ, OPEN_AZ * 2, BROW, Math.PI * 0.16)),
      visorMaterial(),
    )
    helm.add(visor)
  }

  // Arms.
  const bones: Partial<Record<BoneName, THREE.Object3D>> = { hips, spine, head }
  const hands = { L: new THREE.Object3D(), R: new THREE.Object3D() }
  for (const side of [1, -1] as const) {
    const n = side === 1 ? 'L' : 'R'
    const arm = new THREE.Group()
    arm.name = `arm${n}`
    arm.position.set(0, d.torso * 0.78, side * 0.48 * d.width)
    spine.add(arm)
    const upper = part(capsule(0.15, d.arm * 0.45), look.sleeves ? jersey : skin, outlines)
    upper.position.y = -d.arm * 0.32
    arm.add(upper)
    const fore = new THREE.Group()
    fore.name = `forearm${n}`
    fore.position.y = -d.arm * 0.64
    arm.add(fore)
    const lower = part(capsule(0.13, d.arm * 0.4), skin, outlines)
    lower.position.y = -d.arm * 0.28
    fore.add(lower)
    const hand = part(geo('hand', () => new THREE.SphereGeometry(0.16, 10, 8)), glove, outlines)
    hand.position.y = -d.arm * 0.6
    fore.add(hand)
    hands[n].position.y = -d.arm * 0.6
    fore.add(hands[n])
    bones[`arm${n}` as BoneName] = arm
    bones[`forearm${n}` as BoneName] = fore

    // Legs.
    const leg = new THREE.Group()
    leg.name = `leg${n}`
    leg.position.set(0, -0.04, side * 0.2 * d.width)
    hips.add(leg)
    const thigh = part(capsule(0.19 * Math.max(1, d.width * 0.9), d.leg * 0.55), pants, outlines)
    thigh.position.y = -d.leg * 0.48
    leg.add(thigh)
    const shin = new THREE.Group()
    shin.name = `shin${n}`
    shin.position.y = -d.leg
    leg.add(shin)
    const calf = part(capsule(0.15, d.leg * 0.5), sock, outlines)
    calf.position.y = -d.leg * 0.45
    shin.add(calf)
    const boot = part(geo('cleat', () => new THREE.BoxGeometry(0.42, 0.18, 0.24)), cleat, outlines)
    boot.position.set(0.08, -d.leg * 0.92, 0)
    shin.add(boot)
    bones[`leg${n}` as BoneName] = leg
    bones[`shin${n}` as BoneName] = shin
  }

  const height = legTotal + 0.12 + d.torso + 0.32 + hr * 1.7
  return {
    root,
    bones: bones as Record<BoneName, THREE.Object3D>,
    face,
    outlines,
    hands,
    height,
    setOutlines(visible: boolean) {
      for (const o of outlines) o.visible = visible
    },
    dispose() {
      numMat.dispose()
      faceMat.dispose()
    },
  }
}
