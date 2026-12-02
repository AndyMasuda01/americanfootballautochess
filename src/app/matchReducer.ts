import type { Hex, Side } from '../sim/types.ts'
import {
  advanceSeries,
  buyFromShop,
  buyXp,
  choosePassive,
  continueFromSummary,
  extendPrep,
  presentRoundResult,
  initHumanMatch,
  markReady,
  placeAthlete,
  reroll,
  selectAthlete,
  sellAthlete,
  setPlacementSide,
  setPlayCall,
  skipCombat,
  tick,
  toggleLock,
  toggleOfferLock,
  arrangeBench,
  unplaceAthlete,
  type MatchControllerState,
  type TestFlags,
} from './matchController.ts'

export type MatchAction =
  | { type: 'new'; seed: number; flags: TestFlags; now: number }
  | { type: 'load'; state: MatchControllerState }
  | { type: 'buy'; offerId: string }
  | { type: 'sell'; instanceId: string }
  | { type: 'reroll' }
  | { type: 'buyXp' }
  | { type: 'toggleLock' }
  | { type: 'lockOffer'; offerId: string }
  | { type: 'select'; instanceId: string | null }
  | { type: 'setSide'; side: Side }
  | { type: 'place'; side: Side; instanceId: string; hex: Hex }
  | { type: 'unplace'; side: Side; instanceId: string }
  | { type: 'bench'; side: Side; instanceId: string; slot: number }
  | { type: 'setCall'; side: Side; playCallId: string }
  | { type: 'ready' }
  | { type: 'pickPassive'; id: string }
  | { type: 'tick'; now: number }
  | { type: 'seriesDone'; now?: number }
  | { type: 'skipCombat'; now?: number }
  | { type: 'presentResult' }
  | { type: 'continue'; now: number }
  | { type: 'pauseExtend'; ms: number }
  | { type: 'message'; text: string }

export function matchReducer(state: MatchControllerState, action: MatchAction): MatchControllerState {
  switch (action.type) {
    case 'new':
      return initHumanMatch(action.seed, action.flags, action.now)
    case 'load':
      return action.state
    case 'buy':
      return buyFromShop(state, action.offerId)
    case 'sell':
      return sellAthlete(state, action.instanceId)
    case 'reroll':
      return reroll(state)
    case 'buyXp':
      return buyXp(state)
    case 'toggleLock':
      return toggleLock(state)
    case 'lockOffer':
      return toggleOfferLock(state, action.offerId)
    case 'select':
      return selectAthlete(state, action.instanceId)
    case 'setSide':
      return setPlacementSide(state, action.side)
    case 'place':
      return placeAthlete(state, action.side, action.instanceId, action.hex)
    case 'unplace':
      return unplaceAthlete(state, action.side, action.instanceId)
    case 'bench':
      return arrangeBench(state, action.side, action.instanceId, action.slot)
    case 'setCall':
      return setPlayCall(state, action.side, action.playCallId)
    case 'ready':
      return markReady(state)
    case 'pickPassive':
      return choosePassive(state, action.id)
    case 'tick':
      return tick(state, action.now)
    case 'seriesDone':
      return advanceSeries(state, action.now ?? Date.now())
    case 'skipCombat':
      return skipCombat(state, action.now ?? Date.now())
    case 'presentResult':
      return presentRoundResult(state)
    case 'continue':
      return continueFromSummary(state, action.now)
    case 'pauseExtend':
      return extendPrep(state, action.ms)
    case 'message':
      return { ...state, message: action.text }
  }
}
