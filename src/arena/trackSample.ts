import type { BallKey, TrackKey } from '../sim/types.ts'

function findSegment<T extends { t: number }>(keys: T[], t: number): number {
  let lo = 0
  let hi = keys.length - 1
  if (t <= keys[0]!.t) return 0
  if (t >= keys[hi]!.t) return hi - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (keys[mid]!.t <= t) lo = mid
    else hi = mid
  }
  return lo
}

function catmull(p0: number, p1: number, p2: number, p3: number, u: number): number {
  const u2 = u * u
  const u3 = u2 * u
  return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3)
}

/** Smooth position on a track (Catmull-Rom through the sampled keys), clamped at both ends. */
export function sampleTrack(keys: TrackKey[] | undefined, t: number): { x: number; y: number } {
  if (!keys || keys.length === 0) return { x: 0, y: 0 }
  if (keys.length === 1 || t <= keys[0]!.t) return { x: keys[0]!.x, y: keys[0]!.y }
  const last = keys[keys.length - 1]!
  if (t >= last.t) return { x: last.x, y: last.y }
  const i = findSegment(keys, t)
  const k1 = keys[i]!
  const k2 = keys[i + 1]!
  const k0 = keys[i - 1] ?? k1
  const k3 = keys[i + 2] ?? k2
  const span = k2.t - k1.t
  const u = span > 0 ? (t - k1.t) / span : 0
  return { x: catmull(k0.x, k1.x, k2.x, k3.x, u), y: catmull(k0.y, k1.y, k2.y, k3.y, u) }
}

/** Velocity (yards/s) by central difference. */
export function trackVelocity(keys: TrackKey[] | undefined, t: number, h = 0.05): { vx: number; vy: number; speed: number } {
  const a = sampleTrack(keys, t - h)
  const b = sampleTrack(keys, t + h)
  const vx = (b.x - a.x) / (2 * h)
  const vy = (b.y - a.y) / (2 * h)
  return { vx, vy, speed: Math.hypot(vx, vy) }
}

/**
 * Ball state. A key with a holder means "possessed from here on" (the renderer puts it in that athlete's hands);
 * keys without a holder are flight samples to interpolate.
 */
export function sampleBall(keys: BallKey[], t: number): { x: number; y: number; z: number; holder: string | null } {
  if (keys.length === 0) return { x: 0, y: 0, z: 0, holder: null }
  if (t <= keys[0]!.t) return { ...keys[0]! }
  const holder = ballHolder(keys, t)
  const last = keys[keys.length - 1]!
  if (t >= last.t) return { ...last, holder }
  const i = findSegment(keys, t)
  const a = keys[i]!
  const b = keys[i + 1]!
  if (holder) return { x: a.x, y: a.y, z: a.z, holder }
  const span = b.t - a.t
  const u = span > 0 ? (t - a.t) / span : 0
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u, holder: null }
}

/** Loose-ball velocity in field units/s (x, y across, z up) by backward difference, clamped to the last key. */
export function ballVelocity(keys: BallKey[], t: number, h = 0.03): { vx: number; vy: number; vz: number } {
  if (keys.length < 2) return { vx: 0, vy: 0, vz: 0 }
  const tt = Math.min(t, keys[keys.length - 1]!.t)
  const a = sampleBall(keys, tt - h)
  const b = sampleBall(keys, tt)
  return { vx: (b.x - a.x) / h, vy: (b.y - a.y) / h, vz: (b.z - a.z) / h }
}

/** Who holds the ball at time t (the last key at or before t with a holder that is still current). */
export function ballHolder(keys: BallKey[], t: number): string | null {
  let holder: string | null = null
  for (const k of keys) {
    if (k.t > t) break
    holder = k.holder
  }
  return holder
}
