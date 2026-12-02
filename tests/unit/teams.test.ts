import { describe, expect, it } from 'vitest'
import { AI_TEAMS, HUMAN_TEAM, fieldKits, jerseysClash, matchupKits, teamFor } from '../../src/data/teams.ts'

const HUMAN = 'human'

describe('team colors', () => {
  it('gives every coach slot its own franchise, and ghosts the colors of the coach they copy', () => {
    expect(teamFor(HUMAN, HUMAN)).toBe(HUMAN_TEAM)
    expect(teamFor(`ghost_${HUMAN}`, HUMAN)).toBe(HUMAN_TEAM)
    AI_TEAMS.forEach((team, i) => {
      expect(teamFor(`ai_${i}`, HUMAN)).toBe(team)
      expect(teamFor(`ghost_ai_${i}`, HUMAN)).toBe(team)
    })
    expect(new Set(AI_TEAMS.map((t) => t.home.primary)).size).toBe(AI_TEAMS.length)
    expect(AI_TEAMS.map((t) => t.home.primary)).not.toContain(HUMAN_TEAM.home.primary)
  })

  it('deals one shared color per online seat, and that coach wears it too', () => {
    const seed = 11
    const andy = teamFor('p0', 'p0', seed)
    expect(andy).not.toBe(HUMAN_TEAM)
    expect(teamFor('p0', 'p1', seed)).toBe(andy)
    expect(teamFor('ghost_p0', 'p2', seed)).toBe(andy)
    const dealt = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => teamFor(i < 2 ? `p${i}` : `ai_${i}`, 'p0', seed).name)
    expect(new Set(dealt).size).toBe(AI_TEAMS.length)
    const first = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((s) => teamFor('p0', 'p1', s).name)
    expect(new Set(first).size).toBeGreaterThan(1)
  })

  it('puts the higher online seat in white when two franchises clash, on both screens', () => {
    const seed = 11
    let found = false
    for (let a = 0; a < AI_TEAMS.length && !found; a++) {
      for (let b = a + 1; b < AI_TEAMS.length; b++) {
        const you = teamFor(`p${a}`, 'p0', seed)
        const opp = teamFor(`p${b}`, 'p0', seed)
        if (!jerseysClash(you.home.primary, opp.home.primary)) continue
        const fromLow = fieldKits(`p${a}`, `p${b}`, `p${a}`, seed)
        const fromHigh = fieldKits(`p${b}`, `p${a}`, `p${b}`, seed)
        expect(fromLow.you).toBe(you.home)
        expect(fromLow.opp).toBe(opp.away)
        expect(fromHigh.you).toBe(opp.away)
        expect(fromHigh.opp).toBe(you.home)
        found = true
      }
    }
    expect(found).toBe(true)
  })

  it('puts a clashing opponent in white so the two sides never look alike', () => {
    for (const opp of AI_TEAMS) {
      const kits = matchupKits(HUMAN_TEAM, opp)
      expect(kits.you).toBe(HUMAN_TEAM.home)
      expect(jerseysClash(kits.you.primary, kits.opp.primary)).toBe(false)
      expect(kits.opp).toBe(jerseysClash(HUMAN_TEAM.home.primary, opp.home.primary) ? opp.away : opp.home)
    }
    const navy = AI_TEAMS.find((t) => t.name === 'Navy & Silver')!
    const crimson = AI_TEAMS.find((t) => t.name === 'Crimson & Gold')!
    expect(matchupKits(HUMAN_TEAM, navy).opp).toBe(navy.away)
    expect(matchupKits(HUMAN_TEAM, crimson).opp).toBe(crimson.home)
  })

  it('trims away whites in the team color so numbers stay readable', () => {
    for (const t of AI_TEAMS) {
      expect(t.away.primary).not.toBe(t.home.primary)
      expect(t.away.secondary).toBe(t.home.primary)
      expect(t.away.helmet).toBe(t.home.helmet)
    }
  })
})
