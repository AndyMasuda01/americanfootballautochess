import * as THREE from 'three'
import type { AthleteLook, TeamColors } from '../../data/athleteLooks.ts'
import type { AnimOutput } from './animState.ts'
import { getClips, LOOPING, type ClipName } from './clips.ts'
import { blobShadowTexture, loadFaceDecal, nameplateTexture } from './materials.ts'
import { buildChibi, type ChibiRig } from './rig.ts'

const FADE = 0.14
const HIT_GEO = new THREE.CylinderGeometry(0.8, 0.8, 1, 8)
const HIT_MAT = new THREE.MeshBasicMaterial()

export type ActorOptions = {
  look: AthleteLook
  team: TeamColors
  walkOn: boolean
  faceUrl?: string | null
  name?: string
  stars?: number
  tierColor?: string
  scale?: number
}

/** One chibi athlete: rig + mixer + shadow + nameplate. Driven imperatively every frame. */
export class AthleteActor {
  readonly object = new THREE.Group()
  readonly rig: ChibiRig
  private mixer: THREE.AnimationMixer
  private actions = new Map<ClipName, THREE.AnimationAction>()
  private current: ClipName | null = null
  private plate: THREE.Sprite | null = null
  private ring: THREE.Mesh
  private shadow: THREE.Mesh
  private disposed = false
  heading = 0

  constructor(opts: ActorOptions) {
    this.rig = buildChibi(opts.look, opts.team, opts.walkOn)
    const s = opts.scale ?? 1
    this.rig.root.scale.setScalar(s)
    this.object.add(this.rig.root)
    this.mixer = new THREE.AnimationMixer(this.rig.root)
    const clips = getClips(this.rig.bones.hips.position.y)
    for (const [name, clip] of clips) {
      const a = this.mixer.clipAction(clip)
      a.setLoop(LOOPING[name] ? THREE.LoopRepeat : THREE.LoopOnce, Infinity)
      a.clampWhenFinished = true
      this.actions.set(name, a)
    }
    this.play('idle', 1, null, true)

    const shadowMat = new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false })
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.2 * s, 2.2 * s), shadowMat)
    this.shadow.rotation.x = -Math.PI / 2
    this.shadow.position.y = 0.03
    this.shadow.raycast = () => {}
    this.object.add(this.shadow)

    const ringMat = new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.9, depthWrite: false })
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.95 * s, 1.2 * s, 32), ringMat)
    this.ring.rotation.x = -Math.PI / 2
    this.ring.position.y = 0.05
    this.ring.visible = false
    this.ring.raycast = () => {}
    this.object.add(this.ring)

    // Invisible meshes still raycast; this keeps hover/drag solid across gaps between body parts.
    const hit = new THREE.Mesh(HIT_GEO, HIT_MAT)
    hit.visible = false
    hit.scale.set(s, this.rig.height * s, s)
    hit.position.y = (this.rig.height * s) / 2
    this.object.add(hit)

    if (opts.name) this.setNameplate(opts.name, opts.stars ?? 1, opts.tierColor ?? '#9aa3ad')
    if (opts.faceUrl) {
      void loadFaceDecal(opts.faceUrl).then((tex) => {
        if (!tex || this.disposed) return
        const mat = this.rig.face.material as THREE.MeshBasicMaterial
        mat.map = tex
        mat.needsUpdate = true
      })
    }
  }

  setNameplate(name: string, stars: number, tierColor: string): void {
    if (this.plate) {
      this.object.remove(this.plate)
      this.plate.material.dispose()
    }
    const mat = new THREE.SpriteMaterial({ map: nameplateTexture(name, stars, tierColor), depthTest: false, transparent: true })
    this.plate = new THREE.Sprite(mat)
    this.plate.scale.set(2.9, 1.09, 1)
    this.plate.position.y = this.rig.height * this.rig.root.scale.y + 0.55
    this.plate.renderOrder = 10
    this.plate.raycast = () => {}
    this.object.add(this.plate)
  }

  showNameplate(on: boolean): void {
    if (this.plate) this.plate.visible = on
  }

  setHighlight(on: boolean, color = '#ffe066'): void {
    this.ring.visible = on
    ;(this.ring.material as THREE.MeshBasicMaterial).color.set(color)
  }

  setOutlines(on: boolean): void {
    this.rig.setOutlines(on)
  }

  setPosition(x: number, z: number, y = 0): void {
    this.object.position.set(x, y, z)
  }

  /** Face a world-space heading (radians, 0 = +X), smoothing turns. */
  faceToward(target: number, dt: number, rate = 12): void {
    let d = target - this.heading
    while (d > Math.PI) d -= Math.PI * 2
    while (d < -Math.PI) d += Math.PI * 2
    this.heading += d * Math.min(1, dt * rate)
    this.rig.root.rotation.y = this.heading
  }

  setHeading(h: number): void {
    this.heading = h
    this.rig.root.rotation.y = h
  }

  private play(clip: ClipName, timeScale: number, oneShotTime: number | null, instant = false): void {
    const next = this.actions.get(clip)
    if (!next) return
    if (this.current !== clip) {
      const prev = this.current ? this.actions.get(this.current) : null
      next.reset()
      next.enabled = true
      next.setEffectiveWeight(1)
      next.play()
      if (prev && !instant) prev.crossFadeTo(next, FADE, false)
      else if (prev) prev.stop()
      this.current = clip
    }
    next.timeScale = oneShotTime === null ? timeScale : 0
    if (oneShotTime !== null) next.time = Math.max(0, Math.min(next.getClip().duration, oneShotTime))
  }

  /** Apply a desired animation and advance the mixer. */
  update(anim: AnimOutput, dt: number): void {
    this.play(anim.clip, anim.timeScale, anim.oneShotTime)
    this.mixer.update(dt)
  }

  dispose(): void {
    this.disposed = true
    this.mixer.stopAllAction()
    this.rig.dispose()
    ;(this.shadow.material as THREE.Material).dispose()
    this.shadow.geometry.dispose()
    ;(this.ring.material as THREE.Material).dispose()
    this.ring.geometry.dispose()
    this.plate?.material.dispose()
  }
}
