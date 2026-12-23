import { useMemo, useSyncExternalStore } from "react"
import type { CanvasStore } from "@canvas-harness/core"
import { readAuthoring } from "../../community-page/authoring"
import { projectCommunityPage } from "../../community-page/model"
import { readPersonalPageJazzAccount } from "../../jazz/jazz-auth-client"
import { readJazzPageSessionRevision, subscribeJazzPageSession } from "../../jazz/jazz-page-session-owner"
import { readConfirmedBoardProjection, subscribeConfirmedBoardProjection,
  type ConfirmedBoardProjection } from "../../view-data/confirmed-board"
import { isBoardCanvasPath, useBoardAppStore } from "../store/board-app-store"
import { createNativePersonalPageOwner, sameNativePersonalPageSelection,
  type NativePersonalPageSelection } from "./personal-page-native-owner"

const noScope = () => null
const noSubscription = () => () => {}
const noteIds = new WeakMap<ConfirmedBoardProjection, string | null>()

function scheduleNote(snapshot: ConfirmedBoardProjection) {
  const existing = noteIds.get(snapshot)
  if (existing !== undefined) return existing
  // Check precisely the same validated Schedule projection the participant sees.
  const note = projectCommunityPage(snapshot)?.template === "schedule" ? readAuthoring(snapshot).current?.id : null
  const result = note || null
  noteIds.set(snapshot, result)
  return result
}

/** First-party owner for the isolated opt-in native Page, not a new Board or Applet task. */
export function useNativePersonalPageSource(enabled: boolean, store: CanvasStore) {
  const browserEnabled = enabled && typeof window !== "undefined" && typeof document !== "undefined"
  const port = useMemo(() => {
    if (!browserEnabled) return null
    let previous: NativePersonalPageSelection | null = null
    return {
      getSelection(): NativePersonalPageSelection | null {
        const { boardId, rootId, boardRole, boardVisibility, viewMode } = useBoardAppStore.getState()
        const roleAllowsPage = boardRole === "owner" || boardRole === "member" || boardRole === "viewer"
        const sessionRevision = readJazzPageSessionRevision()
        const snapshot = readConfirmedBoardProjection(store)
        if (!boardId || viewMode !== "page" || !isBoardCanvasPath(window.location.pathname, boardId) ||
            boardVisibility !== "private" || !roleAllowsPage || !sessionRevision || !snapshot ||
            snapshot.boardId !== boardId || snapshot.rootId !== rootId || snapshot.publicRead || !snapshot.accountId) {
          return previous = null
        }
        const expectedPageId = scheduleNote(snapshot)
        if (!expectedPageId) return previous = null
        const current = { boardId, rootId, accountId: snapshot.accountId, expectedPageId, sessionRevision }
        if (!sameNativePersonalPageSelection(previous, current)) previous = Object.freeze(current)
        return previous
      },
      subscribe(listener: () => void) {
        const stopScope = useBoardAppStore.subscribe(listener)
        const stopBoard = subscribeConfirmedBoardProjection(store, listener)
        const stopAuth = subscribeJazzPageSession(listener)
        window.addEventListener("popstate", listener)
        return () => {
          stopScope(); stopBoard(); stopAuth()
          window.removeEventListener("popstate", listener)
        }
      },
    }
  }, [browserEnabled, store])
  const selection = useSyncExternalStore(port?.subscribe ?? noSubscription, port?.getSelection ?? noScope, noScope)
  return useMemo(() => port ? createNativePersonalPageOwner({
    enabled: browserEnabled,
    selection,
    readSelection: port.getSelection,
    subscribeSelection: port.subscribe,
    readFreshIdentity: readPersonalPageJazzAccount,
  }) : undefined, [browserEnabled, port, selection])
}
