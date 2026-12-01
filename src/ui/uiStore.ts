import { useSyncExternalStore } from 'react'

export type HoverTarget =
  | { kind: 'instance'; instanceId: string; coachId: string; x: number; y: number }
  | { kind: 'definition'; definitionId: string; x: number; y: number }
  | { kind: 'unit'; uid: string; x: number; y: number }

export type UiState = {
  hover: HoverTarget | null
  dragging: string | null
  /** Pointer is over the shop bar while dragging (drop = sell). */
  overShop: boolean
  scoutingId: string | null
  playCallerOpen: boolean
  paused: boolean
  settingsOpen: boolean
}

let state: UiState = { hover: null, dragging: null, overShop: false, scoutingId: null, playCallerOpen: false, paused: false, settingsOpen: false }
const listeners = new Set<() => void>()

export function getUi(): UiState {
  return state
}

export function setUi(patch: Partial<UiState>): void {
  state = { ...state, ...patch }
  for (const l of listeners) l()
}

export function useUi<T>(select: (s: UiState) => T): T {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => select(state),
    () => select(state),
  )
}
