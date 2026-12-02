import type { CanvasStore } from "@canvas-harness/core"

// Per-canvas coordination is ephemeral UI state, never a camera or board mutation.
type State = { active: boolean; listeners: Set<(active: boolean) => void> }
const states = new WeakMap<CanvasStore, State>()
const stateFor = (store: CanvasStore): State => {
  let state = states.get(store)
  if (!state) {
    state = { active: false, listeners: new Set() }
    states.set(store, state)
  }
  return state
}
export const isGenerationActive = (store: CanvasStore): boolean => stateFor(store).active
export function setGenerationActive(store: CanvasStore, active: boolean): void {
  const state = stateFor(store)
  if (state.active === active) return
  state.active = active
  for (const listener of state.listeners) listener(active)
}
export function subscribeGeneration(store: CanvasStore, listener: (active: boolean) => void): () => void {
  const state = stateFor(store)
  state.listeners.add(listener)
  return () => { state.listeners.delete(listener) }
}
