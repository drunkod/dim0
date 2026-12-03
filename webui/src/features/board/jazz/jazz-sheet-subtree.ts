import type { CanvasStore, NodeId } from "@canvas-harness/core"

const handlers = new WeakMap<CanvasStore, (roots: NodeId[]) => Promise<boolean>>()

/** Register the scoped Jazz Sheet deletion command for one canvas lifecycle. */
export function installJazzSheetDeleteHandler(
  store: CanvasStore,
  handler: (roots: NodeId[]) => Promise<boolean>,
): () => void {
  handlers.set(store, handler)
  return () => {
    if (handlers.get(store) === handler) handlers.delete(store)
  }
}

/** Let an authorized Jazz board handle a Sheet gesture before local deletion. */
export function tryJazzSheetDelete(store: CanvasStore, roots: NodeId[]): Promise<boolean> | null {
  const handler = handlers.get(store)
  return handler ? handler(roots) : null
}
