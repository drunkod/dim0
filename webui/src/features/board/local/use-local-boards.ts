import { useCallback, useEffect, useRef, useState } from "react"
import { create } from "zustand"
import type { BoardMeta } from "@/features/board/model"
import { newLocalBoard, pendingJazzAdoptionIds } from "@/features/board/persist/local/board-registry"
import type { BoardRegistry } from "@/features/board/persist/local/board-registry"
import { requestPersistentStorage } from "@/features/board/persist/local/persist-storage"
import { getLocalStores } from "@/features/local-stores"


/**
 * Shared revision counter, bumped on every local-board mutation. Each
 * `useLocalBoards` instance subscribes and re-reads on change, so a create /
 * delete / rename from one mount (e.g. the top-left header) is reflected in the
 * others (sidebar LOCAL list, dashboard cards) without a remount — the registry
 * itself has no change notification, and the instances hold independent state.
 */
const useLocalBoardsRevision = create<{ rev: number; bump: () => void }>((set) => ({
  rev: 0,
  bump: () => set((s) => ({ rev: s.rev + 1 })),
}))


/** List/create/delete/rename local-only boards via the shared BoardRegistry — offline, no account. */
export function useLocalBoards() {
  const [boards, setBoards] = useState<BoardMeta[]>([])
  const [ready, setReady] = useState(false)
  const [pendingSyncIds, setPendingSyncIds] = useState<Set<string>>(() => new Set())
  const registryRef = useRef<BoardRegistry | null>(null)
  const rev = useLocalBoardsRevision((s) => s.rev)
  const bump = useLocalBoardsRevision((s) => s.bump)

  useEffect(() => {
    void requestPersistentStorage()
    let cancelled = false
    void getLocalStores().then((stores) => {
      if (cancelled) return
      registryRef.current = stores.boards
      return Promise.all([stores.boards.listBoards(), pendingJazzAdoptionIds(stores.engine)]).then(([list,ids]) => {
        if (!cancelled) {
          setBoards(list)
          setPendingSyncIds(ids)
          setReady(true)
        }
      })
    })
    // The engine is app-wide (owned by the composition root) — don't close it here.
    return () => {
      cancelled = true
      registryRef.current = null
    }
  }, [])

  // Re-read whenever any instance mutates (shared revision bump). No-op on the
  // first render (rev 0) — the registry isn't open yet; the mount effect loads.
  useEffect(() => {
    const registry = registryRef.current
    if (registry) void registry.listBoards().then(setBoards)
  }, [rev])

  const refresh = useCallback(async () => {
    const registry = registryRef.current
    if (registry) {
      setBoards(await registry.listBoards())
      setPendingSyncIds(await pendingJazzAdoptionIds((await getLocalStores()).engine))
    }
  }, [])

  useEffect(() => {
    const refreshBoards = () => { void refresh() }
    window.addEventListener("focus", refreshBoards)
    window.addEventListener("sashai:local-board-adopted", refreshBoards)
    window.addEventListener("sashai:local-board-sync-changed", refreshBoards)
    window.addEventListener("storage", refreshBoards)
    return () => {
      window.removeEventListener("focus", refreshBoards)
      window.removeEventListener("sashai:local-board-adopted", refreshBoards)
      window.removeEventListener("sashai:local-board-sync-changed", refreshBoards)
      window.removeEventListener("storage", refreshBoards)
    }
  }, [refresh])

  const createBoard = useCallback(
    async (title: string): Promise<BoardMeta | null> => {
      // A dashboard/sidebar click can arrive before the mounting effect has
      // installed its registry. Join the composition root's single-flight open
      // instead of silently dropping that user's create request.
      const registry = registryRef.current ?? await getLocalStores().then(stores => stores.boards, () => null)
      if (!registry) return null
      const meta = newLocalBoard(title.trim() || "Untitled board", Date.now())
      await registry.createBoard(meta)
      bump()
      return meta
    },
    [bump],
  )

  const deleteBoard = useCallback(
    async (id: string): Promise<void> => {
      const registry = registryRef.current
      if (!registry) return
      await registry.deleteBoard(id)
      bump()
    },
    [bump],
  )

  const renameBoard = useCallback(
    async (id: string, title: string): Promise<void> => {
      const registry = registryRef.current
      if (!registry) return
      await registry.renameBoard(id, title.trim() || "Untitled board")
      bump()
    },
    [bump],
  )

  return { boards, ready, pendingSyncIds, createBoard, deleteBoard, renameBoard, refresh }
}
