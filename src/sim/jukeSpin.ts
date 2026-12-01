/** ~1 in 5 broken tackles play a spin. Shared so the dodge and the clip stay in sync. */
const SPIN_CHANCE = 20

export function jukeSpinHash(t: number, impact: number, actors: readonly string[]): number {
  let h = (Math.floor(t * 1000) ^ Math.floor(impact * 97)) >>> 0
  for (const uid of actors) {
    for (let i = 0; i < uid.length; i++) h = (Math.imul(h, 31) + uid.charCodeAt(i)) >>> 0
  }
  return h
}

export function jukeUsesSpin(t: number, impact: number, actors: readonly string[]): boolean {
  return jukeSpinHash(t, impact, actors) % 100 < SPIN_CHANCE
}

/**
 * Which way a spin dodge goes, carrier-relative: +1 = their left, -1 = their right.
 * Even across spins. The sideline camera reads +1 with the clockwise clip.
 */
export function spinDodge(t: number, impact: number, actors: readonly string[]): 1 | -1 {
  return jukeSpinHash(t, impact, actors) % 2 === 0 ? 1 : -1
}
