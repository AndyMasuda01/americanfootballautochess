import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { BALL_RADII, groundClearance, LooseBall } from '../../../src/arena/ballPhysics.ts'

function run(ball: LooseBall, seconds: number, onStep?: (b: LooseBall) => void): void {
  for (let t = 0; t < seconds; t += 1 / 60) {
    ball.step(1 / 60)
    onStep?.(ball)
  }
}

describe('LooseBall', () => {
  it('clearance is the short radius lying flat and the long radius standing on a tip', () => {
    expect(groundClearance(new THREE.Quaternion())).toBeCloseTo(BALL_RADII.short, 5)
    const upright = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2)
    expect(groundClearance(upright)).toBeCloseTo(BALL_RADII.long, 5)
  })

  it('a spiked ball bounces, never sinks into the turf, and comes to rest lying flat', () => {
    const ball = new LooseBall()
    const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.4, -0.9))
    ball.launch(new THREE.Vector3(0, 2, 0), new THREE.Vector3(3, -12, 0), tilt, new THREE.Vector3(0, 0, 9), 42)
    let lowest = Infinity
    run(ball, 6, (b) => (lowest = Math.min(lowest, b.pos.y - groundClearance(b.quat))))
    expect(lowest).toBeGreaterThan(-1e-6)
    expect(ball.bounces).toBeGreaterThanOrEqual(1)
    expect(ball.resting).toBe(true)
    expect(ball.pos.y).toBeCloseTo(BALL_RADII.short, 3)
    expect(Math.abs(new THREE.Vector3(1, 0, 0).applyQuaternion(ball.quat).y)).toBeLessThan(0.01)
  })

  it('stops spinning once it settles on the ground', () => {
    const ball = new LooseBall()
    ball.launch(new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(8, 0, 2), new THREE.Quaternion(), new THREE.Vector3(30, 0, 0), 7)
    run(ball, 6)
    const before = ball.quat.clone()
    run(ball, 1)
    expect(ball.resting).toBe(true)
    expect(ball.quat.angleTo(before)).toBe(0)
    expect(ball.angVel.length()).toBe(0)
  })

  it('a dropped ball comes down under gravity and stays near where it landed', () => {
    const ball = new LooseBall()
    ball.launch(new THREE.Vector3(5, 4.5, -2), new THREE.Vector3(6, 2, 0), new THREE.Quaternion(), new THREE.Vector3(0, 0, -14), 3)
    run(ball, 8)
    expect(ball.resting).toBe(true)
    expect(ball.pos.x).toBeGreaterThan(5)
    expect(ball.pos.x).toBeLessThan(25)
  })

  it('a field goal stays on the side of the uprights it already took', () => {
    const half = 3.08
    const postX = 60
    const made = new LooseBall()
    made.launch(new THREE.Vector3(68, 1.2, 1), new THREE.Vector3(-18, 3, -10), new THREE.Quaternion(), new THREE.Vector3(4, 0, 12), 5, {
      minX: postX,
      minZ: -half,
      maxZ: half,
    })
    run(made, 3, (b) => {
      expect(b.pos.x).toBeGreaterThanOrEqual(postX - 1e-4)
      expect(b.pos.z).toBeGreaterThanOrEqual(-half - 1e-4)
      expect(b.pos.z).toBeLessThanOrEqual(half + 1e-4)
    })
    const miss = new LooseBall()
    miss.launch(new THREE.Vector3(68, 1.2, 6), new THREE.Vector3(-12, 2, -16), new THREE.Quaternion(), new THREE.Vector3(2, 0, 8), 11, {
      minX: postX,
      minZ: half,
      maxZ: 30,
    })
    run(miss, 3, (b) => {
      expect(b.pos.x).toBeGreaterThanOrEqual(postX - 1e-4)
      expect(b.pos.z).toBeGreaterThanOrEqual(half - 1e-4)
    })
  })

  it('is deterministic for a seed', () => {
    const make = () => {
      const b = new LooseBall()
      b.launch(new THREE.Vector3(0, 1, 0), new THREE.Vector3(4, -6, 1), new THREE.Quaternion(), new THREE.Vector3(2, 0, 5), 99)
      run(b, 3)
      return b.pos.toArray()
    }
    expect(make()).toEqual(make())
  })
})
