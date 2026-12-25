import { asEdgeId, asNodeId, type CanvasStore } from "@canvas-harness/core"
import { captureConfirmedDraftBase, readConfirmedRecordVersion } from "../../view-data/confirmed-board"
import { createPageViewTransition } from "./page-view-transition"


/** Ordinary native Board editor; both readers refer to this actual sync lease. */
export function createConfirmedPageViewTransition(store: CanvasStore) {
  return createPageViewTransition(
    id => readConfirmedRecordVersion(store, id),
    (id, initialValue) => {
      // The bundled EditorMount's synthetic edge-label adapter is outside
      // the Note version path. Preserve its existing handling in this fix.
      if (id.startsWith("__edge-label:") && !store.getNode(asNodeId(id)) &&
          store.getEdge(asEdgeId(id.slice("__edge-label:".length)))) return undefined
      return captureConfirmedDraftBase(store, id, initialValue)
    },
  )
}
