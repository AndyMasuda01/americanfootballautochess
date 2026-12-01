import { existsSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CROWD_CLIPS, crowdClipUrl } from '../../../src/audio/crowd.ts'

describe('crowd clips', () => {
  it('every clip the game loads is built into public/', () => {
    expect(CROWD_CLIPS.length).toBeGreaterThan(4)
    for (const name of CROWD_CLIPS) {
      const file = `public${crowdClipUrl(name)}`
      expect(existsSync(file), file).toBe(true)
      expect(statSync(file).size).toBeGreaterThan(10_000)
    }
  })
})
