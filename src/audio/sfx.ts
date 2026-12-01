import { getSettings } from '../app/settings.ts'
import { loadCrowdBed, loadCrowdReactions, type CrowdBed, type CrowdReaction } from './crowd.ts'

export type SoundId =
  | 'whistle'
  | 'hit'
  | 'bigHit'
  | 'throw'
  | 'catch'
  | 'cheer'
  | 'groan'
  | 'aww'
  | 'horn'
  | 'coin'
  | 'buy'
  | 'sell'
  | 'reroll'
  | 'levelUp'
  | 'merge'
  | 'click'
  | 'hike'
  | 'kick'
  | 'boo'
  | 'offer'
  | 'passive'
  | 'countdown'

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noiseBuffer: AudioBuffer | null = null

type BedVoice = { buf: AudioBuffer; gain: GainNode; started: boolean }
const beds: Partial<Record<CrowdBed, BedVoice>> = {}
const reactions: Partial<Record<CrowdReaction, AudioBuffer[]>> = {}
const lastVariant: Partial<Record<CrowdReaction, number>> = {}
let crowdBus: GainNode | null = null
let crowdLevel = -1

function prepareCrowd(c: AudioContext): void {
  crowdBus = c.createGain()
  crowdBus.gain.value = 0
  crowdBus.connect(master!)
  for (const bed of ['calm', 'roar'] as const) {
    loadCrowdBed(c, bed)
      .then((buf) => {
        const gain = c.createGain()
        gain.gain.value = 0
        gain.connect(crowdBus!)
        beds[bed] = { buf, gain, started: false }
        if (crowdLevel >= 0) applyCrowdLevel(c, crowdLevel, true)
      })
      .catch(() => {})
  }
  for (const kind of ['cheer', 'groan', 'aww', 'boo'] as const) {
    loadCrowdReactions(c, kind)
      .then((bufs) => (reactions[kind] = bufs))
      .catch(() => {})
  }
}

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return null
  if (!ctx) {
    try {
      ctx = new AudioContext()
      master = ctx.createGain()
      master.connect(ctx.destination)
      applyVolume()
      prepareCrowd(ctx)
    } catch {
      ctx = null
    }
  }
  if (ctx?.state === 'suspended') void ctx.resume()
  return ctx
}

export function applyVolume(): void {
  if (!master || !ctx) return
  const s = getSettings()
  master.gain.setTargetAtTime(s.muted ? 0 : s.volume * 0.8, ctx.currentTime, 0.05)
}

function noise(c: AudioContext): AudioBuffer {
  if (noiseBuffer) return noiseBuffer
  const len = c.sampleRate * 2
  noiseBuffer = c.createBuffer(1, len, c.sampleRate)
  const d = noiseBuffer.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  return noiseBuffer
}

function env(g: GainNode, t0: number, a: number, peak: number, dur: number): void {
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
}

function tone(c: AudioContext, freq: number, dur: number, type: OscillatorType, peak: number, at = 0, slideTo?: number): void {
  const t0 = c.currentTime + at
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t0)
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur)
  env(g, t0, 0.01, peak, dur)
  o.connect(g).connect(master!)
  o.start(t0)
  o.stop(t0 + dur + 0.05)
}

function burst(c: AudioContext, dur: number, peak: number, filterFreq: number, type: BiquadFilterType = 'lowpass', at = 0, q = 0.7): void {
  const t0 = c.currentTime + at
  const src = c.createBufferSource()
  src.buffer = noise(c)
  const f = c.createBiquadFilter()
  f.type = type
  f.frequency.value = filterFreq
  f.Q.value = q
  const g = c.createGain()
  env(g, t0, 0.005, peak, dur)
  src.connect(f).connect(g).connect(master!)
  src.start(t0, Math.random())
  src.stop(t0 + dur + 0.05)
}

/**
 * Plays a recorded crowd reaction, never the same variant twice in a row (`variant` forces one). Silent until the
 * clips have loaded.
 */
function crowdReaction(c: AudioContext, kind: CrowdReaction, peak: number, at = 0, variant?: number): void {
  const bufs = reactions[kind]
  if (!bufs?.length) return
  let i = variant ?? Math.floor(Math.random() * bufs.length)
  if (variant === undefined && bufs.length > 1 && i === lastVariant[kind]) i = (i + 1) % bufs.length
  lastVariant[kind] = i
  const t0 = c.currentTime + at
  const src = c.createBufferSource()
  src.buffer = bufs[i]!
  src.playbackRate.value = 0.97 + Math.random() * 0.06
  const g = c.createGain()
  g.gain.value = peak
  const pan = c.createStereoPanner()
  pan.pan.value = Math.random() * 0.4 - 0.2
  src.connect(g).connect(pan).connect(master!)
  src.start(t0)
}

export function playSound(id: SoundId, intensity = 1): void {
  const c = audio()
  if (!c || !master || getSettings().muted) return
  switch (id) {
    case 'whistle': {
      const t0 = c.currentTime
      const o = c.createOscillator()
      const lfo = c.createOscillator()
      const lg = c.createGain()
      const g = c.createGain()
      o.type = 'sine'
      o.frequency.value = 2900
      lfo.frequency.value = 38
      lg.gain.value = 140
      lfo.connect(lg).connect(o.frequency)
      env(g, t0, 0.02, 0.12, 0.42)
      o.connect(g).connect(master)
      o.start(t0)
      lfo.start(t0)
      o.stop(t0 + 0.5)
      lfo.stop(t0 + 0.5)
      break
    }
    case 'hit':
      burst(c, 0.16, 0.5 * intensity, 900)
      tone(c, 110, 0.14, 'sine', 0.5 * intensity, 0, 50)
      break
    case 'bigHit':
      burst(c, 0.3, 0.8, 1300)
      tone(c, 80, 0.32, 'sine', 0.9, 0, 32)
      burst(c, 0.5, 0.25, 4000, 'highpass', 0.04)
      break
    case 'throw':
      burst(c, 0.35, 0.18, 1800, 'bandpass', 0, 2)
      break
    case 'catch':
      tone(c, 420, 0.08, 'triangle', 0.25)
      burst(c, 0.07, 0.3, 2500, 'bandpass', 0, 3)
      break
    case 'cheer':
      if (intensity > 1) {
        // Scores and takeaways: the whole stadium erupts, with nearby fans yelling over it a beat later.
        crowdReaction(c, 'cheer', 0.75, 0, 0)
        crowdReaction(c, 'cheer', 0.4 * intensity, 0.25, 1 + Math.floor(Math.random() * 2))
      } else crowdReaction(c, 'cheer', 0.6 * intensity)
      break
    case 'groan':
      crowdReaction(c, 'groan', 0.55)
      break
    case 'aww':
      crowdReaction(c, 'aww', 0.6)
      break
    case 'boo':
      crowdReaction(c, 'boo', 0.5)
      break
    case 'horn':
      tone(c, 233, 1.1, 'sawtooth', 0.18)
      tone(c, 294, 1.1, 'sawtooth', 0.14)
      tone(c, 349, 1.1, 'sawtooth', 0.12)
      break
    case 'coin':
      tone(c, 1320, 0.08, 'square', 0.08)
      tone(c, 1760, 0.16, 'square', 0.08, 0.07)
      break
    case 'buy':
      tone(c, 660, 0.07, 'triangle', 0.2)
      tone(c, 990, 0.12, 'triangle', 0.18, 0.06)
      break
    case 'sell':
      tone(c, 880, 0.08, 'triangle', 0.18)
      tone(c, 587, 0.14, 'triangle', 0.16, 0.06)
      break
    case 'reroll':
      for (let i = 0; i < 4; i++) tone(c, 500 + i * 140, 0.05, 'square', 0.06, i * 0.035)
      break
    case 'levelUp':
      ;[523, 659, 784, 1047].forEach((f, i) => tone(c, f, 0.18, 'triangle', 0.2, i * 0.08))
      break
    case 'merge':
      ;[784, 988, 1175, 1568].forEach((f, i) => tone(c, f, 0.22, 'sine', 0.22, i * 0.06))
      burst(c, 0.4, 0.12, 6000, 'highpass', 0.1)
      break
    case 'click':
      tone(c, 900, 0.03, 'square', 0.05)
      break
    case 'hike':
      tone(c, 180, 0.12, 'sawtooth', 0.12, 0, 140)
      break
    case 'kick':
      burst(c, 0.1, 0.6, 700)
      tone(c, 160, 0.1, 'sine', 0.5, 0, 70)
      break
    case 'offer':
      burst(c, 0.9, 0.1, 3000, 'bandpass', 0, 0.8)
      ;[392, 523, 659].forEach((f, i) => tone(c, f, 0.5, 'triangle', 0.14, 0.12 + i * 0.12))
      tone(c, 784, 0.9, 'sine', 0.12, 0.5)
      break
    case 'countdown': {
      // Shot-clock tick: woodblock click plus a beep that rises 3 → 2 → 1 (`intensity` is the seconds left).
      const step = Math.max(0, 3 - Math.round(intensity))
      burst(c, 0.035, 0.35, 2200, 'bandpass', 0, 4)
      tone(c, 660 * 2 ** (step / 6), 0.16, 'square', 0.09)
      tone(c, 1320 * 2 ** (step / 6), 0.12, 'sine', 0.06, 0.005)
      if (step === 2) tone(c, 990, 0.32, 'triangle', 0.1, 0.06)
      break
    }
    case 'passive':
      ;[659, 880, 1319].forEach((f, i) => tone(c, f, 0.3, 'sine', 0.2, i * 0.05))
      tone(c, 220, 0.35, 'triangle', 0.25, 0, 330)
      burst(c, 0.5, 0.14, 7000, 'highpass', 0.05)
      break
  }
}

/** Stadium ambience; `level` 0..1 crossfades the murmuring crowd into a full roar. */
export function setCrowdLevel(level: number): void {
  const c = audio()
  if (!c || !crowdBus) return
  const wasOff = crowdLevel < 0
  if (!wasOff && Math.abs(level - crowdLevel) < 0.01) return
  if (wasOff) crowdBus.gain.setTargetAtTime(1, c.currentTime, 0.4)
  applyCrowdLevel(c, level, wasOff)
}

function applyCrowdLevel(c: AudioContext, level: number, force: boolean): void {
  const rising = level > crowdLevel
  crowdLevel = level
  // A crowd erupts in an instant and settles slowly.
  const tau = force ? 0.4 : rising ? 0.12 : 0.7
  const roar = 0.7 * Math.pow(Math.max(0, (level - 0.12) / 0.88), 1.5)
  const calm = 0.32 * (1 - 0.45 * level)
  for (const [bed, gain] of [['calm', calm], ['roar', roar]] as const) {
    const v = beds[bed]
    if (!v) continue
    if (!v.started) {
      const src = c.createBufferSource()
      src.buffer = v.buf
      src.loop = true
      src.connect(v.gain)
      src.start(c.currentTime, Math.random() * v.buf.duration)
      v.started = true
    }
    v.gain.gain.setTargetAtTime(gain, c.currentTime, tau)
  }
}

export function stopCrowd(): void {
  if (crowdBus && ctx) crowdBus.gain.setTargetAtTime(0, ctx.currentTime, 0.3)
  crowdLevel = -1
}

