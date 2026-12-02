import { describe, expect, it } from 'vitest'
import { jukeUsesSpin, spinDodge } from '../../../src/sim/jukeSpin.ts'
import { buildActionIndex, desiredAnim, isEngaged, type AnimInput } from '../../../src/arena/athlete/animState.ts'
import { CLIP_NAMES, getClips, LOOPING } from '../../../src/arena/athlete/clips.ts'
import { ATHLETE_LOOKS, lookForAthlete, walkOnLook } from '../../../src/data/athleteLooks.ts'
import { ATHLETES } from '../../../src/data/athletes.ts'
import type { ActionEvent } from '../../../src/sim/types.ts'

const unit = (role: AnimInput['unit']['role'], team: 'offense' | 'defense' = 'offense', position: AnimInput['unit']['position'] = 'WR') => ({ role, team, position })
const base = (over: Partial<AnimInput>): AnimInput => ({ phase: 'live', unit: unit('WIDE'), t: 1, speed: 0, forwardness: 1, windows: undefined, engaged: false, mood: 'neutral', ...over })
const ev = (kind: ActionEvent['kind'], t: number, actors: string[]): ActionEvent => ({ kind, t, actors, x: 0, y: 0, impact: 0.8 })

describe('chibi clips', () => {
  it('builds every clip with tracks and a positive duration, cached per hip height', () => {
    const clips = getClips(1)
    for (const name of CLIP_NAMES) {
      const c = clips.get(name)
      expect(c, name).toBeDefined()
      expect(c!.duration, name).toBeGreaterThan(0)
      expect(c!.tracks.length, name).toBeGreaterThan(0)
      expect(typeof LOOPING[name]).toBe('boolean')
    }
    expect(getClips(1)).toBe(clips)
    expect(getClips(1.2)).not.toBe(clips)
  })

  it('locomotion and idle loops; one-shots do not', () => {
    for (const n of ['idle', 'jog', 'run', 'sprint', 'backpedal', 'celebrate'] as const) expect(LOOPING[n]).toBe(true)
    for (const n of ['throw', 'catch', 'tackle', 'fall', 'kick', 'spike', 'juke', 'spin', 'spin_cw'] as const) expect(LOOPING[n]).toBe(false)
  })
})

describe('per-position builds', () => {
  it('every roster athlete has a look with a build that matches the position', () => {
    const expected: Record<string, string> = { OL: 'lineman', DL: 'lineman', TE: 'big', LB: 'big', RB: 'athlete', S: 'athlete', WR: 'speedster', CB: 'speedster', NB: 'speedster', QB: 'passer', K: 'kicker' }
    for (const a of ATHLETES) {
      const look = ATHLETE_LOOKS[a.id]
      expect(look, a.id).toBeDefined()
      expect(look!.build, a.id).toBe(expected[a.primaryPosition])
      expect(look!.number).toBeGreaterThan(0)
    }
  })

  it('looks are deterministic; walk-ons get a look from their uid', () => {
    expect(lookForAthlete('qb_tad', 'x1', 'QB')).toEqual(lookForAthlete('qb_tad', 'x2', 'QB'))
    expect(walkOnLook('u1', 'OL')).toEqual(walkOnLook('u1', 'OL'))
    expect(lookForAthlete(null, 'wo_1', 'OL').build).toBe('lineman')
  })

  it('a roster face matches that position portrait', () => {
    const qb = ATHLETE_LOOKS.qb_mason!
    const eli = ATHLETE_LOOKS.qb_eli!
    expect(eli).toEqual(qb)
    expect(qb).toMatchObject({ number: 12, facial: 0, visor: false, eyeBlack: false })
    expect(ATHLETE_LOOKS.rb_june).toMatchObject({ number: 28, expression: 2, eyeBlack: 'bar', facial: 0 })
    expect(ATHLETE_LOOKS.wr_zeke).toMatchObject({ number: 11, visor: true })
    expect(ATHLETE_LOOKS.te_brock).toMatchObject({ number: 88, facial: 2 })
    expect(ATHLETE_LOOKS.ol_gus).toMatchObject({ number: 71, hair: '#e0a84a', facial: 2, eyeBlack: 'bar' })
    expect(ATHLETE_LOOKS.dl_atlas).toMatchObject({ number: 99, expression: 1, facial: 0 })
    expect(ATHLETE_LOOKS.lb_rook).toMatchObject({ number: 54, skin: '#74361d', mustache: false, facial: 0 })
    expect(ATHLETE_LOOKS.cb_jett).toMatchObject({ number: 24, eyeBlack: 'wing' })
    expect(ATHLETE_LOOKS.s_dash).toMatchObject({ number: 21, facial: 0, visor: false })
    expect(ATHLETE_LOOKS.k_banks).toMatchObject({ number: 3, freckles: true, hair: '#b85a32' })
  })
})

describe('animator state machine', () => {
  it('pre-snap: linemen take a stance, skill players set, movers jog', () => {
    expect(desiredAnim(base({ phase: 'presnap', unit: unit('LINE') })).clip).toBe('stance')
    expect(desiredAnim(base({ phase: 'presnap', unit: unit('WIDE') })).clip).toBe('set')
    expect(desiredAnim(base({ phase: 'presnap', speed: 2.5 })).clip).toBe('jog')
  })

  it('live locomotion scales with speed and backpedals when moving backward', () => {
    expect(desiredAnim(base({ speed: 0.2 })).clip).toBe('idle')
    expect(desiredAnim(base({ speed: 2.5 })).clip).toBe('jog')
    expect(desiredAnim(base({ speed: 5 })).clip).toBe('run')
    expect(desiredAnim(base({ speed: 8 })).clip).toBe('sprint')
    expect(desiredAnim(base({ speed: 3, forwardness: -0.9 })).clip).toBe('backpedal')
  })

  it('engaged linemen block (offense) or rush (defense)', () => {
    expect(desiredAnim(base({ unit: unit('LINE'), engaged: true })).clip).toBe('block')
    expect(desiredAnim(base({ unit: unit('FRONT', 'defense', 'DL'), engaged: true })).clip).toBe('rush')
    expect(isEngaged({ role: 'LINE' }, 1, 1, 1)).toBe(true)
    expect(isEngaged({ role: 'LINE' }, 4, 1, 1)).toBe(false)
    expect(isEngaged({ role: 'WIDE' }, 1, 1, 1)).toBe(false)
  })

  it('action windows: tackler tackles, carrier falls and stays down; one-shot time is deterministic', () => {
    const idx = buildActionIndex({ actions: [ev('throw', 1.2, ['qb']), ev('catch', 2, ['wr', 'cb']), ev('tackle', 3, ['lb', 'wr'])] })
    const qb = desiredAnim(base({ t: 1.1, windows: idx.get('qb') }))
    expect(qb.clip).toBe('throw')
    expect(qb.oneShotTime).toBeCloseTo(0.15)
    expect(desiredAnim(base({ t: 2, windows: idx.get('wr') })).clip).toBe('catch')
    expect(desiredAnim(base({ t: 3, windows: idx.get('lb') })).clip).toBe('tackle')
    expect(desiredAnim(base({ t: 3.1, windows: idx.get('wr'), speed: 6 })).clip).toBe('fall')
    // Held through the whistle.
    expect(desiredAnim(base({ phase: 'whistle', t: 4.5, windows: idx.get('wr') })).clip).toBe('fall')
    // Same inputs, same pose (replays look identical).
    expect(desiredAnim(base({ t: 1.1, windows: idx.get('qb') }))).toEqual(qb)
  })

  it('celebrations depend on who scored', () => {
    expect(desiredAnim(base({ phase: 'celebrate', mood: 'scored' })).clip).toBe('celebrate')
    expect(desiredAnim(base({ phase: 'celebrate', mood: 'scored_on' })).clip).toBe('dejected')
    expect(desiredAnim(base({ phase: 'whistle', mood: 'neutral' })).clip).toBe('idle')
  })

  it('field goals: the kicker plays the kick clip', () => {
    const idx = buildActionIndex({ actions: [ev('kick', 1, ['k'])] })
    expect(desiredAnim(base({ t: 1, windows: idx.get('k') })).clip).toBe('kick')
  })

  it('some jukes present as a spin clip, and the choice is stable across rebuilds', () => {
    const jukes = Array.from({ length: 40 }, (_, i) => ({ ...ev('juke', 1 + i * 0.17, [`rb_${i}`, `lb_${i}`]), cut: (i % 2 === 0 ? 1 : -1) as 1 | -1 }))
    const idx = buildActionIndex({ actions: jukes })
    const clips = jukes.map((a) => idx.get(a.actors[0]!)![0]!.clip)
    expect(clips.some((c) => c === 'spin' || c === 'spin_cw')).toBe(true)
    expect(clips.some((c) => c === 'juke')).toBe(true)
    expect(clips.filter((c) => c === 'spin' || c === 'spin_cw').length).toBeLessThan(jukes.length / 2)
    expect(buildActionIndex({ actions: jukes }).get(jukes[0]!.actors[0]!)![0]!.clip).toBe(clips[0])
  })

  it('left-cut spins clockwise and right-cut spins counterclockwise', () => {
    // Hash until we get a spin presentation for a fixed event signature.
    const left = Array.from({ length: 80 }, (_, i) => ({ ...ev('juke', 2 + i * 0.11, [`spinL_${i}`, 'lb']), cut: 1 as const }))
    const right = Array.from({ length: 80 }, (_, i) => ({ ...ev('juke', 2 + i * 0.11, [`spinR_${i}`, 'lb']), cut: -1 as const }))
    const leftSpins = buildActionIndex({ actions: left })
    const rightSpins = buildActionIndex({ actions: right })
    const leftClip = left.map((a) => leftSpins.get(a.actors[0]!)![0]!.clip).find((c) => c.startsWith('spin'))
    const rightClip = right.map((a) => rightSpins.get(a.actors[0]!)![0]!.clip).find((c) => c.startsWith('spin'))
    expect(leftClip).toBe('spin')
    expect(rightClip).toBe('spin_cw')
  })

  it('spin dodges split left and right', () => {
    let left = 0
    let right = 0
    for (let i = 0; i < 400; i++) {
      const actors = [`rb_${i}`, 'lb']
      if (!jukeUsesSpin(i, 0.5, actors)) continue
      if (spinDodge(i, 0.5, actors) === 1) left++
      else right++
    }
    const total = left + right
    expect(total).toBeGreaterThan(40)
    expect(left / total).toBeGreaterThan(0.35)
    expect(right / total).toBeGreaterThan(0.35)
  })
})
