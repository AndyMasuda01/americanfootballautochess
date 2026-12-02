import { clampToField, dist } from './field.ts'
import type { BallKey, TrackKey } from './types.ts'

export type Vec = { x: number; y: number }
export type MotionFn = (t: number) => Vec

/** Constant-speed walk along waypoints starting at `startT`; holds at the first point before and the last point after. */
export function polyline(points: Vec[], speed: number, startT = 0): { at: MotionFn; endT: number; times: number[] } {
  const times = [startT]
  for (let i = 1; i < points.length; i++) {
    times.push(times[i - 1]! + dist(points[i - 1]!.x, points[i - 1]!.y, points[i]!.x, points[i]!.y) / Math.max(0.1, speed))
  }
  const at: MotionFn = (t) => {
    if (t <= times[0]! || points.length === 1) return points[0]!
    for (let i = 1; i < points.length; i++) {
      if (t <= times[i]!) {
        const span = times[i]! - times[i - 1]!
        const f = span <= 0 ? 1 : (t - times[i - 1]!) / span
        const a = points[i - 1]!
        const b = points[i]!
        return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }
      }
    }
    return points.at(-1)!
  }
  return { at, endT: times.at(-1)!, times }
}

/** Piecewise motion: use `fns[i]` from `starts[i]` until the next start. */
export function sequence(parts: { from: number; fn: MotionFn }[]): MotionFn {
  const sorted = [...parts].sort((a, b) => a.from - b.from)
  return (t) => {
    let fn = sorted[0]!.fn
    for (const p of sorted) if (t >= p.from) fn = p.fn
    return fn(t)
  }
}

export function lerpVec(a: Vec, b: Vec, f: number): Vec {
  const k = Math.max(0, Math.min(1, f))
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }
}

/** Move from `from` toward `to` at `speed`, arriving no earlier than distance allows; holds at `to` afterward. */
export function moveTo(from: Vec, to: Vec, speed: number, startT: number): { at: MotionFn; endT: number } {
  const p = polyline([from, to], speed, startT)
  return { at: p.at, endT: p.endT }
}

/** Ease between two points over a fixed time window (used to make a tackler meet the carrier exactly). */
export function easeBetween(from: Vec, to: Vec, t0: number, t1: number): MotionFn {
  return (t) => {
    if (t <= t0) return from
    if (t >= t1) return to
    const f = (t - t0) / (t1 - t0)
    const s = f * f * (3 - 2 * f)
    return lerpVec(from, to, s)
  }
}

export function sampleTrack(fn: MotionFn, endT: number, dt = 0.15): TrackKey[] {
  const keys: TrackKey[] = []
  const steps = Math.max(1, Math.ceil(endT / dt))
  for (let i = 0; i <= steps; i++) {
    const t = Math.min(endT, i * dt)
    const p = clampToField(fn(t).x, fn(t).y)
    keys.push({ t: round3(t), x: round3(p.x), y: round3(p.y) })
  }
  return keys
}

/** Interpolate a sampled track (linear). */
export function positionOnTrack(track: TrackKey[], t: number): Vec {
  if (track.length === 0) return { x: 0, y: 0 }
  if (t <= track[0]!.t) return { x: track[0]!.x, y: track[0]!.y }
  for (let i = 1; i < track.length; i++) {
    const b = track[i]!
    if (t <= b.t) {
      const a = track[i - 1]!
      const f = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t)
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }
    }
  }
  const last = track.at(-1)!
  return { x: last.x, y: last.y }
}

/** Ball flight samples with a parabolic height arc. */
export function ballFlight(from: Vec, to: Vec, t0: number, t1: number, peak: number, z0 = 1.6, z1 = 1.4, samples = 10): BallKey[] {
  const out: BallKey[] = []
  for (let i = 0; i <= samples; i++) {
    const f = i / samples
    const t = t0 + (t1 - t0) * f
    const base = z0 + (z1 - z0) * f
    out.push({
      t: round3(t),
      x: round3(from.x + (to.x - from.x) * f),
      y: round3(from.y + (to.y - from.y) * f),
      z: round3(base + 4 * peak * f * (1 - f)),
      holder: null,
    })
  }
  return out
}

export function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

/** Chase simulation: pursuer heads toward target (with lead) each step. */
export function pursue(start: Vec, startT: number, endT: number, speed: number, target: MotionFn, lead = 0.25, stopDist = 0.9): MotionFn {
  const dt = 0.05
  const pts: { t: number; p: Vec }[] = [{ t: startT, p: start }]
  let p = start
  for (let t = startT + dt; t <= endT + 1e-6; t += dt) {
    const tgt = target(t + lead)
    const d = dist(p.x, p.y, tgt.x, tgt.y)
    if (d > stopDist) {
      const step = Math.min(d - stopDist, speed * dt)
      p = { x: p.x + ((tgt.x - p.x) / d) * step, y: p.y + ((tgt.y - p.y) / d) * step }
    }
    pts.push({ t, p })
  }
  return (t) => {
    if (t <= startT) return start
    const i = Math.min(pts.length - 1, Math.floor((t - startT) / dt))
    const a = pts[i]!
    const b = pts[Math.min(pts.length - 1, i + 1)]!
    if (b.t <= a.t) return a.p
    return lerpVec(a.p, b.p, Math.min(1, (t - a.t) / (b.t - a.t)))
  }
}
