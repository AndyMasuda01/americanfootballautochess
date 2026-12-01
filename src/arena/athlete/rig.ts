import * as THREE from 'three'
import type { AthleteLook, BodyBuild, TeamColors } from '../../data/athleteLooks.ts'
import { numberTexture, outlineMaterial, proceduralFace, toon } from './materials.ts'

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
  /** Face plane: swap its map for an AI decal when one loads. */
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

  // Head + helmet.
  const head = new THREE.Group()
  head.name = 'head'
  head.position.y = d.torso + 0.32
  spine.add(head)
  const hr = d.head * look.headScale
  const shell = part(geo(`helmet${hr.toFixed(3)}`, () => new THREE.SphereGeometry(hr, 22, 16)), helmet, outlines, true)
  shell.position.y = hr * 0.75
  shell.scale.set(1.02, 0.95, 0.98)
  head.add(shell)
  const helmetStripe = new THREE.Mesh(geo(`hstripe${hr.toFixed(3)}`, () => new THREE.TorusGeometry(hr * 0.99, hr * 0.07, 6, 28, Math.PI)), toon(team.primary === team.helmet ? team.secondary : team.primary))
  helmetStripe.rotation.set(0, Math.PI / 2, Math.PI / 2)
  helmetStripe.rotation.order = 'YXZ'
  helmetStripe.position.y = hr * 0.75
  head.add(helmetStripe)

  const faceTex = proceduralFace(look, walkOn)
  const faceMat = new THREE.MeshBasicMaterial({ map: faceTex, transparent: true })
  const face = new THREE.Mesh(geo(`face${hr.toFixed(3)}`, () => new THREE.CircleGeometry(hr * 0.62, 24)), faceMat)
  face.position.set(hr * 0.86, hr * 0.62, 0)
  face.rotation.y = Math.PI / 2
  head.add(face)
  const faceBack = new THREE.Mesh(face.geometry, skin)
  faceBack.position.set(hr * 0.84, hr * 0.62, 0)
  faceBack.rotation.y = Math.PI / 2
  head.add(faceBack)

  // Facemask: three bars across the face.
  const barGeo = geo(`bar${hr.toFixed(3)}`, () => new THREE.TorusGeometry(hr * 0.62, hr * 0.035, 5, 18, Math.PI * 0.95))
  for (let i = 0; i < 2; i++) {
    const bar = new THREE.Mesh(barGeo, mask)
    bar.rotation.set(Math.PI / 2, 0, Math.PI / 2 + Math.PI * 0.025)
    bar.position.set(hr * 0.98, hr * (0.42 - i * 0.2), 0)
    bar.scale.set(1, 1, 0.4)
    head.add(bar)
  }
  const vbar = new THREE.Mesh(geo(`vbar${hr.toFixed(3)}`, () => new THREE.CylinderGeometry(hr * 0.035, hr * 0.035, hr * 0.5, 6)), mask)
  vbar.position.set(hr * 1.04, hr * 0.32, 0)
  head.add(vbar)
  if (look.visor && !walkOn) {
    const visor = new THREE.Mesh(
      geo(`visor${hr.toFixed(3)}`, () => new THREE.SphereGeometry(hr * 1.005, 18, 8, -Math.PI * 0.32, Math.PI * 0.64, Math.PI * 0.32, Math.PI * 0.2)),
      new THREE.MeshBasicMaterial({ color: '#3b2b6e', transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    )
    visor.position.y = hr * 0.75
    visor.rotation.y = Math.PI / 2
    head.add(visor)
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
