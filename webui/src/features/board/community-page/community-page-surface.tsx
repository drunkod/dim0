import { useMemo, useSyncExternalStore } from "react"
import { useCanvasStore } from "@canvas-harness/react"
import { useCopy } from "@/i18n"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { readConfirmedBoardProjection, useConfirmedBoardProjection } from "../view-data/confirmed-board"
import { readAuthoring } from "./authoring"
import { chronicleReadLoading, isChronicleReadRecovery, useChronicleRead } from "./chronicle-read"
import { projectChronicle } from "./chronicle"
import { projectCommunityPage } from "./model"
import { ParticipantPage } from "./participant-page"
import { projectJazzPersonalPage } from "./jazz-personal-page"
import { personalPageResource, personalPageTemporarilyUnavailable, visiblePersonalPageResource,
  type PrivatePageUiScope, type VerifiedPersonalPageSource } from "./jazz-personal-page-source"

export type { VerifiedPersonalPageSource } from "./jazz-personal-page-source"

type SurfaceProps = {
  density: "preview" | "full"
  appletId?: string
  native?: boolean
  verifiedPersonalPage?: VerifiedPersonalPageSource
}

const noPresentation = () => null
const noSubscription = () => () => {}

function useVerifiedPersonalPage(source: VerifiedPersonalPageSource | undefined, scope: PrivatePageUiScope | null) {
  const accountId = scope?.accountId
  const boardId = scope?.boardId
  const rootId = scope?.rootId
  const authorityRevision = source?.authorityRevision
  const resource = useMemo(() => {
    if (!source || !authorityRevision || !accountId || !boardId || rootId === undefined) return null
    return visiblePersonalPageResource(personalPageResource(source, Object.freeze({ accountId, boardId, rootId }), authorityRevision))
  }, [source, accountId, boardId, rootId, authorityRevision])
  return useSyncExternalStore(resource?.subscribe ?? noSubscription, resource?.getSnapshot ?? noPresentation, noPresentation)
}

/** Applet and native view receive the same base model; none of these surfaces author shared records. */
export function CommunityPageSurface({ density, appletId, native, verifiedPersonalPage }: SurfaceProps) {
  const { t } = useCopy()
  const store = useCanvasStore()
  const boardId = useBoardAppStore(state => state.boardId)
  const rootId = useBoardAppStore(state => state.rootId)
  const visibility = useBoardAppStore(state => state.boardVisibility)
  const role = useBoardAppStore(state => state.boardRole)
  const incoming = useConfirmedBoardProjection(store)
  // Admission is product policy for the whole Community surface, not a Jazz ACL.
  // Never project Page/Applet records using a stale scope or an unconfirmed role.
  const admittedRole = role === "owner" || role === "member" || role === "viewer"
  const snapshot = visibility === "private" && admittedRole && incoming &&
    !incoming.publicRead && incoming.boardId === boardId && incoming.rootId === (rootId ?? null)
    ? incoming : null
  const baseModel = useMemo(() => projectCommunityPage(snapshot, appletId), [snapshot, appletId])
  const request = baseModel?.chronicleRead ?? null
  const chronicle = useChronicleRead(snapshot, request)
  const model = useMemo(() => baseModel?.template === "chronicle"
    ? chronicle && chronicle !== chronicleReadLoading && !isChronicleReadRecovery(chronicle) && request ? { ...baseModel, blocks: projectChronicle(chronicle) } : null
    : baseModel, [baseModel, request, chronicle])
  // Opt in only at the native full Page; Applet and other views retain the base projection.
  const source = native && density === "full" && appletId === undefined &&
    model?.template === "schedule" && snapshot ? verifiedPersonalPage : undefined
  const presentation = useVerifiedPersonalPage(source, snapshot)
  const temporarilyUnavailable = presentation === personalPageTemporarilyUnavailable
  const displayedModel = presentation && !temporarilyUnavailable
    ? projectJazzPersonalPage(model, "personal-full-page", presentation) : model
  const setupNeeded = useMemo(() => {
    if (!native || density !== "full" || appletId !== undefined || model || !snapshot ||
        (role !== "owner" && role !== "member")) return false
    const { current, conflict } = readAuthoring(snapshot)
    return !current && !conflict
  }, [native, density, appletId, model, snapshot, role])
  if (native && density === "full" && appletId === undefined && chronicle === chronicleReadLoading) {
    return <p role="status" data-community-page="loading" className="p-4 text-sm text-muted-foreground">
      {t("Loading…")}
    </p>
  }
  if (native && density === "full" && appletId === undefined && isChronicleReadRecovery(chronicle)) {
    const retry = () => {
      // Recheck the accepted projection at activation, not just the rendered
      // scope: an Applet may still hold the old resource during a transition.
      const current = useBoardAppStore.getState()
      if (!snapshot || readConfirmedBoardProjection(store) !== snapshot ||
          current.boardId !== snapshot.boardId || (current.rootId ?? null) !== snapshot.rootId ||
          current.boardVisibility !== "private" || current.viewMode !== "page" ||
          (current.boardRole !== "owner" && current.boardRole !== "member" && current.boardRole !== "viewer")) return
      chronicle.retry()
    }
    return <div className="space-y-2 p-4 text-sm">
      <p role="status" data-community-page="unavailable" className="text-muted-foreground">
        {t("This page is not available yet.")}
      </p>
      <button type="button" onClick={retry}
        className="rounded border bg-background px-3 py-2 focus-visible:ring-2 focus-visible:ring-ring">
        {t("Retry")}
      </button>
    </div>
  }
  return <>
    {temporarilyUnavailable && (role === "member" || role === "viewer") &&
      <p role="status" className="mx-auto max-w-3xl px-5 pt-4 text-sm text-muted-foreground">
        {t("Personal settings are temporarily unavailable. Showing the shared view.")}
      </p>}
    <ParticipantPage model={displayedModel} density={density} previewAppletId={appletId} setupNeeded={setupNeeded} />
  </>
}
