// Turns AI-generated athlete art (assets/source/athletes/<artId>.jpg, flat magenta
// background) into UI portraits + circular face decals and writes the manifest
// consumed by src/data/art.ts.
//
//   node scripts/process-sprites.mjs
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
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
/** Helmet stripe and jersey trim, matching the shop rarity colors in src/data/athletes.ts. */
const TIER_STRIPE = {
  1: [0x9a, 0xa3, 0xad],
  2: [0x3f, 0xbf, 0x5f],
  3: [0x3d, 0x8b, 0xff],
  4: [0xb4, 0x5c, 0xff],
  5: [0xff, 0xb8, 0x30],
}

function sat(r, g, b) {
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  return mx === 0 ? 0 : (mx - mn) / mx
}

function luma(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function hue(r, g, b) {
  const rr = r / 255
  const gg = g / 255
  const bb = b / 255
  const mx = Math.max(rr, gg, bb)
  const mn = Math.min(rr, gg, bb)
  const d = mx - mn
  if (d < 1e-6) return 0
  let h
  if (mx === rr) h = ((gg - bb) / d) % 6
  else if (mx === gg) h = (bb - rr) / d + 2
  else h = (rr - gg) / d + 4
  return (h * 60 + 360) % 360
}

function hueDist(a, b) {
  const d = Math.abs(a - b) % 360
  return Math.min(d, 360 - d)
}

function isBackdrop(r, g, b) {
  return r > 190 && b > 90 && g < 90 && r - g > 80 && b - g > 40
}

function isWhiteShell(r, g, b) {
  return r > 228 && g > 220 && b > 210 && sat(r, g, b) < 0.16
}

/**
 * Recolors the helmet's center stripe to the rarity color, keeping its shading.
 * The band sits on the crown, left of center on these three-quarter busts, and
 * stops above the facemask so the jersey number and shoulder stripes stay put.
 */
export function recolorCrownStripe(data, w, h, channels, rgb) {
  const y0 = Math.round(h * 0.05)
  const y1 = Math.round(h * 0.17)
  const x0 = Math.round(w * 0.33)
  const x1 = Math.round(w * 0.45)
  let sr = 0
  let sg = 0
  let sb = 0
  let n = 0
  const seeds = []
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * channels
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      if (isBackdrop(r, g, b) || isWhiteShell(r, g, b) || luma(r, g, b) < 22) continue
      sr += r
      sg += g
      sb += b
      n++
      seeds.push(x, y)
    }
  }
  if (!n) return 0
  const seedHue = hue(sr / n, sg / n, sb / n)
  const seedSat = sat(sr / n, sg / n, sb / n)
  const seedL = luma(sr / n, sg / n, sb / n)
  const grayStripe = seedSat < 0.22
  const yMax = Math.round(h * 0.22)
  const xMin = Math.round(w * 0.28)
  const xMax = Math.round(w * 0.5)
  const seen = new Uint8Array(w * h)
  const stack = seeds
  let count = 0
  while (stack.length) {
    const y = stack.pop()
    const x = stack.pop()
    if (x < xMin || x >= xMax || y < 0 || y >= yMax) continue
    const p = y * w + x
    if (seen[p]) continue
    seen[p] = 1
    const i = p * channels
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    if (isBackdrop(r, g, b) || isWhiteShell(r, g, b) || luma(r, g, b) < 22) continue
    if (grayStripe) {
      if (sat(r, g, b) > 0.28 || luma(r, g, b) > 215) continue
    } else if (sat(r, g, b) < 0.2 || hueDist(hue(r, g, b), seedHue) > 26) {
      continue
    }
    const rel = luma(r, g, b) / Math.max(40, seedL)
    const shade = (c) => {
      if (rel >= 1) return Math.min(255, Math.round(c + (255 - c) * Math.min(1, (rel - 1) * 0.9)))
      return Math.round(c * Math.max(0.35, rel))
    }
    data[i] = shade(rgb[0])
    data[i + 1] = shade(rgb[1])
    data[i + 2] = shade(rgb[2])
    count++
    stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1)
  }
  return count
}

function isSkin(r, g, b) {
  const h = hue(r, g, b)
  return h >= 8 && h <= 45 && sat(r, g, b) >= 0.18 && sat(r, g, b) <= 0.75 && luma(r, g, b) >= 50 && luma(r, g, b) <= 215 && r > b + 12
}

function isFootball(r, g, b) {
  const h = hue(r, g, b)
  const L = luma(r, g, b)
  return h >= 5 && h <= 22 && L > 25 && L < 150 && sat(r, g, b) > 0.4 && r > g + 18 && g > b
}

function isJerseyWhite(r, g, b) {
  return !isBackdrop(r, g, b) && luma(r, g, b) > 185 && sat(r, g, b) < 0.12
}

/** Blue, red, purple and green trim. Yellow and orange are handled as warm trim. */
function isChromaInk(r, g, b) {
  if (isBackdrop(r, g, b) || isJerseyWhite(r, g, b) || isSkin(r, g, b) || isFootball(r, g, b)) return false
  const h = hue(r, g, b)
  const L = luma(r, g, b)
  const S = sat(r, g, b)
  if (h >= 12 && h <= 55) return false
  if (S > 0.28 && L > 16 && L < 245) return true
  return L >= 16 && L < 140 && S < 0.42
}

/** Gold and orange numbers read as skin, so they are split out and kept off the face. */
function isWarmTrim(r, g, b) {
  if (isBackdrop(r, g, b) || isJerseyWhite(r, g, b) || isFootball(r, g, b)) return false
  const h = hue(r, g, b)
  const L = luma(r, g, b)
  const S = sat(r, g, b)
  return h >= 12 && h <= 55 && S >= 0.22 && L >= 28 && L <= 240 && r > b + 8
}

/**
 * Paints the jersey number and stripes the rarity color. The white shirt, skin,
 * helmet and football stay. Shading on the trim is kept.
 */
function touchesBackdrop(data, w, h, channels, x, y) {
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const xx = x + dx
    const yy = y + dy
    if (xx < 0 || yy < 0 || xx >= w || yy >= h) return true
    const i = (yy * w + xx) * channels
    if (isBackdrop(data[i], data[i + 1], data[i + 2])) return true
  }
  return false
}

function nearWhiteJersey(data, w, h, channels, x, y, yMin) {
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const xx = x + dx
      const yy = y + dy
      if (xx < 0 || yy < yMin || xx >= w || yy >= h) continue
      const i = (yy * w + xx) * channels
      if (isJerseyWhite(data[i], data[i + 1], data[i + 2])) return true
    }
  }
  return false
}

function dye(data, i, r, g, b, rgb) {
  const rel = Math.min(0.95, Math.max(0.45, luma(r, g, b) / 190))
  data[i] = Math.round(rgb[0] * rel)
  data[i + 1] = Math.round(rgb[1] * rel)
  data[i + 2] = Math.round(rgb[2] * rel)
}

/** A colored fringe sitting on the arm, not the jersey. The flood stops there. */
function onSkin(data, w, h, channels, x, y) {
  let skin = 0
  let n = 0
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (!dx && !dy) continue
      const xx = x + dx
      const yy = y + dy
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue
      n++
      const i = (yy * w + xx) * channels
      if (isSkin(data[i], data[i + 1], data[i + 2])) skin++
    }
  }
  return n > 0 && skin / n >= 0.5
}

function floodTrim(data, w, h, channels, rgb, accept, yMin, abandonAbove) {
  const seen = new Uint8Array(w * h)
  let count = 0
  for (let y = yMin; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p0 = y * w + x
      if (seen[p0]) continue
      const i0 = p0 * channels
      const r0 = data[i0]
      const g0 = data[i0 + 1]
      const b0 = data[i0 + 2]
      if (!accept(r0, g0, b0) || touchesBackdrop(data, w, h, channels, x, y)) continue
      if (!nearWhiteJersey(data, w, h, channels, x, y, yMin)) continue
      const stack = [x, y]
      const painted = []
      let abandon = false
      while (stack.length) {
        const yy = stack.pop()
        const xx = stack.pop()
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue
        const p = yy * w + xx
        if (seen[p]) continue
        seen[p] = 1
        const i = p * channels
        const r = data[i]
        const g = data[i + 1]
        const b = data[i + 2]
        if (!accept(r, g, b) || touchesBackdrop(data, w, h, channels, xx, yy) || onSkin(data, w, h, channels, xx, yy)) continue
        if (abandonAbove !== null && yy < abandonAbove) abandon = true
        painted.push(i, r, g, b)
        dye(data, i, r, g, b, rgb)
        stack.push(xx + 1, yy, xx - 1, yy, xx, yy + 1, xx, yy - 1)
      }
      if (abandon) {
        for (let n = 0; n < painted.length; n += 4) {
          const i = painted[n]
          data[i] = painted[n + 1]
          data[i + 1] = painted[n + 2]
          data[i + 2] = painted[n + 3]
        }
      } else {
        count += painted.length / 4
      }
    }
  }
  return count
}

export function recolorJersey(data, w, h, channels, rgb) {
  const yMin = Math.round(h * 0.46)
  const faceLine = Math.round(h * 0.5)
  const warm = floodTrim(data, w, h, channels, rgb, isWarmTrim, yMin, faceLine)
  const chroma = floodTrim(data, w, h, channels, rgb, isChromaInk, yMin, null)
  return warm + chroma
}

async function athleteCosts() {
  const src = await readFile(path.join(ROOT, 'src/data/athletes.ts'), 'utf8')
  const costs = {}
  for (const m of src.matchAll(/athlete\('([a-z0-9_]+)', '[^']*', '[A-Z]+', \[[^\]]*\], (\d),/g)) {
    costs[m[1]] = Number(m[2])
  }
  return costs
}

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

async function keyed(file, tier) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const stripe = TIER_STRIPE[tier]
  if (stripe) {
    recolorJersey(data, info.width, info.height, 4, stripe)
    recolorCrownStripe(data, info.width, info.height, 4, stripe)
  }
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
  const only = new Set(process.argv.slice(2))
  const files = (await readdir(SRC)).filter((f) => /\.(jpe?g|png)$/i.test(f) && (!only.size || only.has(f.replace(/\.[^.]+$/, '')))).sort()
  const costs = await athleteCosts()
  const manifest = only.size ? JSON.parse(await readFile(MANIFEST, 'utf8')) : { version: 1, portraits: {}, faces: {} }
  for (const f of files) {
    const id = f.replace(/\.[^.]+$/, '')
    const src = path.join(SRC, f)
    await portrait(await keyed(src, costs[id]), path.join(OUT_PORTRAIT, `${id}.webp`))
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
