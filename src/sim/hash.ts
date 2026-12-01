import type { PresentationEvent } from './types.ts'

/** Stable hash of presentation log for determinism tests. */
export function hashPresentationLog(events: PresentationEvent[]): string {
  const canonical = events.map((e) => ({
    t: e.t,
    type: e.type,
    phase: e.phase ?? null,
    climax: e.climax ?? null,
    athleteIds: e.athleteIds ? [...e.athleteIds].sort() : null,
    detail: e.detail ?? null,
  }))
  const str = JSON.stringify(canonical)
  let h = 2_166_136_261 >>> 0
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16_777_619)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}