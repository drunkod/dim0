import { useEffect } from "react"
import { type CanvasStore, type Node, type NodeId, type Op } from "@canvas-harness/core"
import { makeBatch } from "@/features/board/harness/make-batch"
import { fetchIconSvg } from "./use-add-icon"

type IconNodeData = {
  src?: string
  alt?: string
  properties?: { iconData?: { icon?: { type?: "icon" | "emoji"; icon?: string; emoji?: string } } }
}

const iconNameOf = (node: Node): string | null => {
  if (node.type !== "icon") return null
  const icon = (node.data as IconNodeData | undefined)?.properties?.iconData?.icon
  return icon?.type === "icon" && icon.icon ? icon.icon : null
}

/** Resolve persisted Iconify names after initial hydration and canonical scene
 * changes. SVG markup is a client-only cache; never write it back to Jazz.
 * A later name, deletion or scope change invalidates outstanding fetches. */
export const useHydrateIconNodes = (
  store: CanvasStore,
  boardId: string | null,
  rootId: string | null,
  ready: boolean,
): void => {
  useEffect(() => {
    if (!ready || !boardId) return
    let cancelled = false
    let queued = false
    const requests = new Map<string, Promise<string | null>>()
    const failed = new Set<string>()
    const pending = new Map<NodeId, string>()

    const scan = (): void => {
      queued = false
      if (cancelled) return
      const clear: Op[] = []
      const live = new Set<NodeId>()
      for (const node of store.getAllNodes()) {
        const name = iconNameOf(node)
        if (!name) continue
        live.add(node.id)
        const data = node.data as IconNodeData
        if (data.src && data.alt === name) continue
        // Never paint a cached SVG for a different canonical name.
        if (data.src) {
          const rest = {...data}
          delete rest.src
          delete rest.alt
          clear.push({type:"node.update",id:node.id,patch:{data:rest} as Partial<Node>,prev:node})
        }
        if (pending.get(node.id) === name || failed.has(name)) continue
        pending.set(node.id, name)
        let request = requests.get(name)
        if (!request) {
          request = fetchIconSvg(name).catch(() => null)
          requests.set(name, request)
        }
        const id = node.id
        void request.then(svg => {
          if (cancelled || pending.get(id) !== name) return
          pending.delete(id)
          if (!svg) { failed.add(name); return }
          const fresh = store.getNode(id)
          if (!fresh || iconNameOf(fresh) !== name) return
          const latest = fresh.data as IconNodeData
          if (latest.src && latest.alt === name) return
          store.applyBatch(makeBatch(store, "remote", [{
            type:"node.update",id,patch:{data:{...latest,src:svg,alt:name}} as Partial<Node>,prev:fresh,
          }]))
        })
      }
      for (const id of pending.keys()) if (!live.has(id)) pending.delete(id)
      if (clear.length) store.applyBatch(makeBatch(store, "remote", clear))
    }
    const schedule = (): void => {
      if (queued || cancelled) return
      queued = true
      queueMicrotask(scan)
    }
    const unsubscribe = store.subscribe("change", schedule)
    schedule()
    return () => { cancelled = true; unsubscribe(); pending.clear() }
  }, [store, boardId, rootId, ready])
}
