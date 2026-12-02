import { describe, expect, it } from 'vitest'
import { goalFraming } from '../../../src/arena/CameraRig.tsx'
import { FIELD_CENTER_Y, GOAL_POST } from '../../../src/sim/field.ts'
import { fieldToWorld } from '../../../src/arena/coords.ts'

function degrees(a: number[], b: number[]): number {
  const dot = a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!
  const la = Math.hypot(a[0]!, a[1]!, a[2]!)
  const lb = Math.hypot(b[0]!, b[1]!, b[2]!)
  return (Math.acos(Math.min(1, Math.max(-1, dot / (la * lb)))) * 180) / Math.PI
}

describe('made kick replay camera', () => {
  it('sits behind the far uprights and keeps both posts inside the frame', () => {
    const [px, pz] = fieldToWorld(GOAL_POST.x, FIELD_CENTER_Y)
    for (const side of [1, -1] as const) {
      const g = goalFraming(side)
      expect(g.look).toEqual([px, GOAL_POST.crossbar, pz])
      expect(g.pos[0]).toBeGreaterThan(px + 8)
      expect(g.pos[1]).toBeGreaterThan(GOAL_POST.crossbar)
      expect(g.pos[1]).toBeLessThan(GOAL_POST.crossbar + 4)
      expect(Math.sign(g.pos[2] - pz)).toBe(side)
      const aim = [g.look[0] - g.pos[0], g.look[1] - g.pos[1], g.look[2] - g.pos[2]]
      for (const z of [pz - GOAL_POST.halfWidth, pz + GOAL_POST.halfWidth]) {
        const toPost = [px - g.pos[0], GOAL_POST.crossbar - g.pos[1], z - g.pos[2]]
        expect(degrees(aim, toPost)).toBeLessThan(g.fov / 2 - 8)
      }
    }
  })
})
