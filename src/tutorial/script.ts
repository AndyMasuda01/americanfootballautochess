import type { MatchControllerState } from '../app/matchController.ts'
import type { MatchAction } from '../app/matchReducer.ts'
import { ATHLETE_BY_ID } from '../data/athletes.ts'
import { selectedCalls } from '../sim/calls.ts'
import { fitLabel, roleFit, roleForHex } from '../sim/hex.ts'
import { isPlaced } from '../sim/formation.ts'
import type { Hex, ShopState, Side } from '../sim/types.ts'

/** Shop order for the practice match. Costs come from the athlete definitions. */
export const TUTORIAL_SHOP_IDS = ['qb_tad', 'ol_gus', 'wr_lane', 'k_banks', 'cb_finn'] as const

const QB = 'qb_tad'
const KICKER = 'k_banks'
const CORNER = 'cb_finn'

export function tutorialShop(): ShopState {
  return {
    offers: TUTORIAL_SHOP_IDS.map((id) => ({
      offerId: `tutorial_${id}`,
      athleteDefinitionId: id,
      cost: ATHLETE_BY_ID[id]!.cost,
    })),
    rerollCount: 0,
    locked: false,
  }
}

export type TutorialStepId = 'buy-qb' | 'place-qb' | 'bench-kicker' | 'place-cb' | 'calls' | 'ready' | 'watch'

const START_OFFENSE_CALL = 'call_mesh'
const START_DEFENSE_CALL = 'call_cover3'

export type TutorialStep = {
  id: TutorialStepId
  title: string
  body: string
  /** data-testid of the control to ring. Hex and bench targets use the in-world glow. */
  spotlight: string | null
}

function human(state: MatchControllerState) {
  const coach = state.match.coaches.find((c) => c.id === state.humanId)
  if (!coach) throw new Error('Human coach missing')
  return coach
}

function owned(state: MatchControllerState, definitionId: string) {
  return human(state).board.roster.find((r) => r.definitionId === definitionId) ?? null
}

function hexOf(state: MatchControllerState, definitionId: string, side: Side): Hex | null {
  const inst = owned(state, definitionId)
  if (!inst) return null
  return human(state).board[side][inst.instanceId] ?? null
}

function onGreat(state: MatchControllerState, definitionId: string, side: Side): boolean {
  const hex = hexOf(state, definitionId, side)
  const def = ATHLETE_BY_ID[definitionId]
  if (!hex || !def) return false
  return fitLabel(roleFit(def, roleForHex(side, hex))) === 'Great'
}

function offerTestId(state: MatchControllerState, definitionId: string): string | null {
  const i = state.shop.offers.findIndex((o) => o?.athleteDefinitionId === definitionId)
  return i >= 0 ? `shop-offer-${i}` : null
}

function isBuyOf(state: MatchControllerState, action: MatchAction, definitionId: string): boolean {
  if (action.type !== 'buy') return false
  const offer = state.shop.offers.find((o) => o?.offerId === action.offerId)
  return offer?.athleteDefinitionId === definitionId
}

function moves(action: MatchAction, instanceId: string): boolean {
  if (action.type === 'place' || action.type === 'unplace' || action.type === 'bench') return action.instanceId === instanceId
  return false
}

const ALWAYS: MatchAction['type'][] = ['tick', 'pauseExtend', 'message', 'load', 'new']

/** The first lesson that the board does not satisfy yet. */
export function currentTutorialStep(state: MatchControllerState): TutorialStep | null {
  const qb = owned(state, QB)
  const qbGreat = onGreat(state, QB, 'offense')
  const kicker = owned(state, KICKER)
  const kickerBenched = !!kicker && !isPlaced(human(state).board, kicker.instanceId)
  const cbGreat = onGreat(state, CORNER, 'defense')

  if (!qb) {
    return {
      id: 'buy-qb',
      title: 'Sign a quarterback',
      body: 'Buy Chip Dalrymple. He is your quarterback.',
      spotlight: offerTestId(state, QB),
    }
  }
  if (!qbGreat) {
    return {
      id: 'place-qb',
      title: 'Put him in the pocket',
      body: isPlaced(human(state).board, qb.instanceId)
        ? 'That spot is a poor fit. Drag Chip onto the glowing gold row.'
        : 'Drag Chip onto the gold row. That glow is where a quarterback fits.',
      spotlight: null,
    }
  }
  if (!kickerBenched) {
    return {
      id: 'bench-kicker',
      title: 'Kickers stay on the bench',
      body: kicker
        ? 'Drag Bartholomew back onto the bench. He kicks from there and does not take a hex.'
        : 'Buy Bartholomew. He kicks for you from the bench, so leave him there. The bench lights up while you hold him.',
      spotlight: kicker ? null : offerTestId(state, KICKER),
    }
  }
  if (!cbGreat) {
    const onDefense = state.placementSide === 'defense'
    const cb = owned(state, CORNER)
    const placed = hexOf(state, CORNER, 'defense')
    return {
      id: 'place-cb',
      title: onDefense ? 'Start a corner' : 'Now your defense',
      body: !onDefense
        ? 'Switch to Defense, then start Lockdown Smith on a corner.'
        : !cb
          ? 'Buy Lockdown Smith and drag him onto a glowing corner.'
          : placed
            ? 'Drag Lockdown onto a glowing corner. That is his fit.'
            : 'Drag Lockdown onto a glowing corner.',
      spotlight: !onDefense ? 'side-defense' : cb ? null : offerTestId(state, CORNER),
    }
  }
  const defenseIds = selectedCalls(human(state), 'defense')
  const offenseIds = selectedCalls(human(state), 'offense')
  const defenseCalled = defenseIds.length >= 2
  const offenseCalled = offenseIds.length >= 2
  if (state.phase === 'prep' && (!defenseCalled || !offenseCalled)) {
    const ids = defenseCalled ? offenseIds : defenseIds
    const starter = defenseCalled ? START_OFFENSE_CALL : START_DEFENSE_CALL
    const kept = ids.length === 1 && ids[0] === starter
    return {
      id: 'calls',
      title: defenseCalled ? 'Call the offense' : 'Call the defense',
      body: defenseCalled
        ? kept
          ? 'Mesh is on. Tap a second play and leave both lit. Each snap picks one of them.'
          : 'Leave two plays lit. Tap another one. Each snap picks one of the calls you leave on.'
        : kept
          ? 'Cover 3 is on. Tap a second coverage and leave both lit. Each snap picks one of them.'
          : 'Leave two coverages lit. Tap another one. Each snap picks one of the calls you leave on.',
      spotlight: 'playcaller',
    }
  }
  if (state.phase === 'prep') {
    return {
      id: 'ready',
      title: 'Kick off',
      body: 'Your lineup and calls are in. Press Ready.',
      spotlight: 'ready',
    }
  }
  if (state.phase === 'combat') {
    return {
      id: 'watch',
      title: 'Watch the series',
      body: 'Your offense plays first, then theirs. Skip is there after the first snap.',
      spotlight: null,
    }
  }
  return null
}

/** Drop a blocked action. Ending the practice series stops on the summary instead of starting round 2. */
export function gateTutorialAction(state: MatchControllerState, action: MatchAction): MatchAction | null {
  if (ALWAYS.includes(action.type)) return action
  const step = currentTutorialStep(state)
  if (!step) return null
  if (!allows(state, step.id, action)) return null
  if (action.type === 'skipCombat') return { type: 'presentResult' }
  if (action.type === 'seriesDone' && state.combat?.step === 'opponent-offense') return { type: 'presentResult' }
  return action
}

function allows(state: MatchControllerState, id: TutorialStepId, action: MatchAction): boolean {
  if (action.type === 'select') return true
  const qb = owned(state, QB)
  const kicker = owned(state, KICKER)
  const cb = owned(state, CORNER)
  // A kicker dropped onto a hex regresses to the bench step, so he can always be moved back.
  if (kicker && moves(action, kicker.instanceId)) return true
  if (id === 'buy-qb') return isBuyOf(state, action, QB)
  if (id === 'place-qb') return !!qb && moves(action, qb.instanceId)
  if (id === 'bench-kicker') return isBuyOf(state, action, KICKER) || (!!kicker && moves(action, kicker.instanceId))
  if (id === 'place-cb') return action.type === 'setSide' || isBuyOf(state, action, CORNER) || (!!cb && moves(action, cb.instanceId))
  if (id === 'calls') return action.type === 'setCall' || action.type === 'setSide'
  if (id === 'ready') return action.type === 'ready' || action.type === 'setSide' || action.type === 'setCall'
  if (id === 'watch') return action.type === 'seriesDone' || action.type === 'skipCombat'
  return false
}
