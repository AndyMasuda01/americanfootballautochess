import { describe, expect, it } from 'vitest'
import { humanCoach, tutorialMatch } from '../../../src/app/matchController.ts'
import { matchReducer, type MatchAction } from '../../../src/app/matchReducer.ts'
import type { MatchControllerState } from '../../../src/app/matchController.ts'
import { currentTutorialStep, gateTutorialAction, TUTORIAL_SHOP_IDS } from '../../../src/tutorial/script.ts'

const NOW = 1_000_000

function apply(state: MatchControllerState, action: MatchAction): MatchControllerState {
  const gated = gateTutorialAction(state, action)
  if (!gated) return state
  return matchReducer(state, gated)
}

describe('practice tutorial', () => {
  it('opens a two-coach match with the scripted shop and no clock or Kickoff', () => {
    const state = tutorialMatch(NOW)
    expect(state.match.coaches).toHaveLength(2)
    expect(state.passiveOffer).toBeNull()
    expect(state.prepEndsAt).toBeNull()
    expect(state.shop.offers.map((o) => o?.athleteDefinitionId)).toEqual([...TUTORIAL_SHOP_IDS])
    expect(currentTutorialStep(state)?.id).toBe('buy-qb')
  })

  it('does not auto-ready when the prep clock is frozen', () => {
    const state = apply(tutorialMatch(NOW), { type: 'tick', now: NOW + 999_999 })
    expect(state.phase).toBe('prep')
    expect(currentTutorialStep(state)?.id).toBe('buy-qb')
  })

  it('only accepts the action the current step is teaching', () => {
    let state = tutorialMatch(NOW)
    const gus = state.shop.offers[1]!
    expect(gateTutorialAction(state, { type: 'buy', offerId: gus.offerId })).toBeNull()
    expect(gateTutorialAction(state, { type: 'ready' })).toBeNull()
    expect(gateTutorialAction(state, { type: 'setSide', side: 'defense' })).toBeNull()

    state = apply(state, { type: 'buy', offerId: state.shop.offers[0]!.offerId })
    expect(currentTutorialStep(state)?.id).toBe('place-qb')
    const qb = humanCoach(state).board.roster[0]!
    state = apply(state, { type: 'place', side: 'offense', instanceId: qb.instanceId, hex: { col: 3, row: 0 } })
    expect(currentTutorialStep(state)?.id).toBe('place-qb')
    expect(currentTutorialStep(state)?.body).toMatch(/poor fit/)

    state = apply(state, { type: 'place', side: 'offense', instanceId: qb.instanceId, hex: { col: 3, row: 1 } })
    expect(currentTutorialStep(state)?.id).toBe('bench-kicker')
    expect(gateTutorialAction(state, { type: 'ready' })).toBeNull()

    const kickerOffer = state.shop.offers.find((o) => o?.athleteDefinitionId === 'k_banks')!
    state = apply(state, { type: 'buy', offerId: kickerOffer.offerId })
    expect(currentTutorialStep(state)?.id).toBe('place-cb')

    const kicker = humanCoach(state).board.roster.find((r) => r.definitionId === 'k_banks')!
    state = apply(state, { type: 'place', side: 'defense', instanceId: kicker.instanceId, hex: { col: 0, row: 0 } })
    expect(currentTutorialStep(state)?.id).toBe('bench-kicker')
    state = apply(state, { type: 'unplace', side: 'defense', instanceId: kicker.instanceId })
    expect(currentTutorialStep(state)?.id).toBe('place-cb')

    state = apply(state, { type: 'setSide', side: 'defense' })
    const cbOffer = state.shop.offers.find((o) => o?.athleteDefinitionId === 'cb_finn')!
    state = apply(state, { type: 'buy', offerId: cbOffer.offerId })
    const cb = humanCoach(state).board.roster.find((r) => r.definitionId === 'cb_finn')!
    state = apply(state, { type: 'place', side: 'defense', instanceId: cb.instanceId, hex: { col: 0, row: 0 } })
    expect(currentTutorialStep(state)?.id).toBe('place-cb')
    state = apply(state, { type: 'place', side: 'defense', instanceId: cb.instanceId, hex: { col: 0, row: 2 } })
    expect(currentTutorialStep(state)?.id).toBe('calls')
    expect(gateTutorialAction(state, { type: 'ready' })).toBeNull()
    expect(gateTutorialAction(state, { type: 'setCall', side: 'defense', playCallId: 'call_blitz_arena' })?.type).toBe('setCall')

    state = apply(state, { type: 'setCall', side: 'defense', playCallId: 'call_blitz_arena' })
    expect(currentTutorialStep(state)?.id).toBe('calls')
    expect(currentTutorialStep(state)?.body).toMatch(/second play/)
    state = apply(state, { type: 'setCall', side: 'defense', playCallId: 'call_cover3' })
    expect(currentTutorialStep(state)?.body).toMatch(/two coverages/)
    state = apply(state, { type: 'setCall', side: 'defense', playCallId: 'call_cover3' })
    expect(currentTutorialStep(state)?.body).toMatch(/second play/)
    state = apply(state, { type: 'setCall', side: 'offense', playCallId: 'call_four_verts' })
    expect(currentTutorialStep(state)?.id).toBe('ready')

    const round = state.match.round
    state = apply(state, { type: 'ready' })
    expect(state.phase).toBe('combat')
    expect(currentTutorialStep(state)?.id).toBe('watch')

    state = apply(state, { type: 'seriesDone', now: NOW })
    expect(state.phase).toBe('combat')
    expect(state.combat?.step).toBe('opponent-offense')

    state = apply(state, { type: 'seriesDone', now: NOW })
    expect(state.phase).toBe('roundSummary')
    expect(state.match.round).toBe(round)
    expect(currentTutorialStep(state)).toBeNull()
    expect(gateTutorialAction(state, { type: 'continue', now: NOW })).toBeNull()
  })

  it('skip ends the practice on the summary instead of starting another round', () => {
    let state = tutorialMatch(NOW)
    state = apply(state, { type: 'buy', offerId: 'tutorial_qb_tad' })
    const qb = humanCoach(state).board.roster[0]!.instanceId
    state = apply(state, { type: 'place', side: 'offense', instanceId: qb, hex: { col: 3, row: 1 } })
    state = apply(state, { type: 'buy', offerId: 'tutorial_k_banks' })
    state = apply(state, { type: 'setSide', side: 'defense' })
    state = apply(state, { type: 'buy', offerId: 'tutorial_cb_finn' })
    const cb = humanCoach(state).board.roster.find((r) => r.definitionId === 'cb_finn')!.instanceId
    state = apply(state, { type: 'place', side: 'defense', instanceId: cb, hex: { col: 0, row: 2 } })
    state = apply(state, { type: 'setCall', side: 'defense', playCallId: 'call_man_double' })
    state = apply(state, { type: 'setCall', side: 'offense', playCallId: 'call_mesh' })
    expect(currentTutorialStep(state)?.id).toBe('calls')
    state = apply(state, { type: 'setCall', side: 'offense', playCallId: 'call_qb_draw' })
    state = apply(state, { type: 'ready' })
    const round = state.match.round
    state = apply(state, { type: 'skipCombat', now: NOW })
    expect(state.phase).toBe('roundSummary')
    expect(state.summary).not.toBeNull()
    expect(state.match.round).toBe(round)
  })
})
