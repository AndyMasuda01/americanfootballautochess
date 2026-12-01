import { describe, expect, it } from 'vitest'
import { AI_TEAMS, HUMAN_TEAM, jerseysClash, matchupKits, teamFor } from '../../src/data/teams.ts'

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
