import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { hashPresentationLog } from '../../../src/sim/hash.ts'
import { resolvePlay } from '../../../src/sim/playResolver.ts'
import { IDS, playInput, team } from './fixtures.ts'

const A = team('A', IDS.slice(0, 16))
const B = team('B', IDS.slice(12, 28))

describe('sim determinism', () => {
  it('same seed yields an identical presentation hash and tracks', () => {
    const runs = Array.from({ length: 3 }, () => resolvePlay(playInput(A, B, 'call_four_verts', 'call_soft_zone', 12_345)))
    expect(new Set(runs.map((r) => hashPresentationLog(r.events))).size).toBe(1)
    expect(new Set(runs.map((r) => JSON.stringify(r.tracks))).size).toBe(1)
  })

  it('different seeds diverge', () => {
    const hashes = new Set(Array.from({ length: 8 }, (_, s) => JSON.stringify(resolvePlay(playInput(A, B, 'call_mesh', 'call_cover3', s)).tracks)))
    expect(hashes.size).toBeGreaterThan(1)
  })

  it('src/sim stays pure: no react, three, or DOM imports', () => {
    const simDir = join(process.cwd(), 'src/sim')
    for (const file of readdirSync(simDir).filter((f) => f.endsWith('.ts'))) {
      const text = readFileSync(join(simDir, file), 'utf8')
      expect(text, file).not.toMatch(/from ['"](react|three|@react-three)/)
      expect(text, file).not.toMatch(/\b(document|window)\./)
    }
  })
})
