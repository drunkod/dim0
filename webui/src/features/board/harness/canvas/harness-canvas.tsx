import { hasCommunityPageIntent } from "@/features/sharing/community-invite-intent"
import { communityPageEnabled } from "@/features/board/community-page/feature"
import { CommunityBoardAuthoring } from "@/features/board/community-page/community-board-authoring"
import { ConfigurationNotePaintBinding } from "@/features/board/community-page/configuration-note-paint-binding"
import { CommunityPageSurface } from "@/features/board/community-page/community-page-surface"
import { readConfirmedBoardProjection } from "../../view-data/confirmed-board"
import { createHarnessPersonalPageTestSource, type HarnessPersonalPageTestInput } from "./personal-page-test-source"
import { createHarnessPersonalPageBootstrapTestSource, type HarnessPersonalPageBootstrapTestInput } from "./personal-page-bootstrap-test-source"
import { HarnessChangeView } from "../chrome/toolbar"
import { useCopy } from "@/i18n"
import { JazzLogoutButton } from "@/features/signin/components/jazz-logout-button"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useNavigate, useSearch } from "@tanstack/react-router"
import { toast } from "sonner"
import { LocalBoardUrl } from "@/routes"
import { useQueryClient } from "@tanstack/react-query"
import { hitTestAny, viewportWorldRect, type CanvasStore, type NodeId, type Renderer } from "@canvas-harness/core"
import { createDefaultNote } from "@/features/board/types/note"
import { noteToNode } from "../convert/note-to-node"
import { applyStyleMemory } from "./use-create-handlers"
import { PageViewTransitionContext, usePageViewTransition } from "./page-view-transition"
import { createConfirmedPageViewTransition } from "./confirmed-page-view-transition"
import { createHarnessTextareaEditor, createPageTransitionEditor } from "./text-editor-adapter"
import { setAgentBridge } from "../agent/agent-bridge"
import { applyLinkOutput, applyNoteOutput } from "../agent/apply-tool-output"
import { useHarnessApplyMindMap } from "../agent/use-harness-apply-mindmap"
import { setCanvasStoreRef } from "../canvas-store-ref"
import { setBoardCaptureRef, type BoardCapture } from "../board-capture-ref"
import { exportViewportImage } from "../export/export-viewport-image"
import {
  Canvas,
  CanvasProvider,
  Minimap,
  useNodes,
  useSelection,
  type ArrowToolDefaults,
  type CanvasPointerEvent,
  type InkToolDefaults,
} from "@canvas-harness/react"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  CanvasContextMenu,
  EmptyBoardCoachmarks,
  HarnessCollabStatus,
  HarnessPeerChip,
  HarnessReadonlyChip,
  HarnessToolbar,
  HarnessViewportControls,
  NodeSurfaceHost,
  PresentationControls,
  RemoteCursors,
  SlidesPanel,
  StyleSidebar,
} from "../chrome"
import { LinearView, ListView } from "../views"
import { boardNodeTypes, useRenderCustomNodeView } from "../node-types"
import { hydrateBoardStore } from "../persist/snapshot-load"
import { BoardPersistence } from "@/features/board/persist/local/board-persistence"
import { applyContentToStore } from "@/features/board/persist/local/apply-content"
import { getLocalStores } from "@/features/local-stores"
import { saveLocalThumbnail } from "@/features/board/local/save-local-thumbnail"
import { setBoardPersistenceRef } from "@/features/board/persist/local/board-persistence-ref"
import { acquireLocalBoardWriter } from "@/features/board/persist/local/local-writer-fence"
import { BoardRegistry } from "@/features/board/persist/local/board-registry"
import { currentJazzIdentity } from "@/features/board/jazz/jazz-auth-client"
import { useNativePersonalPageSource, type NativePersonalPageHistory } from "./use-native-personal-page-source"
import { isTauri } from "@/platform"
import { NativeBoardDataControl } from "@/features/board/data/native-board-data"
import { JazzOfflineDownloadControl } from "@/features/board/jazz/jazz-offline-download"
import { ShareButton } from "@/features/sharing/share-button"
import { BoardKindBadge } from "@/features/board/components/board-kind-badge"
import { BoardBreadcrumb } from "@/features/board/components/breadcrumb/board-breadcrumb"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { JazzBoardBreadcrumb } from "@/features/board/components/breadcrumb/jazz-board-breadcrumb"
import { useBoardAppStore, type BoardAppState } from "../store/board-app-store"
import { createBoardStore } from "../store/create-board-store"
import { adaptEdgeColors, adaptNodeColors, applyColorsToEdgeStyle } from "../theme/color-adapter"
import { getBoardThemeMode } from "../theme/theme-mode-ref"
import { useBoardTheme } from "../theme/use-board-theme"
import { useThemeColorProjection } from "../theme/use-theme-color-projection"
import { useBoardKeyboard } from "./use-board-keyboard"
import { useCenterFromUrl } from "./use-center-from-url"
import { useCreateHandlers } from "./use-create-handlers"
import { useJazzCreationReadiness } from "./use-jazz-creation-readiness"
import { useHarnessDropFiles } from "./use-drop-files"
import { useHydrateIconNodes } from "./use-hydrate-icon-nodes"
import { usePresentationMode } from "./use-presentation-mode"
import { useBlockFolderCopy } from "./use-block-folder-copy"
import { resolveStoredEdgeColors, useStampNewEdges } from "./use-stamp-new-edges"
import { useStampNewNodes } from "./use-stamp-new-nodes"
import { useLocalSearchIndex } from "@/features/board/search/use-search-index"
import { useLocalDocIndex } from "@/features/board/search/use-doc-index"
import { useDocNodeCascade } from "@/features/board/harness/agent/use-doc-node-cascade"
import { useStyleMemory } from "./use-style-memory"
import { CUSTOM_NODE_TYPES } from "./custom-node-types"
import { useLocalPresence } from "./use-local-presence"
import { useWsCollab } from "./use-ws-collab"
import { useBoardSyncV2 } from "./use-board-sync-v2"
import { useJazzPresence } from "@/features/board/jazz/use-jazz-presence"
import { JazzCollabStatus } from "../chrome/collab-status"
import { useJazzCanvasSync } from "@/features/board/jazz/use-jazz-canvas-sync"
import { useHistoryBatchIds } from "./use-history-batch-ids"
import { browserAgentActiveFor, useSyncEngine } from "./use-sync-engine"
import { useThumbnailCapture } from "./use-thumbnail-capture"
import { useViewportPersistence } from "./use-viewport-persistence"
import { useTrackBoardCameraMotion } from "./board-camera-motion"
import { useSidebarContentsSync } from "./use-sidebar-contents-sync"
import { HarnessWrapRefProvider } from "./wrap-ref-provider"


/**
 * Canvas-harness mount for the Dim0 board. One per board view; the
 * canvas-harness store is created lazily and persists across re-renders
 * for the same component instance.
 *
 * Responsibilities:
 *  - Create the canvas store with the custom node-type registry
 *  - Hydrate from the board API on scope change (board-app-store boardId/rootId)
 *  - Subscribe the debounced save once hydration completes
 *  - Wire theme + selection chrome + minimap from useBoardTheme
 *  - Dispatch custom node views via the central router
 *
 * Tool state, top-bar wiring, keyboard shortcuts land in subsequent
 * phase-4 commits.
 */
// Longest-side cap for the on-demand viewport screenshot fed to a vision model
// (standard-tier limit; keeps the data URL small and within provider limits).
const MAX_VIEWPORT_CAPTURE_DIM = 1568
// Inflate the captured world rect past the exact viewport so edge nodes aren't clipped and the
// model gets a little peripheral context (fraction of the longest side).
const VIEWPORT_CAPTURE_MARGIN = 0.12


type HarnessCanvasProps = {
  local?: boolean
  onCanvasRoute?: boolean
  /** Only the ordinary live BoardView supplies this host opt-in, not fixtures or previews. */
  nativePersonalPageOwner?: boolean
  nativePersonalPageHistory?: NativePersonalPageHistory
  onLocalBoardChecked?: () => void
  onLocalBoardBlocked?: (message: string) => void
  /** Dormant test seam: only the verified first-party owner may supply it. */
  verifiedPersonalPageTest?: HarnessPersonalPageTestInput
  /** A verified first-party owner plus an explicit test flag are required. */
  verifiedPersonalPageBootstrapTest?: HarnessPersonalPageBootstrapTestInput
}

export function HarnessCanvas({
  local = false, onCanvasRoute = false, nativePersonalPageOwner = false, onLocalBoardChecked, onLocalBoardBlocked,
  nativePersonalPageHistory, verifiedPersonalPageTest, verifiedPersonalPageBootstrapTest,
}: HarnessCanvasProps = {}) {
  const boardId = useBoardAppStore((s) => s.boardId)
  const rootId = useBoardAppStore((s) => s.rootId)
  const canEdit = useBoardAppStore((s) => s.canEdit)
  const setIsLoading = useBoardAppStore((s) => s.setIsLoading)
  const setCanEdit = useBoardAppStore((s) => s.setCanEdit)
  const setBoardRole = useBoardAppStore((s) => s.setBoardRole)
  const setBoardLabel = useBoardAppStore((s) => s.setBoardLabel)
  const setBoardVisibility = useBoardAppStore((s) => s.setBoardVisibility)

  const storeRef = useRef<CanvasStore | null>(null)
  if (!storeRef.current) {
    storeRef.current = createBoardStore({ nodeTypes: [...boardNodeTypes] })
  }
  const store = storeRef.current
  // Explicit opt-in until the entire backend and auth cutover is verified.
  // A Jazz board must not mount the legacy WS or v2 oplog in parallel.
  const jazzEnabled = !local && import.meta.env.VITE_DIM0_JAZZ_CANVAS === "1"

  const tool = useBoardAppStore((s) => s.tool)
  const storedViewMode = useBoardAppStore((s) => s.viewMode)
  const allowCommunityPage = communityPageEnabled && jazzEnabled && onCanvasRoute && !!boardId
  const personalPageTestSource = useMemo(() => {
    const enabled = typeof window !== "undefined" && !isTauri() && allowCommunityPage &&
      import.meta.env.VITE_DIM0_PERSONAL_PAGE_TEST === "1"
    // Source construction is inert. Subscription (including first-party
    // bootstrap) is gated by the confirmed visible Schedule Page host.
    return verifiedPersonalPageBootstrapTest !== undefined
      ? createHarnessPersonalPageBootstrapTestSource(enabled, verifiedPersonalPageBootstrapTest)
      : createHarnessPersonalPageTestSource(enabled, verifiedPersonalPageTest)
  }, [allowCommunityPage, verifiedPersonalPageTest, verifiedPersonalPageBootstrapTest])
  // A save conflict may suspend edits. Keep the draft for this board/layer; check write access at commit.
  const transitionScope = allowCommunityPage ? JSON.stringify([boardId, rootId]) : null
  const transition = useMemo(() => transitionScope === null ? null : createConfirmedPageViewTransition(store), [transitionScope, store])
  const viewMode = !allowCommunityPage && storedViewMode === "page" ? "board" : storedViewMode
  useEffect(() => {
    const app = useBoardAppStore.getState()
    if (!allowCommunityPage && app.viewMode === "page") app.setViewMode("board")
  }, [allowCommunityPage, storedViewMode])
  const inkColor = useBoardAppStore((s) => s.inkColor)
  const inkSize = useBoardAppStore((s) => s.inkSize)
  const theme = useBoardTheme()
  const boardRole = useBoardAppStore((state) => state.boardRole)
  const boardVisibility = useBoardAppStore((state) => state.boardVisibility)
  const [ready, setReady] = useState(false)
  const nativePersonalPageEnabled = nativePersonalPageOwner && ready && allowCommunityPage &&
    typeof window !== "undefined" && !isTauri() && import.meta.env.VITE_DIM0_PERSONAL_PAGE_TEST === "1" &&
    verifiedPersonalPageTest === undefined && verifiedPersonalPageBootstrapTest === undefined
  const nativePersonalPageSource = useNativePersonalPageSource(
    nativePersonalPageEnabled && viewMode === "page", store, nativePersonalPageEnabled, nativePersonalPageHistory,
  )
  const invitePageIntent = useSearch({ strict: false, select: (search) =>
    (search as Record<string, unknown>).community === "page" })
  const consumedInviteView = useRef<string | null>(null)
  useEffect(() => {
    if (!invitePageIntent) { consumedInviteView.current = null; return }
    if (!allowCommunityPage || !ready || !boardId || rootId != null || consumedInviteView.current === boardId ||
        !hasCommunityPageIntent(new URLSearchParams(window.location.search))) return
    const state = useBoardAppStore.getState()
    const saved = readConfirmedBoardProjection(store)
    if (state.boardId !== boardId || state.rootId !== null || state.boardVisibility !== "private" ||
        state.boardRole === null || saved?.boardId !== boardId || saved.rootId !== null || saved.publicRead) return
    consumedInviteView.current = boardId
    // Same-scope history can change only the invite hint while a Board editor is mounted.
    transition?.selectView("page")
    state.setViewMode("page")
  }, [invitePageIntent, allowCommunityPage, ready, boardId, rootId, boardRole, boardVisibility, store, transition])

  const [localHydratedScope, setLocalHydratedScope] = useState<string | null>(null)
  const localScopeKey = JSON.stringify([boardId, rootId ?? null])
  const jazzCreation = useJazzCreationReadiness(jazzEnabled, boardId, rootId ?? null)
  // Never queue a Note selected before its scope has hydrated or after a
  // downgrade. The rendered tool also falls back immediately before effects.
  const effectiveTool = jazzEnabled && !jazzCreation.allowed && tool === "sheet" ? "select" : tool
  useLayoutEffect(() => {
    if (jazzEnabled && !jazzCreation.allowed && useBoardAppStore.getState().tool === "sheet") {
      useBoardAppStore.getState().setTool("select")
      if (store.getInteractionState().mode === "creating-shape") store.resetInteractionState()
    }
  }, [jazzEnabled, jazzCreation.allowed, tool, store])
  const wrapRef = useRef<HTMLDivElement>(null)
  // Captured via `<Canvas onRenderer>`; presentation mode toggles
  // `setHideFrames` on this so slide chrome (border + label) drops out
  // and only the contents show.
  const rendererRef = useRef<Renderer | null>(null)
  // Stable so `<Canvas>` doesn't tear down + recreate its renderer on
  // every re-render. A fresh renderer always starts with frames shown,
  // so re-apply the present-mode hide here — otherwise a re-render
  // mid-presentation (e.g. chrome hiding) would resurrect the frames.
  const handleRenderer = useCallback((r: Renderer) => {
    rendererRef.current = r
    if (useBoardAppStore.getState().presentationMode) r.setHideFrames(true)
  }, [])
  const queryClient = useQueryClient()

  // Bridge for the agent's post-stream apply block (lives outside this
  // component tree). Closures capture the current store + scope so the
  // applier doesn't need access to React state. Cleared on unmount /
  // scope change.
  useEffect(() => {
    if (!boardId) {
      setAgentBridge(null)
      return
    }
    setAgentBridge({
      applyNoteOutput: (output) =>
        applyNoteOutput(store, queryClient, boardId, rootId, output),
      applyLinkOutput: (output) =>
        applyLinkOutput(store, boardId, output),
    })
    return () => setAgentBridge(null)
  }, [store, queryClient, boardId, rootId])

  // Module-level store ref — lets non-React code (buildMessageContext,
  // other agent helpers) reach the active store without prop-drilling.
  useEffect(() => {
    setCanvasStoreRef(store)
    return () => setCanvasStoreRef(null)
  }, [store])

  // Read theme through a ref so the capture closure below always uses the
  // current theme without re-registering on every theme change.
  const themeRef = useRef(theme)
  themeRef.current = theme

  // Module-level capture ref — lets the agent submit path grab a PNG of the
  // CURRENT viewport (real node content, not the minimap) on demand. Best-effort:
  // resolves null when a capture isn't possible so a failure never aborts a turn.
  useEffect(() => {
    const capture: BoardCapture = async () => {
      const renderer = rendererRef.current
      const wrap = wrapRef.current
      if (!renderer || !wrap) return null
      const rect = wrap.getBoundingClientRect()
      if (rect.width < 1 || rect.height < 1) return null
      try {
        const vp = viewportWorldRect(store.getCamera(), rect.width, rect.height)
        // Skip a blank viewport (nodes exist but the user panned/zoomed to empty
        // space): a background-only image would contradict the text BOARD block and
        // the "screenshot attached" label. Null → the submit path attaches nothing.
        if (store.querySpatial({ rect: vp }).nodes.length === 0) return null
        // Capture a slightly larger zone than the exact viewport so edge nodes come
        // in whole and the model gets peripheral context. Inflate PROPORTIONALLY
        // (per-axis) so the aspect ratio is preserved.
        const m = VIEWPORT_CAPTURE_MARGIN
        const padded = { x: vp.x - (vp.w * m) / 2, y: vp.y - (vp.h * m) / 2, w: vp.w * (1 + m), h: vp.h * (1 + m) }
        // Scale = the on-screen density (screenLong / vpLong), so in-view content is
        // rendered as crisp as the user sees it, capped so the padded output long
        // side can't exceed MAX (no oversized canvas at any zoom). One raster.
        const screenLong = Math.max(rect.width, rect.height)
        const vpLong = Math.max(vp.w, vp.h)
        const paddedLong = Math.max(padded.w, padded.h)
        const scale = vpLong > 0 ? Math.min(screenLong / vpLong, MAX_VIEWPORT_CAPTURE_DIM / paddedLong) : 1
        // exportViewportImage renders the viewport AND composites real applet content
        // (an applet's `content` is JSX source, which a plain export would draw as text).
        return await exportViewportImage(store, padded, {
          scale,
          // Without the asset cache, image/icon nodes are skipped in the render.
          assetCache: renderer.getAssetCache(),
          theme: themeRef.current.resolver,
          // Match the user's board background (dark theme → dark ground, not the
          // default white, which would make dark-theme content unreadable).
          backgroundColor: themeRef.current.background.color,
        })
      } catch {
        return null
      }
    }
    setBoardCaptureRef(capture)
    return () => setBoardCaptureRef(null)
  }, [store])

  // First change subscriber: give undo/redo batches fresh ids so redo isn't
  // dropped by batch-id dedup (local oplog + relay). Must precede persistence
  // + collab so they observe the rewritten id.
  useHistoryBatchIds(store)
  const overview = useViewportPersistence(store, boardId, rootId, ready, wrapRef)
  // Tracks camera-at-rest so heavy node views (e.g. mini-app iframes) can defer
  // mounting until a pan/scroll stops instead of booting for every node crossed.
  useTrackBoardCameraMotion(store)
  useCenterFromUrl(store, wrapRef, ready)
  const styleMemory = useStyleMemory(store)
  useStampNewEdges(store, boardId, rootId)
  useStampNewNodes(store, boardId, rootId)
  // The existing sidebar cache reads IndexedDB, not Jazz. Do not make it
  // claim a Jazz-backed projection until its list provider has migrated.
  useSidebarContentsSync(store, jazzEnabled ? null : boardId)
  useHarnessApplyMindMap(store, boardId, rootId, ready)
  useHydrateIconNodes(store, boardId, rootId, ready)
  useThemeColorProjection(store, ready)
  // Local boards store the thumbnail in IndexedDB; capture only at the root
  // layer so the dashboard shows the top-level board, not a sub-board.
  useThumbnailCapture(
    store,
    boardId,
    ready && !jazzEnabled && (!local || !rootId),
    theme.minimap,
    local ? saveLocalThumbnail : undefined,
  )
  usePresentationMode(store, wrapRef, rendererRef, overview.restorePresentation)

  // A synced board runs EITHER the legacy WS adapter OR the offline-first
  // coordinator (v2), gated per-board by `BoardMeta.syncEngine` (dev flag as an
  // override). `null` while resolving — hydration below waits on it, so we never
  // mount the wrong client first. Default is v2 (Phase 1 of the backend-agent
  // retirement); a board can be pinned to legacy via `syncEngine: "legacy"`.
  const syncEngine = useSyncEngine(boardId, local)
  const v2 = syncEngine === "v2"

  // The browser agent's local indexes (note search + doc Q&A) must exist whenever
  // the browser agent is the active engine — on local-only boards AND on synced
  // boards not pinned to legacy. Same predicate as the chat routing, so the index
  // matches the runtime: gating on `local` alone left `search_notes` with a null
  // index (empty results for EVERY query) on synced browser-agent boards, while a
  // resolved legacy board (backend agent) skips the index it never queries. The
  // optimistic null window keeps the head start — indexes build from the first
  // render, well before any query, rather than waiting on the engine read.
  // (`isLocalAgentOnSynced` is read inside but reload-stable, so it's not a dep.)
  // Persistence/hydrate below stays gated on `local` — synced boards still sync.
  const agentLocalIndexes = useMemo(
    () => browserAgentActiveFor(local, syncEngine),
    [local, syncEngine],
  )
  useLocalSearchIndex(store, agentLocalIndexes)
  useLocalDocIndex(boardId ?? "", agentLocalIndexes && !jazzEnabled)
  useDocNodeCascade(store, boardId ?? "", agentLocalIndexes && !jazzEnabled)

  useJazzCanvasSync(store, boardId, jazzEnabled, rootId ?? null, {
    isCurrentScope: jazzCreation.isCurrentScope,
    onContents: items => useBoardAppStore.getState().setJazzBreadcrumbItems(items),
    onQuotaOutside: counts => useBoardAppStore.getState().setJazzQuotaOutside(counts),
    onConnection: status => useBoardAppStore.getState().setJazzConnection(status),
    onRole: (role) => {
      if (role === null) {
        jazzCreation.clearHydrated()
        setReady(false)
        setIsLoading(true)
      }
      setBoardRole(role)
      setCanEdit(role === "owner" || role === "member")
    },
    onAccessRemoved: (status) => {
      jazzCreation.clearHydrated()
      setCanEdit(false)
      setBoardRole(null)
      setReady(false)
      setIsLoading(true)
      window.location.replace(status === 401 ? "/signin" : "/boards?access=removed")
    },
    onMetadata: ({visibility,title,publicRead})=>{setBoardVisibility(visibility);if(publicRead&&title!==undefined)setBoardLabel(title)},
    onReady: () => {
      jazzCreation.markHydrated()
      setIsLoading(false)
      setReady(true)
      // Metadata is supplied by the accepted native snapshot.
      // JazzBoardBreadcrumb owns committed, revision-aware member title refresh.
    },
    onError: (error) => {
      console.error("[jazz-canvas]", error)
      toast.error(error, {
        id: "jazz-canvas-status",
        duration: error.includes("Editing suspended") ? Infinity : 6000,
        action: error.includes("Editing suspended") ? {
          label: "Copy local draft",
          onClick: () => {
            try {
              // Explicit user action only: copy a recoverable JSON snapshot
              // without overwriting the newer Jazz revision on the server.
              const draft = JSON.stringify({ boardId,
                nodes: store.getAllNodes(), edges: store.getAllEdges() }, null, 2)
              void navigator.clipboard.writeText(draft)
                .then(() => toast.success("Local board draft copied. Save it before reloading."))
                .catch(() => toast.error("Clipboard unavailable. Keep this tab open."))
            } catch { toast.error("Could not copy the draft. Keep this tab open.") }
          },
        } : undefined,
      })
      setIsLoading(false)
    },
  })
  useWsCollab(store, boardId, ready && !local && !v2 && !jazzEnabled, rootId)
  // Fail-closed until the coordinator resolves the role from the ticket: unknown
  // role (null) → no edit affordances / no owner-only Share. Keyed on the board
  // (not rootId), so folder navigation within a board never resets a resolved role.
  useEffect(() => {
    if (v2 && !jazzEnabled) {
      setCanEdit(false)
      setBoardRole(null)
    }
  }, [boardId, v2, jazzEnabled, setCanEdit, setBoardRole])
  useBoardSyncV2(store, boardId, ready && v2 && !jazzEnabled, rootId ?? null, (role) => {
    // v2 skips the REST hydrate, so this is where the real role lands (from the
    // collab ticket). Grant edit rights only to owner/member (positive check →
    // fail-closed for null / any future non-editor role); viewers stay read-only.
    setBoardRole(role)
    setCanEdit(role === "owner" || role === "member")
  })
  useLocalPresence(store, wrapRef, ready && viewMode !== "page")
  useJazzPresence(store, boardId ?? null, rootId ?? null, jazzEnabled && ready)

  const { handleCreateDrag, beginCreateDrag, cancelCreateDrag } = useCreateHandlers(
    store, boardId, rootId, styleMemory, jazzEnabled ? jazzCreation.canCreateNow : undefined, local,
  )
  // Recompute every render — NOT memoized on `styleMemory`. The memory
  // object is intentionally identity-stable for its whole lifetime, so a
  // `useMemo([styleMemory])` would compute once at mount and freeze the
  // edge defaults at their initial (usually empty) value, ignoring every
  // later restyle. The lib reads `arrowDefaults` lazily at edge-draw time
  // (defaultsRef) and keys no effect off it, so a fresh object per render
  // is cheap and is what lets sticky edge styles actually take effect.
  // Factories run lazily at edge-draw time (canvas-harness 0.1.24+), so
  // a fresh arrow-drawn edge enters the store already stamped with
  // scope, version, stored colors, and theme-projected display style.
  // That lets useStampNewEdges' init branch go away — Cmd+Z on a fresh
  // edge now reverts the create in one press.
  const arrowDefaults: ArrowToolDefaults = {
    pathStyle: styleMemory.getEdgePathStyle(),
    style: () => {
      const base = styleMemory.getEdgeStyle() ?? {}
      const stored = resolveStoredEdgeColors(styleMemory.getEdgeStoredColors())
      const mode = getBoardThemeMode()
      const display = mode === "dark" ? adaptEdgeColors(stored, "dark") : stored
      return applyColorsToEdgeStyle(base, display)
    },
    data: () => {
      if (!boardId) return undefined
      return {
        version: 1,
        createdAt: new Date().toISOString(),
        _storedColors: resolveStoredEdgeColors(styleMemory.getEdgeStoredColors()),
        graphUid: boardId,
        parentId: rootId ?? undefined,
      }
    },
  }
  // Pen/eraser config for the lib's built-in ink tool. Factories run at
  // gesture start so a color/width change takes effect on the next stroke.
  //
  // - `color` is the DISPLAY color for the current theme — the picked color in
  //   light, its dark-mode projection in dark (so the near-black default is
  //   visible on a dark board). The engine bakes it onto node.style.strokeColor.
  // - `data` stamps the Note envelope + scope AND `_storedColors` at BIRTH.
  //   `_storedColors` is the canonical (pre-projection) color and is REQUIRED:
  //   the collab persist path (apply_ops) treats strokeColor/backgroundColor as
  //   theme-display values and only persists the canonical ones from
  //   `_storedColors`. Ink is engine-created (bypasses noteToNode, which stamps
  //   this for every other node), so without it the pen color is dropped on the
  //   server and a reloaded stroke paints transparent = invisible.
  const inkDefaults: InkToolDefaults = {
    size: () => inkSize,
    color: () =>
      adaptNodeColors({ strokeColor: inkColor }, getBoardThemeMode()).strokeColor ?? inkColor,
    data: () => {
      if (!boardId) return undefined
      return {
        noteType: "note",
        styleType: "ink",
        version: 1,
        createdAt: new Date().toISOString(),
        graphUid: boardId,
        parentId: rootId ?? undefined,
        // Canonical colors so the pen color survives the collab round-trip.
        // Ink has no fill; a transparent background keeps it off the minimap
        // as a colored box and matches the engine's node.style.
        _storedColors: { strokeColor: inkColor, backgroundColor: "transparent" },
      }
    },
  }
  const { onDragOver, onDrop } = useHarnessDropFiles(wrapRef, store, boardId, rootId, canEdit)
  const navigate = useNavigate()

  // Double-click dispatch.
  //
  // canvas-harness's <Canvas> dblclick handler runs BEFORE this consumer
  // callback (see lib's Canvas.tsx) and already does the right thing
  // for every hit kind: node body / edge body / edge label all call
  // `beginEdit(targetId)`; midpoint-handle restores auto-route. So the
  // consumer only needs to (a) override for Dim0's custom node types
  // where the editing surface lives elsewhere, and (b) handle the
  // "truly empty space" case by dropping a quick text node.
  //
  // Earlier this handler branched only on `"nodeId" in hit` and treated
  // edge hits as empty space — which meant a dbl-click on an edge label
  // would clobber the lib's just-started edge-label edit with a brand-new
  // text node. The `if (hit) return` short-circuit (matching the
  // playground) is what prevents that.
  const handleDoubleClick = useCallback(
    (e: CanvasPointerEvent): void => {
      const camera = store.getCamera()
      const hit = hitTestAny(store, e.world, camera.z)

      if (hit) {
        if ("nodeId" in hit) {
          // Override for custom node types where Dim0 owns the editing
          // surface elsewhere (sheet / code-sandbox / widget open via
          // panel; folder dbl-click navigates into the folder; document
          // has no inline editor). Default node types fall through and
          // keep the lib's inline editor.
          const node = store.getNode(hit.nodeId)
          if (node && CUSTOM_NODE_TYPES.has(node.type)) {
            store.cancelEdit()
            if (node.type === "folder" && boardId) {
              // Enter the folder: scope to its layer via the `root_id` search
              // param (local + backend share the mechanism, different routes).
              const search = (prev: Record<string, unknown>) => ({ ...prev, root_id: node.id })
              if (local) {
                navigate({ to: LocalBoardUrl, params: { boardId }, search })
              } else {
                navigate({ to: "/boards/$id", params: { id: boardId }, search })
              }
            }
          }
        }
        // Edge hits: lib already called `beginEdit(edgeId)` — that's
        // exactly the edge-label editor we want. Nothing further to do.
        return
      }

      // Truly-empty space: quick text node + edit. Only in the select
      // tool — other tools have their own click semantics.
      if (e.tool !== "select" || !canEdit || !boardId) return
      const note = createDefaultNote({ boardId, nodeType: "text" })
      if (rootId) note.parentId = rootId
      const size = note.properties.nodeSize?.size ?? { width: 150, height: 20 }
      note.properties.nodePosition = {
        type: "position",
        position: { x: e.world.x - size.width / 2, y: e.world.y - size.height / 2 },
      }
      const styled = applyStyleMemory(noteToNode(note), styleMemory)
      store.addNode(styled)
      store.setSelection([styled.id as NodeId])
      store.beginEdit(styled.id as NodeId)
    },
    [store, boardId, rootId, canEdit, navigate, styleMemory, local],
  )

  // Hydrate on scope change. `cancelled` guards against late-arriving loads
  // when the user navigates rapidly between boards.
  useEffect(() => {
    // Jazz owns this board's whole hydration lifecycle; never let a late
    // syncEngine registry result reset its ready state.
    if (jazzEnabled) return
    if (!boardId) {
      setReady(false)
      return
    }
    let cancelled = false
    setReady(false)
    setIsLoading(true)

    // Synced boards: wait until the engine is resolved so we hydrate the right
    // way (v2 skips the REST hydrate). local boards never run a collab client.
    if (!local && syncEngine === null) {
      return () => {
        cancelled = true
      }
    }

    // v2 synced board: the coordinator (useBoardSyncV2) hydrates via the welcome
    // snapshot, so skip the REST content hydrate here (running both would
    // double-apply). Role/canEdit are resolved from the collab ticket by the
    // coordinator's `onRole` and reset fail-closed per-board in a separate effect
    // (below) — NOT here, so folder navigation (a rootId change re-runs this
    // effect) doesn't flicker an editor back to read-only.
    if (v2) {
      setIsLoading(false)
      setReady(true)
      return () => {
        cancelled = true
      }
    }

    // Local-only board: load from IndexedDB + attach local persistence. The
    // analog of the backend hydrate below — it fills the same empty store.
    if (local) {
      setCanEdit(false)
      let detach: (() => void) | null = null
      let persistence: BoardPersistence | null = null
      let releaseWriter: (() => void) | null = null
      let registry: BoardRegistry | null = null
      let acquisition: Promise<void> = Promise.resolve()
      let blocked = false
      acquisition = acquireLocalBoardWriter(boardId).then(async (writer) => {
        if (cancelled) { writer?.release(); return }
        releaseWriter = writer?.release ?? null
        const stores = await getLocalStores()
        if (cancelled) return
        registry = new BoardRegistry({ engine: stores.engine })
        await registry.init()
        const meta = await registry.getBoard(boardId)
        if (cancelled) return
        if (!meta || meta.kind !== "local-only" || meta.jazzAdoptedAccountId) {
          blocked = true
          if (meta?.jazzAdoptedAccountId && !isTauri()) {
            const identity = await currentJazzIdentity().catch(() => null)
            if (!cancelled && identity?.accountId === meta.jazzAdoptedAccountId) {
              navigate({ to: "/boards/$id", params: { id: boardId }, replace: true })
            } else if (!cancelled) navigate({ to: "/signin", replace: true })
          } else if (!cancelled && meta?.jazzAdoptedAccountId) {
            onLocalBoardBlocked?.("This board was adopted by a Jazz account and cannot be opened in local mode.")
          }
          if (!cancelled && !meta?.jazzAdoptedAccountId) onLocalBoardBlocked?.("This board is no longer available as a local board.")
          registry.close()
          registry = null
          releaseWriter?.()
          releaseWriter = null
          return
        }
        if (cancelled) return
        persistence = new BoardPersistence(boardId, { engine: stores.engine })
        setBoardPersistenceRef(persistence)
        const content = await persistence.load()
        if (cancelled) return
        applyContentToStore(store, content, rootId ?? null)
        if (cancelled) return
        detach = persistence.attach(store)
        setCanEdit(true)
        setBoardRole("owner")
        setBoardVisibility("private")
        setLocalHydratedScope(localScopeKey)
        onLocalBoardChecked?.()
      }).catch((err) => {
        blocked = true
        if (!cancelled) {
          console.error("[harness] local load failed", err)
          onLocalBoardBlocked?.("The local board could not be loaded. Reload the page and try again.")
        }
        persistence?.close()
        persistence = null
        registry?.close()
        releaseWriter?.()
        releaseWriter = null
      }).finally(() => {
        if (cancelled) return
        setIsLoading(false)
        setReady(!blocked)
      })
      return () => {
        cancelled = true
        detach?.()
        setBoardPersistenceRef(null)
        void (async () => {
          await acquisition
          try {
            await persistence?.flush()
          } catch (err) {
            // Do not release the writer fence when unsaved edits remain.
            console.error("[harness] local flush failed; promotion remains blocked", err)
            return
          }
          persistence?.close()
          registry?.close()
          releaseWriter?.()
        })()
      }
    }

    hydrateBoardStore(store, {
      boardId,
      rootId: rootId ?? undefined,
      isCancelled: () => cancelled,
    })
      .then(({ graph, canEdit, role }) => {
        if (cancelled) return
        setCanEdit(canEdit)
        setBoardRole(role)
        setBoardLabel(graph.label ?? "")
        if (graph.visibility === "private" || graph.visibility === "public") {
          setBoardVisibility(graph.visibility)
        }
      })
      .catch((err) => {
        if (!cancelled) console.error("[harness] hydrate failed", err)
      })
      .finally(() => {
        if (cancelled) return
        setIsLoading(false)
        setReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [boardId, rootId, localScopeKey, store, local, jazzEnabled, v2, syncEngine, setIsLoading, setCanEdit, setBoardRole, setBoardLabel, setBoardVisibility, onLocalBoardChecked, onLocalBoardBlocked, navigate])

  return (
    <CanvasProvider store={store}>
      <HarnessWrapRefProvider value={wrapRef}>
        <div
          ref={wrapRef}
          style={{ padding: "env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)" }}
          // Suppress text selection / iOS callout whenever a drawing tool is
          // SELECTED (mouse or pen), not just when a stylus is active — so a
          // mouse drag on the canvas never selects underlying chrome. This is
          // intentionally broader than the lib's `useIsPenActive()` (which
          // tracks stylus presence, a different concept).
          className={
            (viewMode !== "page" && (tool === "ink" || tool === "eraser")
              ? "absolute inset-0 select-none [-webkit-touch-callout:none]"
              : "absolute inset-0") + (jazzEnabled && !isTauri() ? " isolate" : "")
          }
          onDragOver={viewMode === "page" ? undefined : onDragOver}
          onDrop={viewMode === "page" ? undefined : onDrop}
          onPointerDownCapture={jazzEnabled && viewMode !== "page" ? e => {
            if (e.target instanceof Element && e.target.closest("[data-canvas-host]")) beginCreateDrag(e.nativeEvent)
            else cancelCreateDrag()
          } : undefined}
          onPointerUp={jazzEnabled && viewMode !== "page" ? cancelCreateDrag : undefined}
          onPointerCancelCapture={jazzEnabled && viewMode !== "page" ? cancelCreateDrag : undefined}
        >
          <PageViewTransitionContext.Provider value={transition}>
            {(!local || localHydratedScope === localScopeKey) && <HarnessCanvasInner
              overview={overview}
              theme={theme}
              tool={effectiveTool}
              ready={ready}
              noteCreationAllowed={jazzCreation.allowed}
              surfaceReady={jazzCreation.surfaceReady}
              viewMode={viewMode}
              allowCommunityPage={allowCommunityPage}
              personalPageSource={nativePersonalPageSource ?? personalPageTestSource}
              canCollab={!local}
              arrowDefaults={arrowDefaults}
              inkDefaults={inkDefaults}
              onCreateDrag={handleCreateDrag}
              onDoubleClick={handleDoubleClick}
              onRenderer={handleRenderer}
            />}
          </PageViewTransitionContext.Provider>
          {viewMode !== "page" && (!local || localHydratedScope === localScopeKey) && <CanvasContextMenu wrapRef={wrapRef} store={store} rendererRef={rendererRef} />}
          {viewMode !== "page" && <BoardEditorKeys store={store} canCreateNote={jazzEnabled ? jazzCreation.canCreateNow : undefined} />}
        </div>
      </HarnessWrapRefProvider>
    </CanvasProvider>
  )
}


// Only canvas/editor views own global shortcuts. Do not intercept native copy or undo on the Page.
function BoardEditorKeys({ store, canCreateNote }: { store: CanvasStore; canCreateNote?: () => boolean }) {
  useBoardKeyboard(store, canCreateNote)
  useBlockFolderCopy(store)
  return null
}

type InnerProps = {
  overview: ReturnType<typeof useViewportPersistence>
  theme: ReturnType<typeof useBoardTheme>
  tool: string
  ready: boolean
  noteCreationAllowed: boolean
  surfaceReady: boolean
  viewMode: BoardAppState["viewMode"]
  allowCommunityPage: boolean
  personalPageSource?: ReturnType<typeof createHarnessPersonalPageTestSource>
  canCollab: boolean
  arrowDefaults: ArrowToolDefaults
  inkDefaults: InkToolDefaults
  onCreateDrag: ReturnType<typeof useCreateHandlers>["handleCreateDrag"]
  onDoubleClick: (e: CanvasPointerEvent) => void
  onRenderer: (r: Renderer) => void
}


/** Render the active canvas view and arrange board chrome for each client mode. */
function HarnessCanvasInner({
  overview,
  theme,
  tool,
  ready,
  noteCreationAllowed,
  surfaceReady,
  viewMode,
  allowCommunityPage,
  personalPageSource,
  canCollab,
  arrowDefaults,
  inkDefaults,
  onCreateDrag,
  onDoubleClick,
  onRenderer,
}: InnerProps) {
  const { t } = useCopy()
  const transition = usePageViewTransition()
  const editorAdapter = useMemo(() => transition ? createPageTransitionEditor(transition, () => useBoardAppStore.getState().canEdit) : createHarnessTextareaEditor, [transition])
  const renderView = useRenderCustomNodeView()
  const nodes = useNodes()
  const selection = useSelection()
  const scopeBoard = useBoardAppStore((s) => s.boardId)
  const scopeRoot = useBoardAppStore((s) => s.rootId)
  const canEdit = useBoardAppStore((s) => s.canEdit)
  const ids = new Set(selection.map(String))
  const hasRunnable = nodes.some((n) => ids.has(String(n.id)) && (n.type === "mini-app" || n.type === "applet"))
  const formatKey = JSON.stringify([scopeBoard, scopeRoot, [...ids].sort()])
  const [formatSelection, setFormatSelection] = useState<string | null>(null)
  const formatting = hasRunnable && canEdit && formatSelection === formatKey
  useEffect(() => { setFormatSelection(null) }, [formatKey, hasRunnable, canEdit])
  const runnableFormat = hasRunnable && canEdit
    ? { open: formatting, toggle: () => setFormatSelection(formatting ? null : formatKey) }
    : undefined
  const isBoard = viewMode === "board"
  // Local boards retain device-only chrome even in a Jazz-enabled web build.
  const jazzMode = canCollab && import.meta.env.VITE_DIM0_JAZZ_CANVAS === "1"
  // Hide non-essential chrome (toolbar, viewport controls, minimap)
  // during presentation so the canvas reads as a clean slide. Other
  // already-self-hiding chrome (readonly chip, top-right strip) stays
  // managed by their own components.
  const presenting = useBoardAppStore((s) => s.presentationMode)
  const jazzWeb = jazzMode && !isTauri()
  if (viewMode === "page") {
    return (
      <div className="flex h-full min-h-0 flex-col bg-background">
        <header className="flex shrink-0 items-center gap-3 border-b px-4 py-2">
          <JazzBoardBreadcrumb readOnlyTitle className="min-w-0 flex-1 truncate text-base font-semibold" />
          {jazzMode && <JazzCollabStatus />}
          <HarnessChangeView allowCommunityPage={allowCommunityPage} />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto [overflow-wrap:anywhere]">
          <CommunityPageSurface density="full" native
            verifiedPersonalPage={ready && jazzWeb && allowCommunityPage ? personalPageSource : undefined} />
        </div>
      </div>
    )
  }
  const boardActions = (
    <>
      {canCollab && <HarnessPeerChip />}
      <HarnessReadonlyChip />
      {/* Local boards have no collab chrome, so surface an explicit
          "On device" badge so they're not mistaken for synced. */}
      {!canCollab && <BoardKindBadge kind="local-only" />}
      {jazzMode && !presenting && <JazzLogoutButton />}
      {canCollab && (jazzMode ? <JazzCollabStatus /> : <HarnessCollabStatus />)}
      {canCollab && jazzMode && <NativeBoardDataControl />}
      {jazzMode && ready && scopeBoard && !presenting && <JazzOfflineDownloadControl key={scopeBoard} boardId={scopeBoard} />}
      {isBoard && ready && allowCommunityPage && canEdit && !presenting && <CommunityBoardAuthoring firstCreateCapability={{ kind: "explicitly-off" }} />}
      {canCollab && <ShareButton jazz={jazzMode} />}
    </>
  )
  return (
    <>
      {isBoard ? (
        <>
          {ready && surfaceReady && allowCommunityPage && canEdit && !presenting &&
            <ConfigurationNotePaintBinding boardId={scopeBoard} rootId={scopeRoot} />}
          <Canvas
            tool={tool}
            theme={theme.resolver}
            selectionColor={theme.selectionColor}
            background={theme.background}
            // Desktop (WKWebView) has slower Canvas2D than Chrome, so the lib's
            // area-based default (maxDpr 2 on a mid-size retina board) repaints
            // too many pixels per frame and feels laggy. Cap it lower on desktop
            // — trades a little crispness for smoother pan/zoom. Web keeps the
            // auto default. Tune 1..2 on-device (1 = smoothest, 2 = crispest).
            maxDpr={isTauri() ? 1.5 : undefined}
            renderCustomNodeView={renderView}
            editorAdapter={editorAdapter}
            arrowDefaults={arrowDefaults}
            inkDefaults={inkDefaults}
            onCreateDrag={onCreateDrag}
            onDoubleClick={onDoubleClick}
            onRenderer={onRenderer}
          />
          {/*
            Paper grain over the canvas surface: sits above the drawn
            scene (z-index 1) but below all chrome (z-50+), pointer-events
            none so it never intercepts interaction. Hidden while
            presenting for clean slides.
          */}
          {!presenting && <div className="board-paper-grain" aria-hidden="true" />}
          {!presenting && (
            <div data-fit-edge="bottom" className="absolute bottom-4 right-4 z-50 h-[140px] w-[200px]">
            <Minimap
              width={200}
              height={140}
              viewportColor={theme.minimap.viewportColor}
              backgroundColor={theme.minimap.backgroundColor}
              borderColor={theme.minimap.borderColor}
              defaultNodeColor={theme.minimap.defaultNodeColor}
              style={{
                position: "absolute",
                bottom: 0,
                right: 0,
                width: "100%",
                height: "100%",
                borderRadius: 6,
                overflow: "hidden",
                zIndex: 50,
              }}
            />
            </div>
          )}
          {!presenting && <HarnessViewportControls {...overview} allowFullAppletPreview={ready && allowCommunityPage} />}
          {(!hasRunnable || formatting) && <StyleSidebar />}
          {canCollab && <RemoteCursors />}
          <EmptyBoardCoachmarks ready={ready} />
        </>
      ) : viewMode === "files" ? (
        <LinearView />
      ) : (
        <ListView />
      )}
      {/* The Jazz web board establishes an isolated stacking context: header is above rich-node surfaces, and document-portalled sheets/menus remain above the entire board. Narrow windows put the scrollable tool tray on its own row. */}
      {jazzWeb ? (
        <div data-fit-edge="top" className="pointer-events-none absolute inset-x-0 top-0 z-[60]">
          <div className="flex flex-wrap items-center gap-2 px-4 py-3">
            {!presenting && <>
              <SidebarTrigger aria-label={t("Toggle Sidebar")} className="pointer-events-auto shrink-0" />
              <a href="/boards" className="pointer-events-auto rounded-md border bg-background/80 px-3 py-2 text-xs font-medium backdrop-blur">
                ← {t("Boards")}
              </a>
              <JazzBoardBreadcrumb className="pointer-events-auto min-w-0 flex-1 max-md:basis-32 xl:max-w-[calc(50%_-_27rem)]" />
            </>}
            <div className="pointer-events-auto ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2 xl:max-w-[calc(50%_-_18rem)]">
              {boardActions}
            </div>
          </div>
          {!presenting && <HarnessToolbar local={!canCollab} allowCommunityPage={allowCommunityPage} responsiveWeb noteCreationAllowed={noteCreationAllowed} runnableFormat={runnableFormat} />}
        </div>
      ) : !canCollab && !isTauri() ? (
        <div data-fit-edge="top" className="pointer-events-none absolute inset-x-0 top-16 z-40">
          <div className="flex min-w-0 items-center gap-2 px-3 py-3">
            {!presenting && (
              <BoardBreadcrumb
                local
                className="pointer-events-auto min-w-0 flex-1"
              />
            )}
            <div className="pointer-events-auto flex shrink-0 items-center gap-2">
              {boardActions}
            </div>
          </div>
          {!presenting && <HarnessToolbar local responsiveWeb noteCreationAllowed={noteCreationAllowed} runnableFormat={runnableFormat} />}
        </div>
      ) : (
        <>
          {!presenting && <HarnessToolbar local={!canCollab} allowCommunityPage={allowCommunityPage} noteCreationAllowed={noteCreationAllowed} runnableFormat={runnableFormat} />}
          {!presenting && !isTauri() && (
            <BoardBreadcrumb
              local={!canCollab}
              className="absolute left-14 top-4 z-[60] max-w-[calc(100vw-8rem)]"
            />
          )}
          <div data-fit-edge="top" className="absolute right-3 top-3 z-50 flex items-center gap-2">
            {boardActions}
          </div>
        </>
      )}
      <NodeSurfaceHost hydrationReady={surfaceReady} jazzMode={jazzMode} />
      <SlidesSheet />
      <PresentationOverlay />
    </>
  )
}


/**
 * Right-side Sheet hosting the slides panel. Open state lives on the
 * app store so the toolbar button + keyboard shortcut can toggle it.
 * `modal={false}` + no overlay keeps the canvas interactive while the
 * panel is up (you can still pan / pick a slide on the canvas).
 */
function SlidesSheet() {
  const { t } = useCopy()
  const open = useBoardAppStore((s) => s.slidesPanelOpen)
  const setOpen = useBoardAppStore((s) => s.setSlidesPanelOpen)
  return (
    <Sheet open={open} onOpenChange={setOpen} modal={false}>
      <SheetContent
        side="right"
        showOverlay={false}
        showClose={false}
        className="w-[360px] max-w-[92vw] border-l border-border bg-sidebar p-0 text-sidebar-foreground"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>{t("Slides")}</SheetTitle>
        </SheetHeader>
        <SlidesPanel />
      </SheetContent>
    </Sheet>
  )
}


/** Floating bottom-center controls, only mounted while presenting. */
function PresentationOverlay() {
  const presenting = useBoardAppStore((s) => s.presentationMode)
  if (!presenting) return null
  return <PresentationControls />
}
