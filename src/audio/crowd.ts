/**
 * Synthesized stadium crowd. Instead of filtered noise, each sound is a few dozen individual voices: a glottal
 * (sawtooth) source with vibrato and a pitch contour, shaped by vowel formant filters, panned across the stands and
 * run through a stadium reverb. Rendered once per kind with an OfflineAudioContext, then replayed as buffers.
 */

export type CrowdKind = 'cheer' | 'groan' | 'boo' | 'bed'

type Contour = 'rise' | 'fall' | 'flat' | 'syllable'

const VOWELS: Record<string, [number, number, number]> = {
  ah: [800, 1200, 2600],
  eh: [580, 1800, 2600],
  oh: [480, 880, 2500],
  oo: [330, 820, 2400],
  ay: [660, 1950, 2700],
}

type Spec = {
  dur: number
  voices: number
  contour: Contour
  vowels: string[]
  /** Fraction of voices that react in the first instant (the rest join over `spread` seconds). */
  burst: number
  spread: number
  len: [number, number]
  male: number
  claps: number
  whistles: number
  roar: number
  seed: number
}

const SPECS: Record<CrowdKind, Spec> = {
  cheer: { dur: 4.4, voices: 52, contour: 'rise', vowels: ['ah', 'eh', 'ay', 'oh', 'oo'], burst: 0.7, spread: 2.2, len: [1.2, 3.0], male: 0.6, claps: 140, whistles: 3, roar: 0.22, seed: 11 },
  groan: { dur: 2.6, voices: 36, contour: 'fall', vowels: ['ah', 'oh'], burst: 0.85, spread: 0.5, len: [1.1, 2.0], male: 0.65, claps: 0, whistles: 0, roar: 0.12, seed: 23 },
  boo: { dur: 2.8, voices: 34, contour: 'flat', vowels: ['oo', 'oh'], burst: 0.6, spread: 0.8, len: [1.2, 2.2], male: 0.8, claps: 0, whistles: 1, roar: 0.1, seed: 37 },
  bed: { dur: 8, voices: 70, contour: 'syllable', vowels: ['ah', 'eh', 'oh', 'oo', 'ay'], burst: 0, spread: 8, len: [0.12, 0.45], male: 0.6, claps: 18, whistles: 0, roar: 0.16, seed: 51 },
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function noiseBuffer(ctx: BaseAudioContext, seconds: number, rand: () => number): AudioBuffer {
  const b = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate)
  const d = b.getChannelData(0)
  // Pinkish noise (Paul Kellet's economy filter) reads as distant voices better than white noise.
  let b0 = 0
  let b1 = 0
  let b2 = 0
  for (let i = 0; i < d.length; i++) {
    const w = rand() * 2 - 1
    b0 = 0.99765 * b0 + w * 0.099046
    b1 = 0.963 * b1 + w * 0.2965164
    b2 = 0.57 * b2 + w * 1.0526913
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2
  }
  return b
}

/** Stadium-sized reverb: decaying stereo noise with a slow early build. */
function impulse(ctx: BaseAudioContext, seconds: number, rand: () => number): AudioBuffer {
  const len = Math.ceil(seconds * ctx.sampleRate)
  const b = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch)
    for (let i = 0; i < len; i++) {
      const t = i / len
      d[i] = (rand() * 2 - 1) * Math.pow(1 - t, 3) * Math.min(1, i / (ctx.sampleRate * 0.02))
    }
  }
  return b
}

function voice(ctx: BaseAudioContext, out: AudioNode, spec: Spec, rand: () => number, t0: number, dur: number): void {
  const male = rand() < spec.male
  const f0 = male ? 105 + rand() * 85 : 205 + rand() * 150
  const vowel = VOWELS[spec.vowels[Math.floor(rand() * spec.vowels.length)]!]!
  const shift = male ? 1 : 1.17
  const end = t0 + dur

  const osc = ctx.createOscillator()
  osc.type = 'sawtooth'
  const f = osc.frequency
  switch (spec.contour) {
    case 'rise': {
      // "Yeahhh!" / "Wooo!": scoop up, hold, then tail off.
      const peak = 1.25 + rand() * 0.35
      f.setValueAtTime(f0 * 0.85, t0)
      f.exponentialRampToValueAtTime(f0 * peak, t0 + 0.12 + rand() * 0.2)
      f.exponentialRampToValueAtTime(f0 * peak * (0.88 + rand() * 0.1), t0 + dur * 0.7)
      f.exponentialRampToValueAtTime(f0 * 0.8, end)
      break
    }
    case 'fall':
      // "Awww": starts high and sags.
      f.setValueAtTime(f0 * (1.25 + rand() * 0.2), t0)
      f.exponentialRampToValueAtTime(f0 * 0.72, end)
      break
    case 'flat':
      f.setValueAtTime(f0, t0)
      f.linearRampToValueAtTime(f0 * (0.94 + rand() * 0.06), end)
      break
    case 'syllable':
      f.setValueAtTime(f0 * (0.95 + rand() * 0.15), t0)
      f.linearRampToValueAtTime(f0 * (0.85 + rand() * 0.25), end)
      break
  }

  const vib = ctx.createOscillator()
  vib.frequency.value = 4.5 + rand() * 2.5
  const vibDepth = ctx.createGain()
  vibDepth.gain.value = f0 * (spec.contour === 'flat' ? 0.04 : 0.025)
  vib.connect(vibDepth).connect(f)

  const vg = ctx.createGain()
  const level = (spec.contour === 'syllable' ? 0.35 : 1) * (0.5 + rand() * 0.5)
  const attack = spec.contour === 'syllable' ? 0.03 : 0.05 + rand() * 0.12
  vg.gain.setValueAtTime(0.0001, t0)
  vg.gain.exponentialRampToValueAtTime(level, t0 + attack)
  vg.gain.setValueAtTime(level, t0 + attack)
  vg.gain.exponentialRampToValueAtTime(level * 0.7, Math.max(t0 + attack + 0.01, end - 0.2))
  vg.gain.exponentialRampToValueAtTime(0.0001, end)

  const pan = ctx.createStereoPanner()
  pan.pan.value = rand() * 1.8 - 0.9
  const formantGains = [1, 0.5, 0.18]
  vowel.forEach((fr, i) => {
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = fr * shift * (0.95 + rand() * 0.1)
    bp.Q.value = [7, 10, 12][i]!
    const g = ctx.createGain()
    g.gain.value = formantGains[i]!
    osc.connect(bp).connect(g).connect(vg)
  })
  vg.connect(pan).connect(out)
  osc.start(t0)
  vib.start(t0)
  osc.stop(end + 0.05)
  vib.stop(end + 0.05)
}

function clap(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer, rand: () => number, t: number): void {
  const src = ctx.createBufferSource()
  src.buffer = noise
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = 1100 + rand() * 1400
  bp.Q.value = 1.1
  const g = ctx.createGain()
  const peak = 0.25 + rand() * 0.45
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(peak, t + 0.002)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03 + rand() * 0.03)
  const pan = ctx.createStereoPanner()
  pan.pan.value = rand() * 1.6 - 0.8
  src.connect(bp).connect(g).connect(pan).connect(out)
  src.start(t, rand() * (noise.duration - 0.2))
  src.stop(t + 0.08)
}

function whistle(ctx: BaseAudioContext, out: AudioNode, rand: () => number, t: number): void {
  // Two-finger whistle: a pure tone that whoops up and back down.
  const o = ctx.createOscillator()
  const base = 2100 + rand() * 900
  o.frequency.setValueAtTime(base * 0.8, t)
  o.frequency.exponentialRampToValueAtTime(base * 1.15, t + 0.18)
  o.frequency.exponentialRampToValueAtTime(base * 0.9, t + 0.7)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.06, t + 0.05)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75)
  const pan = ctx.createStereoPanner()
  pan.pan.value = rand() * 1.4 - 0.7
  o.connect(g).connect(pan).connect(out)
  o.start(t)
  o.stop(t + 0.8)
}

/** Loop-safe for the ambient bed: fold the rendered tail back over the head with an equal-power crossfade. */
function foldLoop(src: AudioBuffer, loopLen: number, ctx: BaseAudioContext): AudioBuffer {
  const n = Math.floor(loopLen * src.sampleRate)
  const fade = src.length - n
  const out = ctx.createBuffer(src.numberOfChannels, n, src.sampleRate)
  for (let ch = 0; ch < src.numberOfChannels; ch++) {
    const s = src.getChannelData(ch)
    const d = out.getChannelData(ch)
    d.set(s.subarray(0, n))
    for (let i = 0; i < fade && i < n; i++) {
      const x = i / fade
      d[i] = s[i]! * Math.sin((x * Math.PI) / 2) + s[n + i]! * Math.cos((x * Math.PI) / 2)
    }
  }
  return out
}

function normalize(b: AudioBuffer, peak: number): void {
  let max = 0
  for (let ch = 0; ch < b.numberOfChannels; ch++) for (const v of b.getChannelData(ch)) max = Math.max(max, Math.abs(v))
  if (max < 1e-6) return
  const k = peak / max
  for (let ch = 0; ch < b.numberOfChannels; ch++) {
    const d = b.getChannelData(ch)
    for (let i = 0; i < d.length; i++) d[i]! *= k
  }
}

export async function renderCrowd(kind: CrowdKind, sampleRate: number): Promise<AudioBuffer> {
  const spec = SPECS[kind]
  const rand = mulberry(spec.seed)
  const tail = kind === 'bed' ? 1.5 : 1
  const ctx = new OfflineAudioContext(2, Math.ceil((spec.dur + tail) * sampleRate), sampleRate)

  const bus = ctx.createGain()
  bus.gain.value = 1 / Math.sqrt(spec.voices)
  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 6500
  const dry = ctx.createGain()
  dry.gain.value = 0.8
  const verb = ctx.createConvolver()
  verb.buffer = impulse(ctx, 1.8, rand)
  const wet = ctx.createGain()
  wet.gain.value = 0.35
  bus.connect(dry).connect(tone)
  bus.connect(verb).connect(wet).connect(tone)
  tone.connect(ctx.destination)

  for (let i = 0; i < spec.voices; i++) {
    const t0 = rand() < spec.burst ? rand() * 0.35 : rand() * spec.spread
    const len = spec.len[0] + rand() * (spec.len[1] - spec.len[0])
    voice(ctx, bus, spec, rand, t0, Math.min(len, spec.dur + tail - t0 - 0.05))
  }

  const noise = noiseBuffer(ctx, 3, rand)
  for (let i = 0; i < spec.claps; i++) {
    // Applause thins out as the moment passes.
    const t = kind === 'bed' ? rand() * spec.dur : 0.15 + Math.pow(rand(), 1.6) * (spec.dur - 0.8)
    clap(ctx, bus, noise, rand, t)
  }
  for (let i = 0; i < spec.whistles; i++) whistle(ctx, bus, rand, 0.3 + rand() * (spec.dur * 0.5))

  // A soft roar glues the voices into one crowd.
  const roar = ctx.createBufferSource()
  roar.buffer = noise
  roar.loop = true
  const rf = ctx.createBiquadFilter()
  rf.type = 'bandpass'
  rf.frequency.value = 650
  rf.Q.value = 0.8
  const rg = ctx.createGain()
  const total = spec.dur + tail
  if (kind === 'bed') rg.gain.value = spec.roar
  else {
    rg.gain.setValueAtTime(0.0001, 0)
    rg.gain.exponentialRampToValueAtTime(spec.roar, 0.25)
    rg.gain.exponentialRampToValueAtTime(0.0001, spec.dur)
  }
  roar.connect(rf).connect(rg).connect(tone)
  roar.start(0)
  roar.stop(total)

  let out = await ctx.startRendering()
  if (kind === 'bed') out = foldLoop(out, spec.dur, ctx)
  normalize(out, 0.9)
  return out
}
