import { useMemo } from "react"
import { useCanvasStore } from "@canvas-harness/react"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { useConfirmedBoardProjection } from "../view-data/confirmed-board"
import { readAuthoring } from "./authoring"
import { useChronicleRead } from "./chronicle-read"
import { projectChronicle } from "./chronicle"
import { projectCommunityPage } from "./model"
import { ParticipantPage } from "./participant-page"

type SurfaceProps = { density: "preview" | "full"; appletId?: string; native?: boolean }

/** Applet and native view receive the same base model; none of these surfaces author shared records. */
export function CommunityPageSurface({ density, appletId, native }: SurfaceProps) {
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
    ? chronicle && request ? { ...baseModel, blocks: projectChronicle(chronicle) } : null
    : baseModel, [baseModel, request, chronicle])
  const setupNeeded = useMemo(() => {
    if (!native || density !== "full" || appletId !== undefined || model || !snapshot ||
        (role !== "owner" && role !== "member")) return false
    const { current, conflict } = readAuthoring(snapshot)
    return !current && !conflict
  }, [native, density, appletId, model, snapshot, role])
  return <ParticipantPage model={model} density={density} previewAppletId={appletId} setupNeeded={setupNeeded} />
}
