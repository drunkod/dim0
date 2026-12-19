import { useLayoutEffect } from "react"
import type { CanvasStore } from "@canvas-harness/core"
import { useBoardAppStore } from "../store/board-app-store"

// The on-canvas Shapes picker and editing-tool admission use the same IDs.
export const SHAPE_TOOL_IDS = [
  "rect", "layered-rect", "ellipse", "diamond", "soft-diamond",
  "layered-diamond", "layered-ellipse", "tag", "thought-cloud", "capsule",
] as const
export type ShapeToolId = (typeof SHAPE_TOOL_IDS)[number]
const shapeTools: ReadonlySet<string> = new Set(SHAPE_TOOL_IDS)

export function isShapeTool(tool: string): tool is ShapeToolId {
  return shapeTools.has(tool)
}

export function needsEditableToolScope(tool: string) {
  return tool === "text" || tool === "eraser" || tool === "ink" || isShapeTool(tool)
}

// This only selects the local tool mode; it is not a write/permission check.
export function useEffectiveEditingTool(store: CanvasStore, tool: string, canEdit: boolean, scopeReady: boolean) {
  const blocked = (tool === "sheet" && !scopeReady) ||
    (needsEditableToolScope(tool) && (!canEdit || !scopeReady))
  useLayoutEffect(() => {
    if (blocked && useBoardAppStore.getState().tool === tool) {
      useBoardAppStore.getState().setTool("select")
      if (store.getInteractionState().mode === "creating-shape") store.resetInteractionState()
    }
  }, [blocked, tool, store])
  return blocked ? "select" : tool
}
