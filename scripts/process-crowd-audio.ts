/**
 * Builds the stadium crowd clips in public/audio/crowd from CC0 field recordings on Freesound (Freesound's HQ
 * previews, cached in node_modules/.cache). Each clip is cut, faded and loudness-normalized with ffmpeg.
 *
 *   node --experimental-strip-types --no-warnings scripts/process-crowd-audio.ts            # build clips
 *   node --experimental-strip-types --no-warnings scripts/process-crowd-audio.ts --analyze  # loudness per second
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const ffmpeg = createRequire(import.meta.url)('ffmpeg-static') as string
const CACHE = 'node_modules/.cache/crowd-audio'

type Source = { id: number; user: number; title: string; author: string }

/** All CC0 1.0 (public domain); checked on each sound's Freesound page. */
const SOURCES: Record<string, Source> = {
  college: { id: 328623, user: 5649321, title: 'College Football Game.wav', author: 'timmyg62' },
  viking: { id: 206003, user: 878508, title: 'Norwegian football match/soccer game ambience.WAV', author: 'habbis92' },
  letdown: { id: 763884, user: 11744683, title: 'CRWDReac_Excitement Build Up, Let Down, Some Words_ShaneVincent_GSC24_XY-AKG214-96k.wav', author: 'ShangusBurger' },
  oh: { id: 619007, user: 781461, title: 'crowd oh disappointed', author: 'mrrap4food' },
  awww: { id: 752706, user: 9250976, title: 'Voice_Crowd_Small_Expression_Awww_Stereo', author: 'Nox_Sound' },
}

function sourcePath(key: string): string {
  const s = SOURCES[key]!
  const file = join(CACHE, `${s.id}.mp3`)
  if (!existsSync(file)) {
    mkdirSync(CACHE, { recursive: true })
    const url = `https://cdn.freesound.org/previews/${Math.floor(s.id / 1000)}/${s.id}_${s.user}-hq.mp3`
    execFileSync('curl', ['-sSfL', '-o', file, url])
  }
  return file
}

/** RMS level (dBFS) of each `step`-second window. */
function loudness(file: string, step = 0.5): number[] {
  const n = Math.round(44100 * step)
  const out = execFileSync(
    ffmpeg,
    ['-hide_banner', '-nostats', '-i', file, '-af', `aresample=44100,asetnsamples=${n},astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-`, '-f', 'null', '-'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 },
  )
  return [...out.matchAll(/RMS_level=(-?[\d.]+|-inf)/g)].map((m) => (m[1] === '-inf' ? -99 : Number(m[1])))
}

type Clip = {
  src: keyof typeof SOURCES
  start: number
  dur: number
  fadeIn: number
  fadeOut: number
  /** Integrated loudness target (LUFS). Beds sit well under the reactions. */
  lufs: number
  /** Studio walla gets stadium slap-back echoes so it sits in the same space as the field recordings. */
  stadium?: boolean
  /** A second recording mixed on top of this one, starting at the same time. */
  layer?: { src: keyof typeof SOURCES; start: number; dur: number; fadeIn: number; fadeOut: number; stadium?: boolean }
}

/** Keep in sync with CROWD_CLIPS in src/audio/crowd.ts. Beds carry a 2 s tail that the runtime folds into a seamless loop. */
const CLIPS: Record<string, Clip> = {
  'bed-calm': { src: 'viking', start: 40, dur: 34, fadeIn: 0, fadeOut: 0, lufs: -24 },
  'bed-roar': { src: 'college', start: 51.5, dur: 17.5, fadeIn: 0, fadeOut: 0, lufs: -20 },
  'cheer-1': { src: 'college', start: 39.3, dur: 9.5, fadeIn: 0.15, fadeOut: 3, lufs: -16 },
  'cheer-2': { src: 'college', start: 5.8, dur: 9, fadeIn: 0.2, fadeOut: 2.5, lufs: -16 },
  'cheer-3': { src: 'college', start: 32.5, dur: 7, fadeIn: 0.25, fadeOut: 2, lufs: -16 },
  /** A crowd "oh" with a small-crowd "aww" laid on top. */
  aww: {
    src: 'oh',
    start: 0.05,
    dur: 2.3,
    fadeIn: 0.05,
    fadeOut: 0.51,
    lufs: -18,
    stadium: true,
    layer: { src: 'awww', start: 0.02, dur: 2.1, fadeIn: 0.05, fadeOut: 0.46, stadium: true },
  },
  /** A crowd groan for missed passes and kicks. */
  'aww-2': { src: 'letdown', start: 3.1, dur: 3.4, fadeIn: 0.05, fadeOut: 1.2, lufs: -18, stadium: true },
}

const OUT = 'public/audio/crowd'

const ECHO = 'aecho=0.85:0.7:70|170|310:0.28|0.18|0.1'

function chain(c: { dur: number; fadeIn: number; fadeOut: number; stadium?: boolean }, loudness: number | null): string {
  return [
    'aresample=44100',
    ...(c.stadium ? [ECHO] : []),
    ...(c.fadeIn ? [`afade=t=in:st=0:d=${c.fadeIn}`] : []),
    ...(c.fadeOut ? [`afade=t=out:st=${Math.max(0, c.dur - c.fadeOut)}:d=${c.fadeOut}`] : []),
    ...(loudness === null ? [] : [`loudnorm=I=${loudness}:TP=-1.5:LRA=11`, 'aresample=44100']),
  ].join(',')
}

function build(): void {
  mkdirSync(OUT, { recursive: true })
  for (const [name, c] of Object.entries(CLIPS)) {
    const out = join(OUT, `${name}.mp3`)
    if (c.layer) {
      const mix = `[0:a]${chain(c, null)}[a];[1:a]${chain(c.layer, null)}[b];[a][b]amix=inputs=2:duration=longest:normalize=0,loudnorm=I=${c.lufs}:TP=-1.5:LRA=11,aresample=44100[out]`
      execFileSync(ffmpeg, [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-ss', String(c.start), '-t', String(c.dur), '-i', sourcePath(c.src),
        '-ss', String(c.layer.start), '-t', String(c.layer.dur), '-i', sourcePath(c.layer.src),
        '-filter_complex', mix, '-map', '[out]', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', out,
      ])
      const over = SOURCES[c.layer.src]!
      console.log(`${out}  ${c.src} layered with ${over.title} by ${over.author} (freesound.org/s/${over.id}, CC0)`)
    } else {
      execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(c.start), '-t', String(c.dur), '-i', sourcePath(c.src), '-af', chain(c, c.lufs), '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', out])
      console.log(`${out}  ${c.dur}s from ${SOURCES[c.src]!.title} by ${SOURCES[c.src]!.author} (freesound.org/s/${SOURCES[c.src]!.id}, CC0)`)
    }
  }
}

if (process.argv.includes('--analyze')) {
  for (const key of Object.keys(SOURCES)) {
    const db = loudness(sourcePath(key))
    console.log(`\n${key} (${db.length / 2}s) — dB per 0.5s, 10s per row`)
    for (let i = 0; i < db.length; i += 20) console.log(`${String(i / 2).padStart(4)}s ${db.slice(i, i + 20).map((v) => String(Math.round(v)).padStart(4)).join('')}`)
  }
} else {
  build()
}
