import type { VfxKind } from './choreo.ts'

export type FxEvent =
  | { type: 'vfx'; kind: VfxKind; x: number; z: number; intensity: number; color?: string }
  | { type: 'shake'; amount: number }
  | { type: 'hitstop'; ms: number }
  | { type: 'stinger'; text: string; color: string; x: number; z: number }
  | { type: 'flash'; color: string }

type Listener = (e: FxEvent) => void

/** Tiny pub/sub so the combat director can trigger effects without re-rendering React. */
export class FxBus {
  private listeners = new Set<Listener>()
  on(l: Listener): () => void {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  emit(e: FxEvent): void {
    for (const l of this.listeners) l(e)
  }
}
