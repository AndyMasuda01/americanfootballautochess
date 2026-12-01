import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { faceDecalUrl, portraitUrl } from '../../../src/data/art.ts'
import { ATHLETES } from '../../../src/data/athletes.ts'
// @ts-expect-error plain JS build script without type declarations
import { keyMagenta } from '../../../scripts/process-sprites.mjs'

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
