/**
 * Stadium crowd from CC0 field recordings (built by scripts/process-crowd-audio.ts into public/audio/crowd). Two looping
 * beds, a murmuring crowd and a full roar, are crossfaded by excitement; reactions are one-shots with a few variants.
 */

export type CrowdBed = 'calm' | 'roar'
export type CrowdReaction = 'cheer' | 'groan' | 'aww' | 'boo'

const BEDS: Record<CrowdBed, string> = { calm: 'bed-calm', roar: 'bed-roar' }
export const REACTIONS: Record<CrowdReaction, string[]> = {
  cheer: ['cheer-1', 'cheer-2', 'cheer-3'],
  groan: ['groan-1', 'groan-2'],
  /** A short, deflated "awww" (missed kicks). */
  aww: ['groan-2'],
  boo: ['boo'],
}

export const CROWD_CLIPS: string[] = [...new Set([...Object.values(BEDS), ...Object.values(REACTIONS).flat()])]

/** Seconds of extra tail on each bed file, folded back over the head so the loop has no seam. */
const BED_TAIL = 2

export function crowdClipUrl(name: string): string {
  return `${import.meta.env.BASE_URL}audio/crowd/${name}.mp3`
}

async function load(ctx: BaseAudioContext, name: string): Promise<AudioBuffer> {
  const res = await fetch(crowdClipUrl(name))
  if (!res.ok) throw new Error(`crowd clip ${name}: ${res.status}`)
  return ctx.decodeAudioData(await res.arrayBuffer())
}

export async function loadCrowdBed(ctx: BaseAudioContext, bed: CrowdBed): Promise<AudioBuffer> {
  const raw = await load(ctx, BEDS[bed])
  return foldLoop(raw, raw.duration - BED_TAIL, ctx)
}

export async function loadCrowdReactions(ctx: BaseAudioContext, kind: CrowdReaction): Promise<AudioBuffer[]> {
  return Promise.all(REACTIONS[kind].map((n) => load(ctx, n)))
}

/** Loop-safe buffer: fold the tail past `loopLen` back over the head with an equal-power crossfade. */
export function foldLoop(src: AudioBuffer, loopLen: number, ctx: BaseAudioContext): AudioBuffer {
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
