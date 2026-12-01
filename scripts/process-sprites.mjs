// Turns AI-generated athlete art (assets/source/athletes/<artId>.jpg, flat magenta
// background) into UI portraits + circular face decals and writes the manifest
// consumed by src/data/art.ts.
//
//   node scripts/process-sprites.mjs
import { mkdir, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const ROOT = path.resolve(import.meta.dirname, '..')
const SRC = path.join(ROOT, 'assets/source/athletes')
const OUT_PORTRAIT = path.join(ROOT, 'public/art/portraits')
const OUT_FACE = path.join(ROOT, 'public/art/faces')
const MANIFEST = path.join(ROOT, 'src/data/artManifest.json')

/** Portraits render at 96 CSS px; ship 2x for high-DPI screens. */
export const PORTRAIT_SIZE = 192
export const FACE_SIZE = 128
/** Color distance (0-441) below which a pixel is background, and the soft band above it. */
const KEY_HARD = 70
const KEY_SOFT = 60
/** Face crop as fractions of the source square (all art is a centered three-quarter bust). */
const FACE_BOX = { cx: 0.405, cy: 0.4, r: 0.165 }

function sampleBackground(data, w, h) {
  const pts = []
  for (const [x, y] of [[4, 4], [w - 5, 4], [4, h - 5], [w - 5, h - 5], [w >> 1, 4]]) {
    const i = (y * w + x) * 4
    pts.push([data[i], data[i + 1], data[i + 2]])
  }
  const avg = [0, 1, 2].map((c) => pts.reduce((s, p) => s + p[c], 0) / pts.length)
  return avg
}

/** Chroma-keys the magenta backdrop to alpha and removes magenta spill on soft edges. */
export function keyMagenta(data, w, h) {
  const bg = sampleBackground(data, w, h)
  for (let i = 0; i < w * h * 4; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const d = Math.hypot(r - bg[0], g - bg[1], b - bg[2])
    let a = 255
    if (d < KEY_HARD) a = 0
    else if (d < KEY_HARD + KEY_SOFT) a = Math.round(((d - KEY_HARD) / KEY_SOFT) * 255)
    // Magenta spill: red and blue both well above green.
    const spill = Math.min(r, b) - g
    if (spill > 40 && a < 255) {
      const k = 1 - a / 255
      data[i] = Math.round(r - spill * 0.6 * k)
      data[i + 2] = Math.round(b - spill * 0.6 * k)
    }
    data[i + 3] = Math.min(data[i + 3], a)
  }
  return data
}

async function keyed(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  keyMagenta(data, info.width, info.height)
  return { data, info }
}

async function portrait({ data, info }, out) {
  const png = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer()
  await sharp(png)
    .trim({ threshold: 1 })
    .resize(PORTRAIT_SIZE, PORTRAIT_SIZE, { fit: 'contain', position: 'top', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 86, alphaQuality: 90 })
    .toFile(out)
}

async function face(file, out) {
  const meta = await sharp(file).metadata()
  const s = Math.min(meta.width, meta.height)
  const r = Math.round(FACE_BOX.r * s)
  const left = Math.round(FACE_BOX.cx * s - r)
  const top = Math.round(FACE_BOX.cy * s - r)
  const mask = Buffer.from(
    `<svg width="${FACE_SIZE}" height="${FACE_SIZE}"><defs><radialGradient id="g"><stop offset="86%" stop-color="#fff"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><circle cx="${FACE_SIZE / 2}" cy="${FACE_SIZE / 2}" r="${FACE_SIZE / 2}" fill="url(#g)"/></svg>`,
  )
  await sharp(file)
    .extract({ left, top, width: r * 2, height: r * 2 })
    .resize(FACE_SIZE, FACE_SIZE)
    .ensureAlpha()
    .composite([{ input: mask, blend: 'dest-in' }])
    .webp({ quality: 88, alphaQuality: 90 })
    .toFile(out)
}

async function main() {
  await mkdir(OUT_PORTRAIT, { recursive: true })
  await mkdir(OUT_FACE, { recursive: true })
  const files = (await readdir(SRC)).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort()
  const manifest = { version: 1, portraits: {}, faces: {} }
  for (const f of files) {
    const id = f.replace(/\.[^.]+$/, '')
    const src = path.join(SRC, f)
    await portrait(await keyed(src), path.join(OUT_PORTRAIT, `${id}.webp`))
    await face(src, path.join(OUT_FACE, `${id}.webp`))
    manifest.portraits[id] = `/art/portraits/${id}.webp`
    manifest.faces[id] = `/art/faces/${id}.webp`
  }
  await writeFile(MANIFEST, JSON.stringify(manifest, null, 2) + '\n')
  console.log(`processed ${files.length} athletes -> ${path.relative(ROOT, MANIFEST)}`)
}

if (process.argv[1]?.endsWith('process-sprites.mjs')) {
  await main()
}
