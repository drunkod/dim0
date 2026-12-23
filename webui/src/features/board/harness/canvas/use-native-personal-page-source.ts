import { useMemo, useSyncExternalStore } from "react"
import type { CanvasStore } from "@canvas-harness/core"
import { readAuthoring } from "../../community-page/authoring"
import { projectCommunityPage } from "../../community-page/model"
import { temporaryPersonalPageBootstrap } from "../../community-page/jazz-personal-page-session-bootstrap"
import { readPersonalPageJazzAccount } from "../../jazz/jazz-auth-client"
import { readJazzPersonalPageDirectoryRole } from "../../jazz/jazz-board-directory"
import { readJazzPageSessionRevision, subscribeJazzPageSession } from "../../jazz/jazz-page-session-owner"
import { readConfirmedBoardProjection, subscribeConfirmedBoardProjection,
  type ConfirmedBoardProjection } from "../../view-data/confirmed-board"
import { isBoardCanvasPath, useBoardAppStore } from "../store/board-app-store"
import { createNativePersonalPageOwner, sameNativePersonalPageSelection,
  type NativePersonalPageSelection } from "./personal-page-native-owner"
import { createNativePersonalPageVersionWatermark } from "./personal-page-route-watermark"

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

/** Compare the live router location before BoardScreen mirrors a history change into its store. */
function isCurrentNativePageRoute(boardId: string, rootId: string | null) {
  const { pathname, search } = window.location
  if (!isBoardCanvasPath(pathname, boardId)) return false
  const roots = new URLSearchParams(search).getAll("root_id")
  if (roots.length === 0) return rootId === null
  if (roots.length !== 1 || rootId === null) return false

  // TanStack's default search format retains JSON-quoted strings. A
  // non-string parsed value cannot match a confirmed, string-valued layer.
  try { return JSON.parse(roots[0]) === rootId } catch { return roots[0] === rootId }
}


/** First-party owner for the isolated opt-in native Page, not a new Board or Applet task. */
export function useNativePersonalPageSource(enabled: boolean, store: CanvasStore, trackWatermark = enabled) {
  const browserEnabled = enabled && typeof window !== "undefined" && typeof document !== "undefined"
  const browserTracking = (trackWatermark || enabled) && typeof window !== "undefined" && typeof document !== "undefined"
  const versionWatermark = useMemo(createNativePersonalPageVersionWatermark, [store])
  const port = useMemo(() => {
    if (!browserTracking) return null
    let previous: NativePersonalPageSelection | null = null
    function observeRoute() {
      const { boardId, rootId } = useBoardAppStore.getState()
      const snapshot = readConfirmedBoardProjection(store)
      const confirmed = snapshot && snapshot.boardId === boardId && snapshot.rootId === rootId && !snapshot.publicRead
        ? snapshot
        : null
      versionWatermark.observeRoute({
        boardId, rootId, sessionRevision: readJazzPageSessionRevision(),
        accountId: confirmed?.accountId,
        expectedPageId: confirmed ? scheduleNote(confirmed) : undefined,
      })
    }
    return {
      getSelection(): NativePersonalPageSelection | null {
        const { boardId, rootId, boardRole, boardVisibility, viewMode } = useBoardAppStore.getState()
        const roleAllowsPage = boardRole === "member" || boardRole === "viewer"
        const sessionRevision = readJazzPageSessionRevision()
        const snapshot = readConfirmedBoardProjection(store)
        if (!boardId || viewMode !== "page" || !isCurrentNativePageRoute(boardId, rootId) ||
            boardVisibility !== "private" || !roleAllowsPage || !sessionRevision || !snapshot ||
            snapshot.boardId !== boardId || snapshot.rootId !== rootId || snapshot.publicRead || !snapshot.accountId ||
            (snapshot.nativeRole !== "member" && snapshot.nativeRole !== "viewer")) {
          return previous = null
        }
        const expectedPageId = scheduleNote(snapshot)
        if (!expectedPageId) return previous = null
        const current = { boardId, rootId, accountId: snapshot.accountId, expectedPageId, sessionRevision,
          nativeRole: snapshot.nativeRole }
        if (!sameNativePersonalPageSelection(previous, current)) previous = Object.freeze(current)
        return previous
      },
      subscribe(listener: () => void) {
        const notify = () => { observeRoute(); listener() }
        const stopScope = useBoardAppStore.subscribe(notify)
        const stopBoard = subscribeConfirmedBoardProjection(store, notify)
        const stopAuth = subscribeJazzPageSession(notify)
        window.addEventListener("popstate", notify)
        observeRoute()
        return () => {
          stopScope()
          stopBoard()
          stopAuth()
          window.removeEventListener("popstate", notify)
        }
      },
    }
  }, [browserTracking, store, versionWatermark])
  const selection = useSyncExternalStore(port?.subscribe ?? noSubscription, port?.getSelection ?? noScope, noScope)
  return useMemo(() => port ? createNativePersonalPageOwner({
    enabled: browserEnabled,
    selection,
    readSelection: port.getSelection,
    subscribeSelection: port.subscribe,
    versionWatermark,
    readFreshIdentity: async signal => {
      if (!selection || signal.aborted) return null
      const identity = await readPersonalPageJazzAccount(signal)
      if (signal.aborted || identity?.accountId !== selection.accountId ||
          !sameNativePersonalPageSelection(selection, port.getSelection())) return null

      // The canvas "member"/"viewer" aliases are broader than exact Page roles.
      // An account-bound directory read distinguishes Editor/Viewer from Admin/Agent.
      const role = await readJazzPersonalPageDirectoryRole(selection.boardId, identity.accountId, signal)
      if (signal.aborted || !sameNativePersonalPageSelection(selection, port.getSelection())) return null
      if (role === temporaryPersonalPageBootstrap) return role
      return (role === "editor" && selection.nativeRole === "member") ||
        (role === "viewer" && selection.nativeRole === "viewer") ? identity : null
    },
  }) : undefined, [browserEnabled, port, selection, versionWatermark])
}
