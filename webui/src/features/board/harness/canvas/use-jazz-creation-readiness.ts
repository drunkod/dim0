import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useBoardAppStore } from "../store/board-app-store"

/** A local readiness token belongs to one committed board/folder mount.
 * It is not a permission grant: every entry and completion also reads the
 * current authoritative role from the board store.
 */
export function useJazzCreationReadiness(enabled: boolean, boardId: string | null, rootId: string | null) {
  const scope = useMemo(() => ({ enabled, boardId, rootId }), [enabled, boardId, rootId])
  const active = useRef<typeof scope | null>(null)
  const hydrated = useRef<typeof scope | null>(null)
  const [hydratedScope, setHydratedScope] = useState<typeof scope | null>(null)
  const canEdit = useBoardAppStore(s => s.canEdit)
  const role = useBoardAppStore(s => s.boardRole)

  useLayoutEffect(() => {
    active.current = scope
    return () => {
      if (active.current === scope) active.current = null
      if (hydrated.current === scope) hydrated.current = null
    }
  }, [scope])

  const isCurrentScope = useCallback(() => {
    const current = useBoardAppStore.getState()
    return active.current === scope && current.boardId === boardId && (current.rootId ?? null) === rootId
  }, [scope, boardId, rootId])

  const clearHydrated = useCallback(() => {
    if (!isCurrentScope()) return
    hydrated.current = null
    setHydratedScope(null)
  }, [isCurrentScope])

  const markHydrated = useCallback(() => {
    if (!enabled || !boardId || !isCurrentScope()) return
    hydrated.current = scope
    setHydratedScope(scope)
  }, [scope, enabled, boardId, isCurrentScope])

  const canCreateNow = useCallback(() => {
    if (!enabled) return true
    const current = useBoardAppStore.getState()
    return !!boardId && isCurrentScope() && hydrated.current === scope && current.canEdit &&
      (current.boardRole === "owner" || current.boardRole === "member")
  }, [enabled, boardId, scope, isCurrentScope])

  const allowed = !enabled || (!!boardId && hydratedScope === scope && canEdit &&
    (role === "owner" || role === "member"))
  // Viewer hydration is sufficient for read-only surfaces; it is not edit permission.
  const surfaceReady = !enabled || (!!boardId && hydratedScope === scope && role !== null)
  return { allowed, surfaceReady, isCurrentScope, markHydrated, clearHydrated, canCreateNow }
}
