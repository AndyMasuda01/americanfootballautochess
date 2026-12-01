import * as THREE from 'three'

/** Football semi-axes (world units): long axis is local X. Matches the ball mesh scale in CombatDirector. */
export const BALL_RADII = { long: 0.42, short: 0.26 } as const

const GRAVITY = 20
const SUBSTEP = 1 / 120
const RESTITUTION = 0.42
const BOUNCE_KEEP = 0.68
const GROUND_FRICTION = 3.2
const SPIN_DAMPING = 3.5
const SETTLE_RATE = 7

const X = new THREE.Vector3(1, 0, 0)
const Y = new THREE.Vector3(0, 1, 0)
const Z = new THREE.Vector3(0, 0, 1)
const tmpAxis = new THREE.Vector3()
const tmpQ = new THREE.Quaternion()
const flatQ = new THREE.Quaternion()

/** Distance from the ball's center to its lowest point for the current orientation (support of a spheroid). */
export function groundClearance(q: THREE.Quaternion): number {
  const ax = tmpAxis.copy(X).applyQuaternion(q).y
  const ay = tmpAxis.copy(Y).applyQuaternion(q).y
  const az = tmpAxis.copy(Z).applyQuaternion(q).y
  const l = BALL_RADII.long
  const s = BALL_RADII.short
  return Math.sqrt(ax * ax * l * l + (ay * ay + az * az) * s * s)
}

/**
 * A loose football after the sim lets go of it (incompletions, fumbles, spikes, field goals). Bounces with the
 * erratic hop of a prolate ball, then slides, settles flat on its side and comes to rest. Deterministic per seed.
 */
/** Keeps a field-goal ball on the side of the uprights it already took, in world space. */
export type BallLane = { minX: number; minZ: number; maxZ: number }

export class LooseBall {
  readonly pos = new THREE.Vector3()
  readonly vel = new THREE.Vector3()
  readonly quat = new THREE.Quaternion()
  /** World-space angular velocity (radians/s). */
  readonly angVel = new THREE.Vector3()
  resting = false
  bounces = 0
  private seed = 1
  private acc = 0
  private lane: BallLane | null = null

  launch(pos: THREE.Vector3, vel: THREE.Vector3, quat: THREE.Quaternion, angVel: THREE.Vector3, seed: number, lane: BallLane | null = null): void {
    this.pos.copy(pos)
    this.vel.copy(vel)
    this.quat.copy(quat).normalize()
    this.angVel.copy(angVel)
    this.resting = false
    this.bounces = 0
    this.lane = lane
    this.seed = (Math.abs(Math.floor(seed)) % 2147483646) + 1
    this.acc = 0
    const lift = groundClearance(this.quat) - this.pos.y
    if (lift > 0) this.pos.y += lift
  }

  step(dt: number): void {
    if (this.resting || dt <= 0) return
    this.acc += Math.min(dt, 0.25)
    while (this.acc >= SUBSTEP && !this.resting) {
      this.acc -= SUBSTEP
      this.substep(SUBSTEP)
    }
  }

  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647
    return (this.seed - 1) / 2147483646
  }

  private substep(h: number): void {
    this.vel.y -= GRAVITY * h
    this.pos.addScaledVector(this.vel, h)
    this.holdLane()
    const w = this.angVel.length()
    if (w > 1e-5) {
      tmpQ.setFromAxisAngle(tmpAxis.copy(this.angVel).divideScalar(w), w * h)
      this.quat.premultiply(tmpQ).normalize()
    }

    const clearance = groundClearance(this.quat)
    const penetration = clearance - this.pos.y
    if (penetration < 0) return
    this.pos.y = clearance

    if (this.vel.y < -1.6) {
      // A football's bounce depends on which part lands: kick it off at an unpredictable angle with fresh tumble.
      const impact = -this.vel.y
      this.vel.y = impact * RESTITUTION
      const yaw = (this.rand() - 0.5) * 0.9
      const c = Math.cos(yaw)
      const s = Math.sin(yaw)
      const vx = this.vel.x * c - this.vel.z * s
      const vz = this.vel.x * s + this.vel.z * c
      this.vel.x = vx * BOUNCE_KEEP
      this.vel.z = vz * BOUNCE_KEEP
      const spin = impact * (0.9 + this.rand() * 1.1)
      this.angVel.set((this.rand() - 0.5) * spin, (this.rand() - 0.5) * spin * 0.6, (this.rand() - 0.5) * spin * 2)
      this.bounces++
      return
    }

    // Sliding on the turf: friction, spin damping, and the ball rocks down onto its side (yaw kept).
    this.vel.y = Math.max(0, this.vel.y)
    const f = Math.exp(-GROUND_FRICTION * h)
    this.vel.x *= f
    this.vel.z *= f
    this.angVel.multiplyScalar(Math.exp(-SPIN_DAMPING * h))
    const long = tmpAxis.copy(X).applyQuaternion(this.quat)
    flatQ.setFromAxisAngle(Y, Math.atan2(-long.z, long.x))
    this.quat.slerp(flatQ, Math.min(1, SETTLE_RATE * h))
    this.pos.y = groundClearance(this.quat)

    const speed = Math.hypot(this.vel.x, this.vel.z)
    if (speed < 0.12 && this.angVel.length() < 0.25 && Math.abs(this.pos.y - BALL_RADII.short) < 0.01) {
      this.vel.set(0, 0, 0)
      this.angVel.set(0, 0, 0)
      this.quat.copy(flatQ)
      this.pos.y = BALL_RADII.short
      this.resting = true
    }
  }

  /** A kick that already passed the uprights stays on that side of them. */
  private holdLane(): void {
    const lane = this.lane
    if (!lane) return
    if (this.pos.x < lane.minX) {
      this.pos.x = lane.minX
      if (this.vel.x < 0) this.vel.x = 0
    }
    if (this.pos.z < lane.minZ) {
      this.pos.z = lane.minZ
      if (this.vel.z < 0) this.vel.z = 0
    }
    if (this.pos.z > lane.maxZ) {
      this.pos.z = lane.maxZ
      if (this.vel.z > 0) this.vel.z = 0
    }
  }
}
