import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { faceDecalUrl, portraitUrl } from '../../../src/data/art.ts'
import { ATHLETES } from '../../../src/data/athletes.ts'
// @ts-expect-error plain JS build script without type declarations
import { keyMagenta, recolorCrownStripe, recolorJersey } from '../../../scripts/process-sprites.mjs'

const PUBLIC = path.resolve(import.meta.dirname, '../../../public')

describe('athlete art manifest', () => {
  it('every athlete has a portrait and face decal that exist on disk', () => {
    for (const a of ATHLETES) {
      const p = portraitUrl(a.artId)
      const f = faceDecalUrl(a.artId)
      expect(p, a.id).toBeTruthy()
      expect(f, a.id).toBeTruthy()
      expect(p!.startsWith(import.meta.env.BASE_URL), p!).toBe(true)
      expect(existsSync(path.join(PUBLIC, p!.slice(import.meta.env.BASE_URL.length))), p!).toBe(true)
      expect(existsSync(path.join(PUBLIC, f!.slice(import.meta.env.BASE_URL.length))), f!).toBe(true)
    }
  })

  it('unknown art ids fall back to null', () => {
    expect(portraitUrl('nope')).toBeNull()
    expect(faceDecalUrl('nope')).toBeNull()
  })
})

describe('recolorCrownStripe', () => {
  it('paints the crown stripe the rarity color and leaves the jersey number', () => {
    const w = 80
    const h = 80
    const d = new Uint8Array(w * h * 4)
    for (let i = 0; i < d.length; i += 4) d.set([232, 0, 138, 255], i)
    const paint = (x, y, rgb: number[]) => d.set([...rgb, 255], (y * w + x) * 4)
    for (let y = 8; y < 16; y++) for (let x = 28; x < 36; x++) paint(x, y, [250, 190, 20])
    for (let y = 40; y < 52; y++) for (let x = 30; x < 40; x++) paint(x, y, [250, 190, 20])
    const changed = recolorCrownStripe(d, w, h, 4, [0x9a, 0xa3, 0xad])
    expect(changed).toBeGreaterThan(20)
    const crown = (12 * w + 32) * 4
    expect(d[crown]).toBeLessThan(190)
    expect(d[crown + 2]).toBeGreaterThan(d[crown + 1] - 40)
    const number = (46 * w + 34) * 4
    expect(d[number]).toBe(250)
    expect(d[number + 1]).toBe(190)
  })
})

describe('recolorJersey', () => {
  it('paints the number the rarity color and leaves the white shirt and skin', () => {
    const w = 40
    const h = 40
    const d = new Uint8Array(w * h * 4)
    for (let i = 0; i < d.length; i += 4) d.set([232, 0, 138, 255], i)
    const paint = (x: number, y: number, rgb: number[]) => d.set([...rgb, 255], (y * w + x) * 4)
    for (let y = 22; y < 38; y++) for (let x = 8; x < 32; x++) paint(x, y, [245, 245, 245])
    for (let y = 26; y < 34; y++) for (let x = 14; x < 22; x++) paint(x, y, [240, 180, 20])
    paint(7, 28, [196, 140, 90])
    const changed = recolorJersey(d, w, h, 4, [0x3f, 0xbf, 0x5f])
    expect(changed).toBeGreaterThan(10)
    const num = (30 * w + 18) * 4
    expect(d[num + 1]).toBeGreaterThan(d[num])
    expect(d[num + 1]).toBeGreaterThan(d[num + 2])
    const shirt = (24 * w + 10) * 4
    expect(d[shirt]).toBe(245)
    const skin = (28 * w + 7) * 4
    expect(d[skin]).toBe(196)
  })
})

describe('keyMagenta', () => {
  function image(w: number, h: number, fill: [number, number, number]) {
    const d = new Uint8Array(w * h * 4)
    for (let i = 0; i < d.length; i += 4) d.set([...fill, 255], i)
    return d
  }

  it('makes the sampled magenta-ish backdrop transparent and keeps the subject opaque', () => {
    const w = 16, h = 16
    const d = image(w, h, [232, 0, 138])
    const center = (8 * w + 8) * 4
    d.set([240, 240, 240, 255], center)
    keyMagenta(d, w, h)
    expect(d[3]).toBe(0)
    expect(d[center + 3]).toBe(255)
  })

  it('gives near-background edge pixels partial alpha and strips magenta spill', () => {
    const w = 16, h = 16
    const d = image(w, h, [232, 0, 138])
    const edge = (8 * w + 8) * 4
    d.set([200, 80, 150, 255], edge)
    keyMagenta(d, w, h)
    expect(d[edge + 3]).toBeGreaterThan(0)
    expect(d[edge + 3]).toBeLessThan(255)
    expect(d[edge]).toBeLessThan(200)
  })
})
